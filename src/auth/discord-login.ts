/**
 * GET /_emdash/api/auth/discord/login
 *
 * Initiates Discord OAuth2 authorization flow with single-use state stored in
 * EmDash's `auth_challenges` table (works across both local SQLite and D1).
 */
import type { APIRoute } from 'astro';
import type { Database } from 'emdash';
import type { Kysely } from 'kysely';

export const prerender = false;

const INVITE_TOKEN_REGEX = /^[A-Za-z0-9_-]{1,256}$/;

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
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

export const GET: APIRoute = async ({ request, locals, redirect }) => {
  const db = locals.emdash?.db as Kysely<Database> | undefined;
  if (!db) {
    return redirect(
      `/_emdash/admin/login?error=server_error&message=${encodeURIComponent('Database not configured')}`,
    );
  }

  const { clientId, clientSecret } = resolveDiscordCredentials();
  if (!clientId || !clientSecret) {
    return redirect(
      `/_emdash/admin/login?error=provider_not_configured&message=${encodeURIComponent('Discord OAuth is not configured')}`,
    );
  }

  const reqUrl = new URL(request.url);
  const inviteRaw = reqUrl.searchParams.get('invite') ?? undefined;
  const invite = inviteRaw && INVITE_TOKEN_REGEX.test(inviteRaw) ? inviteRaw : undefined;

  const stateBytes = new Uint8Array(32);
  crypto.getRandomValues(stateBytes);
  const state = base64Url(stateBytes);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

  await db
    .insertInto('auth_challenges')
    .values({
      challenge: state,
      type: 'oauth_discord',
      user_id: null,
      data: JSON.stringify({ invite }),
      expires_at: expiresAt,
    })
    .execute();

  const configuredOrigin = locals.emdash?.config?.siteUrl?.replace(/\/$/, '');
  const origin = configuredOrigin || reqUrl.origin;
  const redirectUri = `${origin}/_emdash/api/auth/discord/callback`;

  const authUrl = new URL('https://discord.com/oauth2/authorize');
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('scope', 'identify email');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('prompt', 'none');

  return redirect(authUrl.toString());
};
