/* -------------------------------------------------------------------------
 * EmDash collection helpers for Pages, Landing Pages, Galleries, Bylines/Team,
 * Sponsors, Products, Preorders, and FAQs.
 * ---------------------------------------------------------------------- */
import { getLiveEntry } from 'astro:content';
import {
  MediaRepository,
  getEmDashCollection,
  getEmDashEntry,
  type PortableTextBlock,
} from 'emdash';
import { markdownToPortableText } from 'emdash/client';
import { getDb } from 'emdash/runtime';
import type { EmDashMedia } from './images';

function extractSeo(raw: any, d: Record<string, any>) {
  const native = raw?.seo ?? d?.seo;
  return {
    title: native?.title
      ? String(native.title)
      : d?.seo_title
        ? String(d.seo_title)
        : undefined,
    description: native?.description
      ? String(native.description)
      : d?.seo_description
        ? String(d.seo_description)
        : undefined,
    noindex:
      native?.noIndex !== undefined
        ? Boolean(native.noIndex)
        : Boolean(d?.noindex),
  };
}

export interface PageCopyEntry {
  id: string;
  edit?: Record<string, any>;
  data: {
    title: string;
    eyebrow?: string;
    intro?: string;
    heroImages: Array<{ image: EmDashMedia | string; alt: string }>;
    summary: string[];
    content: PortableTextBlock[];
    /** Optional page-builder blocks shown after the page's own content. */
    sections: Array<Record<string, any>>;
    seo: {
      title?: string;
      description?: string;
      noindex: boolean;
    };
  };
}

export async function getPageCopy(slug: string): Promise<PageCopyEntry | undefined> {
  const { entry } = await getEmDashEntry('pages', slug);
  if (!entry) return undefined;
  return mapPageCopy(entry);
}

export async function getAllPageCopy(): Promise<PageCopyEntry[]> {
  const { entries } = await getEmDashCollection('pages', { limit: 100 });
  return entries.map((e) => mapPageCopy(e));
}

/**
 * Every Page copy entry, with its SEO settings. EmDash leaves SEO ("Hide from
 * search engines", the meta description) out of collection listings and only
 * loads it when one entry is fetched, so each entry is fetched on its own. Use
 * this instead of getAllPageCopy() whenever `seo` matters.
 */
export async function getAllPageCopyWithSeo(): Promise<PageCopyEntry[]> {
  const listed = await getAllPageCopy();
  const full = await Promise.all(listed.map((p) => getPageCopy(p.id)));
  return full.filter((p): p is PageCopyEntry => Boolean(p));
}

function mapPageCopy(raw: any): PageCopyEntry {
  const d = (raw.data ?? {}) as Record<string, any>;
  const heroImages = Array.isArray(d.hero_images)
    ? d.hero_images
        .filter((h: any) => h?.image)
        .map((h: any) => ({
          image: h.image as EmDashMedia,
          alt: String(h.image?.alt ?? ''),
        }))
    : [];
  const summary = Array.isArray(d.summary_points)
    ? d.summary_points.map((p: any) => String(p.point ?? '')).filter(Boolean)
    : [];
  return {
    id: String(raw.id),
    edit: raw.edit,
    data: {
      title: String(d.title ?? ''),
      eyebrow: d.eyebrow ? String(d.eyebrow) : undefined,
      intro: d.intro ? String(d.intro) : undefined,
      heroImages,
      summary,
      content: Array.isArray(d.content) ? d.content : [],
      sections: Array.isArray(d.sections) ? d.sections : [],
      seo: extractSeo(raw, d),
    },
  };
}

