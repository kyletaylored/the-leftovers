/**
 * Enforces The Leftovers' WCAG AA required-alt rule across EmDash CMS.
 *
 * Editors can freely save drafts while uploading and arranging photography,
 * including inside visual `blocks`, gallery repeaters, and Portable Text bodies.
 * When an entry is published or scheduled (`content:beforePublish` /
 * `content:beforeSchedule`), every referenced image must have non-empty `alt`
 * text either:
 *   1. On the field / block / repeater item itself (`alt`, `<field>Alt`, `<field>_alt`), or
 *   2. On the asset record in the EmDash Media Library (`media.alt`).
 *
 * Returning `{ cancel: true, reason }` surfaces the exact message directly in
 * the EmDash Admin Studio toast without losing the editor's draft.
 */
import {
  definePlugin,
  type ContentPolicyDecision,
  type PluginContext,
  type PluginDescriptor,
} from 'emdash';

interface ImageRefCandidate {
  mediaId?: string;
  inlineAlt?: string;
  filenameHint?: string;
  path: string;
}

const KNOWN_IMAGE_KEYS = new Set([
  'image',
  'photo',
  'logo',
  'poster',
  'coverImage',
  'hero_image',
]);

function nonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function siblingAltForKey(parent: Record<string, unknown>, key: string): string | undefined {
  return (
    nonEmptyString(parent[`${key}Alt`]) ??
    nonEmptyString(parent[`${key}_alt`]) ??
    (key === 'coverImage' ? nonEmptyString(parent.coverAlt) : undefined) ??
    (KNOWN_IMAGE_KEYS.has(key) ? nonEmptyString(parent.alt) : undefined)
  );
}

function collectImageCandidates(
  node: unknown,
  path: string,
  out: ImageRefCandidate[],
  parent?: Record<string, unknown>,
  keyInParent?: string,
): void {
  if (!node) return;

  if (Array.isArray(node)) {
    node.forEach((item, index) => {
      collectImageCandidates(item, `${path}[${index}]`, out);
    });
    return;
  }

  // Plain string ULID stored directly on a known image field
  if (typeof node === 'string') {
    if (keyInParent && KNOWN_IMAGE_KEYS.has(keyInParent) && node.trim().length > 0) {
      out.push({
        mediaId: node.trim(),
        inlineAlt: parent ? siblingAltForKey(parent, keyInParent) : undefined,
        path,
      });
    }
    return;
  }

  if (typeof node !== 'object') return;
  const record = node as Record<string, unknown>;

  // 1. Portable Text inline image block (`_type: 'image'`)
  if (record._type === 'image') {
    const asset =
      record.asset && typeof record.asset === 'object'
        ? (record.asset as Record<string, unknown>)
        : undefined;
    const mediaId =
      nonEmptyString(record.mediaId) ??
      nonEmptyString(record.id) ??
      nonEmptyString(asset?._ref) ??
      nonEmptyString(asset?.id);
    const inlineAlt = nonEmptyString(record.alt);
    out.push({
      mediaId,
      inlineAlt,
      filenameHint: nonEmptyString(record.filename) ?? nonEmptyString(record.src),
      path,
    });
    return;
  }

  // 2. EmDash media object (`{ id: string, ... }`) on a known image field or carrying media metadata
  const maybeId = nonEmptyString(record.id) ?? nonEmptyString(record.mediaId);
  const looksLikeMediaObject =
    Boolean(maybeId) &&
    ((keyInParent !== undefined && KNOWN_IMAGE_KEYS.has(keyInParent)) ||
      typeof record.mimeType === 'string' ||
      typeof record.storageKey === 'string' ||
      (typeof record.url === 'string' && record.url.includes('/media/')));

  if (looksLikeMediaObject && maybeId) {
    const siblingAlt =
      parent && keyInParent ? siblingAltForKey(parent, keyInParent) : undefined;
    out.push({
      mediaId: maybeId,
      inlineAlt: nonEmptyString(record.alt) ?? siblingAlt,
      filenameHint: nonEmptyString(record.filename),
      path,
    });
    return;
  }

  // 3. Recurse into nested objects, blocks, and repeater items
  for (const [key, value] of Object.entries(record)) {
    if (key.startsWith('_') && key !== '_type') continue;
    const childPath = path ? `${path}.${key}` : key;
    collectImageCandidates(value, childPath, out, record, key);
  }
}

async function checkEntryImagesHaveAlt(
  content: Record<string, unknown>,
  ctx: PluginContext,
): Promise<ContentPolicyDecision> {
  const dataRoot =
    content.data && typeof content.data === 'object'
      ? (content.data as Record<string, unknown>)
      : content;

  const candidates: ImageRefCandidate[] = [];
  collectImageCandidates(dataRoot, '', candidates);

  if (candidates.length === 0) return;

  for (const candidate of candidates) {
    if (candidate.inlineAlt) continue;

    if (candidate.mediaId && ctx.media) {
      const mediaItem = await ctx.media.get(candidate.mediaId);
      if (mediaItem) {
        // Non-image files (e.g. MP4/VTT if ever stored in media) don't take image alt text.
        if (mediaItem.mimeType && !mediaItem.mimeType.startsWith('image/')) {
          continue;
        }
        if (nonEmptyString(mediaItem.alt)) {
          continue;
        }
        const label = mediaItem.filename || candidate.mediaId;
        return {
          cancel: true,
          reason: `Image "${label}" (${candidate.path || 'entry'}) is missing alt text. Add alt text in the Media Library or on the field before publishing.`,
        };
      }
    }

    const fallbackLabel = candidate.filenameHint ?? candidate.mediaId ?? 'image';
    return {
      cancel: true,
      reason: `Image "${fallbackLabel}" (${candidate.path || 'entry'}) is missing alt text. Add alt text before publishing.`,
    };
  }
}

export const requireMediaAltPlugin = definePlugin({
  id: 'leftovers-require-media-alt',
  displayName: 'Require Image Alt Text',
  description: 'Blocks publishing entries that reference images without accessible alt text.',
  version: '1.0.0',
  capabilities: ['media:read', 'hooks.content-policy:register'],
  hooks: {
    'content:beforePublish': async (event, ctx) => {
      return checkEntryImagesHaveAlt(event.content, ctx);
    },
    'content:beforeSchedule': async (event, ctx) => {
      return checkEntryImagesHaveAlt(event.content, ctx);
    },
  },
});

export function createPlugin() {
  return requireMediaAltPlugin;
}

export function requireMediaAlt(): PluginDescriptor {
  return {
    id: 'leftovers-require-media-alt',
    displayName: 'Require Image Alt Text',
    description: 'Blocks publishing entries that reference images without accessible alt text.',
    version: '1.0.0',
    entrypoint: '@/plugins/require-media-alt',
    capabilities: ['media:read', 'hooks.content-policy:register'],
    hooks: ['content:beforePublish', 'content:beforeSchedule'],
  };
}

export default requireMediaAltPlugin;
