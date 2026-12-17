# One-time setup & deployment: Cloudflare Workers + EmDash CMS

This is the setup a developer does once. Day-to-day publishing needs none of
it — editors sign in at `/_emdash/admin` with a passkey and publish directly
(see [EDITING.md](EDITING.md)).

---

## 1. Architecture overview

| Layer | Local development (`npm run dev`) | Production (`npm run deploy:cloudflare`) |
|---|---|---|
| Astro adapter | `@astrojs/node` (standalone) | `@astrojs/cloudflare` (Workers + Static Assets) |
| CMS database | Local SQLite (`./data.db`) | Cloudflare D1 (`DB` → `the-leftovers-cms`) |
| Media storage | Local disk (`./uploads`) | Cloudflare R2 (`MEDIA` → `the-leftovers-media`) |
| Object & session cache | In-memory (`memoryCache()`) | Cloudflare KV (`CACHE`, `SESSION`) |
| Admin authentication | Google Sign-In, Email Magic Link (console/Resend), Passkey | Google Sign-In + Email Magic Link (`EMAIL`), Passkey, or Cloudflare Access |
| Security headers & CSP | `src/middleware.ts` | `src/middleware.ts` (SSR) + `public/_headers` (static assets) |
| Alt-text enforcement | `src/plugins/require-media-alt.ts` | `src/plugins/require-media-alt.ts` |

`astro.config.mjs` switches automatically when `DEPLOY_TARGET=cloudflare` (or
when building inside Cloudflare Workers CI).

---

## 2. Local setup

```bash
npm install
npx emdash secrets generate --write .env   # creates EMDASH_ENCRYPTION_KEY (see .env.example)
npx emdash init                            # runs EmDash SQLite migrations on ./data.db
npm run seed                               # seeds all 11 collections, 15 blocks, sections, widgets & 75 images
npm run dev                                # http://localhost:4321 and http://localhost:4321/_emdash/admin
npm run sync:studio                        # syncs custom Byline fields, native SEO, taxonomy counts & Page Copy sections field
```

Open `http://localhost:4321/_emdash/admin` to sign in with Google, request an
email magic link (printed in the dev terminal unless `RESEND_API_KEY` is set),
or use `http://localhost:4321/_emdash/api/auth/dev-bypass?redirect=/_emdash/admin`
in local development.

---

## 3. First-time Cloudflare Workers deployment

[`wrangler.jsonc`](../wrangler.jsonc) declares the Worker (`the-leftovers`), D1
database (`DB`), R2 bucket (`MEDIA`), and KV namespaces (`CACHE`, `SESSION`).
Wrangler v4 automatically provisions missing D1, R2, and KV resources on your
first deploy:

1. **Authenticate Wrangler** with your Cloudflare account:
   ```bash
   npx wrangler login
   ```
2. **Set the encryption secret** on the Worker (used by EmDash to encrypt
   tokens/secrets at rest):
   ```bash
   npx emdash secrets generate
   npx wrangler secret put EMDASH_ENCRYPTION_KEY
   ```
3. **Build and deploy** the Worker + static assets:
   ```bash
   npm run deploy:cloudflare
   ```
   Wrangler provisions `the-leftovers-cms` (D1), `the-leftovers-media` (R2), and
   the `CACHE` / `SESSION` KV namespaces, and writes their generated IDs into
   `wrangler.jsonc`. Commit the updated `wrangler.jsonc` binding IDs.
4. **Complete first-user admin setup & seed content:**
   - Visit `https://<your-worker-subdomain>.workers.dev/_emdash/admin` (or
     `https://theleftoverspb.com/_emdash/admin` once custom domain DNS is
     attached) to register your admin passkey.
   - Because `"emdash": { "seed": "seed/seed.json" }` is declared in
     `package.json`, EmDash's Setup Wizard can apply the schema, menus, and
     content directly, or you can push the full seed + 75 local media files
     from your machine using an admin API token / CLI seed.

---

## 4. Custom domain (`theleftoverspb.com`)

1. Move `theleftoverspb.com` DNS to Cloudflare (if not already there).
2. In **Cloudflare Dashboard → Workers & Pages → `the-leftovers` → Settings →
   Domains & Routes**, add **Custom Domains** for `theleftoverspb.com` and
   redirect `www.theleftoverspb.com` → `https://theleftoverspb.com`.
3. Disable the legacy GitHub Pages source (**GitHub repo → Settings → Pages →
   Source: None**) so GitHub Pages and Cloudflare aren't both claiming the
   domain.

If the public domain ever changes, update `SITE` in `astro.config.mjs`.

---

## 4a. Automatic deploys (Workers Builds)

Pushes to `main` deploy through Cloudflare's **Workers Builds**, not GitHub
Actions, so no Cloudflare API token is stored in this public repo. Pull
requests are checked by `.github/workflows/ci.yml`, which builds the Worker
without any credentials.

**`main` is protected** by a GitHub ruleset: changes go through a pull request,
and the CI `Build` check must pass before it can merge. That matters because
Workers Builds doesn't wait for GitHub CI. Repo admins can still override the
check when merging a PR, but nobody can push to `main` directly.

