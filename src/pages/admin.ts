import type { APIRoute } from 'astro';

/**
 * /admin: an easy-to-remember way into EmDash Admin Studio, which lives at
 * /_emdash/admin. The footer's "Admin login" link points here, so if the admin
 * path ever moves, only this redirect changes. 302 rather than 301 so browsers
 * don't cache it.
 */
export const GET: APIRoute = ({ redirect }) => redirect('/_emdash/admin', 302);
