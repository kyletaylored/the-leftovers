/**
 * Admin page for the MCP setup plugin: connect an AI app to this site's
 * built-in EmDash MCP server.
 *
 * Written for editors who aren't technical: pick the app you already use,
 * follow its steps, paste the first prompt. Nothing is picked at first, so no
 * app is favoured. Commands and config files stay behind "Coding tools", which
 * leads with one prompt that has the tool add the server itself. The apps and
 * their steps are data in `./apps.ts`.
 *
 * The server URL comes from `location.origin`, so it's right on the live
 * site, staging and local dev. Names, production hosts and the starter prompt
 * come from the plugin's options through its `config` route (`./index.ts`).
 * Sign-in is EmDash's own OAuth flow, so an app gets the editor's role at most.
 *
 * Only use utility classes the EmDash admin already ships: its stylesheet is
 * prebuilt, so a class it doesn't use has no effect here.
 */
import { Banner, Button, LinkButton, Select } from '@cloudflare/kumo';
import { ArrowSquareOutIcon, CaretDownIcon, CaretUpIcon, CheckCircleIcon, CheckIcon, CopyIcon, LightningIcon } from '@phosphor-icons/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { apiFetch, parseApiResponse } from 'emdash/plugin-utils';
import { APPS, TOOLS, connectPrompt, type AppId, type Server, type Snippet, type Step, type ToolId } from './apps';
import { AppIcon } from './icons';
import type { McpSetupConfig } from './index';

const CONFIG_URL = '/_emdash/api/plugins/mcp-setup/config';
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])$|\.(localhost|test|local)$/;

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Clipboard API refused (older browser or not a secure context).
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

function useCopy(text: string) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    setState((await copyText(text)) ? 'copied' : 'failed');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 2000);
  };
  return { state, copy };
}

function CopyStatus({ state }: { state: 'idle' | 'copied' | 'failed' }) {
  return (
    <span className="sr-only" role="status">
      {state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : ''}
    </span>
  );
}

/** Code with its file name (or "Terminal") on top and a copy button. */
function CodeBlock({ title, text, step }: Snippet & { step: string }) {
  const { state, copy } = useCopy(text);
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-kumo-line bg-kumo-tint">
      <div className="flex min-w-0 items-center justify-between gap-2 border-b border-kumo-line ps-3">
        <span className="min-w-0 break-all font-mono text-xs text-kumo-subtle">{title}</span>
        <div className="flex shrink-0 items-center">
          {state === 'failed' && <span className="text-xs text-kumo-danger">Copy failed</span>}
          <Button
            variant="ghost"
            shape="square"
            className="h-11 w-11 shrink-0"
            aria-label={`Copy ${title}: ${step}`}
            onClick={copy}
            icon={state === 'copied' ? <CheckIcon /> : <CopyIcon />}
          />
        </div>
      </div>
      <pre dir="ltr" className="whitespace-pre-wrap break-all px-3 py-3 font-mono text-xs leading-5">
        {text}
      </pre>
      <CopyStatus state={state} />
    </div>
  );
}

function PromptCard({ title, description, text }: { title: string; description: string; text: string }) {
  const { state, copy } = useCopy(text);
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="mt-1 text-sm text-kumo-subtle">{description}</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button
            variant="secondary"
            className="h-11"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            icon={open ? <CaretUpIcon /> : <CaretDownIcon />}
          >
            {open ? 'Hide prompt' : 'Read prompt'}
          </Button>
          <Button variant="primary" className="h-11" onClick={copy} icon={state === 'copied' ? <CheckIcon /> : <CopyIcon />}>
            {state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : 'Copy prompt'}
          </Button>
        </div>
      </div>
      <CopyStatus state={state} />
      {open && (
        <pre className="whitespace-pre-wrap break-words rounded-lg border border-kumo-line bg-kumo-tint px-3 py-3 font-mono text-xs leading-5">
          {text}
        </pre>
      )}
    </Card>
  );
}

function Card({ children }: { children: ReactNode }) {
  return (
    <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 rounded-xl border border-kumo-line bg-kumo-base p-4 sm:p-6">
      {children}
    </section>
  );
}