export interface LandingEntry {
  id: string;
  edit?: Record<string, any>;
  isPreview?: boolean;
  data: {
    title: string;
    status: 'draft' | 'published';
    hero: {
      variant: 'brand' | 'ornate' | 'image' | 'text';
      title?: string;
      tagline?: string;
      image?: EmDashMedia | string;
      imageAlt?: string;
      animate: boolean;
      ctas: Array<{
        label: string;
        href: string;
        variant: 'primary' | 'outline' | 'gold' | 'ghost';
      }>;
    };
    sections: Array<Record<string, any>>;
    seo: {
      title?: string;
      description?: string;
      noindex: boolean;
    };
  };
}

function mapLanding(raw: any, isPreview = false): LandingEntry {
  const d = (raw.data ?? {}) as Record<string, any>;
  const heroImg = d.hero_image as EmDashMedia | undefined;
  const variant =
    d.hero_variant === 'ornate' || d.hero_variant === 'image' || d.hero_variant === 'text'
      ? d.hero_variant
      : 'brand';
  const ctas = Array.isArray(d.hero_ctas)
    ? d.hero_ctas.map((c: any) => ({
        label: String(c.label ?? ''),
        href: String(c.href ?? '/'),
        variant: (c.variant === 'outline' || c.variant === 'gold' || c.variant === 'ghost'
          ? c.variant
          : 'primary') as 'primary' | 'outline' | 'gold' | 'ghost',
      }))
    : [];

  return {
    id: String(raw.id),
    edit: raw.edit,
    isPreview,
    data: {
      title: String(d.title ?? ''),
      status: d.status === 'published' ? 'published' : 'draft',
      hero: {
        variant,
        title: d.hero_title ? String(d.hero_title) : undefined,
        tagline: d.hero_tagline ? String(d.hero_tagline) : undefined,
        image: heroImg,
        imageAlt: heroImg?.alt ?? String(d.title ?? ''),
        animate: Boolean(d.hero_animate),
        ctas,
      },
      sections: Array.isArray(d.sections) ? d.sections : [],
      seo: extractSeo(raw, d),
    },
  };
}

export async function getLandingPage(
  slug: string,
  options?: { allowDraft?: boolean }
): Promise<LandingEntry | undefined> {
  const { entry, isPreview } = await getEmDashEntry('landing', slug);
  if (entry) return mapLanding(entry, Boolean(isPreview));
  if (options?.allowDraft) {
    const { entry: baseEntry } = await getLiveEntry('_emdash', { type: 'landing', id: slug });
    if (baseEntry) {
      const baseData = (baseEntry.data ?? {}) as Record<string, any>;
      const draftRevisionId =
        typeof baseData.draftRevisionId === 'string' && baseData.draftRevisionId
          ? baseData.draftRevisionId
          : undefined;
      if (draftRevisionId) {
        const { entry: draftEntry } = await getLiveEntry('_emdash', {
          type: 'landing',
          id: slug,
          revisionId: draftRevisionId,
        });
        if (draftEntry) return mapLanding(draftEntry, true);
      }
      return mapLanding(baseEntry, true);
    }
  }
  return undefined;
}

export interface GalleryEntry {
  id: string;
  data: {
    title: string;
    order: number;
    photos: Array<{
      image: EmDashMedia | string;
      alt: string;
      caption?: string;
      kicker?: string;
    }>;
  };
}

export async function getGalleries(): Promise<GalleryEntry[]> {
  const { entries } = await getEmDashCollection('galleries', { limit: 100 });
  return entries
    .map((e) => {
      const d = e.data as Record<string, any>;
      const photos = Array.isArray(d.photos)
        ? d.photos
            .filter((p: any) => p?.image)
            .map((p: any) => ({
              image: p.image as EmDashMedia,
              alt: String(p.image?.alt ?? d.title ?? ''),
              caption: p.caption ? String(p.caption) : undefined,
              kicker: p.kicker ? String(p.kicker) : undefined,
            }))
        : [];
      return {
        id: e.id,
        data: {
          title: String(d.title ?? ''),
          order: typeof d.sort_order === 'number' ? d.sort_order : 100,
          photos,
        },
      };
    })
    .sort((a, b) => a.data.order - b.data.order);
}

