/**
 * GET /_emdash/api/auth/discord/callback
 *
 * Completes Discord OAuth2 login, verifies single-use state and verified email,
 * links `oauth_accounts` (`provider = 'discord'`), starts an EmDash session,
 * and redirects into `/_emdash/admin`.
 */
import type { APIRoute } from 'astro';
import { OptionsRepository, ulid, type Database } from 'emdash';
import type { Kysely } from 'kysely';

export const prerender = false;

interface DiscordUserResponse {
  id: string;
  username: string;
  global_name?: string | null;
  email?: string | null;
  verified?: boolean;
}

function resolveDiscordCredentials(): { clientId?: string; clientSecret?: string } {
  const metaEnv = (import.meta.env ?? {}) as Record<string, unknown>;
  const read = (...keys: string[]) => {
    for (const k of keys) {
      const v =
        (typeof process !== 'undefined' ? process.env?.[k] : undefined) ||
        (typeof metaEnv[k] === 'string' ? metaEnv[k] : undefined);
      if (typeof v === 'string' && v.trim()) return v.trim().replace(/^["']|["']$/g, '');
    }
    return undefined;
  };
  return {
    clientId: read('EMDASH_OAUTH_DISCORD_CLIENT_ID', 'DISCORD_CLIENT_ID'),
    clientSecret: read('EMDASH_OAUTH_DISCORD_CLIENT_SECRET', 'DISCORD_CLIENT_SECRET'),
  };
}

function loginError(redirect: Parameters<APIRoute>[0]['redirect'], code: string, message: string) {
  return redirect(`/_emdash/admin/login?error=${encodeURIComponent(code)}&message=${encodeURIComponent(message)}`);
}

export const GET: APIRoute = async ({ request, locals, session, redirect }) => {
  const db = locals.emdash?.db as Kysely<Database> | undefined;
  if (!db || !session) {
    return loginError(redirect, 'server_error', 'Authentication service unavailable.');
  }

  const reqUrl = new URL(request.url);
  const oauthErr = reqUrl.searchParams.get('error');
  if (oauthErr) {
    // If prompt=none failed because the user hasn't authorized this app yet, retry with consent prompt
    if (oauthErr === 'consent_required' || oauthErr === 'interaction_required') {
      const { clientId } = resolveDiscordCredentials();
      const state = reqUrl.searchParams.get('state');
      if (clientId && state) {
        const configuredOrigin = locals.emdash?.config?.siteUrl?.replace(/\/$/, '');
        const origin = configuredOrigin || reqUrl.origin;
        const retryUrl = new URL('https://discord.com/oauth2/authorize');
        retryUrl.searchParams.set('response_type', 'code');
        retryUrl.searchParams.set('client_id', clientId);
        retryUrl.searchParams.set('scope', 'identify email');
        retryUrl.searchParams.set('state', state);
        retryUrl.searchParams.set('redirect_uri', `${origin}/_emdash/api/auth/discord/callback`);
        return redirect(retryUrl.toString());
      }
    }
    const desc = reqUrl.searchParams.get('error_description') || oauthErr;
    return loginError(redirect, 'oauth_denied', desc);
  }

  const code = reqUrl.searchParams.get('code');
  const state = reqUrl.searchParams.get('state');
  if (!code || !state) {
    return loginError(redirect, 'invalid_callback', 'Missing code or state parameter.');
  }

  // Consume single-use state token
  const storedState = await db
    .selectFrom('auth_challenges')
    .selectAll()
    .where('challenge', '=', state)
    .where('type', '=', 'oauth_discord')
    .executeTakeFirst();

  await db
    .deleteFrom('auth_challenges')
    .where('challenge', '=', state)
    .where('type', '=', 'oauth_discord')
    .execute();

  if (!storedState || Date.parse(storedState.expires_at) < Date.now()) {
    return loginError(redirect, 'invalid_state', 'OAuth session expired or invalid. Please try again.');
  }

  const { clientId, clientSecret } = resolveDiscordCredentials();
  if (!clientId || !clientSecret) {
    return loginError(redirect, 'provider_not_configured', 'Discord OAuth is not configured.');
  }

  const configuredOrigin = locals.emdash?.config?.siteUrl?.replace(/\/$/, '');
  const origin = configuredOrigin || reqUrl.origin;
  const redirectUri = `${origin}/_emdash/api/auth/discord/callback`;

  try {
    const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
      }),
    });
    if (!tokenRes.ok) {
      return loginError(redirect, 'token_exchange_failed', 'Failed to complete Discord authentication.');
    }
    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      return loginError(redirect, 'token_exchange_failed', 'Discord did not return an access token.');
    }

    const profileRes = await fetch('https://discord.com/api/users/@me', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    if (!profileRes.ok) {
      return loginError(redirect, 'profile_fetch_failed', 'Failed to retrieve your Discord profile.');
    }
    const discordUser = (await profileRes.json()) as DiscordUserResponse;
    const email = discordUser.email?.trim().toLowerCase();
    if (!email || !discordUser.verified) {
      return loginError(
        redirect,
        'invite_email_unverified',
        'Your Discord account must have a verified email address.',
      );
    }

    // 1. Check linked OAuth account first
    const linked = await db
      .selectFrom('oauth_accounts')
      .select('user_id')
      .where('provider', '=', 'discord')
      .where('provider_account_id', '=', discordUser.id)
      .executeTakeFirst();

    let user = linked
      ? await db.selectFrom('users').selectAll().where('id', '=', linked.user_id).executeTakeFirst()
      : undefined;

    // 2. Match existing EmDash user by verified email
    if (!user) {
      user = await db
        .selectFrom('users')
        .selectAll()
        .where((eb) => eb(eb.fn('lower', ['email']), '=', email))
        .executeTakeFirst();
    }

    const now = new Date().toISOString();

    // 3. First-time setup or allowed_domains self-signup check
    if (!user) {
      const options = new OptionsRepository(db);
      const setupComplete = await options.get('emdash:setup_complete');
      let autoRole: number | null = null;

      if (setupComplete !== true && setupComplete !== 'true') {
        autoRole = 50;
      } else {
        const domain = email.split('@')[1];
        if (domain) {
          const allowed = await db
            .selectFrom('allowed_domains')
            .selectAll()
            .where('domain', '=', domain)
            .where('enabled', '=', 1)
            .executeTakeFirst();
          if (allowed) autoRole = allowed.default_role;
        }
      }

      if (autoRole === null) {
        return loginError(
          redirect,
          'signup_not_allowed',
          'Self-signup is not allowed for your email. Ask an admin to invite your email first.',
        );
      }

      const newUserId = ulid();
      const displayName = discordUser.global_name || discordUser.username || email.split('@')[0];
      await db
        .insertInto('users')
        .values({
          id: newUserId,
          email,
          name: displayName,
          role: autoRole,
          email_verified: 1,
          created_at: now,
          updated_at: now,
        })
        .execute();
      user = await db.selectFrom('users').selectAll().where('id', '=', newUserId).executeTakeFirst();
    }

    if (!user) {
      return loginError(redirect, 'user_not_found', 'Failed to resolve user account.');
    }
    if (user.disabled) {
      return loginError(redirect, 'account_disabled', 'Your account has been disabled.');
    }

    // Ensure oauth_accounts link exists
    if (!linked) {
      await db
        .insertInto('oauth_accounts')
        .values({
          provider: 'discord',
          provider_account_id: discordUser.id,
          user_id: user.id,
        })
        .onConflict((oc) => oc.doNothing())
        .execute();
    }

    await db
      .updateTable('users')
      .set({ last_login_at: now, email_verified: 1 })
      .where('id', '=', user.id)
      .execute();

    session.set('user', { id: user.id });
    return redirect('/_emdash/admin');
  } catch (err) {
    console.error('[discord-oauth] Callback error:', err);
    return loginError(redirect, 'oauth_error', 'Discord authentication failed. Please try again.');
  }
};