function AppPicker({ value, onChange }: { value: AppId | null; onChange: (id: AppId) => void }) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-base font-semibold">Choose your app</legend>
      <div className="mt-3 grid grid-cols-3 gap-2 sm:gap-3">
        {APPS.map((app) => (
          <label
            key={app.id}
            className={`relative flex min-w-0 cursor-pointer flex-col items-center gap-2 rounded-xl border p-3 text-center has-focus-visible:outline-2 has-focus-visible:outline-offset-2 sm:flex-row sm:gap-3 ${
              value === app.id ? 'border-kumo-brand bg-kumo-tint ring-1 ring-kumo-brand' : 'border-kumo-line bg-kumo-base hover:bg-kumo-tint'
            }`}
            // Only shows with the focus outline; the admin has no class for it.
            style={{ outlineColor: 'var(--color-kumo-focus)' }}
          >
            <input
              type="radio"
              name="mcp-setup-app"
              value={app.id}
              checked={value === app.id}
              onChange={() => onChange(app.id)}
              className="sr-only"
            />
            {value === app.id && <CheckCircleIcon weight="fill" aria-hidden="true" className="absolute top-2 right-2 size-4" />}
            <AppIcon id={app.id} />
            <span className="flex min-w-0 flex-col items-center text-sm font-medium leading-5 sm:items-start">
              {app.label}
              <span className="text-xs font-normal text-kumo-subtle">{app.note}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function StepItem({ step, number }: { step: Step; number: number }) {
  return (
    <li className="flex min-w-0 gap-3">
      <span
        aria-hidden="true"
        className="flex size-6 shrink-0 items-center justify-center rounded-full bg-kumo-tint text-xs font-medium tabular-nums"
      >
        {number}
      </span>
      <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-2">
        <h3 className="text-sm font-medium leading-6">{step.title}</h3>
        {step.text && <p className="text-sm text-kumo-subtle">{step.text}</p>}
        {step.link && (
          <div>
            <LinkButton href={step.link.href} target="_blank" rel="noreferrer" variant="secondary" className="h-11" icon={<ArrowSquareOutIcon />}>
              {step.link.label}
            </LinkButton>
          </div>
        )}
        {step.snippets?.map((s) => <CodeBlock key={s.title} {...s} step={step.title} />)}
      </div>
    </li>
  );
}

function Steps({ steps, docs, label }: { steps: Step[]; docs?: string; label: string }) {
  return (
    <>
      <ol className="grid grid-cols-[minmax(0,1fr)] gap-6">
        {steps.map((step, i) => (
          <StepItem key={step.title} step={step} number={i + 1} />
        ))}
      </ol>
      {docs && (
        <p className="text-sm">
          <a href={docs} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 text-kumo-link underline">
            {label} help <ArrowSquareOutIcon aria-hidden="true" />
          </a>
        </p>
      )}
    </>
  );
}

function CodingTools({ server }: { server: Server }) {
  const [toolId, setToolId] = useState<ToolId>(TOOLS[0].id);
  const tool = TOOLS.find((t) => t.id === toolId) ?? TOOLS[0];
  const name = tool.label.replace(/ \(.*\)$/, '');
  return (
    <Card>
      <h2 className="text-base font-semibold">Or set it up yourself</h2>
      <Select
        label="Tool"
        value={toolId}
        onValueChange={(v) => v !== null && setToolId(v as ToolId)}
        items={Object.fromEntries(TOOLS.map((t) => [t.id, t.label]))}
        className="h-11"
      >
        {TOOLS.map((t) => (
          <Select.Option key={t.id} value={t.id}>
            {t.label}
          </Select.Option>
        ))}
      </Select>
      {tool.install && (
        <div className="flex flex-col gap-3 rounded-lg border border-kumo-line p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm">
            <span className="font-medium">One-click install</span>
            <span className="block text-kumo-subtle">Opens {name}. Or follow the steps below.</span>
          </p>
          <LinkButton href={tool.install(server)} variant="primary" className="h-11 shrink-0 justify-center" icon={<LightningIcon />}>
            Add to {name}
          </LinkButton>
        </div>
      )}
      <Steps key={tool.id} steps={tool.steps(server)} docs={tool.docs} label={name} />
    </Card>
  );
}

function McpSetupPage() {
  const [config, setConfig] = useState<McpSetupConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    apiFetch(CONFIG_URL)
      .then((res) => parseApiResponse<McpSetupConfig>(res, 'Could not load the setup details.'))
      .then(setConfig, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  if (error) return <p className="p-4 text-sm sm:p-6" role="alert">{error}</p>;
  if (!config) return <p className="p-4 text-sm text-kumo-subtle sm:p-6">Loading…</p>;
  return <SetupGuide config={config} />;
}

function SetupGuide({ config }: { config: McpSetupConfig }) {
  const { origin, host, hostname } = location;
  // No production hosts configured or known: assume this is the site and say nothing.
  const isLive = config.productionHosts.length === 0 || config.productionHosts.includes(hostname.toLowerCase());
  const server: Server = {
    name: isLive ? config.serverName : config.stagingServerName,
    displayName: isLive ? config.displayName : config.stagingDisplayName,
    url: `${origin}/_emdash/api/mcp`,
  };
  // The server doesn't tell an app which site it's on, so the prompt does.
  const starterPrompt =
    config.starterPrompt && `${config.starterPrompt}\n\nYou're connected to ${host}${isLive ? '' : ', which is not the live site'}.`;
  const [appId, setAppId] = useState<AppId | null>(null);
  const app = APPS.find((a) => a.id === appId);

  return (
    <div className="grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Connect your AI</h1>
        <p className="mt-1 text-sm text-kumo-subtle">Let an AI app read and edit this site, with your permissions.</p>
        {!isLive && (
          <p className="mt-1 text-sm text-kumo-subtle">
            You're on <strong className="break-all">{host}</strong>, not the live site.
          </p>
        )}
      </div>

      <AppPicker value={appId} onChange={setAppId} />

      {app?.id === 'coding' && (
        <>
          <PromptCard
            title="Paste this into your tool"
            description="It adds the connection and helps you sign in."
            text={connectPrompt(server, starterPrompt)}
          />
          <CodingTools server={server} />
        </>
      )}

      {app?.steps && (
        <>
          <Card>
            <div>
              <h2 className="text-base font-semibold">{app.id === 'other' ? 'Connect another app' : `Connect ${app.label}`}</h2>
              {app.needs && <p className="mt-1 text-sm text-kumo-subtle">{app.needs}</p>}
            </div>
            {app.hosted && LOCAL_HOST.test(hostname) && (
              <Banner
                variant="alert"
                description={`${app.label} can't reach a site running on your computer. Open this page on a public address.`}
              />
            )}
            <Steps key={app.id} steps={app.steps(server)} docs={app.docs} label={app.label} />
          </Card>
          {starterPrompt && (
            <PromptCard title="Start your first chat" description="Paste this so it follows the site's rules." text={starterPrompt} />
          )}
        </>
      )}
    </div>
  );
}

export const pages = { '/setup': McpSetupPage };