export interface TeamMemberEntry {
  id: string;
  data: {
    name: string;
    role: string;
    photo?: EmDashMedia | string;
    photoAlt?: string;
    email?: string;
    socials: {
      instagram?: string;
      facebook?: string;
      tiktok?: string;
      youtube?: string;
      website?: string;
    };
    order: number;
    hidden: boolean;
    bio: PortableTextBlock[];
  };
}

/**
 * Organizer / author profiles live in EmDash's native Bylines directory
 * (`/_emdash/admin/bylines`) with custom profile fields (`role`, `email`,
 * `instagram`, `facebook`, `tiktok`, `youtube`, `sort_order`, `show_on_site`),
 * so one profile powers both blog post credits and the `Team members` block.
 */
export async function getTeamMembers(includeHidden = false): Promise<TeamMemberEntry[]> {
  const rawDb = await getDb().catch(() => null);
  if (!rawDb) return [];

  const [bylineRows, fieldDefs, trValues, grpValues] = await Promise.all([
    rawDb
      .selectFrom('_emdash_bylines')
      .selectAll()
      .where('is_guest', '=', 0)
      .where('locale', '=', 'en')
      .execute(),
    rawDb.selectFrom('_emdash_byline_fields').select(['id', 'slug', 'translatable']).execute(),
    rawDb.selectFrom('_emdash_byline_field_values').select(['byline_id', 'field_id', 'value']).execute(),
    rawDb
      .selectFrom('_emdash_byline_field_group_values')
      .select(['translation_group', 'field_id', 'value'])
      .execute(),
  ]);

  const fieldById = new Map(fieldDefs.map((f) => [f.id, f]));
  const parseStoredVal = (raw: string | null): unknown => {
    if (raw === null || raw === undefined) return undefined;
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  };

  const cfByBylineId = new Map<string, Record<string, unknown>>();
  for (const row of trValues) {
    const def = fieldById.get(row.field_id);
    if (!def) continue;
    const bag = cfByBylineId.get(row.byline_id) ?? {};
    bag[def.slug] = parseStoredVal(row.value);
    cfByBylineId.set(row.byline_id, bag);
  }

  const cfByGroup = new Map<string, Record<string, unknown>>();
  for (const row of grpValues) {
    const def = fieldById.get(row.field_id);
    if (!def) continue;
    const bag = cfByGroup.get(row.translation_group) ?? {};
    bag[def.slug] = parseStoredVal(row.value);
    cfByGroup.set(row.translation_group, bag);
  }

  const mediaRepo = new MediaRepository(rawDb);
  const profiles: TeamMemberEntry[] = await Promise.all(
    bylineRows.map(async (row) => {
      let photo: EmDashMedia | undefined;
      if (row.avatar_media_id) {
        const media = await mediaRepo.findById(row.avatar_media_id);
        if (media) {
          photo = {
            provider: 'local',
            id: media.id,
            alt: media.alt ?? row.display_name,
            width: media.width ?? undefined,
            height: media.height ?? undefined,
            mimeType: media.mimeType,
            filename: media.filename,
            meta: { storageKey: media.storageKey },
          };
        }
      }

      const cf: Record<string, unknown> = {
        ...(row.translation_group ? cfByGroup.get(row.translation_group) : undefined),
        ...cfByBylineId.get(row.id),
      };
      const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
      const parsedOrder = Number(cf.sort_order);
      const order = Number.isFinite(parsedOrder) && parsedOrder > 0 ? parsedOrder : 100;
      const showOnSite = cf.show_on_site !== undefined ? Boolean(cf.show_on_site) : true;
      const bioBlocks = row.bio
        ? (markdownToPortableText(row.bio) as unknown as PortableTextBlock[])
        : [];

      return {
        id: row.slug,
        data: {
          name: row.display_name,
          role: str(cf.role) ?? 'Organizer',
          photo,
          photoAlt: photo?.alt ?? row.display_name,
          email: str(cf.email),
          socials: {
            instagram: str(cf.instagram),
            facebook: str(cf.facebook),
            tiktok: str(cf.tiktok),
            youtube: str(cf.youtube),
            website: row.website_url ?? undefined,
          },
          order,
          hidden: !showOnSite,
          bio: bioBlocks,
        },
      };
    })
  );

  return profiles
    .filter((m) => includeHidden || !m.data.hidden)
    .sort((a, b) => a.data.order - b.data.order || a.data.name.localeCompare(b.data.name));
}

