import type { APIRoute } from 'astro';
import { sitemapResponse } from '@/lib/sitemap';

/**
 * /sitemap.xml (§10.3): the site's one sitemap. robots.txt and every page's
 * <link rel="sitemap"> point here. What goes in it is decided in
 * src/lib/sitemap.ts. EmDash skips its own /sitemap.xml when this file exists.
 */
export const GET: APIRoute = ({ site }) => sitemapResponse(site!);
