import type { APIRoute } from 'astro';
import { getAllPageCopy, getFaqs, getPreorders } from '@/lib/cms';
import { getSite } from '@/lib/settings';
import { getPosts, postHref } from '@/lib/posts';

const SECONDARY = new Set(['privacy', 'terms']);

export const GET: APIRoute = async ({ site: origin }) => {
  const [site, allPages, posts, allPreorders] = await Promise.all([
    getSite(),
    getAllPageCopy(),
    getPosts(),
    getPreorders(),
  ]);

  const url = (path: string) => new URL(path, origin).href;
  const pages = allPages
    .filter((p) => !p.data.seo.noindex)
    .sort((a, b) => a.id.localeCompare(b.id));
  const line = (title: string, path: string, about?: string) =>
    `- [${title}](${url(path)})${about ? `: ${about.replace(/\s+/g, ' ').trim()}` : ''}`;

  const indexablePosts = posts.filter((p) => !p.data.seo.noindex);
  const core = pages.filter((p) => !SECONDARY.has(p.id) && (p.id !== 'blog' || indexablePosts.length > 0));
  const secondary = pages.filter((p) => SECONDARY.has(p.id));
  const preorders = allPreorders.filter((p) => p.data.status !== 'draft' && !p.data.seo.noindex);

  const faqsPublic = pages.some((p) => p.id === 'join' || p.id === 'about');
  const faqs = faqsPublic ? await getFaqs() : [];

  const out = [
    `# ${site.title}`,
    '',
    `> ${site.description.replace(/\s+/g, ' ').trim()}`,
    '',
    `${site.title} is a community paintball team (est. ${site.established}). Contact: ${site.social.email}.`,
    '',
    '## Pages',
    '',
    line('Home', '/', site.homeTitle),
    ...core.map((p) => line(p.data.title, `/${p.id}`, p.data.seo.description ?? p.data.intro)),
    ...(preorders.length
      ? ['', '## Pre-orders', '', ...preorders.map((p) => line(p.data.title, `/preorder/${p.id}`, p.data.seo.description ?? p.data.eyebrow))]
      : []),
    ...(indexablePosts.length
      ? ['', '## Blog', '', ...indexablePosts.slice(0, 20).map((p) => line(p.data.title, postHref(p.id), p.data.seo.description ?? p.data.summary))]
      : []),
    ...(faqs.length
      ? ['', '## FAQ', '', ...faqs.flatMap((f) => [`### ${f.question}`, '', f.answer.replace(/\s+/g, ' ').trim(), ''])]
      : ['']),
    '## Optional',
    '',
    ...secondary.map((p) => line(p.data.title, `/${p.id}`, p.data.seo.description ?? p.data.intro)),
    line('Credits', '/credits', 'Artwork and typeface licences.'),
    '',
  ];

  return new Response(out.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
