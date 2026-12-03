import type { APIRoute } from 'astro';
import { sitemapResponse } from '@/lib/sitemap';

/**
 * Replaces EmDash's per-collection sitemaps (/sitemap-<collection>.xml), which
 * list raw slugs like /home. EmDash skips its own route when this file exists.
 *
 * /sitemap-index.xml was the sitemap's address before the move to EmDash, and
 * Search Console may still have it on file, so it serves the same document as
 * /sitemap.xml. Every other name is a 404.
 */
export const GET: APIRoute = ({ params, site }) => {
  if (params.collection === 'index') return sitemapResponse(site!);
  return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
