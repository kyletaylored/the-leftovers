/**
 * Discord OAuth Auth Provider for EmDash Admin Studio.
 *
 * Reads `EMDASH_OAUTH_DISCORD_CLIENT_ID` / `DISCORD_CLIENT_ID` and
 * `EMDASH_OAUTH_DISCORD_CLIENT_SECRET` / `DISCORD_CLIENT_SECRET` at runtime.
 *
 * Required Discord Developer Portal Redirect URI:
 *   - Local:      `http://localhost:4321/_emdash/api/auth/discord/callback`
 *   - Production: `https://theleftoverspb.com/_emdash/api/auth/discord/callback`
 */
import type { AuthProviderDescriptor } from 'emdash';

export function discord(): AuthProviderDescriptor {
  return {
    id: 'discord',
    label: 'Discord',
    adminEntry: '@/auth/discord-admin',
    publicRoutes: [
      '/_emdash/api/auth/discord/login',
      '/_emdash/api/auth/discord/callback',
    ],
    routes: [
      {
        pattern: '/_emdash/api/auth/discord/login',
        entrypoint: './src/auth/discord-login.ts',
      },
      {
        pattern: '/_emdash/api/auth/discord/callback',
        entrypoint: './src/auth/discord-callback.ts',
      },
    ],
  };
}
