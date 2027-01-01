// @ts-check
import { defineConfig, fontProviders } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import node from '@astrojs/node';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { access, d1, kvCache, r2 } from '@emdash-cms/cloudflare';
import { cloudflareEmail } from '@emdash-cms/cloudflare/plugins/cloudflare-email';
import emdash, { local, memoryCache } from 'emdash/astro';
import { google } from 'emdash/auth/providers/google';
import { sqlite } from 'emdash/db';
import { discord } from './src/auth/discord.ts';
import { localDevEmail } from './src/plugins/local-dev-email.ts';
import { requireMediaAlt } from './src/plugins/require-media-alt.ts';
import { mcpSetup } from './src/plugins/mcp-setup/index.ts';

/** The "Connect your AI" admin page: our names and the house rules for assistants. */
const mcpSetupOptions = {
  serverName: 'leftovers',
  stagingServerName: 'leftovers-staging',
  displayName: 'The Leftovers',
  productionHosts: ['theleftoverspb.com', 'www.theleftoverspb.com'],
  starterPrompt: `You're helping edit The Leftovers paintball team website through its EmDash connector.

Rules:
- Save changes as drafts. Don't publish unless I say so.
- Don't invent results, sponsors, players or photos. Ask me instead.
- Every image needs alt text.
- Dates are in UTC.

Start by telling me what you can see on the site and what you can help me with.`,
};

/**
 * Local development (`npm run dev`, `npm run build`) runs on `@astrojs/node`
 * backed by `./data.db` (SQLite) and `./uploads` on disk so contributors need
 * zero cloud credentials locally.
 *
 * Setting `DEPLOY_TARGET=cloudflare` (or building inside Cloudflare Workers CI)
 * switches to `@astrojs/cloudflare` with D1 (`DB`), R2 (`MEDIA`), and KV
 * (`CACHE`) bindings from `wrangler.jsonc`.
 */
const isCloudflare =
  process.env.DEPLOY_TARGET === 'cloudflare' ||
  Boolean(process.env.CF_PAGES || process.env.WORKERS_CI);

/**
 * The single source of truth for the site's public origin. Canonical URLs,
 * sitemap.xml, robots.txt and the Open Graph tags all derive from it, so
 * moving hosts is this one line.
 *
 * The custom domain (PRD §13's open question, now settled) serves from the
 * root, which is what keeps GitHub Pages viable without a `base` path — a
 * project page at /the-leftovers/ would require prefixing every internal
 * link and asset URL.
 */
export const SITE = 'https://theleftoverspb.com';

/** Unicode ranges for the Gasoek One files, as @fontsource publishes them. */
const LATIN =
  'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const LATIN_EXT =
  'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';

/** Shared white-label branding for `/_emdash/admin` and `/_emdash/admin/login`. */
const adminBranding = {
  logo: '/img/leftovers-logo.png',
  siteName: 'The Leftovers',
  footerLabel: 'The Leftovers',
  favicon: '/favicon.svg',
  hiddenNavItems: /** @type {import('emdash/astro').EmDashConfig['admin'] extends { hiddenNavItems?: infer H } ? H : never} */ ([
    'comments',
  ]),
};