export interface SponsorEntry {
  id: string;
  data: {
    name: string;
    logo?: EmDashMedia | string;
    logoAlt: string;
    url?: string;
    tier: 'title' | 'gold' | 'supporting';
  };
}

export async function getSponsors(): Promise<SponsorEntry[]> {
  const tiers = ['title', 'gold', 'supporting'];
  const { entries } = await getEmDashCollection('sponsors', { limit: 100 });
  return entries
    .map((e) => {
      const d = e.data as Record<string, any>;
      const logo = d.logo as EmDashMedia | undefined;
      const tier = (d.tier === 'title' || d.tier === 'gold' ? d.tier : 'supporting') as
        | 'title'
        | 'gold'
        | 'supporting';
      return {
        id: e.id,
        data: {
          name: String(d.name ?? ''),
          logo,
          logoAlt: logo?.alt ?? `${d.name} logo`,
          url: d.url ? String(d.url) : undefined,
          tier,
        },
      };
    })
    .sort((a, b) => tiers.indexOf(a.data.tier) - tiers.indexOf(b.data.tier) || a.data.name.localeCompare(b.data.name));
}

export interface ProductEntry {
  id: string;
  data: {
    name: string;
    blurb?: string;
    image?: EmDashMedia | string;
    imageAlt: string;
    price: number;
    currency: string;
    buyUrl: string;
    status: 'available' | 'pre-order' | 'sold-out';
    preorderCloses?: Date;
    order: number;
  };
}

export async function getProducts(): Promise<ProductEntry[]> {
  const { entries } = await getEmDashCollection('products', { limit: 100 });
  return entries
    .map((e) => {
      const d = e.data as Record<string, any>;
      const image = d.image as EmDashMedia | undefined;
      return {
        id: e.id,
        data: {
          name: String(d.name ?? ''),
          blurb: d.blurb ? String(d.blurb) : undefined,
          image,
          imageAlt: image?.alt ?? String(d.name ?? ''),
          price: Number(d.price ?? 0),
          currency: d.currency ? String(d.currency) : 'USD',
          buyUrl: String(d.buy_url ?? '#'),
          status: (d.item_status === 'pre-order' || d.item_status === 'sold-out'
            ? d.item_status
            : 'available') as 'available' | 'pre-order' | 'sold-out',
          preorderCloses: d.preorder_closes ? new Date(String(d.preorder_closes)) : undefined,
          order: typeof d.sort_order === 'number' ? d.sort_order : 100,
        },
      };
    })
    .sort((a, b) => a.data.order - b.data.order);
}

export interface PreorderEntry {
  id: string;
  data: {
    title: string;
    eyebrow?: string;
    status: 'draft' | 'open' | 'closed' | 'fulfilled';
    closesAt: Date;
    price: number;
    currency: string;
    priceNote?: string;
    variants: Array<{
      name: string;
      description?: string;
      image?: EmDashMedia | string;
      imageAlt?: string;
      formValue?: string;
    }>;
    sizes: string[];
    deliveryOptions: string[];
    customisation: {
      nameOnBack: boolean;
      numberOnBack: boolean;
    };
    cause?: {
      name: string;
      url?: string;
      donationPerUnit: number;
      goalUnits: number;
      unitsSold: number;
    };
    paymentMethods: Array<{ label: string; handle?: string }>;
    pitch: PortableTextBlock[];
    seo: {
      title?: string;
      description?: string;
      noindex: boolean;
    };
  };
}

