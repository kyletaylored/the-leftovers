#!/usr/bin/env node
/**
 * Live Studio schema & content sync against a running local EmDash server.
 *
 * Applies all Admin Studio improvements in-place via EmDash's HTTP API
 * (`devBypass` session) so active browser sessions in `/_emdash/admin` stay
 * logged in and runtime caches invalidate immediately:
 *   1. Site settings (`site:title`, `tagline`, `url`, `timezone`)
 *   2. Custom Byline schema fields + organizer profiles (`matt-engles` with
 *      photo & Founder role, `kyle-taylor` with website & Organizer role),
 *      retiring the duplicate `team` collection and `posts.author_member`
 *   3. Native `_emdash_seo` populated on `landing`, `pages`, `posts`, `events`,
 *      and `preorders`; duplicate `seo_*` / `noindex` fields removed
 *   4. Explicit component block defaults (`landing/home` newsletter copy,
 *      `gallery` block `gallery_slug` select dropdown, `team` block note)
 *   5. Refreshed `category` & `tag` taxonomies (`tag` bound to `posts`,
 *      `events`, `galleries` with live denormalized term counts)
 *   6. Reusable `/`-command Portable Text Sections (4) & Widget Areas (3)
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { load as parseYaml } from 'js-yaml';
import { generatePrefixedToken, VALID_SCOPES } from '@emdash-cms/auth';
import { markdownToPortableText } from 'emdash/client';

const ROOT = process.cwd();
const BASE_URL = (process.env.EMDASH_URL || 'http://localhost:4321').replace(/\/$/, '');

let authHeaders = null;
let tempTokenId = null;

async function ensureAuth() {
  if (authHeaders) return;

  // Prefer an ephemeral admin Personal Access Token (`ec_pat_...`) so we never
  // rely on browser cookies and never disturb active browser sessions.
  const dbPath = path.join(ROOT, 'data.db');
  if (!process.env.EMDASH_TOKEN && fs.existsSync(dbPath)) {
    // Ensure dev-bypass user exists if DB has 0 users
    await fetch(`${BASE_URL}/_emdash/api/auth/dev-bypass?redirect=/_emdash/admin`).catch(() => {});
    const sqlite = new DatabaseSync(dbPath);
    try {
      const adminUser = sqlite
        .prepare('SELECT id FROM users WHERE role >= 50 ORDER BY created_at ASC LIMIT 1')
        .get();
      if (adminUser?.id) {
        tempTokenId = `sync_${Date.now()}`;
        const { raw, hash, prefix } = generatePrefixedToken('ec_pat_');
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
        sqlite
          .prepare(
            `INSERT INTO _emdash_api_tokens (id, name, token_hash, prefix, user_id, scopes, expires_at, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            tempTokenId,
            'Temporary Studio Sync Token',
            hash,
            prefix,
            adminUser.id,
            JSON.stringify([...VALID_SCOPES]),
            expiresAt,
            new Date().toISOString(),
          );
        authHeaders = { Authorization: `Bearer ${raw}` };
        return;
      }
    } finally {
      sqlite.close();
    }
  }

  if (process.env.EMDASH_TOKEN) {
    authHeaders = { Authorization: `Bearer ${process.env.EMDASH_TOKEN}` };
    return;
  }

  const res = await fetch(`${BASE_URL}/_emdash/api/auth/dev-bypass?redirect=/_emdash/admin`);
  const setCookies =
    typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : [res.headers.get('set-cookie')].filter(Boolean);
  const cookie = setCookies
    .map((c) => c.split(';')[0].trim())
    .filter(Boolean)
    .join('; ');
  if (!cookie) {
    throw new Error(`Failed to authenticate against ${BASE_URL}`);
  }
  authHeaders = { Cookie: cookie };
}

function cleanupTempToken() {
  if (!tempTokenId) return;
  const dbPath = path.join(ROOT, 'data.db');
  if (!fs.existsSync(dbPath)) return;
  const sqlite = new DatabaseSync(dbPath);
  try {
    sqlite.prepare('DELETE FROM _emdash_api_tokens WHERE id = ?').run(tempTokenId);
    // Keep emdash:site_title aligned with site:title in options table too
    sqlite
      .prepare(
        "UPDATE options SET value = '\"The Leftovers\"' WHERE name = 'emdash:site_title' AND value LIKE '%EmDash Dev Site%'",
      )
      .run();
  } finally {
    sqlite.close();
    tempTokenId = null;
  }
}

async function api(method, apiPath, body, { allowStatuses = [] } = {}) {
  await ensureAuth();
  const headers = {
    Accept: 'application/json',
    ...authHeaders,
  };
  if (method !== 'GET' && method !== 'HEAD') {
    headers['X-EmDash-Request'] = '1';
    headers['Origin'] = BASE_URL;
  }
  let payload;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE_URL}/_emdash/api${apiPath}`, {
    method,
    headers,
    body: payload,
  });
  if (allowStatuses.includes(res.status)) {
    return null;
  }
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`${method} ${apiPath} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  if (!res.ok || json?.success === false) {
    const msg = json?.error?.message || text.slice(0, 300) || `HTTP ${res.status}`;
    const details = json?.error?.details ? ` ${JSON.stringify(json.error.details)}` : '';
    throw new Error(`${method} ${apiPath} -> HTTP ${res.status} (${json?.error?.code ?? 'ERR'}): ${msg}${details}`);
  }
  return json.data !== undefined ? json.data : json;
}

/**
 * Resolve `relPath` against the repo root and refuse anything that lands
 * outside it. Paths here are built from CMS slugs, so a slug like `../x`
 * must not reach files elsewhere on disk.
 */
