# MCP setup plugin for EmDash

EmDash serves an MCP server at `/_emdash/api/mcp`, signed in with OAuth. This
plugin adds a **Connect your AI** page to the admin sidebar, so editors can
connect their AI app without asking a developer:

1. **Choose the app you use:** ChatGPT, Claude, Copilot, Gemini, Coding tools
   or Another app.
2. **Connect it.** Each chat app says which plans or accounts it needs, then gives
   short steps with one link to paste. "Coding tools" has a prompt that makes
   the tool add the server itself, plus commands and config files for Claude
   Code, Codex, Grok Build and VS Code.
3. **Paste the first prompt**, which carries the site's rules and says which
   site it's connected to.

It's written for editors, not developers, so commands and JSON only appear
under "Coding tools".

The server URL comes from the page's own origin, so it's right on production,
staging and local dev.

It's a native plugin with no hooks or storage. It adds one read-only route,
`GET /_emdash/api/plugins/mcp-setup/config`, which the page uses to read its
options. Any signed-in user with `content:read` can open it.

## Install

The plugin lives in this folder for now. It needs `emdash`, React,
`@cloudflare/kumo` and `@phosphor-icons/react` (the admin's own UI packages).
Use the same `@cloudflare/kumo` version as `@emdash-cms/admin`. Copy it to `src/plugins/mcp-setup/` in a site that
has the `@/*` → `src/*` path alias, or change the two constants described
below.

```js
// astro.config.mjs
import emdash from 'emdash/astro';
import { mcpSetup } from './src/plugins/mcp-setup/index.ts';

export default defineConfig({
  integrations: [
    emdash({
      // ...
      plugins: [mcpSetup()],
    }),
  ],
});
```

With no options it uses the site title and URL from EmDash's settings.

The descriptor's `entrypoint` and `adminEntry` are the `@/plugins/mcp-setup`
path alias. When the plugin moves to a package, change the two constants at
the top of `index.ts` to the package name (`my-package` and
`my-package/admin`).

## Options

| Option | Default | What it does |
| --- | --- | --- |
| `serverName` | the site title as a slug, else `emdash` | The server's name in commands and config files. |
| `stagingServerName` | `${serverName}-staging` | The name used on hosts that aren't in `productionHosts`, so an editor can connect both sites. |
| `displayName` | the site title, else `EmDash` | The name people see for the connection in their app. Also used in the prompts. |
| `stagingDisplayName` | `${displayName} (staging)` | The `displayName` used on hosts that aren't in `productionHosts`, so people can tell the two connections apart. |
| `productionHosts` | the host of this instance's site URL, plus its `www.` twin | Hostnames of the live site. Anywhere else, the page says it isn't the live site. `[]` turns the note off. |
| `starterPrompt` | a short generic prompt (drafts only, ask before deleting, don't make things up) | The first-chat prompt, also added to the "Coding tools" prompt. `false` leaves it out. |

The default site URL is this instance's own: the `siteUrl` config or the
`EMDASH_SITE_URL`/`SITE_URL` variable, then the URL in Settings, then the one
recorded at setup. So a staging copy with its own URL looks like production,
and with no URL known the note is off. Set `productionHosts` if you run a
staging copy.

## Example

```js
mcpSetup({
  serverName: 'acme',
  displayName: 'Acme News',
  productionHosts: ['acme.example', 'www.acme.example'],
  starterPrompt: `You're helping edit Acme News.

Rules:
- Save changes as drafts.
- Every image needs alt text.`,
});
```

## Adding or updating an app

Apps are data in `apps.ts`: a label, who it works for, the steps and a docs
link. Developer tools go in `TOOLS`. Add an app's mark to `icons.tsx`. Vendors change their screens often,
so check the app's own docs first.

The admin's stylesheet is prebuilt. A utility class the admin doesn't already
use has no effect on this page.

## Credits

App marks come from [Lobe Icons](https://github.com/lobehub/lobe-icons)
(MIT, notice in `ICONS-LICENSE.txt`). They belong to
their owners and only identify the apps.

## Why the page is declared twice

The admin sidebar lists pages from the definition's `admin.pages`, and routing
reads the `pages` export of `admin.tsx`. Without `admin.pages` the page works
by URL but has no menu link. EmDash 1.8 ignores a native plugin descriptor's
`adminPages`; the plugin sets it so the two agree.