export default defineConfig({
  site: SITE,
  output: 'server',
  adapter: isCloudflare
    ? cloudflare({
        imageService: { build: 'compile', runtime: 'cloudflare-binding' },
      })
    : node({ mode: 'standalone' }),
  trailingSlash: 'never',
  integrations: [
    react(),
    emdash(
      isCloudflare
        ? {
            database: d1({ binding: 'DB', session: 'auto' }),
            storage: r2({ binding: 'MEDIA' }),
            objectCache: kvCache({ binding: 'CACHE' }),
            admin: adminBranding,
            authProviders: [google(), discord()],
            ...(process.env.CF_ACCESS_TEAM_DOMAIN
              ? {
                  auth: access({
                    teamDomain: process.env.CF_ACCESS_TEAM_DOMAIN,
                    audienceEnvVar: 'CF_ACCESS_AUDIENCE',
                    defaultRole: 40,
                  }),
                }
              : {}),
            plugins: [
              requireMediaAlt(),
              mcpSetup(mcpSetupOptions),
              cloudflareEmail({
                binding: 'EMAIL',
                from: {
                  email: process.env.EMDASH_EMAIL_FROM || 'noreply@theleftoverspb.com',
                  name: 'The Leftovers',
                },
                replyTo: 'leftoverspb.community@gmail.com',
              }),
            ],
          }
        : {
            database: sqlite({ url: 'file:./data.db' }),
            storage: local({
              directory: './uploads',
              baseUrl: '/_emdash/api/media/file',
            }),
            objectCache: memoryCache(),
            admin: adminBranding,
            authProviders: [google(), discord()],
            plugins: [requireMediaAlt(), localDevEmail(), mcpSetup(mcpSetupOptions)],
          },
    ),
  ],
  vite: { plugins: [tailwindcss()] },
  image: {
    // Brand motifs are SVG; only photography goes through the image service.
    responsiveStyles: true,
  },
  fonts: [
    {
      /**
       * Headline face for every h1–h4, numerals and card titles. Gasoek One
       * replaced Anton in Nov 2026 at the team's request (website feedback
       * doc). Open Font Licence: no licence limits.
       *
       * Local files from @fontsource, NOT fontProviders.google(). Gasoek is a
       * Korean face: Google serves it as ~90 numbered unicode-range slices,
       * `subsets: ['latin']` can't filter those, and `<Font preload>` then
       * preloaded every one. That was 500KB ahead of the hero logo and most
       * of a 5s mobile LCP. The site only sets Latin text in this face (the
       * 田 in the terraces is drawn as SVG), so Hangul isn't shipped at all.
       */
      provider: fontProviders.local(),
      name: 'Gasoek One',
      cssVariable: '--font-headline',
      fallbacks: ['Impact', 'Haettenschweiler', 'sans-serif'],
      options: {
        variants: [
          {
            src: ['./node_modules/@fontsource/gasoek-one/files/gasoek-one-latin-400-normal.woff2'],
            weight: 400,
            style: 'normal',
            unicodeRange: [LATIN],
          },
          {
            // Accented names. Only downloaded if a page uses one of these.
            src: ['./node_modules/@fontsource/gasoek-one/files/gasoek-one-latin-ext-400-normal.woff2'],
            weight: 400,
            style: 'normal',
            unicodeRange: [LATIN_EXT],
          },
        ],
      },
    },
    {
      // Body & UI text.
      provider: fontProviders.google(),
      name: 'Inter',
      cssVariable: '--font-body',
      weights: ['400 700'],
      styles: ['normal'],
      subsets: ['latin'],
      fallbacks: ['system-ui', 'sans-serif'],
    },
    {
      /**
       * The display face from the official logo lockup. Licensed for web use
       * (Comic Book Fonts LLC), so the WOFF2 from the vendor's `Web/` folder
       * is what ships — the OTF/TTF in that download are desktop-only.
       *
       * The `Worn` cut, which matches the distressed edges of the logo
       * lettering. It costs ~89KB against ~48KB for `Regular` — accepted
       * knowingly for brand fidelity.
       *
       * Not preloaded (nothing is; see BaseLayout). The nav wordmark is above
       * the fold, so the browser still fetches this face early, but it now
       * lands after the hero logo rather than ahead of it, and the wordmark
       * swaps in when it arrives.
       *
       * NOT subsetted, and deliberately so: the licence forbids derivative
       * works and reverse-engineering, which is exactly what subsetting or
       * re-encoding the file would be. The full weight is the price of using
       * it legally.
       *
       * Licence is per-domain with a monthly pageview allowance — see
       * ATTRIBUTIONS.md before adding a second domain or celebrating traffic.
       */
      provider: fontProviders.local(),
      name: 'CC Monster Mash Worn',
      cssVariable: '--font-brush',
      fallbacks: ['Impact', 'fantasy'],
      options: {
        variants: [
          {
            src: ['./src/assets/fonts/CCMonsterMash-Worn.woff2'],
            weight: 400,
            style: 'normal',
          },
        ],
      },
    },
  ],
});
