/**
 * The sitemap (/sitemap.xml): every public, indexable URL on the site.
 *
 * Why our own: the static site used @astrojs/sitemap plus a step that dropped
 * every page whose built HTML said `noindex`. Both need a static build, so
 * neither works now that pages render on request. EmDash ships a sitemap, but
 * it lists raw collection slugs (`/home` instead of `/`, one `/events` per
 * event) and knows nothing about the hand-built pages.
 *
 * The rules mirror what each page does when it renders, so a URL is listed
 * only if it returns 200 and isn't `noindex`:
 *
 * - Built pages are listed unless their Page copy entry has "Hide from
 *   search engines" ticked. /search, /design, /404, /preview/* and the
 *   redirect stubs (/about, /news, /roster, /stats) are always noindex.
 * - /blog is listed once a post is published (it's noindex while empty), and
 *   a category only while it has posts (it 404s when empty). Tag pages are
 *   always noindex.
 * - Published landing pages are listed at /<slug>, and `home` at `/`.
 * - Pre-orders are listed unless their status is `draft`, as in llms.txt.
 *
 * EmDash only loads an entry's SEO settings ("Hide from search engines")
 * when that one entry is fetched, never in a collection listing, so each
 * candidate is fetched on its own before it's listed.
 *
 * If you add a page under src/pages, add it to STATIC_PAGES (or to RESERVED
 * if it's hidden), or it won't be in the sitemap.
 */
import { getEmDashCollection } from 'emdash';
import { getLandingPage, getPageCopy, getPreorderBySlug, getPreorders } from './cms';
import { POST_CATEGORIES, categoryHref } from './post-categories';
import { getPostBySlug, getPosts, postHref } from './posts';

/** Hand-built pages, with the Page copy entry whose SEO settings they use. */
const STATIC_PAGES: Array<{ path: string; copy?: string }> = [
  { path: '/events', copy: 'events' },
  { path: '/community', copy: 'community' },
  { path: '/gallery', copy: 'gallery' },
  { path: '/join', copy: 'join' },
  { path: '/shop', copy: 'shop' },
  { path: '/contact', copy: 'contact' },
  { path: '/credits' },
  { path: '/privacy', copy: 'privacy' },
  { path: '/terms', copy: 'terms' },
];

/**
 * Top-level paths a file in src/pages already owns. A landing page with one
 * of these slugs can never be reached at /<slug>, so it's never listed.
 */
const RESERVED = new Set([
  ...STATIC_PAGES.map((p) => p.path.slice(1)),
  // Not listed: noindex, redirects or tools.
  'about', 'admin', 'blog', 'design', 'news', 'preorder', 'preview', 'roster', 'search', 'stats',
]);

export interface SitemapUrl {
  /** Site-relative path, no trailing slash. */
  path: string;
  lastmod?: Date;
}

export async function sitemapUrls(): Promise<SitemapUrl[]> {
  const [home, pageCopy, landingRes, posts, preorders] = await Promise.all([
    getLandingPage('home'),
    Promise.all(STATIC_PAGES.map((p) => (p.copy ? getPageCopy(p.copy) : undefined))),
    getEmDashCollection('landing', { status: 'published', limit: 200 } as any),
    getPosts(),
    getPreorders(),
  ]);
  const [blogCopy, landings, fullPosts, fullPreorders] = await Promise.all([
    getPageCopy('blog'),
    Promise.all(
      landingRes.entries
        .map((e) => String(e.id))
        .filter((slug) => slug !== 'home' && !RESERVED.has(slug))
        .map((slug) => getLandingPage(slug).then((page) => ({ slug, page })))
    ),
    Promise.all(posts.map((p) => getPostBySlug(p.id).then((r) => r.post))),
    Promise.all(
      preorders.filter((p) => p.data.status !== 'draft').map((p) => getPreorderBySlug(p.id))
    ),
  ]);

  const urls: SitemapUrl[] = [];

  if (!home?.data.seo.noindex) urls.push({ path: '/' });

  STATIC_PAGES.forEach((page, i) => {
    if (!pageCopy[i]?.data.seo.noindex) urls.push({ path: page.path });
  });

  if (posts.length > 0 && !blogCopy?.data.seo.noindex) {
    urls.push({ path: '/blog', lastmod: posts[0].data.updatedDate ?? posts[0].data.publishDate });
    for (const category of POST_CATEGORIES) {
      if (posts.some((p) => p.data.category === category.id)) urls.push({ path: categoryHref(category.id) });
    }
  }
  for (const post of fullPosts) {
    if (post && !post.data.seo.noindex) {
      urls.push({ path: postHref(post.id), lastmod: post.data.updatedDate ?? post.data.publishDate });
    }
  }

  for (const { slug, page } of landings) {
    if (page && !page.isPreview && !page.data.seo.noindex) urls.push({ path: `/${slug}` });
  }

  for (const preorder of fullPreorders) {
    if (preorder && !preorder.data.seo.noindex) urls.push({ path: `/preorder/${preorder.id}` });
  }

  return urls;
}

const escapeXml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The sitemap as a Response, for /sitemap.xml and the old /sitemap-index.xml. */
export async function sitemapResponse(origin: URL): Promise<Response> {
  const urls = await sitemapUrls();
  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map(({ path, lastmod }) =>
      [
        '  <url>',
        `    <loc>${escapeXml(new URL(path, origin).href)}</loc>`,
        ...(lastmod ? [`    <lastmod>${lastmod.toISOString()}</lastmod>`] : []),
        '  </url>',
      ].join('\n')
    ),
    '</urlset>',
    '',
  ].join('\n');
  return new Response(body, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