function repoPath(relPath) {
  const full = path.resolve(ROOT, relPath);
  if (full !== ROOT && !full.startsWith(ROOT + path.sep)) {
    throw new Error(`Refusing to read outside the repo: ${relPath}`);
  }
  return full;
}

function readYaml(relPath) {
  return parseYaml(fs.readFileSync(repoPath(relPath), 'utf8')) ?? {};
}

function readMarkdown(relPath) {
  const full = repoPath(relPath);
  if (!fs.existsSync(full)) return { data: {}, body: '' };
  const raw = fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n');
  const match = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) return { data: {}, body: raw.trim() };
  return { data: parseYaml(match[1]) ?? {}, body: match[2].trim() };
}

async function listAllContent(collection) {
  const out = [];
  let cursor;
  do {
    const qs = new URLSearchParams({ limit: '100', status: 'all' });
    if (cursor) qs.set('cursor', cursor);
    const page = await api('GET', `/content/${encodeURIComponent(collection)}?${qs}`);
    out.push(...(page.items ?? []));
    cursor = page.nextCursor;
  } while (cursor);
  return out;
}

async function main() {
  const rawSite = readYaml('src/data/site.yml');

  // -------------------------------------------------------------------------
  // 1. Site Settings
  // -------------------------------------------------------------------------
  console.log('1/7 Updating Site Settings...');
  await api('POST', '/settings', {
    title: rawSite.title ?? 'The Leftovers',
    tagline: rawSite.tagline ?? 'Play / Compete / Leftovers',
    url: 'https://theleftoverspb.com',
    postsPerPage: 12,
    dateFormat: 'MMM d, yyyy',
    timezone: 'UTC',
    social: {
      instagram: rawSite.social?.instagram ?? '',
      facebook: rawSite.social?.facebookGroup ?? '',
      youtube: rawSite.social?.youtube ?? '',
    },
  });

  // -------------------------------------------------------------------------
  // 2. Byline Custom Fields + Organizer Profiles + Retire `team` Collection
  // -------------------------------------------------------------------------
  console.log('2/7 Configuring Byline custom fields & organizer profiles...');
  const desiredBylineFields = [
    { slug: 'role', label: 'Role / Title', type: 'string', required: true, sortOrder: 0 },
    { slug: 'email', label: 'Public Contact Email', type: 'string', required: false, sortOrder: 1 },
    { slug: 'instagram', label: 'Instagram URL', type: 'url', required: false, sortOrder: 2 },
    { slug: 'facebook', label: 'Facebook URL', type: 'url', required: false, sortOrder: 3 },
    { slug: 'tiktok', label: 'TikTok URL', type: 'url', required: false, sortOrder: 4 },
    { slug: 'youtube', label: 'YouTube URL', type: 'url', required: false, sortOrder: 5 },
    { slug: 'sort_order', label: 'Display Order (1, 2, 3...)', type: 'string', required: false, sortOrder: 6 },
    { slug: 'show_on_site', label: 'Show in Team Members Block', type: 'boolean', required: false, sortOrder: 7 },
  ];

  const existingBf = await api('GET', '/admin/byline-fields');
  const existingBfSlugs = new Set((existingBf.items ?? []).map((f) => f.slug));

  for (const field of desiredBylineFields) {
    if (existingBfSlugs.has(field.slug)) {
      await api('PATCH', `/admin/byline-fields/${field.slug}`, {
        label: field.label,
        required: field.required,
        sortOrder: field.sortOrder,
      });
    } else {
      await api('POST', '/admin/byline-fields', field);
    }
  }

  // Locate matt-engles.webp in media library
  const mediaList = await api('GET', '/media?limit=100');
  const mattMedia = (mediaList.items ?? []).find(
    (m) => m.filename === 'matt-engles.webp' || (m.alt && m.alt.toLowerCase().includes('matt engles')),
  );

  const mattMd = readMarkdown('src/content/team/matt-engles.md');
  const kyleMd = readMarkdown('src/content/team/kyle-taylor.md');

  const existingBylinesResp = await api('GET', '/admin/bylines?limit=50');
  const bylineBySlug = new Map((existingBylinesResp.items ?? []).map((b) => [b.slug, b]));

  const desiredBylines = [
    {
      slug: 'matt-engles',
      displayName: mattMd.data.name ?? 'Matt Engles',
      bio: mattMd.body || null,
      avatarMediaId: mattMedia?.id ?? null,
      websiteUrl: mattMd.data.socials?.website ?? null,
      isGuest: false,
      customFields: {
        role: mattMd.data.role ?? 'Founder',
        email: mattMd.data.email ?? null,
        instagram: mattMd.data.socials?.instagram ?? null,
        facebook: mattMd.data.socials?.facebook ?? null,
        tiktok: mattMd.data.socials?.tiktok ?? null,
        youtube: mattMd.data.socials?.youtube ?? null,
        sort_order: String(mattMd.data.order ?? 1),
        show_on_site: !mattMd.data.hidden,
      },
    },
    {
      slug: 'kyle-taylor',
      displayName: kyleMd.data.name ?? 'Kyle Taylor',
      bio: kyleMd.body || null,
      avatarMediaId: null,
      websiteUrl: kyleMd.data.socials?.website ?? 'https://kyletaylored.com',
      isGuest: false,
      customFields: {
        role: kyleMd.data.role ?? 'Organizer',
        email: kyleMd.data.email ?? null,
        instagram: kyleMd.data.socials?.instagram ?? null,
        facebook: kyleMd.data.socials?.facebook ?? null,
        tiktok: kyleMd.data.socials?.tiktok ?? null,
        youtube: kyleMd.data.socials?.youtube ?? null,
        sort_order: String(kyleMd.data.order ?? 2),
        show_on_site: !kyleMd.data.hidden,
      },
    },
  ];

  const savedBylines = new Map();
  for (const b of desiredBylines) {
    const existing = bylineBySlug.get(b.slug);
    let saved;
    if (existing) {
      saved = await api('PUT', `/admin/bylines/${existing.id}`, b);
    } else {
      saved = await api('POST', '/admin/bylines', b);
    }
    savedBylines.set(b.slug, saved);
  }

  // Remove legacy `author_member` field from `posts` and retire duplicate `team` collection
  await api('DELETE', '/schema/collections/posts/fields/author_member', undefined, {
    allowStatuses: [400, 404],
  });
  await api('DELETE', '/schema/collections/team?force=true', undefined, {
    allowStatuses: [400, 404],
  });

  // -------------------------------------------------------------------------
  // 3. Remove Duplicate Custom SEO Fields (use EmDash native SEO panel)
  // -------------------------------------------------------------------------
  console.log('3/7 Removing duplicate custom SEO fields in favour of native SEO panel...');
  await api('PUT', '/schema/collections/pages', {
    admin: { listColumns: ['eyebrow'] },
  });
  for (const col of ['landing', 'posts', 'pages', 'preorders']) {
    for (const fieldSlug of ['noindex', 'seo_title', 'seo_description']) {
      await api('DELETE', `/schema/collections/${col}/fields/${fieldSlug}`, undefined, {
        allowStatuses: [400, 404],
      });
    }
  }

  console.log('    Adding "Extra page sections" (blocks) to Page Copy if missing...');
  // Page Copy gets the landing-page block builder as an optional
  // "Extra page sections" field, rendered after each fixed route's own content.
  const pageFields = await api('GET', '/schema/collections/pages/fields');
  const pageFieldList = Array.isArray(pageFields) ? pageFields : (pageFields?.items ?? pageFields?.fields ?? []);
  if (!pageFieldList.some((f) => f.slug === 'sections')) {
    const blockTypeSlugs = JSON.parse(fs.readFileSync(repoPath('seed/seed.json'), 'utf8')).blockTypes.map(
      (b) => b.slug,
    );
    await api('POST', '/schema/collections/pages/fields', {
      slug: 'sections',
      label: 'Extra page sections',
      type: 'blocks',
      validation: { allowedTypes: blockTypeSlugs, maxItems: 20 },
    });
  }

  // -------------------------------------------------------------------------
  // 4. Upgrade Block Types (`gallery` dropdown & `team` description)
  // -------------------------------------------------------------------------
  console.log('4/7 Upgrading block types (gallery select options & team Byline note)...');
  const galleriesList = await listAllContent('galleries');
  const gallerySlugs = galleriesList
    .sort((a, b) => Number(a.data?.sort_order ?? 100) - Number(b.data?.sort_order ?? 100))
    .map((g) => g.slug)
    .filter(Boolean);

  const galleryBt = (await api('GET', '/schema/block-types/gallery')).item;
  const activeGalleryVer =
    galleryBt.versions.find((v) => v.active) ?? galleryBt.versions[0];
  const galleryFp = activeGalleryVer?.fingerprint;
  const currentGalleryField = activeGalleryVer?.fields?.find((f) => f.slug === 'gallery_slug');
  if (galleryFp && gallerySlugs.length > 0) {
    await api('PUT', '/schema/block-types/gallery', {
      expectedFingerprint: galleryFp,
      breaking: currentGalleryField?.type !== 'select',
      label: 'Photo gallery slider',
      description: 'Interactive slideshow fed from a Photo Galleries entry.',
      icon: 'images',
      category: 'Hero & Visual',
      fields: [
        {
          slug: 'gallery_slug',
          label: 'Photo gallery',
          type: 'select',
          required: true,
          defaultValue: 'game-day',
          validation: { options: gallerySlugs },
        },
        {
          slug: 'layout',
          label: 'Layout',
          type: 'select',
          defaultValue: 'showcase',
          validation: { options: ['showcase', 'hero', 'peek', 'single'] },
        },
      ],
    });
  }

  const teamBt = (await api('GET', '/schema/block-types/team')).item;
  const teamFp = teamBt.versions.find((v) => v.active)?.fingerprint ?? teamBt.versions[0]?.fingerprint;
  if (teamFp) {
    await api('PUT', '/schema/block-types/team', {
      expectedFingerprint: teamFp,
      label: 'Team members',
      description: 'Displays organizer profiles from Bylines (where "Show in Team Members Block" is enabled).',
      icon: 'users-three',
      category: 'Conversion & Dynamic',
    });
  }

  // -------------------------------------------------------------------------
  // 5. Refresh Categories & Tags Taxonomies
  // -------------------------------------------------------------------------
  console.log('5/7 Refreshing Categories & Tags taxonomies...');
  await api('PUT', '/taxonomies/category', {
    label: 'Categories',
    labelSingular: 'Category',
    hierarchical: false,
    collections: ['posts'],
  });

  const categoryTerms = [
    { slug: 'news', label: 'News', description: 'Team announcements, roster openings, and program updates.' },
    { slug: 'recap', label: 'Recap', description: 'Tournament recaps, division finishes, and weekend takeaways.' },
    { slug: 'gear', label: 'Gear', description: 'Jersey drops, equipment notes, and kit guides.' },
    { slug: 'training', label: 'Training', description: 'Drills, layout prep, and tournament readiness.' },
  ];
  const existingCats = new Set(((await api('GET', '/taxonomies/category/terms')).terms ?? []).map((t) => t.slug));
  for (const term of categoryTerms) {
    if (existingCats.has(term.slug)) {
      await api('PUT', `/taxonomies/category/terms/${term.slug}`, {
        label: term.label,
        description: term.description,
      });
    } else {
      await api('POST', '/taxonomies/category/terms', term);
    }
  }

  await api('PUT', '/taxonomies/tag', {
    label: 'Tags',
    labelSingular: 'Tag',
    hierarchical: false,
    collections: ['posts', 'events', 'galleries'],
  });

  const tagTerms = [
    { slug: 'nxl', label: 'NXL', description: 'National Xball League (US Major & Open series)' },
    { slug: 'nxl-europe', label: 'NXL Europe', description: 'NXL European Championship series' },
    { slug: 'icpl', label: 'ICPL', description: 'International Classic Paintball League (10-man mechanical)' },
    { slug: 'world-cup', label: 'World Cup', description: 'NXL World Cup in Kissimmee, Florida' },
    { slug: 'x-ball', label: 'X-Ball', description: 'Divisional X-Ball tournament format' },
    { slug: '5v5', label: '5v5', description: '5-man tournament format' },
    { slug: '3v3', label: '3v3', description: '3-man tournament format' },
    { slug: '10v10', label: '10v10', description: '10-man classic tournament format' },
    { slug: 'classic', label: 'Classic', description: 'Mechanical / classic paintball events' },
    { slug: 'youth', label: 'Youth', description: 'Youth divisions and clinics' },
    { slug: 'free-agents', label: 'Free Agents', description: 'Open pickup squads and solo player signups' },
    { slug: 'jersey-drop', label: 'Jersey Drop', description: 'Limited-run custom Leftovers jerseys' },
  ];
  const existingTags = new Set(((await api('GET', '/taxonomies/tag/terms')).terms ?? []).map((t) => t.slug));
  for (const term of tagTerms) {
    if (existingTags.has(term.slug)) {
      await api('PUT', `/taxonomies/tag/terms/${term.slug}`, {
        label: term.label,
        description: term.description,
      });
    } else {
      await api('POST', '/taxonomies/tag/terms', term);
    }
  }

  // -------------------------------------------------------------------------
  // 6. Backfill Native SEO, Explicit Block Defaults, Bylines & Taxonomies
  // -------------------------------------------------------------------------
  console.log('6/7 Backfilling native SEO panels, explicit block defaults, bylines & taxonomy assignments...');

  function stripLegacySeo(dataObj) {
    const copy = { ...(dataObj ?? {}) };
    delete copy.noindex;
    delete copy.seo_title;
    delete copy.seo_description;
    delete copy.author_member;
    return copy;
  }

  // 6a. Landing pages (`home`, `about`, `platform`)
  const landingFallbacks = {
    home: {
      title: rawSite.homeTitle ?? 'The Leftovers — Community Paintball Team for Free Agents',
      description: rawSite.description,
    },
    about: {
      title: 'About The Leftovers',
      description:
        'How The Leftovers paintball program started, who organizes it, and how free-agent squads come together across NXL and ICPL events.',
    },
    platform: {
      title: 'Player App — The Leftovers',
      description:
        'Manage your Leftovers profile, request tournament spots, and track squad rosters at app.theleftoverspb.com.',
    },
  };

  for (const item of await listAllContent('landing')) {
    const wasPublished = item.status === 'published';
    const full = (await api('GET', `/content/landing/${item.id}`)).item;
    const ymlPath = repoPath(`src/content/landing/${item.slug}.yml`);
    const yml = fs.existsSync(ymlPath) ? parseYaml(fs.readFileSync(ymlPath, 'utf8')) ?? {} : {};
    const cleaned = stripLegacySeo(full.data);

    // Fill explicit component defaults on `newsletter` blocks so editors see the real copy in Studio
    if (Array.isArray(cleaned.sections)) {
      cleaned.sections = cleaned.sections.map((block) => {
        if (block?._type === 'newsletter') {
          return {
            ...block,
            eyebrow: block.eyebrow || 'Stay in the loop',
            title: block.title || 'Follow Along',
            body:
              block.body ||
              'Event dates, roster openings and jersey drops all get posted in the community channels.',
            tone: block.tone || 'base',
          };
        }
        return block;
      });
    }

    const fb = landingFallbacks[item.slug] ?? { title: cleaned.title, description: rawSite.description };
    const seo = {
      title: (item.slug === 'home' ? rawSite.homeTitle : yml.seo?.title) || fb.title,
      description: yml.seo?.description || fb.description,
      noIndex: item.slug === 'home' ? false : Boolean(yml.seo?.noindex),
    };

    await api('PUT', `/content/landing/${item.id}`, {
      data: cleaned,
      seo,
      migrateBlocks: true,
      overrideLock: true,
    });
    if (wasPublished) {
      await api('POST', `/content/landing/${item.id}/publish`, { overrideLock: true });
    }
  }

  // 6b. Fixed-route Pages (`pages`)
  for (const item of await listAllContent('pages')) {
    const wasPublished = item.status === 'published';
    const full = (await api('GET', `/content/pages/${item.id}`)).item;
    const md = readMarkdown(`src/content/pages/${item.slug}.md`);
    const cleaned = stripLegacySeo(full.data);
    const seo = {
      title: md.data.seo?.title || cleaned.title,
      description: (md.data.seo?.description || cleaned.intro || rawSite.description || '').slice(0, 480),
      noIndex: Boolean(md.data.seo?.noindex),
    };
    await api('PUT', `/content/pages/${item.id}`, {
      data: cleaned,
      seo,
      overrideLock: true,
    });
    if (wasPublished) {
      await api('POST', `/content/pages/${item.id}/publish`, { overrideLock: true });
    }
  }

  // 6c. Preorders (`preorders`)
  for (const item of await listAllContent('preorders')) {
    const wasPublished = item.status === 'published';
    const full = (await api('GET', `/content/preorders/${item.id}`)).item;
    const md = readMarkdown(`src/content/preorders/${item.slug}.md`);
    const cleaned = stripLegacySeo(full.data);
    const seo = {
      title: md.data.seo?.title || cleaned.title,
      description:
        md.data.seo?.description ||
        `${cleaned.title} — time-boxed custom Leftovers paintball jersey pre-order${cleaned.cause_name ? ` supporting ${cleaned.cause_name}` : ''}.`,
      noIndex: Boolean(md.data.seo?.noindex),
    };
    await api('PUT', `/content/preorders/${item.id}`, {
      data: cleaned,
      seo,
      overrideLock: true,
    });
    if (wasPublished) {
      await api('POST', `/content/preorders/${item.id}/publish`, { overrideLock: true });
    }
  }

  // 6d. Posts (`posts`) — assign Matt Engles Byline + Category + Tags + SEO
  const mattByline = savedBylines.get('matt-engles');
  for (const item of await listAllContent('posts')) {
    const wasPublished = item.status === 'published';
    const full = (await api('GET', `/content/posts/${item.id}`)).item;
    const md = readMarkdown(`src/content/posts/${item.slug}.md`);
    const cleaned = stripLegacySeo(full.data);
    const seo = {
      title: md.data.seo?.title || cleaned.title,
      description: (md.data.seo?.description || cleaned.summary || '').slice(0, 480),
      noIndex: Boolean(md.data.seo?.noindex),
    };
    const postTags = item.slug.includes('world-cup')
      ? ['nxl', 'world-cup', 'x-ball', '3v3', '5v5', '10v10', 'classic', 'youth', 'free-agents']
      : ['nxl'];

    await api('PUT', `/content/posts/${item.id}`, {
      data: cleaned,
      seo,
      bylines: mattByline ? [{ bylineId: mattByline.id, roleLabel: 'Founder' }] : [],
      taxonomies: {
        category: [md.data.category || 'recap'],
        tag: postTags,
      },
      overrideLock: true,
    });
    if (wasPublished) {
      await api('POST', `/content/posts/${item.id}/publish`, { overrideLock: true });
    }
  }

  // 6e. Events (`events`) — derive real league/format tags + SEO + publish
  function deriveEventTags(d) {
    const tags = new Set();
    const league = String(d.league || '').toLowerCase();
    const title = String(d.title || '').toLowerCase();
    if (league === 'nxl') tags.add('nxl');
    if (league === 'nxl europe') tags.add('nxl-europe');
    if (league === 'icpl') {
      tags.add('icpl');
      tags.add('classic');
      tags.add('10v10');
    }
    if (title.includes('world cup')) tags.add('world-cup');

    const divStrings = [
      ...(d.squads ?? []).map((s) => `${s.name ?? ''} ${s.division ?? ''}`),
      ...(d.fees ?? []).map((f) => `${f.format ?? ''} ${f.division ?? ''}`),
    ]
      .join(' ')
      .toLowerCase();

    if (divStrings.includes('x-ball') || divStrings.includes('xball')) tags.add('x-ball');
    if (divStrings.includes('5-man') || divStrings.includes('5v5')) tags.add('5v5');
    if (divStrings.includes('3-man') || divStrings.includes('3v3')) tags.add('3v3');
    if (divStrings.includes('10-man') || divStrings.includes('10v10')) tags.add('10v10');
    if (divStrings.includes('classic') || divStrings.includes('mech')) tags.add('classic');
    if (divStrings.includes('youth')) tags.add('youth');

    const startYear = d.start_date ? new Date(d.start_date).getUTCFullYear() : 0;
    if (startYear >= 2026 && !d.closed_to_requests && d.status_override !== 'past') {
      tags.add('free-agents');
    }
    return [...tags];
  }

  for (const item of await listAllContent('events')) {
    const wasPublished = item.status === 'published';
    const full = (await api('GET', `/content/events/${item.id}`)).item;
    const d = full.data ?? {};
    const where = [d.city, d.region].filter(Boolean).join(', ');
    const seo = {
      title: d.title,
      description: (
        d.result_summary ||
        `${d.title}${where ? ` in ${where}` : ''} — The Leftovers tournament schedule, divisions, and squad details.`
      ).slice(0, 480),
      noIndex: false,
    };
    const eventTags = deriveEventTags(d);
    await api('PUT', `/content/events/${item.id}`, {
      seo,
      taxonomies: { tag: eventTags },
      overrideLock: true,
    });
    if (wasPublished) {
      await api('POST', `/content/events/${item.id}/publish`, { overrideLock: true });
    }
  }

  // 6f. Galleries (`galleries`) — derive real league/event tags
  function deriveGalleryTags(slug) {
    const s = String(slug || '').toLowerCase();
    if (s.includes('world-cup')) return ['nxl', 'world-cup', 'x-ball'];
    if (s.includes('icpl')) return ['icpl', 'classic', '10v10'];
    if (s.includes('nxl-europe')) return ['nxl-europe', 'x-ball'];
    if (
      s.includes('lone-star') ||
      s.includes('midwest') ||
      s.includes('sunshine-state') ||
      s.includes('tampa-bay')
    ) {
      return ['nxl', 'x-ball'];
    }
    return ['free-agents'];
  }

  for (const item of await listAllContent('galleries')) {
    const wasPublished = item.status === 'published';
    await api('PUT', `/content/galleries/${item.id}`, {
      taxonomies: { tag: deriveGalleryTags(item.slug) },
      overrideLock: true,
    });
    if (wasPublished) {
      await api('POST', `/content/galleries/${item.id}/publish`, { overrideLock: true });
    }
  }

  // -------------------------------------------------------------------------
  // 7. Reusable Sections (`/_emdash/api/sections`) & Widget Areas
  // -------------------------------------------------------------------------
  console.log('7/7 Creating reusable Portable Text Sections & Widget Areas...');
  const stepsMd = (rawSite.eventProcess?.steps ?? [])
    .map((s, idx) => `${idx + 1}. **${s.title}** — ${s.body}`)
    .join('\n');
  const feeNoteMd = rawSite.eventProcess?.feeNote ? `\n\n*${rawSite.eventProcess.feeNote}*` : '';

  const desiredSections = [
    {
      slug: 'how-signup-works',
      title: 'How Event Sign-Up Works',
      description: 'Four-step breakdown of how free-agent squad placement and shared event fees work.',
      keywords: ['signup', 'join', 'steps', 'fees', 'squad'],
      content: markdownToPortableText(
        `### How sign-up works\n\n${stepsMd}${feeNoteMd}`,
      ),
    },
    {
      slug: 'free-agent-cta',
      title: 'Free-Agent Roster Callout',
      description: 'Invite solo players and small groups to request a spot for upcoming tournaments.',
      keywords: ['join', 'roster', 'free agent', 'cta', 'app'],
      content: markdownToPortableText(
        `### Looking for a squad?\n\nSolo players, pairs, and partial lines are welcome. Check the [upcoming tournament schedule](/events) and [request a spot on a roster](/join) — we match players by division and format.`,
      ),
    },
    {
      slug: 'community-channels',
      title: 'Community Channels',
      description: 'Links to The Leftovers Facebook group, Instagram, and organizer email.',
      keywords: ['social', 'facebook', 'instagram', 'contact', 'community'],
      content: markdownToPortableText(
        `### Where the team hangs out\n\nEvent threads, roster calls, and jersey drops go out in the [Leftovers Facebook group](${rawSite.social?.facebookGroup ?? 'https://www.facebook.com/groups/763689549059173'}) and on [Instagram (@leftovers_pb)](${rawSite.social?.instagram ?? 'https://www.instagram.com/leftovers_pb/'}). Questions? [Reach out to the organizers](/contact).`,
      ),
    },
    {
      slug: 'jersey-drop-notes',
      title: 'Jersey Drop Sizing & Charity Note',
      description: 'Standard custom jersey customization, turnaround, and charity contribution note.',
      keywords: ['jersey', 'preorder', 'merch', 'sizing', 'charity'],
      content: markdownToPortableText(
        `### Custom jersey details\n\nEvery jersey is made to order in your chosen cut and size, with optional custom name and number on the back. Orders batch when the drop window closes, and a portion of every jersey sold goes directly to the drop's featured charity.`,
      ),
    },
  ];

  const existingSections = new Map(
    ((await api('GET', '/sections?limit=50')).items ?? []).map((s) => [s.slug, s]),
  );
  for (const sec of desiredSections) {
    if (existingSections.has(sec.slug)) {
      await api('PUT', `/sections/${sec.slug}`, {
        title: sec.title,
        description: sec.description,
        keywords: sec.keywords,
        content: sec.content,
      });
    } else {
      await api('POST', '/sections', sec);
    }
  }

  // Widget Areas (`footer-about`, `footer-links`, `blog-rail`)
  const desiredWidgetAreas = [
    {
      name: 'footer-about',
      label: 'Footer — Team Blurb',
      description: 'Short description under The Leftovers wordmark in the site footer.',
      widgets: [
        {
          type: 'content',
          content: markdownToPortableText(
            rawSite.footerNote ??
              'Open-roster paintball for solo players and small groups. Show up, squad up, play.',
          ),
        },
      ],
    },
    {
      name: 'footer-links',
      label: 'Footer — Navigation Columns',
      description: 'Menu columns rendered in the site footer.',
      widgets: [
        { type: 'menu', title: 'Explore', menuName: 'primary' },
        { type: 'menu', title: 'Info & Legal', menuName: 'footer' },
      ],
    },
    {
      name: 'blog-rail',
      label: 'Blog — Categories, Topics & Callout',
      description: 'Taxonomy pills and squad callout shown on blog posts and the /blog index.',
      widgets: [
        { type: 'component', title: 'Categories', componentId: 'core:categories' },
        { type: 'component', title: 'Topics & Leagues', componentId: 'core:tags' },
        {
          type: 'content',
          title: 'Want in on the next event?',
          content: markdownToPortableText(
            'Check the [upcoming schedule](/events) or [request a roster spot](/join) — solo players and small groups are always welcome.',
          ),
        },
      ],
    },
  ];

  const existingAreasRaw = await api('GET', '/widget-areas');
  const existingAreasList = Array.isArray(existingAreasRaw)
    ? existingAreasRaw
    : existingAreasRaw.items ?? existingAreasRaw.widgetAreas ?? [];
  const existingAreaMap = new Map(existingAreasList.map((a) => [a.name, a]));

  for (const area of desiredWidgetAreas) {
    if (!existingAreaMap.has(area.name)) {
      await api('POST', '/widget-areas', {
        name: area.name,
        label: area.label,
        description: area.description,
      });
    }
    const currentArea = await api('GET', `/widget-areas/${area.name}`);
    for (const w of currentArea.widgets ?? []) {
      await api('DELETE', `/widget-areas/${area.name}/widgets/${w.id}`);
    }
    for (const w of area.widgets) {
      await api('POST', `/widget-areas/${area.name}/widgets`, w);
    }
  }

  console.log('✅ EmDash Studio schema, Bylines, Taxonomies, SEO, Sections & Widgets synced!');
}

main()
  .catch((err) => {
    console.error('❌ Studio sync failed:', err);
    process.exitCode = 1;
  })
  .finally(() => {
    cleanupTempToken();
  });
