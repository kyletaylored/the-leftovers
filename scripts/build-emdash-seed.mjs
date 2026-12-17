#!/usr/bin/env node
/**
 * Converts all existing file-based content in `src/content/**` and
 * `src/data/site.yml` into `seed/seed.json` (plus copied local media under
 * `seed/assets/`), then validates the seed with EmDash's `validateSeed()`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { load as parseYaml } from 'js-yaml';
import { markdownToPortableText } from 'emdash/client';
import { validateSeed } from 'emdash/seed';

const ROOT = process.cwd();
const SEED_DIR = path.join(ROOT, 'seed');
const SEED_ASSETS = path.join(SEED_DIR, 'assets');

fs.mkdirSync(SEED_ASSETS, { recursive: true });

let keyCounter = 0;
const nextKey = (prefix = 'k') => `${prefix}_${(++keyCounter).toString(36)}`;

/** Clean empty strings/nulls so optional URL/datetime/select fields are omitted. */
function compact(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v) && v.length === 0) continue;
    out[k] = v;
  }
  return out;
}

/** Convert a Date or YYYY-MM-DD value to an ISO 8601 UTC string. */
function toIso(val) {
  if (!val) return undefined;
  if (val instanceof Date) return val.toISOString();
  const str = String(val).trim();
  if (!str) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return `${str}T00:00:00.000Z`;
  const d = new Date(str);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

/**
 * Copy a repo image (`/src/assets/img/...` or `@/assets/img/...`) into
 * `seed/assets/...` and return an EmDash `$media` seed descriptor.
 */
function mediaRef(repoPath, alt = '', caption) {
  if (!repoPath || typeof repoPath !== 'string') return undefined;
  const normalized = repoPath
    .replace(/^@\//, 'src/')
    .replace(/^\//, '');
  const absSrc = path.resolve(ROOT, normalized);
  // Image paths come from content files; never copy from outside the repo.
  if (!absSrc.startsWith(ROOT + path.sep)) {
    console.warn(`[seed] Skipping media path outside the repo: ${repoPath}`);
    return undefined;
  }
  if (!fs.existsSync(absSrc)) {
    console.warn(`[seed] Skipping missing media asset: ${repoPath}`);
    return undefined;
  }
  const relAsset = normalized.replace(/^src\/assets\/img\//, '');
  const destAbs = path.resolve(SEED_ASSETS, relAsset);
  // ...and never write outside seed/assets.
  if (!destAbs.startsWith(path.resolve(SEED_ASSETS) + path.sep)) {
    console.warn(`[seed] Skipping media path outside seed/assets: ${repoPath}`);
    return undefined;
  }
  fs.mkdirSync(path.dirname(destAbs), { recursive: true });
  if (!fs.existsSync(destAbs)) {
    fs.copyFileSync(absSrc, destAbs);
  }
  const seedRel = `assets/${relAsset.split(path.sep).join('/')}`;
  return {
    $media: {
      file: seedRel,
      alt: String(alt ?? ''),
      ...(caption ? { caption: String(caption) } : {}),
    },
  };
}

/** Parse a Markdown file with YAML frontmatter. */
function readMarkdown(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n');
  const match = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) return { data: {}, body: raw.trim() };
  return {
    data: parseYaml(match[1]) ?? {},
    body: match[2].trim(),
  };
}

/** Parse a YAML file. */
function readYaml(filePath) {
  return parseYaml(fs.readFileSync(filePath, 'utf8')) ?? {};
}

/** List content files in a folder matching extensions. */
function listFiles(relDir, exts) {
  const absDir = path.join(ROOT, relDir);
  if (!fs.existsSync(absDir)) return [];
  return fs
    .readdirSync(absDir)
    .filter((f) => exts.some((ext) => f.endsWith(ext)) && f.toLowerCase() !== 'readme.md')
    .sort()
    .map((f) => ({
      filename: f,
      slug: f.replace(/\.(md|ya?ml)$/i, '').toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
      fullPath: path.join(absDir, f),
    }));
}

function mdToPt(md) {
  const trimmed = (md ?? '').trim();
  if (!trimmed) return undefined;
  return markdownToPortableText(trimmed);
}

// ---------------------------------------------------------------------------
// 1. Block Types (all 15 components from BlockRenderer.astro)
// ---------------------------------------------------------------------------
const ctaRepeater = {
  slug: 'ctas',
  label: 'Buttons',
  type: 'repeater',
  validation: {
    maxItems: 4,
    subFields: [
      { slug: 'label', label: 'Button text', type: 'string', required: true },
      { slug: 'href', label: 'Link URL', type: 'url', required: true },
      {
        slug: 'variant',
        label: 'Style',
        type: 'select',
        options: ['primary', 'outline', 'gold', 'ghost'],
      },
    ],
  },
};

const toneField = {
  slug: 'tone',
  label: 'Background tone',
  type: 'select',
  defaultValue: 'base',
  validation: { options: ['base', 'alt', 'topo', 'sand', 'seigaiha'] },
};

const strokedIcons = [
  'calendar', 'jersey', 'check', 'chat', 'bell', 'phone', 'wallet', 'users',
  'lock', 'key', 'mail', 'pin', 'globe', 'trophy', 'leaderboard', 'search',
  'camera', 'lantern', 'chopsticks', 'sponsor',
];

const gallerySeedSlugs = listFiles('src/content/galleries', ['.yml', '.yaml'])
  .map((f) => ({ slug: f.slug, order: readYaml(f.fullPath).order ?? 100 }))
  .sort((a, b) => a.order - b.order)
  .map((g) => g.slug);

const blockTypes = [
  {
    slug: 'impact_band',
    label: 'Photo band (ImpactBand)',
    description: 'Full-bleed action photo fading into bold headline, optional stats, and buttons.',
    icon: 'image-square',
    category: 'Hero & Visual',
    currentVersion: 1,
    versions: [
      {
        version: 1,
        fields: [
          { slug: 'eyebrow', label: 'Kicker', type: 'string' },
          { slug: 'title', label: 'Headline', type: 'text', required: true },
          { slug: 'body', label: 'Body text', type: 'text' },
          { slug: 'image', label: 'Photo', type: 'image', required: true },
          {
            slug: 'stats',
            label: 'Stats',
            type: 'repeater',
            validation: {
              maxItems: 6,
              subFields: [
                { slug: 'value', label: 'Value', type: 'string', required: true },
                { slug: 'label', label: 'Label', type: 'string', required: true },
              ],
            },
          },
          ctaRepeater,
          { slug: 'ghost', label: 'Big background word', type: 'string' },
          { slug: 'align', label: 'Text side', type: 'select', defaultValue: 'left', validation: { options: ['left', 'right'] } },
          { slug: 'tone', label: 'Wash colour', type: 'select', defaultValue: 'ink', validation: { options: ['ink', 'crimson', 'forest'] } },
          { slug: 'treatment', label: 'Photo treatment', type: 'select', defaultValue: 'fade', validation: { options: ['fade', 'duotone'] } },
          { slug: 'wash', label: 'Photo fade', type: 'select', defaultValue: 'fade', validation: { options: ['fade', 'none'] } },
          { slug: 'backdrop', label: 'Backdrop behind text', type: 'select', defaultValue: 'auto', validation: { options: ['auto', 'none', 'scrim', 'panel'] } },
          { slug: 'shift', label: 'Slide photo sideways (-30 to 30)', type: 'integer', validation: { min: -30, max: 30 } },
          { slug: 'focus', label: 'Photo focus point (e.g. 70% 30%)', type: 'string' },
        ],
      },
    ],
  },
  {
    slug: 'statement',
    label: 'Big statement',
    description: 'Centred multi-line display statement with optional decorative rules.',
    icon: 'text-aa',
    category: 'Hero & Visual',
    currentVersion: 1,
    versions: [
      {
        version: 1,
        fields: [
          { slug: 'eyebrow', label: 'Kicker', type: 'string' },
          {
            slug: 'lines',
            label: 'Statement lines',
            type: 'repeater',
            validation: {
              minItems: 1,
              maxItems: 6,
              subFields: [{ slug: 'line', label: 'Line', type: 'string', required: true }],
            },
          },
          { slug: 'framed', label: 'Decorative rule above and below', type: 'boolean', defaultValue: false },
        ],
      },
    ],
  },
  {
    slug: 'gallery',
    label: 'Photo gallery slider',
    description: 'Interactive slideshow fed from a Photo Galleries entry.',
    icon: 'images',
    category: 'Hero & Visual',
    currentVersion: 1,
    versions: [
      {
        version: 1,
        fields: [
          {
            slug: 'gallery_slug',
            label: 'Photo gallery',
            type: 'select',
            required: true,
            defaultValue: 'game-day',
            validation: { options: gallerySeedSlugs },
          },
          { slug: 'layout', label: 'Layout', type: 'select', defaultValue: 'showcase', validation: { options: ['showcase', 'hero', 'peek', 'single'] } },
        ],
      },
    ],
  },
  {
    slug: 'two_column',
    label: 'Photo and text (TwoColumn)',
    description: 'Boxed image alongside paragraphs, numbered steps, and action buttons.',
    icon: 'columns',
    category: 'Layout & Copy',
    currentVersion: 1,
    versions: [
      {
        version: 1,
        fields: [
          { slug: 'eyebrow', label: 'Kicker', type: 'string' },
          { slug: 'title', label: 'Heading', type: 'string', required: true },
          { slug: 'body', label: 'Body text', type: 'text' },
          { slug: 'image', label: 'Photo', type: 'image' },
          {
            slug: 'steps',
            label: 'Numbered steps',
            type: 'repeater',
            validation: {
              maxItems: 8,
              subFields: [
                { slug: 'lead', label: 'Bold lead-in', type: 'string', required: true },
                { slug: 'text', label: 'Sentence', type: 'string', required: true },
              ],
            },
          },
          ctaRepeater,
          { slug: 'image_side', label: 'Photo side', type: 'select', defaultValue: 'right', validation: { options: ['left', 'right'] } },
          toneField,
        ],
      },
    ],
  },
  {
    slug: 'feature_row',
    label: 'Feature row',
    description: 'Media + copy row with optional phone or browser screenshot frame.',
    icon: 'browser',
    category: 'Layout & Copy',
    currentVersion: 1,
    versions: [
      {
        version: 1,
        fields: [
          { slug: 'eyebrow', label: 'Kicker', type: 'string' },
          { slug: 'title', label: 'Heading', type: 'string', required: true },
          { slug: 'body', label: 'Body text', type: 'text', required: true },
          { slug: 'image', label: 'Photo or screenshot', type: 'image' },
          { slug: 'cta_label', label: 'Button text', type: 'string' },
          { slug: 'cta_href', label: 'Button link', type: 'url' },
          { slug: 'reverse', label: 'Photo on the right', type: 'boolean', defaultValue: false },
          { slug: 'frame', label: 'Display frame', type: 'select', defaultValue: 'none', validation: { options: ['none', 'phone', 'browser'] } },
          { slug: 'frame_label', label: 'Browser bar address', type: 'string' },
        ],
      },
    ],
  },
  {
    slug: 'three_column',
    label: 'Three columns',
    description: 'Grid of icon + title + text cards.',
    icon: 'squares-four',
    category: 'Layout & Copy',
    currentVersion: 1,
    versions: [
      {
        version: 1,
        fields: [
          { slug: 'eyebrow', label: 'Kicker', type: 'string' },
          { slug: 'title', label: 'Section heading', type: 'string' },
          {
            slug: 'items',
            label: 'Columns',
            type: 'repeater',
            validation: {
              minItems: 1,
              maxItems: 12,
              subFields: [
                { slug: 'title', label: 'Title', type: 'string', required: true },
                { slug: 'body', label: 'Text', type: 'text', required: true },
                { slug: 'icon', label: 'Icon', type: 'select', options: strokedIcons },
              ],
            },
          },
          { slug: 'layout', label: 'Layout', type: 'select', defaultValue: 'card', validation: { options: ['card', 'inline', 'centered'] } },
          { slug: 'icon_style', label: 'Icon style', type: 'select', defaultValue: 'tile', validation: { options: ['tile', 'circle'] } },
          toneField,
        ],
      },
    ],
  },
  {
    slug: 'prose',
    label: 'Rich text section',
    description: 'Titled prose section for story copy and paragraphs.',
    icon: 'article',
    category: 'Layout & Copy',
    currentVersion: 1,
    versions: [
      {
        version: 1,
        fields: [
          { slug: 'eyebrow', label: 'Kicker', type: 'string' },
          { slug: 'title', label: 'Heading', type: 'string' },
          { slug: 'body', label: 'Content', type: 'portableText', required: true },
          toneField,
        ],
      },
    ],
  },
  {
    slug: 'quote',
    label: 'Pull quote',
    description: 'Featured quote, standalone or over a full-bleed photo.',
    icon: 'quotes',
    category: 'Layout & Copy',
    currentVersion: 1,
    versions: [
      {
        version: 1,
        fields: [
          { slug: 'eyebrow', label: 'Kicker', type: 'string' },
          { slug: 'title', label: 'Section heading', type: 'string' },
          { slug: 'quote', label: 'Quote', type: 'text', required: true },
          { slug: 'cite', label: 'Who said it', type: 'string', required: true },
          { slug: 'source', label: 'Where or when', type: 'string' },
          { slug: 'source_url', label: 'Source link', type: 'url' },
          { slug: 'image', label: 'Optional background photo', type: 'image' },
          { slug: 'align', label: 'Quote side (with photo)', type: 'select', defaultValue: 'left', validation: { options: ['left', 'right'] } },
          { slug: 'shift', label: 'Slide photo sideways (-30 to 30)', type: 'integer', validation: { min: -30, max: 30 } },
          { slug: 'focus', label: 'Photo focus point', type: 'string' },
          toneField,
        ],
      },
    ],
  },
  {
    slug: 'announcement',
    label: 'Announcement panel',
    description: 'Boxed callout panel with optional league logo strip.',
    icon: 'megaphone',
    category: 'Conversion & Dynamic',
    currentVersion: 1,
    versions: [
      {
        version: 1,
        fields: [
          { slug: 'eyebrow', label: 'Kicker', type: 'string' },
          { slug: 'section_title', label: 'Section heading', type: 'string' },
          { slug: 'heading', label: 'Panel heading', type: 'string', required: true },
          { slug: 'body', label: 'Body text', type: 'text' },
          ctaRepeater,
          { slug: 'show_leagues', label: 'Show league logos', type: 'boolean', defaultValue: false },
          { slug: 'leagues_label', label: 'League row label', type: 'string' },
          toneField,
        ],
      },
    ],
  },
  {
    slug: 'cta_strip',
    label: 'Call to action strip',
    description: 'Full-width crimson or forest banner with buttons.',
    icon: 'lightning',
    category: 'Conversion & Dynamic',
    currentVersion: 1,
    versions: [
      {
        version: 1,
        fields: [
          { slug: 'eyebrow', label: 'Kicker', type: 'string' },
          { slug: 'title', label: 'Heading', type: 'string', required: true },
          { slug: 'body', label: 'Body text', type: 'text' },
          ctaRepeater,
          { slug: 'tone', label: 'Strip colour', type: 'select', defaultValue: 'crimson', validation: { options: ['crimson', 'forest'] } },
        ],
      },
    ],
  },
  {
    slug: 'newsletter',
    label: 'Newsletter signup',
    description: 'Mailing-list signup block.',
    icon: 'envelope-simple',
    category: 'Conversion & Dynamic',
    currentVersion: 1,
    versions: [
      {
        version: 1,
        fields: [
          { slug: 'eyebrow', label: 'Kicker', type: 'string' },
          { slug: 'title', label: 'Heading', type: 'string' },
          { slug: 'body', label: 'Body text', type: 'text' },
          toneField,
        ],
      },
    ],
  },
  {
    slug: 'team',
    label: 'Team members',
    description: 'Displays organizer profiles from Bylines (where "Show in Team Members Block" is enabled).',
    icon: 'users-three',
    category: 'Conversion & Dynamic',
    currentVersion: 1,
    versions: [
      {
        version: 1,
        fields: [
          { slug: 'eyebrow', label: 'Kicker', type: 'string' },
          { slug: 'title', label: 'Heading', type: 'string' },
          toneField,
        ],
      },
    ],
  },
  {
    slug: 'faq',
    label: 'FAQ accordion',
    description: 'Displays all questions from the FAQs collection.',
    icon: 'question',
    category: 'Conversion & Dynamic',
    currentVersion: 1,
    versions: [
      {
        version: 1,
        fields: [
          { slug: 'eyebrow', label: 'Kicker', type: 'string' },
          { slug: 'title', label: 'Heading', type: 'string' },
          toneField,
        ],
      },
    ],
  },
  {
    slug: 'posts',
    label: 'Latest blog posts',
    description: 'Newest published blog posts (hidden until at least one post is published).',
    icon: 'newspaper',
    category: 'Conversion & Dynamic',
    currentVersion: 1,
    versions: [
      {
        version: 1,
        fields: [
          { slug: 'eyebrow', label: 'Kicker', type: 'string' },
          { slug: 'title', label: 'Heading', type: 'string' },
          { slug: 'count', label: 'Number of posts (1-6)', type: 'integer', defaultValue: 3, validation: { min: 1, max: 6 } },
          { slug: 'layout', label: 'Layout', type: 'select', defaultValue: 'cards', validation: { options: ['cards', 'list'] } },
          toneField,
        ],
      },
    ],
  },
  {
    slug: 'divider',
    label: 'Brand divider',
    description: 'Themed ornamental horizontal rule between blocks.',
    icon: 'minus',
    category: 'Layout & Copy',
    currentVersion: 1,
    versions: [
      {
        version: 1,
        fields: [
          { slug: 'ornament', label: 'Ornament', type: 'select', defaultValue: 'peaks', validation: { options: ['peaks', 'field', 'cloud'] } },
          { slug: 'spacing', label: 'Vertical spacing', type: 'select', defaultValue: 'md', validation: { options: ['sm', 'md', 'lg'] } },
        ],
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// 2. Collections & Relations
// ---------------------------------------------------------------------------
const relations = [
  {
    slug: 'post_related_event',
    parentCollection: 'posts',
    childCollection: 'events',
    parentLabel: 'Recap posts',
    parentLabelSingular: 'Recap post',
    childLabel: 'Event',
    childLabelSingular: 'Event',
    maxChildrenPerParent: 1,
  },
];

const collections = [
  {
    slug: 'landing',
    label: 'Landing Pages',
    labelSingular: 'Landing Page',
    description: 'Component-built pages composed from visual blocks (including the live Homepage).',
    icon: 'layout',
    sortOrder: 1,
    supports: ['drafts', 'revisions', 'preview', 'search', 'seo'],
    urlPattern: '/{slug}',
    titleField: 'title',
    fields: [
      { slug: 'title', label: 'Page title', type: 'string', required: true, searchable: true },
      {
        slug: 'hero_variant',
        label: 'Hero style',
        type: 'select',
        defaultValue: 'brand',
        validation: { options: ['ornate', 'brand', 'image', 'text'] },
      },
      { slug: 'hero_title', label: 'Hero heading (Photo/Text styles)', type: 'string', searchable: true },
      { slug: 'hero_tagline', label: 'Hero tagline (use / to split)', type: 'string', searchable: true },
      { slug: 'hero_image', label: 'Hero background photo', type: 'image' },
      { slug: 'hero_animate', label: 'Gentle hero background motion', type: 'boolean', defaultValue: false },
      {
        slug: 'hero_ctas',
        label: 'Hero buttons',
        type: 'repeater',
        validation: {
          maxItems: 4,
          subFields: [
            { slug: 'label', label: 'Button text', type: 'string', required: true },
            { slug: 'href', label: 'Link URL', type: 'url', required: true },
            { slug: 'variant', label: 'Style', type: 'select', options: ['primary', 'outline', 'gold', 'ghost'] },
          ],
        },
      },
      {
        slug: 'sections',
        label: 'Page sections',
        type: 'blocks',
        validation: {
          allowedTypes: blockTypes.map((b) => b.slug),
          maxItems: 40,
        },
      },
    ],
  },
  {
    slug: 'posts',
    label: 'Blog Posts',
    labelSingular: 'Blog Post',
    description: 'Event recaps, announcements, gear, and training articles.',
    icon: 'article',
    sortOrder: 2,
    supports: ['drafts', 'revisions', 'preview', 'search', 'seo'],
    urlPattern: '/blog/{slug}',
    titleField: 'title',
    dateField: 'publish_date',
    admin: { listColumns: ['featured', 'publish_date'] },
    fields: [
      { slug: 'title', label: 'Title', type: 'string', required: true, searchable: true },
      { slug: 'summary', label: 'Summary (under 200 chars)', type: 'text', required: true, searchable: true, validation: { maxLength: 200 } },
      { slug: 'publish_date', label: 'Publish date', type: 'datetime', required: true, indexed: true },
      { slug: 'updated_date', label: 'Updated date', type: 'datetime' },
      { slug: 'cover', label: 'Cover photo', type: 'image' },
      { slug: 'featured', label: 'Feature at top of /blog', type: 'boolean', defaultValue: false, indexed: true },
      { slug: 'related_event', label: 'Event (for recaps)', type: 'reference', validation: { relation: 'post_related_event' } },
      { slug: 'content', label: 'Post body', type: 'portableText', searchable: true },
    ],
  },
  {
    slug: 'pages',
    label: 'Page Copy',
    labelSingular: 'Page',
    description: 'Headers, intros, hero photos, and prose copy for fixed routes (Events, Join, Contact, Legal…).',
    icon: 'file-text',
    sortOrder: 3,
    supports: ['drafts', 'revisions', 'search', 'seo'],
    urlPattern: '/{slug}',
    titleField: 'title',
    admin: { listColumns: ['eyebrow'] },
    fields: [
      { slug: 'title', label: 'Page title', type: 'string', required: true, searchable: true },
      { slug: 'eyebrow', label: 'Eyebrow / kicker', type: 'string' },
      { slug: 'intro', label: 'Intro paragraph', type: 'text', searchable: true },
      {
        slug: 'hero_images',
        label: 'Hero backdrop photos',
        type: 'repeater',
        validation: {
          maxItems: 6,
          subFields: [{ slug: 'image', label: 'Photo', type: 'image', required: true }],
        },
      },
      {
        slug: 'summary_points',
        label: 'Short-version summary bullets',
        type: 'repeater',
        validation: {
          maxItems: 10,
          subFields: [{ slug: 'point', label: 'Point', type: 'string', required: true }],
        },
      },
      { slug: 'content', label: 'Body copy', type: 'portableText', searchable: true },
      {
        slug: 'sections',
        label: 'Extra page sections',
        type: 'blocks',
        validation: { allowedTypes: blockTypes.map((b) => b.slug), maxItems: 20 },
      },
    ],
  },
  {
    slug: 'events',
    label: 'Events',
    labelSingular: 'Event',
    description: 'Tournaments (upcoming/past is derived automatically from the dates).',
    icon: 'calendar-blank',
    sortOrder: 4,
    group: 'Team & Schedule',
    supports: ['drafts', 'revisions', 'search', 'seo'],
    urlPattern: '/events',
    titleField: 'title',
    dateField: 'start_date',
    admin: { listColumns: ['league', 'start_date', 'city'] },
    fields: [
      { slug: 'title', label: 'Event name (include year)', type: 'string', required: true, searchable: true },
      { slug: 'league', label: 'League / series tag', type: 'string', searchable: true, indexed: true },
      { slug: 'start_date', label: 'Start date', type: 'datetime', required: true, indexed: true },
      { slug: 'end_date', label: 'End date', type: 'datetime' },
      { slug: 'venue', label: 'Venue', type: 'string', searchable: true },
      { slug: 'street', label: 'Street address', type: 'string' },
      { slug: 'city', label: 'City', type: 'string', searchable: true },
      { slug: 'region', label: 'State / region', type: 'string' },
      { slug: 'postal_code', label: 'Postal / ZIP code', type: 'string' },
      { slug: 'country', label: 'Country code', type: 'string', defaultValue: 'US' },
      { slug: 'map_url', label: 'Map link', type: 'url' },
      { slug: 'event_url', label: 'League event page', type: 'url' },
      { slug: 'fee_early', label: 'Early fee deadline', type: 'datetime' },
      { slug: 'fee_regular', label: 'Regular fee deadline', type: 'datetime' },
      { slug: 'fee_late', label: 'Late fee deadline', type: 'datetime' },
      { slug: 'closed_to_requests', label: 'Closed to new players', type: 'boolean', defaultValue: false },
      {
        slug: 'fees',
        label: 'League fees (per team)',
        type: 'repeater',
        validation: {
          maxItems: 20,
          subFields: [
            { slug: 'format', label: 'Format', type: 'string', required: true },
            { slug: 'division', label: 'Division', type: 'string', required: true },
            { slug: 'early', label: 'Early fee', type: 'integer', required: true },
            { slug: 'regular', label: 'Regular fee', type: 'integer', required: true },
            { slug: 'late', label: 'Late fee', type: 'integer', required: true },
          ],
        },
      },
      {
        slug: 'squads',
        label: 'Squads entered',
        type: 'repeater',
        validation: {
          maxItems: 40,
          subFields: [
            { slug: 'name', label: 'Squad name', type: 'string', required: true },
            { slug: 'division', label: 'Division', type: 'string', required: true },
            { slug: 'place', label: 'Final place', type: 'integer' },
            { slug: 'field_size', label: 'Teams in division', type: 'integer' },
          ],
        },
      },
      { slug: 'status_override', label: 'Status override (optional)', type: 'select', validation: { options: ['upcoming', 'past'] } },
      { slug: 'cover', label: 'Cover photo', type: 'image' },
      { slug: 'placement', label: 'Best finish override', type: 'string' },
      { slug: 'result_summary', label: 'Result summary', type: 'text', searchable: true },
      { slug: 'notes', label: 'Notes', type: 'portableText', searchable: true },
    ],
  },
  {
    slug: 'galleries',
    label: 'Photo Galleries',
    labelSingular: 'Gallery',
    description: 'Event and season photo sets shown on /gallery and in landing-page sliders.',
    icon: 'images',
    sortOrder: 5,
    group: 'Team & Schedule',
    supports: ['revisions'],
    titleField: 'title',
    admin: { listColumns: ['sort_order'] },
    fields: [
      { slug: 'title', label: 'Gallery title', type: 'string', required: true },
      { slug: 'sort_order', label: 'Sort order (lower first)', type: 'integer', defaultValue: 100, indexed: true },
      {
        slug: 'photos',
        label: 'Photos',
        type: 'repeater',
        validation: {
          maxItems: 100,
          subFields: [
            { slug: 'image', label: 'Photo', type: 'image', required: true },
            { slug: 'caption', label: 'Headline / caption', type: 'string' },
            { slug: 'kicker', label: 'Kicker override', type: 'string' },
          ],
        },
      },
    ],
  },
  {
    slug: 'videos',
    label: 'Videos',
    labelSingular: 'Video',
    description: 'Self-hosted team videos with WebVTT captions.',
    icon: 'video-camera',
    sortOrder: 6,
    group: 'Team & Schedule',
    supports: ['revisions'],
    titleField: 'title',
    admin: { listColumns: ['show_on_home', 'upload_date'] },
    fields: [
      { slug: 'title', label: 'Title', type: 'string', required: true },
      { slug: 'description', label: 'Description', type: 'text', required: true },
      { slug: 'video_url', label: 'Video path (e.g. /video/promo.mp4)', type: 'url', required: true },
      { slug: 'poster', label: 'Poster image', type: 'image', required: true },
      { slug: 'captions_url', label: 'Captions path (.vtt)', type: 'url' },
      { slug: 'captions_lang', label: 'Captions language', type: 'string', defaultValue: 'en' },
      { slug: 'captions_on', label: 'Captions on at start', type: 'boolean', defaultValue: true },
      { slug: 'upload_date', label: 'Upload date', type: 'datetime', required: true },
      { slug: 'show_on_home', label: 'Show on home page', type: 'boolean', defaultValue: false, indexed: true },
      { slug: 'sort_order', label: 'Sort order', type: 'integer', defaultValue: 100, indexed: true },
    ],
  },
  {
    slug: 'faqs',
    label: 'FAQs',
    labelSingular: 'FAQ',
    description: 'Frequently asked questions shown on /join and in FAQ blocks.',
    icon: 'question',
    sortOrder: 7,
    group: 'Team & Schedule',
    supports: ['revisions', 'search'],
    titleField: 'question',
    admin: { listColumns: ['sort_order'] },
    fields: [
      { slug: 'question', label: 'Question', type: 'string', required: true, searchable: true },
      { slug: 'answer', label: 'Answer', type: 'text', required: true, searchable: true },
      { slug: 'sort_order', label: 'Sort order', type: 'integer', defaultValue: 100, indexed: true },
    ],
  },
  {
    slug: 'preorders',
    label: 'Pre-Order Drops',
    labelSingular: 'Pre-Order Drop',
    description: 'Time-boxed custom jersey drops with on-site order forms.',
    icon: 't-shirt',
    sortOrder: 9,
    group: 'Shop & Partners',
    supports: ['drafts', 'revisions', 'preview', 'search', 'seo'],
    urlPattern: '/preorder/{slug}',
    titleField: 'title',
    admin: { listColumns: ['drop_status', 'price', 'closes_at'] },
    fields: [
      { slug: 'title', label: 'Drop name', type: 'string', required: true, searchable: true },
      { slug: 'eyebrow', label: 'Kicker', type: 'string' },
      { slug: 'drop_status', label: 'Drop status', type: 'select', defaultValue: 'draft', validation: { options: ['draft', 'open', 'closed', 'fulfilled'] } },
      { slug: 'closes_at', label: 'Orders close', type: 'datetime', required: true, indexed: true },
      { slug: 'price', label: 'Price per jersey', type: 'number', required: true },
      { slug: 'currency', label: 'Currency', type: 'string', defaultValue: 'USD' },
      { slug: 'price_note', label: 'Price note', type: 'string' },
      {
        slug: 'variants',
        label: 'Jersey versions',
        type: 'repeater',
        validation: {
          minItems: 1,
          maxItems: 12,
          subFields: [
            { slug: 'name', label: 'Version name', type: 'string', required: true },
            { slug: 'description', label: 'Description', type: 'text' },
            { slug: 'image', label: 'Mockup image', type: 'image' },
            { slug: 'form_value', label: 'Google Form option text', type: 'string' },
          ],
        },
      },
      {
        slug: 'sizes',
        label: 'Sizes offered',
        type: 'repeater',
        validation: {
          minItems: 1,
          maxItems: 16,
          subFields: [{ slug: 'size', label: 'Size', type: 'string', required: true }],
        },
      },
      {
        slug: 'delivery_options',
        label: 'Delivery options',
        type: 'repeater',
        validation: {
          maxItems: 8,
          subFields: [{ slug: 'option', label: 'Option', type: 'string', required: true }],
        },
      },
      { slug: 'name_on_back', label: 'Collect name on back', type: 'boolean', defaultValue: true },
      { slug: 'number_on_back', label: 'Collect number on back', type: 'boolean', defaultValue: true },
      { slug: 'cause_name', label: 'Charity / cause name', type: 'string' },
      { slug: 'cause_url', label: 'Charity website', type: 'url' },
      { slug: 'cause_donation_per_unit', label: 'Donation per jersey', type: 'number' },
      { slug: 'cause_goal_units', label: 'Goal (jerseys)', type: 'integer' },
      { slug: 'cause_units_sold', label: 'Jerseys sold so far', type: 'integer', defaultValue: 0 },
      {
        slug: 'payment_methods',
        label: 'Payment methods',
        type: 'repeater',
        validation: {
          maxItems: 10,
          subFields: [
            { slug: 'label', label: 'Method', type: 'string', required: true },
            { slug: 'handle', label: 'Handle / details', type: 'string' },
          ],
        },
      },
      { slug: 'pitch', label: 'The pitch', type: 'portableText', searchable: true },
    ],
  },
  {
    slug: 'products',
    label: 'Shop Items',
    labelSingular: 'Shop Item',
    description: 'Evergreen merch teaser cards linking out to Bonfire / Fourthwall.',
    icon: 'shopping-bag',
    sortOrder: 10,
    group: 'Shop & Partners',
    supports: ['revisions'],
    titleField: 'name',
    admin: { listColumns: ['price', 'item_status', 'sort_order'] },
    fields: [
      { slug: 'name', label: 'Product name', type: 'string', required: true },
      { slug: 'blurb', label: 'Description', type: 'text' },
      { slug: 'image', label: 'Product image', type: 'image' },
      { slug: 'price', label: 'Price', type: 'number', required: true },
      { slug: 'currency', label: 'Currency', type: 'string', defaultValue: 'USD' },
      { slug: 'buy_url', label: 'External buy URL', type: 'url', required: true },
      { slug: 'item_status', label: 'Status', type: 'select', defaultValue: 'available', validation: { options: ['available', 'pre-order', 'sold-out'] } },
      { slug: 'preorder_closes', label: 'Pre-order closes', type: 'datetime' },
      { slug: 'sort_order', label: 'Sort order', type: 'integer', defaultValue: 100, indexed: true },
    ],
  },
  {
    slug: 'sponsors',
    label: 'Sponsors',
    labelSingular: 'Sponsor',
    description: 'Team partners shown in the site-wide SponsorBand and on Contact.',
    icon: 'handshake',
    sortOrder: 11,
    group: 'Shop & Partners',
    supports: ['revisions'],
    titleField: 'name',
    admin: { listColumns: ['tier'] },
    fields: [
      { slug: 'name', label: 'Sponsor name', type: 'string', required: true },
      { slug: 'logo', label: 'Logo', type: 'image' },
      { slug: 'url', label: 'Website', type: 'url' },
      { slug: 'tier', label: 'Tier', type: 'select', defaultValue: 'supporting', validation: { options: ['title', 'gold', 'supporting'] } },
    ],
  },
  {
    slug: 'site_config',
    label: 'Team & Site Config',
    labelSingular: 'Site Config',
    description: 'Team settings: header CTA, join process, leagues, form endpoints, and analytics.',
    icon: 'gear',
    sortOrder: 12,
    routable: false,
    admin: { quickCreate: false },
    supports: ['revisions'],
    titleField: 'home_title',
    fields: [
      { slug: 'home_title', label: 'Homepage search title', type: 'string' },
      { slug: 'default_description', label: 'Default meta description', type: 'text', required: true },
      { slug: 'established', label: 'Established (year)', type: 'integer', defaultValue: 2022 },
      { slug: 'home_base', label: 'Home base', type: 'string' },
      { slug: 'footer_note', label: 'Footer note', type: 'text' },
      { slug: 'primary_cta_label', label: 'Header CTA label', type: 'string', defaultValue: 'Join a squad' },
      { slug: 'primary_cta_href', label: 'Header CTA link', type: 'url', defaultValue: '/join' },
      { slug: 'contact_email', label: 'Contact email', type: 'string' },
      { slug: 'tiktok_url', label: 'TikTok URL', type: 'url' },
      { slug: 'discord_url', label: 'Discord invite URL', type: 'url' },
      { slug: 'discord_server_id', label: 'Discord server ID', type: 'string' },
      {
        slug: 'leagues',
        label: 'Leagues we play in',
        type: 'repeater',
        validation: {
          maxItems: 10,
          subFields: [
            { slug: 'name', label: 'League name', type: 'string', required: true },
            { slug: 'logo', label: 'Logo', type: 'image', required: true },
          ],
        },
      },
      {
        slug: 'event_process_steps',
        label: 'How event sign-up works (steps)',
        type: 'repeater',
        validation: {
          maxItems: 8,
          subFields: [
            { slug: 'title', label: 'Step title', type: 'string', required: true },
            { slug: 'body', label: 'Details', type: 'text', required: true },
          ],
        },
      },
      { slug: 'fee_note', label: 'Note under fee table', type: 'text' },
      { slug: 'join_app_url', label: 'Player app URL (/join)', type: 'url' },
      { slug: 'join_app_title', label: 'Player app CTA heading', type: 'string' },
      { slug: 'join_app_body', label: 'Player app CTA text', type: 'text' },
      { slug: 'join_app_button', label: 'Player app button label', type: 'string' },
      { slug: 'join_provider', label: 'Fallback join form provider', type: 'string' },
      { slug: 'join_endpoint', label: 'Fallback join form endpoint', type: 'url' },
      {
        slug: 'join_events',
        label: 'Join form event choices',
        type: 'repeater',
        validation: {
          maxItems: 20,
          subFields: [{ slug: 'label', label: 'Event name', type: 'string', required: true }],
        },
      },
      {
        slug: 'join_payment_methods',
        label: 'Join form payment methods',
        type: 'repeater',
        validation: {
          maxItems: 10,
          subFields: [
            { slug: 'label', label: 'Method', type: 'string', required: true },
            { slug: 'handle', label: 'Handle', type: 'string' },
          ],
        },
      },
      { slug: 'join_field_map', label: 'Join Google Form field map', type: 'json' },
      { slug: 'preorder_provider', label: 'Pre-order form provider', type: 'string' },
      { slug: 'preorder_endpoint', label: 'Pre-order form endpoint', type: 'url' },
      { slug: 'preorder_turnstile_key', label: 'Turnstile site key', type: 'string' },
      { slug: 'preorder_field_map', label: 'Pre-order Google Form field map', type: 'json' },
      { slug: 'mailing_list_provider', label: 'Mailing list provider', type: 'string' },
      { slug: 'mailing_list_action', label: 'Mailing list form action URL', type: 'url' },
      { slug: 'mailing_list_email_field', label: 'Mailing list email field', type: 'string', defaultValue: 'email' },
      { slug: 'shop_bonfire_url', label: 'Bonfire store URL', type: 'url' },
      { slug: 'shop_always_open_url', label: 'Always-open store URL', type: 'url' },
      { slug: 'gtm_id', label: 'Google Tag Manager ID', type: 'string' },
      { slug: 'ai_crawlers', label: 'AI crawler policy', type: 'select', defaultValue: 'allow', validation: { options: ['allow', 'search-only', 'block'] } },
      { slug: 'facebook_plugin_enabled', label: 'Enable Facebook Page plugin', type: 'boolean', defaultValue: false },
      { slug: 'facebook_page_url', label: 'Facebook Page URL', type: 'url' },
      { slug: 'instagram_provider', label: 'Instagram widget provider', type: 'string' },
      { slug: 'instagram_script_src', label: 'Instagram widget script URL', type: 'url' },
      { slug: 'instagram_element_class', label: 'Instagram widget element class', type: 'string' },
      { slug: 'datadog_rum', label: 'Datadog RUM config', type: 'json' },
    ],
  },
];

// ---------------------------------------------------------------------------
// 3. Load & Transform All Existing Content
// ---------------------------------------------------------------------------
const rawSite = readYaml(path.join(ROOT, 'src/data/site.yml'));

// Organizers (Bylines)
const bylines = [];
for (const file of listFiles('src/content/team', ['.md'])) {
  const { data, body } = readMarkdown(file.fullPath);
  if (data.photo) {
    // Ensure organizer portrait is copied into seed/assets/ so media library includes it
    mediaRef(data.photo, data.photoAlt || data.name);
  }
  bylines.push(
    compact({
      id: `byline-${file.slug}`,
      slug: file.slug,
      displayName: data.name,
      bio: body || undefined,
      websiteUrl: data.socials?.website,
      isGuest: false,
    }),
  );
}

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

  const startYear = d.startDate ? new Date(toIso(d.startDate)).getUTCFullYear() : 0;
  if (startYear >= 2026 && !d.closedToRequests && d.status !== 'past') {
    tags.add('free-agents');
  }
  return [...tags];
}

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

// Events
const eventEntries = [];
for (const file of listFiles('src/content/events', ['.md'])) {
  const { data, body } = readMarkdown(file.fullPath);
  eventEntries.push({
    id: `event-${file.slug}`,
    slug: file.slug,
    status: 'published',
    data: compact({
      title: data.title,
      league: data.league,
      start_date: toIso(data.startDate),
      end_date: toIso(data.endDate),
      venue: data.location?.venue,
      street: data.location?.street,
      city: data.location?.city,
      region: data.location?.region,
      postal_code: data.location?.postalCode,
      country: data.location?.country ?? (data.location ? 'US' : undefined),
      map_url: data.location?.mapUrl,
      event_url: data.eventUrl,
      fee_early: toIso(data.feeDeadlines?.early),
      fee_regular: toIso(data.feeDeadlines?.regular),
      fee_late: toIso(data.feeDeadlines?.late),
      closed_to_requests: Boolean(data.closedToRequests),
      fees: (data.fees ?? []).map((f) => ({
        format: f.format,
        division: f.division,
        early: Number(f.early),
        regular: Number(f.regular),
        late: Number(f.late),
      })),
      squads: (data.squads ?? []).map((s) =>
        compact({
          name: s.name,
          division: s.division,
          place: s.place !== undefined ? Number(s.place) : undefined,
          field_size: s.fieldSize !== undefined ? Number(s.fieldSize) : undefined,
        })
      ),
      status_override: data.status,
      cover: mediaRef(data.cover, data.coverAlt || data.title),
      placement: data.placement,
      result_summary: data.resultSummary,
      notes: mdToPt(body),
    }),
    taxonomies: {
      tag: deriveEventTags(data),
    },
  });
}

// Galleries
const galleryEntries = [];
for (const file of listFiles('src/content/galleries', ['.yml', '.yaml'])) {
  const data = readYaml(file.fullPath);
  const photos = (data.photos ?? [])
    .map((p) => {
      const img = mediaRef(p.image, p.alt, p.caption);
      if (!img) return null;
      return compact({
        image: img,
        caption: p.caption,
        kicker: p.kicker,
      });
    })
    .filter(Boolean);
  galleryEntries.push({
    id: `gallery-${file.slug}`,
    slug: file.slug,
    status: 'published',
    data: compact({
      title: data.title,
      sort_order: data.order ?? 100,
      photos,
    }),
    taxonomies: {
      tag: deriveGalleryTags(file.slug),
    },
  });
}

// Videos
const videoEntries = [];
for (const file of listFiles('src/content/videos', ['.yml', '.yaml'])) {
  const data = readYaml(file.fullPath);
  const poster = mediaRef(data.poster, data.posterAlt || data.title);
  if (!poster) continue;
  videoEntries.push({
    id: `video-${file.slug}`,
    slug: file.slug,
    status: 'published',
    data: compact({
      title: data.title,
      description: data.description,
      video_url: data.file,
      poster,
      captions_url: data.captions,
      captions_lang: data.captionsLang ?? 'en',
      captions_on: data.captionsOn !== false,
      upload_date: toIso(data.uploadDate),
      show_on_home: Boolean(data.showOnHome),
      sort_order: data.order ?? 100,
    }),
  });
}

// FAQs
const rawFaqs = readYaml(path.join(ROOT, 'src/content/faqs.yml'));
const faqEntries = (Array.isArray(rawFaqs) ? rawFaqs : []).map((faq) => ({
  id: `faq-${faq.id}`,
  slug: faq.id,
  status: 'published',
  data: {
    question: faq.question,
    answer: faq.answer,
    sort_order: faq.order ?? 100,
  },
}));

// Sponsors
const sponsorEntries = [];
for (const file of listFiles('src/content/sponsors', ['.yml', '.yaml'])) {
  const data = readYaml(file.fullPath);
  sponsorEntries.push({
    id: `sponsor-${file.slug}`,
    slug: file.slug,
    status: 'published',
    data: compact({
      name: data.name,
      logo: mediaRef(data.logo, data.logoAlt || `${data.name} logo`),
      url: data.url,
      tier: data.tier ?? 'supporting',
    }),
  });
}

// Products
const productEntries = [];
for (const file of listFiles('src/content/products', ['.yml', '.yaml'])) {
  const data = readYaml(file.fullPath);
  productEntries.push({
    id: `product-${file.slug}`,
    slug: file.slug,
    status: 'published',
    data: compact({
      name: data.name,
      blurb: data.blurb,
      image: mediaRef(data.image, data.imageAlt || data.name),
      price: Number(data.price),
      currency: data.currency ?? 'USD',
      buy_url: data.buyUrl,
      item_status: data.status ?? 'available',
      preorder_closes: toIso(data.preorderCloses),
      sort_order: data.order ?? 100,
    }),
  });
}

// Preorders
const preorderEntries = [];
for (const file of listFiles('src/content/preorders', ['.md'])) {
  const { data, body } = readMarkdown(file.fullPath);
  preorderEntries.push({
    id: `preorder-${file.slug}`,
    slug: file.slug,
    status: data.status === 'draft' ? 'draft' : 'published',
    data: compact({
      title: data.title,
      eyebrow: data.eyebrow,
      drop_status: data.status ?? 'open',
      closes_at: toIso(data.closesAt),
      price: Number(data.price),
      currency: data.currency ?? 'USD',
      price_note: data.priceNote,
      variants: (data.variants ?? []).map((v) =>
        compact({
          name: v.name,
          description: v.description,
          image: mediaRef(v.image, v.imageAlt || `${data.title} ${v.name}`),
          form_value: v.formValue,
        })
      ),
      sizes: (data.sizes ?? []).map((size) => ({ size: String(size) })),
      delivery_options: (data.deliveryOptions ?? []).map((option) => ({ option: String(option) })),
      name_on_back: data.customisation?.nameOnBack !== false,
      number_on_back: data.customisation?.numberOnBack !== false,
      cause_name: data.cause?.name,
      cause_url: data.cause?.url,
      cause_donation_per_unit: data.cause?.donationPerUnit,
      cause_goal_units: data.cause?.goalUnits,
      cause_units_sold: data.cause?.unitsSold ?? 0,
      payment_methods: (data.paymentMethods ?? []).map((pm) => compact({ label: pm.label, handle: pm.handle })),
      pitch: mdToPt(body),
    }),
  });
}

// Pages
const pageEntries = [];
for (const file of listFiles('src/content/pages', ['.md'])) {
  const { data, body } = readMarkdown(file.fullPath);
  const heroImages = (data.heroImages ?? [])
    .map((h) => {
      const img = mediaRef(h.image, h.alt ?? '');
      return img ? { image: img } : null;
    })
    .filter(Boolean);
  pageEntries.push({
    id: `page-${file.slug}`,
    slug: file.slug,
    status: 'published',
    data: compact({
      title: data.title,
      eyebrow: data.eyebrow,
      intro: data.intro,
      hero_images: heroImages,
      summary_points: (data.summary ?? []).map((point) => ({ point: String(point) })),
      content: mdToPt(body),
    }),
  });
}

// Posts
const postEntries = [];
for (const file of listFiles('src/content/posts', ['.md'])) {
  const { data, body } = readMarkdown(file.fullPath);
  const cleanRef = (val) =>
    val
      ? String(val)
          .split('/')
          .pop()
          .replace(/\.(md|ya?ml)$/i, '')
      : undefined;
  const authorSlug = cleanRef(data.author) ?? 'matt-engles';
  const eventSlug = cleanRef(data.event);
  const cat = data.category ?? 'news';
  const postTags = file.slug.includes('world-cup')
    ? ['nxl', 'world-cup', 'x-ball', '3v3', '5v5', '10v10', 'classic', 'youth', 'free-agents']
    : ['nxl'];

  postEntries.push({
    id: `post-${file.slug}`,
    slug: file.slug,
    status: data.status === 'published' ? 'published' : 'draft',
    data: compact({
      title: data.title,
      summary: data.summary,
      publish_date: toIso(data.publishDate),
      updated_date: toIso(data.updatedDate),
      cover: mediaRef(data.cover, data.coverAlt || data.title),
      featured: Boolean(data.featured),
      related_event: eventSlug ? `$ref:event-${eventSlug}` : undefined,
      content: mdToPt(body),
    }),
    taxonomies: {
      category: [cat],
      tag: postTags,
    },
    bylines: [
      {
        byline: `byline-${authorSlug}`,
        roleLabel: authorSlug === 'matt-engles' ? 'Founder' : 'Organizer',
      },
    ],
  });
}

// Landing Pages + Blocks conversion
function convertLandingBlock(block) {
  const mapCtas = (ctas) =>
    (ctas ?? []).map((c) => ({
      label: c.label,
      href: c.href,
      variant: c.variant ?? 'primary',
    }));

  const base = (type, fields) => ({
    _type: type,
    _version: 1,
    _key: nextKey(type),
    ...compact(fields),
  });

  switch (block.type) {
    case 'impactBand':
      return base('impact_band', {
        eyebrow: block.eyebrow,
        title: block.title,
        body: block.body,
        image: mediaRef(block.image, block.imageAlt),
        stats: (block.stats ?? []).map((s) => ({ value: String(s.value), label: String(s.label) })),
        ctas: mapCtas(block.ctas),
        ghost: block.ghost,
        align: block.align ?? 'left',
        tone: block.tone ?? 'ink',
        treatment: block.treatment ?? 'fade',
        wash: block.wash ?? 'fade',
        backdrop: block.backdrop ?? 'auto',
        shift: block.shift ?? undefined,
        focus: block.focus,
      });
    case 'statement':
      return base('statement', {
        eyebrow: block.eyebrow,
        lines: (block.lines ?? []).map((line) => ({ line: String(line) })),
        framed: Boolean(block.framed),
      });
    case 'divider':
      return base('divider', {
        ornament: block.ornament ?? 'peaks',
        spacing: block.spacing ?? 'md',
      });
    case 'gallery':
      return base('gallery', {
        gallery_slug: String(block.gallery ?? '').split('/').pop().replace(/\.ya?ml$/i, ''),
        layout: block.layout ?? 'showcase',
      });
    case 'twoColumn':
      return base('two_column', {
        eyebrow: block.eyebrow,
        title: block.title,
        body: block.body,
        image: mediaRef(block.image, block.imageAlt),
        steps: (block.steps ?? []).map((s) => ({ lead: s.lead, text: s.text })),
        ctas: mapCtas(block.ctas),
        image_side: block.imageSide ?? 'right',
        tone: block.tone ?? 'base',
      });
    case 'announcement':
      return base('announcement', {
        eyebrow: block.eyebrow,
        section_title: block.title,
        heading: block.heading,
        body: block.body,
        ctas: mapCtas(block.ctas),
        show_leagues: Boolean(block.showLeagues),
        leagues_label: block.leaguesLabel,
        tone: block.tone ?? 'base',
      });
    case 'threeColumn':
      return base('three_column', {
        eyebrow: block.eyebrow,
        title: block.title,
        items: (block.items ?? []).map((item) =>
          compact({
            title: item.title,
            body: item.body,
            icon: item.icon,
          })
        ),
        layout: block.layout ?? 'card',
        icon_style: block.iconStyle ?? 'tile',
        tone: block.tone ?? 'base',
      });
    case 'featureRow':
      return base('feature_row', {
        eyebrow: block.eyebrow,
        title: block.title,
        body: block.body,
        image: mediaRef(block.image, block.imageAlt),
        cta_label: block.ctaLabel,
        cta_href: block.ctaHref,
        reverse: Boolean(block.reverse),
        frame: block.frame ?? 'none',
        frame_label: block.frameLabel,
      });
    case 'prose':
      return base('prose', {
        eyebrow: block.eyebrow,
        title: block.title,
        body: mdToPt(block.body),
        tone: block.tone ?? 'base',
      });
    case 'ctaStrip':
      return base('cta_strip', {
        eyebrow: block.eyebrow,
        title: block.title,
        body: block.body,
        ctas: mapCtas(block.ctas),
        tone: block.tone ?? 'crimson',
      });
    case 'newsletter':
      return base('newsletter', {
        eyebrow: block.eyebrow || 'Stay in the loop',
        title: block.title || 'Follow Along',
        body:
          block.body ||
          'Event dates, roster openings and jersey drops all get posted in the community channels.',
        tone: block.tone ?? 'base',
      });
    case 'team':
      return base('team', {
        eyebrow: block.eyebrow,
        title: block.title,
        tone: block.tone ?? 'base',
      });
    case 'quote':
      return base('quote', {
        eyebrow: block.eyebrow,
        title: block.title,
        quote: block.quote,
        cite: block.cite,
        source: block.source,
        source_url: block.sourceUrl,
        image: mediaRef(block.image, block.imageAlt || block.cite),
        align: block.align ?? 'left',
        shift: block.shift ?? undefined,
        focus: block.focus,
        tone: block.tone ?? 'base',
      });
    case 'faq':
      return base('faq', {
        eyebrow: block.eyebrow,
        title: block.title,
        tone: block.tone ?? 'base',
      });
    case 'posts':
      return base('posts', {
        eyebrow: block.eyebrow,
        title: block.title,
        count: block.count ?? 3,
        layout: block.layout ?? 'cards',
        tone: block.tone ?? 'base',
      });
    default:
      throw new Error(`Unknown landing block type: ${block.type}`);
  }
}

const landingEntries = [];
for (const file of listFiles('src/content/landing', ['.yml', '.yaml'])) {
  const data = readYaml(file.fullPath);
  const hero = data.hero ?? {};
  // Promote `home` to published so `/` is directly block-editable in EmDash!
  const isHome = file.slug === 'home';
  landingEntries.push({
    id: `landing-${file.slug}`,
    slug: file.slug,
    status: isHome || data.status === 'published' ? 'published' : 'draft',
    data: compact({
      title: data.title,
      hero_variant: hero.variant ?? 'brand',
      hero_title: hero.title,
      hero_tagline: hero.tagline,
      hero_image: mediaRef(hero.image, hero.imageAlt || data.title),
      hero_animate: Boolean(hero.animate),
      hero_ctas: (hero.ctas ?? []).map((c) => ({
        label: c.label,
        href: c.href,
        variant: c.variant ?? 'primary',
      })),
      sections: (data.sections ?? []).map(convertLandingBlock),
    }),
  });
}

// Site Config singleton
const siteConfigEntries = [
  {
    id: 'site-config',
    status: 'published',
    data: compact({
      home_title: rawSite.homeTitle,
      default_description: rawSite.description,
      established: rawSite.established ?? 2022,
      home_base: rawSite.homeBase,
      footer_note: rawSite.footerNote,
      primary_cta_label: rawSite.primaryCta?.label ?? 'Join a squad',
      primary_cta_href: rawSite.primaryCta?.href ?? '/join',
      contact_email: rawSite.social?.email,
      tiktok_url: rawSite.social?.tiktok,
      discord_url: rawSite.social?.discord,
      discord_server_id: rawSite.discordServerId,
      leagues: (rawSite.leagues ?? [])
        .map((l) => {
          const logo = mediaRef(l.logo, l.logoAlt || `${l.name} logo`);
          return logo ? { name: l.name, logo } : null;
        })
        .filter(Boolean),
      event_process_steps: (rawSite.eventProcess?.steps ?? []).map((s) => ({
        title: s.title,
        body: s.body,
      })),
      fee_note: rawSite.eventProcess?.feeNote,
      join_app_url: rawSite.join?.appUrl,
      join_app_title: rawSite.join?.appTitle,
      join_app_body: rawSite.join?.appBody,
      join_app_button: rawSite.join?.appButton,
      join_provider: rawSite.join?.provider,
      join_endpoint: rawSite.join?.endpoint,
      join_events: (rawSite.join?.events ?? []).map((label) => ({ label: String(label) })),
      join_payment_methods: (rawSite.join?.paymentMethods ?? []).map((pm) =>
        compact({ label: pm.label, handle: pm.handle })
      ),
      join_field_map: rawSite.join?.fieldMap,
      preorder_provider: rawSite.preorderForm?.provider,
      preorder_endpoint: rawSite.preorderForm?.endpoint,
      preorder_turnstile_key: rawSite.preorderForm?.turnstileSiteKey,
      preorder_field_map: rawSite.preorderForm?.googleFormFields,
      mailing_list_provider: rawSite.mailingList?.provider,
      mailing_list_action: rawSite.mailingList?.formAction,
      mailing_list_email_field: rawSite.mailingList?.emailFieldName ?? 'email',
      shop_bonfire_url: rawSite.shop?.bonfireUrl,
      shop_always_open_url: rawSite.shop?.alwaysOpenUrl,
      gtm_id: rawSite.gtmId,
      ai_crawlers: rawSite.search?.aiCrawlers ?? 'allow',
      facebook_plugin_enabled: Boolean(rawSite.facebookPagePlugin?.enabled),
      facebook_page_url: rawSite.facebookPagePlugin?.pageUrl,
      instagram_provider: rawSite.instagramWidget?.provider,
      instagram_script_src: rawSite.instagramWidget?.scriptSrc,
      instagram_element_class: rawSite.instagramWidget?.elementClass,
      datadog_rum: rawSite.datadogRum,
    }),
  },
];

// ---------------------------------------------------------------------------
// 4. Assemble Full Seed File
// ---------------------------------------------------------------------------
const seed = {
  $schema: 'https://emdashcms.com/seed.schema.json',
  version: '1',
  defaultLocale: 'en',
  meta: {
    name: 'The Leftovers Paintball',
    description: 'Community-run paintball team website — full EmDash CMS schema and content seed.',
    author: 'The Leftovers',
  },
  settings: {
    title: rawSite.title ?? 'The Leftovers',
    tagline: rawSite.tagline ?? 'Play / Compete / Leftovers',
    postsPerPage: 12,
    dateFormat: 'MMM d, yyyy',
    timezone: 'UTC',
    social: compact({
      instagram: rawSite.social?.instagram,
      facebook: rawSite.social?.facebookGroup,
      youtube: rawSite.social?.youtube,
    }),
    seo: compact({
      titleSeparator: ' | ',
      disallowAiTraining: rawSite.search?.aiCrawlers === 'search-only' || rawSite.search?.aiCrawlers === 'block',
      googleVerification: rawSite.search?.googleSiteVerification,
      bingVerification: rawSite.search?.bingSiteVerification,
    }),
  },
  blockTypes,
  relations,
  collections,
  taxonomies: [
    {
      name: 'category',
      label: 'Categories',
      labelSingular: 'Category',
      hierarchical: false,
      collections: ['posts'],
      terms: [
        { slug: 'news', label: 'News', description: 'Team announcements, roster openings, and program updates.' },
        { slug: 'recap', label: 'Recap', description: 'Tournament recaps, division finishes, and weekend takeaways.' },
        { slug: 'gear', label: 'Gear', description: 'Jersey drops, equipment notes, and kit guides.' },
        { slug: 'training', label: 'Training', description: 'Drills, layout prep, and tournament readiness.' },
      ],
    },
    {
      name: 'tag',
      label: 'Tags',
      labelSingular: 'Tag',
      hierarchical: false,
      collections: ['posts', 'events', 'galleries'],
      terms: [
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
      ],
    },
  ],
  sections: [
    {
      slug: 'how-signup-works',
      title: 'How Event Sign-Up Works',
      description: 'Four-step breakdown of how free-agent squad placement and shared event fees work.',
      keywords: ['signup', 'join', 'steps', 'fees', 'squad'],
      content: mdToPt(
        `### How sign-up works\n\n${(rawSite.eventProcess?.steps ?? []).map((s, idx) => `${idx + 1}. **${s.title}** — ${s.body}`).join('\n')}${rawSite.eventProcess?.feeNote ? `\n\n*${rawSite.eventProcess.feeNote}*` : ''}`,
      ),
    },
    {
      slug: 'free-agent-cta',
      title: 'Free-Agent Roster Callout',
      description: 'Invite solo players and small groups to request a spot for upcoming tournaments.',
      keywords: ['join', 'roster', 'free agent', 'cta', 'app'],
      content: mdToPt(
        '### Looking for a squad?\n\nSolo players, pairs, and partial lines are welcome. Check the [upcoming tournament schedule](/events) and [request a spot on a roster](/join) — we match players by division and format.',
      ),
    },
    {
      slug: 'community-channels',
      title: 'Community Channels',
      description: 'Links to The Leftovers Facebook group, Instagram, and organizer email.',
      keywords: ['social', 'facebook', 'instagram', 'contact', 'community'],
      content: mdToPt(
        `### Where the team hangs out\n\nEvent threads, roster calls, and jersey drops go out in the [Leftovers Facebook group](${rawSite.social?.facebookGroup ?? 'https://www.facebook.com/groups/763689549059173'}) and on [Instagram (@leftovers_pb)](${rawSite.social?.instagram ?? 'https://www.instagram.com/leftovers_pb/'}). Questions? [Reach out to the organizers](/contact).`,
      ),
    },
    {
      slug: 'jersey-drop-notes',
      title: 'Jersey Drop Sizing & Charity Note',
      description: 'Standard custom jersey customization, turnaround, and charity contribution note.',
      keywords: ['jersey', 'preorder', 'merch', 'sizing', 'charity'],
      content: mdToPt(
        "### Custom jersey details\n\nEvery jersey is made to order in your chosen cut and size, with optional custom name and number on the back. Orders batch when the drop window closes, and a portion of every jersey sold goes directly to the drop's featured charity.",
      ),
    },
  ],
  widgetAreas: [
    {
      name: 'footer-about',
      label: 'Footer — Team Blurb',
      description: 'Short description under The Leftovers wordmark in the site footer.',
      widgets: [
        {
          type: 'content',
          content: mdToPt(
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
          content: mdToPt(
            'Check the [upcoming schedule](/events) or [request a roster spot](/join) — solo players and small groups are always welcome.',
          ),
        },
      ],
    },
  ],
  menus: [
    {
      name: 'primary',
      label: 'Main Navigation',
      items: (rawSite.nav ?? []).map((item) => ({
        type: 'custom',
        label: item.label,
        url: item.href,
        target: '_self',
      })),
    },
    {
      name: 'footer',
      label: 'Footer-Only Links',
      items: (rawSite.footerNav ?? []).map((item) => ({
        type: 'custom',
        label: item.label,
        url: item.href,
        target: '_self',
      })),
    },
  ],
  redirects: [
    { source: '/news', destination: '/blog', type: 302, enabled: true },
    { source: '/stats', destination: '/events', type: 302, enabled: true },
    { source: '/roster', destination: '/', type: 302, enabled: true },
  ],
  bylines,
  // Order matters for $ref targets: events come before posts!
  content: {
    events: eventEntries,
    galleries: galleryEntries,
    videos: videoEntries,
    faqs: faqEntries,
    sponsors: sponsorEntries,
    products: productEntries,
    preorders: preorderEntries,
    pages: pageEntries,
    posts: postEntries,
    landing: landingEntries,
    site_config: siteConfigEntries,
  },
};

const validation = validateSeed(seed);
if (!validation.valid) {
  console.error('❌ Seed validation failed:');
  for (const err of validation.errors) console.error('  -', err);
  process.exit(1);
}
if (validation.warnings.length > 0) {
  console.warn('⚠️ Seed warnings:');
  for (const w of validation.warnings) console.warn('  -', w);
}

const seedOut = path.join(SEED_DIR, 'seed.json');
fs.writeFileSync(seedOut, JSON.stringify(seed, null, 2) + '\n', 'utf8');
const totalEntries = Object.values(seed.content).reduce((sum, arr) => sum + arr.length, 0);
console.log(
  `✅ Wrote ${seedOut} (${seed.collections.length} collections, ${seed.blockTypes.length} block types, ${totalEntries} entries)`
);
