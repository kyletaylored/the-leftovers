/**
 * Security response headers for SSR routes.
 *
 * Static hosts read `public/_headers`, which only applies to static asset files
 * on Cloudflare Workers. This middleware applies the same strict CSP and browser
 * hardening headers to every server-rendered public HTML/API response while
 * exempting `/_emdash/*` (so the EmDash Admin Studio and WebAuthn passkey flows
 * manage their own headers).
 *
 * `/design` (for its responsive phone-preview iframe) and `/preview/*` (for
 * same-origin CMS preview frames) allow `SAMEORIGIN` / `frame-ancestors 'self'`;
 * all other public routes deny framing completely.
 */
import { defineMiddleware } from 'astro:middleware';

function buildCsp(allowSelfFrame: boolean): string {
  const frameSrc = allowSelfFrame
    ? "frame-src 'self' https://discord.com https://www.googletagmanager.com"
    : 'frame-src https://discord.com https://www.googletagmanager.com';
  const frameAncestors = allowSelfFrame ? "frame-ancestors 'self'" : "frame-ancestors 'none'";

  return [
    "default-src 'self'",
    "img-src 'self' data: https://www.googletagmanager.com https://*.google-analytics.com",
    "style-src 'self' 'unsafe-inline'",
    "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com",
    "font-src 'self'",
    frameSrc,
    "connect-src 'self' https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com https://browser-intake-datadoghq.com https://sdk-configuration.browser-intake-datadoghq.com",
    'worker-src blob:',
    "form-action 'self' https://buttondown.com https://*.list-manage.com https://docs.google.com",
    "base-uri 'self'",
    "object-src 'none'",
    frameAncestors,
  ].join('; ');
}

const PUBLIC_CSP = buildCsp(false);
const SELF_FRAME_CSP = buildCsp(true);

const LEFTOVERS_ADMIN_HEAD_INJECTION = `<script>
(() => {
  try {
    if (!localStorage.getItem('emdash-theme')) {
      document.documentElement.setAttribute('data-mode', 'dark');
    }
  } catch {
    document.documentElement.setAttribute('data-mode', 'dark');
  }
  const syncAuthAttr = () => {
    const isAuth = /^\\/_emdash\\/admin\\/(login|setup|signup|invite)(\\/|$)/.test(window.location.pathname);
    if (isAuth) {
      document.documentElement.setAttribute('data-leftovers-auth', 'true');
      document.documentElement.setAttribute('data-mode', 'dark');
    } else {
      document.documentElement.removeAttribute('data-leftovers-auth');
    }
  };
  syncAuthAttr();
  window.addEventListener('popstate', syncAuthAttr);
  for (const fn of ['pushState', 'replaceState']) {
    const orig = history[fn];
    history[fn] = function (...args) {
      const out = orig.apply(this, args);
      syncAuthAttr();
      return out;
    };
  }
})();
</script>
<style id="leftovers-admin-brand">
  @font-face {
    font-family: 'Leftovers Headline';
    src: url('/fonts/gasoek-one-latin.woff2') format('woff2');
    font-weight: 400;
    font-style: normal;
    font-display: swap;
  }

  /* Bridge Kumo dark-mode tokens to The Leftovers locked brand palette */
  :root[data-mode='dark'],
  [data-mode='dark']:not([data-theme]),
  [data-mode='dark'] [data-theme='kumo'],
  [data-theme='kumo'][data-mode='dark'] {
    --color-kumo-canvas: #0b0a08;
    --color-kumo-elevated: #100e0c;
    --color-kumo-recessed: #13100d;
    --color-kumo-base: #16130f;
    --color-kumo-control: #100e0c;
    --color-kumo-tint: #221e18;
    --color-kumo-fill: #221e18;
    --color-kumo-fill-hover: #322c24;
    --color-kumo-interact: #322c24;
    --color-kumo-line: #322c24;
    --color-kumo-hairline: #221e18;
    --color-kumo-brand: #8b1e2b;
    --color-kumo-brand-hover: #a32534;
    --text-color-kumo-brand: #e0c164;
    --color-kumo-focus: #c9a227;
    --text-color-kumo-default: #f4f1ea;
    --text-color-kumo-strong: #f4f1ea;
    --text-color-kumo-subtle: #b9b2a4;
    --text-color-kumo-placeholder: #8d8678;
    --text-color-kumo-link: #e0c164;
  }

  /* Leftovers-branded Login / Invite / Setup screen */
  html[data-leftovers-auth='true'] #admin-root > div.min-h-screen {
    position: relative;
    background-color: #0b0a08 !important;
    background-image:
      radial-gradient(ellipse 70% 50% at 50% 0%, rgba(139, 30, 43, 0.26), transparent 70%),
      radial-gradient(ellipse 55% 40% at 50% 100%, rgba(201, 162, 39, 0.1), transparent 70%),
      url('/img/seigaiha-bold.svg') !important;
    background-size: 100% 100%, 100% 100%, 144px auto !important;
  }

  html[data-leftovers-auth='true'] #admin-root .max-w-md > .text-center.mb-8 > img {
    height: 7rem !important;
    width: auto !important;
    margin-bottom: 1rem !important;
    filter: drop-shadow(0 10px 24px rgba(0, 0, 0, 0.72));
  }

  html[data-leftovers-auth='true'] #admin-root .max-w-md > .text-center.mb-8::after {
    content: 'PLAY  /  COMPETE  /  LEFTOVERS';
    display: block;
    margin-top: 0.5rem;
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.22em;
    color: #e0c164;
  }

  html[data-leftovers-auth='true'] #admin-root .max-w-md h1 {
    font-family: 'Leftovers Headline', Impact, Haettenschweiler, sans-serif !important;
    font-weight: 400 !important;
    font-size: 1.75rem !important;
    letter-spacing: 0.04em !important;
    text-transform: uppercase !important;
    color: #f4f1ea !important;
  }

  html[data-leftovers-auth='true'] #admin-root .max-w-md > .border.rounded-lg {
    background-color: #16130f !important;
    border: 1px solid #322c24 !important;
    border-top: 2px solid #c9a227 !important;
    border-radius: 0.125rem !important;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65) !important;
  }

  html[data-leftovers-auth='true'] #admin-root .max-w-md button,
  html[data-leftovers-auth='true'] #admin-root .max-w-md a[class*='inline-flex'],
  html[data-leftovers-auth='true'] #admin-root .max-w-md input {
    min-height: 2.75rem;
    border-radius: 0.125rem !important;
  }

  html[data-leftovers-auth='true'] #admin-root .max-w-md a[href*='/auth/'] {
    background-color: #100e0c !important;
    border: 1px solid #322c24 !important;
    color: #f4f1ea !important;
    font-weight: 600 !important;
    transition: border-color 150ms ease, background-color 150ms ease !important;
  }

  html[data-leftovers-auth='true'] #admin-root .max-w-md a[href*='/auth/']:hover {
    background-color: #221e18 !important;
    border-color: #c9a227 !important;
  }
</style>`;

