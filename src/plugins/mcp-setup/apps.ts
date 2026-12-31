/**
 * How each AI app connects to a remote MCP server that signs in with OAuth.
 *
 * Data only, so a vendor changing its screens is a one-entry edit here. The
 * chat apps most people use come first, alphabetically; developer tools share
 * one tile. Every entry says who it works for (`needs`), because vendors limit
 * custom servers by plan. Checked against each app's own docs (`docs`) in
 * December 2026.
 */
export type AppId = 'chatgpt' | 'claude' | 'copilot' | 'gemini' | 'coding' | 'other';
export type ToolId = 'claude-code' | 'codex' | 'grok-build' | 'vscode' | 'json';

export interface Server {
  /** Name used in config files and commands. */
  name: string;
  /** Name people see in the app. */
  displayName: string;
  url: string;
}

export interface Snippet {
  /** What it is, for the header and the copy button: a file path, or "Terminal". */
  title: string;
  text: string;
}

export interface Step {
  title: string;
  text?: string;
  link?: { label: string; href: string };
  snippets?: Snippet[];
}

export interface App {
  id: AppId;
  label: string;
  /** Who it's for, in a few words, under the label. */
  note: string;
  /** Plan, account or region limits, shown before the steps. */
  needs?: string;
  /** Runs on the vendor's servers, so it can't reach a site on localhost. */
  hosted?: boolean;
  docs?: string;
  steps?: (server: Server) => Step[];
}

export interface Tool {
  id: ToolId;
  label: string;
  docs?: string;
  /** Link that opens the tool with the server filled in. */
  install?: (server: Server) => string;
  steps: (server: Server) => Step[];
}

const json = (value: unknown) => JSON.stringify(value, null, 2);

// EmDash's approval screen ticks every permission the app asks for, so name the biggest one by its label there.
const APPROVE = "Untick any permissions you don't need, like Full administrative access, then approve.";
const SIGN_IN = `Sign in to this site. ${APPROVE}`;
const KEEP = 'Keep anything already in the file.';
const link = ({ url }: Server): Snippet => ({ title: 'Link to paste', text: url });

export const APPS: App[] = [
  {
    id: 'chatgpt',
    label: 'ChatGPT',
    note: 'Personal and work',
    // OpenAI's help article lists only Business, Enterprise and Edu, but free
    // accounts have the same form (seen December 2026).
    needs: 'Set it up on the web. In a work account, an admin may need to add it.',
    hosted: true,
    docs: 'https://developers.openai.com/apps-sdk/deploy/connect-chatgpt',
    steps: (server) => [
      {
        title: 'Open Plugins',
        text: 'Select the plus button, then Add custom MCP server.',
        link: { label: 'Open ChatGPT', href: 'https://chatgpt.com/plugins' },
      },
      {
        title: `Name it ${server.displayName} and paste this link`,
        text: 'It goes under Connection. Leave Authentication on OAuth.',
        snippets: [link(server)],
      },
      { title: 'Tick the box and select Create as a plugin', text: SIGN_IN },
      { title: 'Use it in a chat', text: 'Type @ and choose this site.' },
    ],
  },
  {
    id: 'claude',
    label: 'Claude',
    note: 'Personal and work',
    needs: 'Works on every plan. On Team and Enterprise, an owner adds it first.',
    hosted: true,
    docs: 'https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp',
    steps: (server) => [
      {
        title: 'Open Connectors',
        text: 'Select Add, then Add custom connector.',
        link: { label: 'Open Claude', href: 'https://claude.ai/customize/connectors' },
      },
      {
        title: `Paste this link and name it ${server.displayName}`,
        text: 'If it asks how to sign in, choose OAuth, then Automatic registration.',
        snippets: [link(server)],
      },
      { title: 'Select Connect', text: SIGN_IN },
      { title: 'Turn it on in a chat', text: 'Select the plus button, then Connectors.' },
    ],
  },
  {
    id: 'copilot',
    label: 'Copilot',
    note: 'Work accounts',
    needs: "Needs a work or school account with Copilot Studio. Personal Copilot can't connect to your own site yet.",
    hosted: true,
    docs: 'https://learn.microsoft.com/en-us/microsoft-copilot-studio/mcp-add-existing-server-to-agent',
    steps: (server) => [
      {
        title: 'Open an agent in Copilot Studio',
        text: 'Create one if you need to.',
        link: { label: 'Open Copilot Studio', href: 'https://copilotstudio.microsoft.com' },
      },
      { title: 'Add a tool', text: 'On the Tools page, select Add a tool, New tool, then Model Context Protocol.' },
      {
        title: `Name it ${server.displayName} and paste this link`,
        text: 'For sign-in, choose OAuth 2.0, then Dynamic discovery.',
        snippets: [link(server)],
      },
      { title: 'Create the connection and add it to your agent', text: SIGN_IN },
    ],
  },
  {
    id: 'gemini',
    label: 'Gemini',
    note: 'Personal accounts',
    needs: 'Needs a personal Google Account. US only, in English, 18 and over.',
    hosted: true,
    docs: 'https://support.google.com/gemini/answer/17209137',
    steps: (server) => [
      {
        title: 'Open Connected Apps',
        text: 'On a computer, select Settings, then Connected Apps, then Add a custom app.',
        link: { label: 'Open Gemini', href: 'https://gemini.google.com' },
      },
      { title: 'Paste this link and select Next', snippets: [link(server)] },
      { title: 'Connect', text: SIGN_IN },
      { title: 'Use it in a chat', text: 'Type @ and choose this site.' },
    ],
  },
  { id: 'coding', label: 'Coding tools', note: 'For developers' },
  {
    id: 'other',
    label: 'Another app',
    note: 'Not listed here',
    steps: (server) => [
      { title: "Open your app's settings", text: 'Look for Connectors, Apps or MCP servers.' },
      { title: 'Add a custom one and paste this link', snippets: [link(server)] },
      { title: 'Connect', text: SIGN_IN },
    ],
  },
];