**The Builds settings live in [`cloudflare-builds.json`](../cloudflare-builds.json)**:
production branch, build and deploy commands, `NODE_VERSION`, watch paths,
build caching, and Previews (off). Change them there, not in the dashboard,
then sync with [`scripts/cf-builds.mjs`](../scripts/cf-builds.mjs):

```bash
export CLOUDFLARE_API_TOKEN=...   # user-owned token, see below
node scripts/cf-builds.mjs plan   # what differs between the file and Cloudflare
node scripts/cf-builds.mjs apply  # make Cloudflare match the file
```

The token must be **user-owned** (My Profile → API Tokens, not an account
token) with Workers Builds Configuration: Edit and Workers Scripts: Read. A
read-only one is enough for `plan`. Keep it on your machine, never in GitHub.

What the settings do:

- **Watch paths** skip the build when a push only touches `docs/`, `README.md`,
  `AGENTS.md`, `.github/`, `.claude/`, `.storybook/` or `*.stories.tsx`, since
  none of those reach the Worker. A push of 20+ commits always builds.
- **Previews are off.** A Preview would use the same D1, R2 and KV as the live
  site, and EmDash updates its database schema on the first request after a
  deploy, so a branch Preview could change live content. Turning them on needs
  a staging D1, R2 and KV first.

**First-time connection:** the Cloudflare GitHub app has to be installed once,
which only the account owner can do. In **Workers & Pages → `the-leftovers` →
Settings → Build → Connect**, pick the GitHub repository and `main`, accept the
defaults, then run `plan` and `apply` above to set everything else.

A failed build leaves the live site on the last good version. Build logs are
under the Worker's **Deployments** tab, or `node scripts/cf-builds.mjs builds
the-leftovers`. `npm run deploy:cloudflare` still deploys by hand from your
machine.

**Upgrading `emdash`:** EmDash migrates the D1 schema on the first request after
a deploy, and rolling back the Worker doesn't undo that. Upgrade it in a PR of
its own, and use D1 Time Travel (`npx wrangler d1 time-travel`) if you need the
database back.
---

## 5. Passwordless Email & Google Sign-In for editors

`astro.config.mjs` is pre-wired for **both** Google Sign-In and passwordless
Email Magic Links (no GitHub account, no passwords, and no Windows Hello /
device-bound passkey requirement):

### Option A — Native EmDash Google OAuth + Cloudflare Email Magic Links (enabled by default, \$0)

1. **Google Sign-In (`google()`):**
   - In [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials),
     create an **OAuth 2.0 Client ID** (Web application) with Authorized
     redirect URIs:
     - `http://localhost:4321/_emdash/api/auth/oauth/google/callback`
     - `https://theleftoverspb.com/_emdash/api/auth/oauth/google/callback`
   - Store the credentials locally in `.env` (see `.env.example`) and on
     Cloudflare Workers:
     ```bash
     npx wrangler secret put GOOGLE_CLIENT_ID
     npx wrangler secret put GOOGLE_CLIENT_SECRET
     npx wrangler secret put DISCORD_CLIENT_ID
     npx wrangler secret put DISCORD_CLIENT_SECRET
     ```
   - Discord Sign-In (`src/auth/discord.ts`) uses callback URI
     `https://theleftoverspb.com/_emdash/api/auth/discord/callback` (and
     `http://localhost:4321/_emdash/api/auth/discord/callback` locally).
2. **Email Magic Links & Invites (`cloudflareEmail()`):**
   - `wrangler.jsonc` declares `"send_email": [{ "name": "EMAIL" }]` and
     `astro.config.mjs` registers `cloudflareEmail({ from: "noreply@theleftoverspb.com" })`.
   - Once Email Sending is enabled on `theleftoverspb.com` in the Cloudflare
     dashboard, editors can enter their email on `/_emdash/admin/login` to
     receive a one-click sign-in link, and invites sent from **Admin → Users**
     arrive directly in their inbox.
   - In local dev (`npm run dev`), `src/plugins/local-dev-email.ts` prints
     magic-link and invite URLs straight to the terminal (or sends real email
     if `RESEND_API_KEY` is set in `.env`).

### Option B — Cloudflare Zero Trust Access (optional edge gate, \$0 up to 50 users)

If you prefer zero Google OAuth secret management, create a Self-Hosted Access
Application in Cloudflare Zero Trust for `theleftoverspb.com/_emdash/admin*`
with **One-time PIN (Email)** + **Google**, and set `CF_ACCESS_TEAM_DOMAIN` and
`CF_ACCESS_AUDIENCE`. `astro.config.mjs` automatically switches to
`access({ teamDomain, audienceEnvVar: "CF_ACCESS_AUDIENCE" })` when
`CF_ACCESS_TEAM_DOMAIN` is present.

---

## 6. Third-party integrations (unchanged)

Forms, analytics, and merch remain decoupled from the CMS database:

- **Google Forms** receives `/preorder/[slug]` orders (and `/join` when
  `join.appUrl` is cleared).
- **Player Platform** (`app.theleftoverspb.com`) handles player accounts, squad
  placement, and encrypted APPA Private ID Tags.
- **Google Tag Manager & Datadog RUM** remain strictly opt-in behind
  `CookieConsent` (`src/components/CookieConsent.tsx`).
