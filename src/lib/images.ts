/* -------------------------------------------------------------------------
 * Media resolution — unified across EmDash Media Library objects and local
 * static Astro brand assets (used on /design and static brand lockups).
 * ---------------------------------------------------------------------- */
export interface EmDashMedia {
  provider?: string;
  id: string;
  src?: string;
  previewUrl?: string;
  filename?: string;
  mimeType?: string;
  width?: number;
  height?: number;
  alt?: string;
  caption?: string;
  focalX?: number;
  focalY?: number;
  meta?: Record<string, unknown>;
}
export type MediaSource = ImageMetadata | EmDashMedia;

export function isEmDashMedia(value: unknown): value is EmDashMedia {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof (value as { id?: unknown }).id === 'string' &&
    !('format' in value)
  );
}

/**
 * Resolve the raw file route for a media object.
 *
 * EmDash uploads store the on-disk / R2 key (`{ulid}.{ext}`) in
 * `media.meta.storageKey`, which differs from the DB row `media.id` ULID.
 * Prefer `meta.storageKey` (via `getPublicMediaUrl` when available, or
 * `/_emdash/api/media/file/{storageKey}`) so EmDash's `/_image` endpoint can
 * read the bytes straight from storage without 404ing.
 */
export function mediaUrl(
  media?: MediaSource,
  resolvePublicUrl?: (storageKey: string) => string,
): string | undefined {
  if (!media) return undefined;
  if (isEmDashMedia(media)) {
    const storageKey =
      typeof media.meta?.storageKey === 'string' && media.meta.storageKey.length > 0
        ? media.meta.storageKey
        : undefined;
    if (storageKey) {
      return resolvePublicUrl
        ? resolvePublicUrl(storageKey)
        : `/_emdash/api/media/file/${encodeURIComponent(storageKey)}`;
    }
    return media.src ?? `/_emdash/api/media/file/${encodeURIComponent(media.id)}`;
  }
  return media.src;
}

/**
 * Build a canonical `/_image` transformation URL (`href`, `w`, `h`, `q`, `f`)
 * matching EmDash's `CANONICAL_TRANSFORM_PARAMS` order so requests never incur
 * a 301 canonicalization redirect and never apply unintended `fit=cover` crops.
 */
export function emdashTransformUrl(
  rawUrl: string,
  opts: {
    width: number;
    height?: number;
    quality?: number | 'low' | 'mid' | 'high' | 'max';
    format?: 'webp' | 'avif' | 'png' | 'jpeg';
  },
): string {
  const params = new URLSearchParams();
  params.set('href', rawUrl);
  params.set('w', String(Math.max(1, Math.round(opts.width))));
  if (opts.height !== undefined) {
    params.set('h', String(Math.max(1, Math.round(opts.height))));
  }
  if (opts.quality !== undefined) {
    params.set('q', String(opts.quality));
  }
  params.set('f', opts.format ?? 'webp');
  return `/_image?${params.toString()}`;
}

export function mediaDimensions(media?: MediaSource): { width: number; height: number } {
  if (!media) return { width: 1600, height: 1000 };
  return {
    width: media.width && media.width > 0 ? media.width : 1600,
    height: media.height && media.height > 0 ? media.height : 1000,
  };
}

const assets = import.meta.glob<{ default: ImageMetadata }>(
  '/src/assets/img/**/*.{jpeg,jpg,png,webp,avif,svg}'
);

export async function resolveHeroImages(
  heroImages: Array<{ image?: string | EmDashMedia | null; alt?: string }> = []
): Promise<Array<{ src: MediaSource; alt: string }>> {
  const resolved = await Promise.all(
    heroImages.map(async (h) => {
      const src = await resolveImage(h.image ?? undefined);
      const fallbackAlt = isEmDashMedia(h.image) ? (h.image.alt ?? '') : '';
      return { src, alt: h.alt ?? fallbackAlt };
    })
  );
  return resolved.flatMap((h) => (h.src ? [{ src: h.src, alt: h.alt }] : []));
}

export async function resolveImage(
  input?: string | EmDashMedia | ImageMetadata | null
): Promise<MediaSource | undefined> {
  if (!input) return undefined;
  if (typeof input === 'object') {
    if (isEmDashMedia(input)) return input;
    if ('src' in input && 'format' in input) return input;
    return undefined;
  }
  const key = input.startsWith('/') ? input : `/${input}`;
  const loader = assets[key];
  if (!loader) {
    console.warn(`[images] no asset found for "${input}" — falling back to placeholder`);
    return undefined;
  }
  return (await loader()).default;
}
