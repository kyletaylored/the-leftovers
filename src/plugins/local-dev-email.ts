/**
 * Local development email provider for EmDash (`npm run dev`).
 *
 * Enables EmDash's built-in passwordless **Email Magic Link** sign-in and user
 * invite emails during local development on `@astrojs/node`:
 *   - If `RESEND_API_KEY` is set in `.env`, sends real email via Resend's API.
 *   - Otherwise, prints the message and any sign-in / invite link directly to
 *     the dev server terminal so contributors can test email auth with zero
 *     external credentials.
 *
 * Production on Cloudflare Workers uses `cloudflareEmail()` from
 * `@emdash-cms/cloudflare/plugins/cloudflare-email` instead.
 */
import { definePlugin, type PluginDescriptor } from 'emdash';

const URL_PATTERN = /https?:\/\/[^\s"'<>]+/g;

export const localDevEmailPlugin = definePlugin({
  id: 'leftovers-local-dev-email',
  displayName: 'Local Dev Email Transport',
  description: 'Delivers magic-link and invite emails in local development via Resend or console output.',
  version: '1.0.0',
  capabilities: ['hooks.email-transport:register'],
  hooks: {
    'email:deliver': {
      exclusive: true,
      handler: async (event, ctx) => {
        const { message } = event;
        const resendKey = process.env.RESEND_API_KEY?.trim();
        const fromAddress =
          process.env.EMDASH_EMAIL_FROM?.trim() || 'The Leftovers <onboarding@resend.dev>';

        if (resendKey) {
          const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${resendKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: fromAddress,
              to: Array.isArray(message.to) ? message.to : [message.to],
              subject: message.subject,
              text: message.text,
              ...(message.html ? { html: message.html } : {}),
              ...(message.replyTo ? { reply_to: message.replyTo } : {}),
            }),
          });
          if (!res.ok) {
            const errText = await res.text().catch(() => '');
            throw new Error(`[local-dev-email] Resend HTTP ${res.status}: ${errText}`);
          }
          ctx.log.info('email delivered via Resend', { to: message.to, subject: message.subject });
          return;
        }

        const links = (message.text || message.html || '').match(URL_PATTERN) ?? [];
        console.log('\n┌──────────────────────────────────────────────────────────────');
        console.log(`│ [EmDash Local Email] To: ${Array.isArray(message.to) ? message.to.join(', ') : message.to}`);
        console.log(`│ Subject: ${message.subject}`);
        if (links.length > 0) {
          for (const link of links) {
            console.log(`│ Action URL: ${link}`);
          }
        } else if (message.text) {
          console.log(`│ Body: ${message.text.replace(/\s+/g, ' ').slice(0, 220)}`);
        }
        console.log('└──────────────────────────────────────────────────────────────\n');
      },
    },
  },
});

export function createPlugin() {
  return localDevEmailPlugin;
}

export function localDevEmail(): PluginDescriptor {
  return {
    id: 'leftovers-local-dev-email',
    displayName: 'Local Dev Email Transport',
    description: 'Delivers magic-link and invite emails in local development via Resend or console output.',
    version: '1.0.0',
    entrypoint: '@/plugins/local-dev-email',
    capabilities: ['hooks.email-transport:register'],
    hooks: ['email:deliver'],
  };
}

export default localDevEmailPlugin;