export const onRequest = defineMiddleware(async (context, next) => {
  // Canonical apex redirect: keep www.theleftoverspb.com aligned with SITE and the per-domain font licence.
  if (context.url.hostname === 'www.theleftoverspb.com') {
    const canonical = new URL(context.url.pathname + context.url.search, 'https://theleftoverspb.com');
    return Response.redirect(canonical.toString(), 301);
  }

  const response = await next();
  const { pathname } = context.url;

  // Inject Leftovers brand theme into EmDash Admin HTML shell while leaving API/Auth headers untouched.
  if (pathname === '/_emdash' || pathname.startsWith('/_emdash/')) {
    const contentType = response.headers.get('content-type') ?? '';
    if (
      (pathname === '/_emdash/admin' || pathname.startsWith('/_emdash/admin/')) &&
      contentType.includes('text/html')
    ) {
      const html = await response.text();
      if (html.includes('</head>') && !html.includes('id="leftovers-admin-brand"')) {
        const brandedHtml = html.replace('</head>', `${LEFTOVERS_ADMIN_HEAD_INJECTION}\n</head>`);
        const headers = new Headers(response.headers);
        headers.delete('content-length');
        return new Response(brandedHtml, {
          status: response.status,
          statusText: response.statusText,
          headers,
        });
      }
      return new Response(html, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
    }
    return response;
  }

  const allowSelfFrame =
    pathname === '/design' ||
    pathname.startsWith('/design/') ||
    pathname.startsWith('/preview/');

  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', allowSelfFrame ? 'SAMEORIGIN' : 'DENY');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'geolocation=(), camera=(), microphone=(), payment=()');
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');

  if (!headers.has('Content-Security-Policy')) {
    headers.set('Content-Security-Policy', allowSelfFrame ? SELF_FRAME_CSP : PUBLIC_CSP);
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
});
