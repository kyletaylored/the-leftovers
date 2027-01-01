/**
 * MCP setup: a native EmDash plugin that adds a "Connect your AI" admin
 * page (see `./admin.tsx`) for EmDash's built-in MCP server.
 *
 * EmDash already serves an MCP server at `/_emdash/api/mcp`, signed in with
 * OAuth, so editors only need the address and a few steps for their app. The
 * page shows those with copy buttons. Install and options: `./README.md`.
 *
 * Self-contained on purpose (imports only `emdash`, React and
 * the admin's own UI packages), so it can move to its
 * own package. Options travel the native-plugin way: EmDash serializes the
 * descriptor's `options` into `createPlugin(options)`. The admin page can't
 * see them directly, so the plugin serves them, merged with defaults from the
 * site's settings, on one read-only route (`GET .../config`). It adds no
 * hooks or storage.
 */
import { definePlugin, type PluginDescriptor, type RouteContext } from 'emdash';

export interface McpSetupOptions {
  /**
   * Name used for the server in commands and config files. Default: the site title as a slug, else `emdash`.
   */
  serverName?: string;
  /** Server name used away from `productionHosts`. Default: `${serverName}-staging`. */
  stagingServerName?: string;
  /** Name people see for the connection in their app. Default: the site title, else `EmDash`. */
  displayName?: string;
  /** `displayName` away from `productionHosts`. Default: `${displayName} (staging)`. */
  stagingDisplayName?: string;
  /**
   * Hostnames of the live site. On any other host the page says it isn't
   * the live site, and uses `stagingServerName`. Default: the host of this instance's
   * own site URL, plus its `www.` twin. `[]` turns the note off.
   */
  productionHosts?: string[];
  /** First-chat prompt with the site's rules. Default: a short generic one. `false` leaves it out. */
  starterPrompt?: string | false;
}

/** What the admin page reads from the `config` route. */
export interface McpSetupConfig {
  serverName: string;
  stagingServerName: string;
  displayName: string;
  stagingDisplayName: string;
  productionHosts: string[];
  starterPrompt: string | null;
}

/**
 * Where EmDash imports the plugin from. Change these two (and nothing else)
 * when the plugin moves to its own package.
 */
const ENTRYPOINT = '@/plugins/mcp-setup';
const ADMIN_ENTRY = '@/plugins/mcp-setup/admin';

const ID = 'mcp-setup';
const VERSION = '0.5.0';
const NAME = 'MCP setup';
const DESCRIPTION = 'How to connect AI apps to this site.';

/**
 * The admin sidebar lists pages from the definition's `admin.pages`, and
 * routing reads the `pages` export of `admin.tsx`. Leave them out of the
 * definition and the page works by URL but has no menu link. EmDash 1.8 ignores
 * a native descriptor's `adminPages`; it's set so the two agree.
 */
const PAGES = [{ path: '/setup', label: 'Connect your AI', icon: 'plug' }];

function slug(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

export function defaultStarterPrompt(siteName: string): string {
  return `You're helping edit ${siteName} through its EmDash connector.

Rules:
- Save changes as drafts. Don't publish unless I say so.
- Ask me before deleting anything.
- Don't make up facts, names or photos. Ask me instead.

Start by telling me what you can see on the site and what you can help me with.`;
}

/** Fill every option the site didn't set from EmDash's site settings. */
export function resolveConfig(options: McpSetupOptions, site: { name?: string; url?: string }): McpSetupConfig {
  const siteName = site.name?.trim() || '';
  const displayName = options.displayName?.trim() || siteName || 'EmDash';
  const serverName = options.serverName?.trim() || slug(siteName) || 'emdash';
  let productionHosts = options.productionHosts;
  if (!productionHosts) {
    const host = site.url ? hostOf(site.url) : null;
    productionHosts = host ? [host.replace(/^www\./, ''), `www.${host.replace(/^www\./, '')}`] : [];
  }
  return {
    serverName,
    stagingServerName: options.stagingServerName?.trim() || `${serverName}-staging`,
    displayName,
    stagingDisplayName: options.stagingDisplayName?.trim() || `${displayName} (staging)`,
    productionHosts: productionHosts.map((h) => h.toLowerCase()),
    starterPrompt: options.starterPrompt === false ? null : options.starterPrompt || defaultStarterPrompt(displayName),
  };
}

export function createPlugin(options: McpSetupOptions = {}) {
  return definePlugin({
    id: ID,
    displayName: NAME,
    description: DESCRIPTION,
    version: VERSION,
    capabilities: [],
    hooks: {},
    routes: {
      // GET /_emdash/api/plugins/mcp-setup/config
      config: {
        // Anyone who can sign in to the admin may connect an assistant; the
        // assistant still only gets what their role allows.
        permission: 'content:read',
        handler: async (ctx: RouteContext) => resolveConfig(options, ctx.site),
      },
    },
    admin: { entry: ADMIN_ENTRY, pages: PAGES },
  });
}

export function mcpSetup(options: McpSetupOptions = {}): PluginDescriptor<McpSetupOptions> {
  return {
    id: ID,
    displayName: NAME,
    description: DESCRIPTION,
    version: VERSION,
    entrypoint: ENTRYPOINT,
    options,
    adminEntry: ADMIN_ENTRY,
    capabilities: [],
    hooks: [],
    adminPages: PAGES,
  };
}