function mapPreorder(raw: any): PreorderEntry {
  const d = (raw.data ?? {}) as Record<string, any>;
  const variants = Array.isArray(d.variants)
    ? d.variants.map((v: any) => ({
        name: String(v.name ?? ''),
        description: v.description ? String(v.description) : undefined,
        image: v.image as EmDashMedia | undefined,
        imageAlt: v.image?.alt ? String(v.image.alt) : undefined,
        formValue: v.form_value ? String(v.form_value) : undefined,
      }))
    : [];
  const cause = d.cause_name
    ? {
        name: String(d.cause_name),
        url: d.cause_url ? String(d.cause_url) : undefined,
        donationPerUnit: Number(d.cause_donation_per_unit ?? 0),
        goalUnits: Number(d.cause_goal_units ?? 1),
        unitsSold: Number(d.cause_units_sold ?? 0),
      }
    : undefined;
  return {
    id: String(raw.id),
    data: {
      title: String(d.title ?? ''),
      eyebrow: d.eyebrow ? String(d.eyebrow) : undefined,
      status: (d.drop_status === 'open' || d.drop_status === 'closed' || d.drop_status === 'fulfilled'
        ? d.drop_status
        : 'draft') as 'draft' | 'open' | 'closed' | 'fulfilled',
      closesAt: d.closes_at ? new Date(String(d.closes_at)) : new Date(),
      price: Number(d.price ?? 0),
      currency: d.currency ? String(d.currency) : 'USD',
      priceNote: d.price_note ? String(d.price_note) : undefined,
      variants,
      sizes: Array.isArray(d.sizes) ? d.sizes.map((s: any) => String(s.size ?? '')).filter(Boolean) : [],
      deliveryOptions: Array.isArray(d.delivery_options)
        ? d.delivery_options.map((o: any) => String(o.option ?? '')).filter(Boolean)
        : [],
      customisation: {
        nameOnBack: d.name_on_back !== false,
        numberOnBack: d.number_on_back !== false,
      },
      cause,
      paymentMethods: Array.isArray(d.payment_methods)
        ? d.payment_methods.map((pm: any) => ({
            label: String(pm.label ?? ''),
            ...(pm.handle ? { handle: String(pm.handle) } : {}),
          }))
        : [],
      pitch: Array.isArray(d.pitch) ? d.pitch : [],
      seo: extractSeo(raw, d),
    },
  };
}

export async function getPreorders(): Promise<PreorderEntry[]> {
  const { entries } = await getEmDashCollection('preorders', { limit: 50 });
  return entries.map((e) => mapPreorder(e));
}

/** getPreorders(), with each entry's SEO settings (see getAllPageCopyWithSeo). */
export async function getPreordersWithSeo(): Promise<PreorderEntry[]> {
  const listed = await getPreorders();
  const full = await Promise.all(listed.map((p) => getPreorderBySlug(p.id)));
  return full.filter((p): p is PreorderEntry => Boolean(p));
}

export async function getPreorderBySlug(slug: string): Promise<PreorderEntry | undefined> {
  const { entry } = await getEmDashEntry('preorders', slug);
  if (!entry) return undefined;
  return mapPreorder(entry);
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
  order: number;
}

export async function getFaqs(): Promise<FaqItem[]> {
  const { entries } = await getEmDashCollection('faqs', { limit: 100 });
  return entries
    .map((e) => {
      const d = e.data as Record<string, any>;
      return {
        id: e.id,
        question: String(d.question ?? ''),
        answer: String(d.answer ?? ''),
        order: typeof d.sort_order === 'number' ? d.sort_order : 100,
      };
    })
    .sort((a, b) => a.order - b.order);
}