export const TOOLS: Tool[] = [
  {
    id: 'claude-code',
    label: 'Claude Code',
    docs: 'https://code.claude.com/docs/en/mcp',
    steps: ({ name, url }) => [
      { title: 'Add the server', snippets: [{ title: 'Terminal', text: `claude mcp add --transport http ${name} ${url}` }] },
      { title: 'Sign in', text: `In Claude Code, run this and choose ${name}. ${APPROVE}`, snippets: [{ title: 'Claude Code', text: '/mcp' }] },
    ],
  },
  {
    id: 'codex',
    label: 'Codex',
    docs: 'https://learn.chatgpt.com/docs/extend/mcp',
    steps: ({ name, url }) => [
      { title: 'Add the server', snippets: [{ title: 'Terminal', text: `codex mcp add ${name} --url ${url}` }] },
      { title: 'Sign in', text: APPROVE, snippets: [{ title: 'Terminal', text: `codex mcp login ${name}` }] },
    ],
  },
  {
    id: 'grok-build',
    label: 'Grok Build (formerly Cursor)',
    docs: 'https://docs.grok.com/build/agents-window/mcp',
    // The app kept Cursor's link scheme and config folder after the rename.
    install: ({ name, url }) =>
      `cursor://anysphere.cursor-deeplink/mcp/install?name=${encodeURIComponent(name)}&config=${encodeURIComponent(btoa(JSON.stringify({ url })))}`,
    steps: ({ name, url }) => [
      {
        title: 'Add the server',
        text: KEEP,
        snippets: [{ title: '~/.cursor/mcp.json', text: json({ mcpServers: { [name]: { url } } }) }],
      },
      { title: 'Turn it on', text: `Open Customize and turn on ${name}. ${SIGN_IN}` },
    ],
  },
  {
    id: 'vscode',
    label: 'VS Code (GitHub Copilot)',
    docs: 'https://code.visualstudio.com/docs/copilot/customization/mcp-servers',
    install: ({ name, url }) =>
      `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name, type: 'http', url }))}`,
    steps: ({ name, url }) => [
      {
        title: 'Add the server',
        text: KEEP,
        snippets: [
          {
            title: '~/.copilot/mcp-config.json',
            text: json({ mcpServers: { [name]: { type: 'http', url, tools: ['*'] } } }),
          },
        ],
      },
      { title: 'Sign in', text: `VS Code opens this site. ${APPROVE}` },
    ],
  },
  {
    id: 'json',
    label: 'Another tool',
    steps: ({ name, url }) => [
      {
        title: "Add this to your tool's MCP settings",
        snippets: [{ title: 'JSON', text: json({ mcpServers: { [name]: { type: 'http', url } } }) }],
      },
      { title: 'Sign in', text: `Your tool opens this site. ${APPROVE}` },
    ],
  },
];

/** One prompt that gives a coding agent the server details, then the site's rules. */
export function connectPrompt({ name, displayName, url }: Server, starterPrompt: string | null): string {
  return `Connect to this MCP server.

- Site: ${displayName}
- Name: ${name}
- URL: ${url}
- Transport: Streamable HTTP
- Sign-in: OAuth in the browser, no API key

Add it to your MCP settings and help me sign in. Remind me to untick any permissions I don't need. If you can't change your own settings, tell me how to add it in this app.

${starterPrompt ? `Once you're connected:\n\n${starterPrompt}` : 'Then list the collections you can see. Make no changes.'}`;
}
