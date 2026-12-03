import { getEmDashCollection, getEmDashEntry, type PortableTextBlock } from 'emdash';
import { portableTextToMarkdown } from 'emdash/client';
import { resolveImage, type EmDashMedia, type MediaSource } from './images';
import {
  categoryById,
  tagSlug,
  POST_CATEGORIES as POST_CATEGORIES_ORDER,
  type PostCategory,
  type PostCategoryId,
} from './post-categories';
import { getEvents, type EventEntry } from './events';

export { categoryById, categoryHref, tagHref, tagSlug, POST_CATEGORIES } from './post-categories';

export interface PostEntry {
  id: string;
  edit?: Record<string, any>;
  data: {
    id: string;
    title: string;
    status: 'draft' | 'published';
    publishDate: Date;
    updatedDate?: Date;
    summary: string;
    category: PostCategoryId;
    authorSlug?: string;
    authorDisplay?: { name: string; role: string };
    eventSlug?: string;
    cover?: EmDashMedia | string;
    coverAlt: string;
    tags: string[];
    featured: boolean;
    content: PortableTextBlock[];
    seo: {
      title?: string;
      description?: string;
      ogImage?: EmDashMedia | string;
      ogImageAlt?: string;
      noindex: boolean;
    };
  };
}

export interface PostSummary {
  id: string;
  href: string;
  title: string;
  summary: string;
  publishDate: Date;
  updatedDate?: Date;
  author?: { name: string; role: string };
  category: Pick<PostCategory, 'id' | 'label'>;
  tags: string[];
  cover?: MediaSource;
  coverAlt: string;
  readingMinutes: number;
  featured: boolean;
}

const WORDS_PER_MINUTE = 225;

export function readingMinutes(markdown = ''): number {
  const text = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ');
  const words = text.split(/\s+/).filter((w) => /\w/.test(w)).length;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

export const postHref = (id: string) => `/blog/${id}`;
export const previewHref = (id: string) => `/preview/blog/${id}`;

export const refId = (value?: string) =>
  value?.split('/').pop()?.replace(/\.(md|ya?ml)$/, '') || undefined;

const toDate = (val: unknown): Date | undefined => {
  if (!val) return undefined;
  if (val instanceof Date) return val;
  const d = new Date(String(val));
  return Number.isNaN(d.getTime()) ? undefined : d;
};

function mapPostEntry(raw: any): PostEntry {
  const d = (raw.data ?? {}) as Record<string, any>;
  const catSlug = d.terms?.category?.[0]?.slug;
  const category: PostCategoryId =
    catSlug === 'news' || catSlug === 'recap' || catSlug === 'gear' || catSlug === 'training'
      ? catSlug
      : 'news';
  const tags: string[] = Array.isArray(d.terms?.tag)
    ? d.terms.tag.map((t: any) => String(t.label ?? t.slug))
    : [];

  const eventRef = raw.references?.related_event?.entries?.[0];

  // Author comes directly from EmDash's native Byline credit + custom `role` field.
  const firstCredit = Array.isArray(d.bylines) ? d.bylines[0] : undefined;
  const bylineObj = firstCredit?.byline ?? d.byline;
  const authorDisplay = bylineObj?.displayName
    ? {
        name: String(bylineObj.displayName),
        role: String(
          firstCredit?.roleLabel ??
            bylineObj.customFields?.role ??
            'Organizer'
        ),
      }
    : undefined;

  const cover = d.cover as EmDashMedia | undefined;
  const content: PortableTextBlock[] = Array.isArray(d.content) ? d.content : [];
  const nativeSeo = raw.seo ?? d.seo;

  return {
    id: String(raw.id),
    edit: raw.edit,
    data: {
      id: String(d.id ?? raw.id),
      title: String(d.title ?? ''),
      status: d.status === 'published' ? 'published' : 'draft',
      publishDate: toDate(d.publish_date) ?? toDate(d.publishedAt) ?? new Date(),
      updatedDate: toDate(d.updated_date),
      summary: String(d.summary ?? ''),
      category,
      authorSlug: bylineObj?.slug ? String(bylineObj.slug) : undefined,
      authorDisplay,
      eventSlug: eventRef?.id,
      cover,
      coverAlt: cover?.alt || String(d.title ?? ''),
      tags,
      featured: Boolean(d.featured),
      content,
      seo: {
        title: nativeSeo?.title
          ? String(nativeSeo.title)
          : d.seo_title
            ? String(d.seo_title)
            : undefined,
        description: nativeSeo?.description
          ? String(nativeSeo.description)
          : d.seo_description
            ? String(d.seo_description)
            : undefined,
        noindex:
          nativeSeo?.noIndex !== undefined
            ? Boolean(nativeSeo.noIndex)
            : Boolean(d.noindex),
      },
    },
  };
}

const newestFirst = (a: PostEntry, b: PostEntry) =>
  b.data.publishDate.getTime() - a.data.publishDate.getTime() || a.data.title.localeCompare(b.data.title);

export async function getPosts(): Promise<PostEntry[]> {
  const { entries } = await getEmDashCollection('posts', {
    status: 'published',
    limit: 100,
    references: { related_event: true },
  } as any);
  return entries.map(mapPostEntry).sort(newestFirst);
}

/**
 * Published posts with their SEO settings, newest first. EmDash leaves SEO out
 * of collection listings, so each post is fetched on its own. Use this
 * instead of getPosts() whenever `seo` matters (the sitemap, RSS, llms.txt).
 */
export async function getPostsWithSeo(): Promise<PostEntry[]> {
  const listed = await getPosts();
  const full = await Promise.all(listed.map((p) => getPostBySlug(p.id).then((r) => r.post)));
  return full.filter((p): p is PostEntry => Boolean(p));
}

export async function getDraftPosts(): Promise<PostEntry[]> {
  const { entries } = await getEmDashCollection('posts', {
    status: 'draft',
    limit: 100,
    references: { related_event: true },
  } as any);
  return entries.map(mapPostEntry).sort(newestFirst);
}

export async function getPostBySlug(
  slug: string,
  options?: { allowDraft?: boolean }
): Promise<{ post?: PostEntry; isPreview: boolean }> {
  const { entry, isPreview } = await getEmDashEntry('posts', slug, {
    references: { related_event: true },
  } as any);
  if (entry) {
    return { post: mapPostEntry(entry), isPreview: Boolean(isPreview) };
  }
  if (options?.allowDraft) {
    const drafts = await getDraftPosts();
    const found = drafts.find((p) => p.id === slug);
    return { post: found, isPreview: true };
  }
  return { post: undefined, isPreview: false };
}

export const leadPost = <T extends { featured: boolean }>(posts: T[]) =>
  posts.find((p) => p.featured) ?? posts[0];

export async function authorOf(post: PostEntry) {
  return post.data.authorDisplay;
}

export async function eventOf(post: PostEntry): Promise<EventEntry | undefined> {
  const slug = post.data.eventSlug;
  if (!slug) return undefined;
  const { all } = await getEvents();
  return all.find((e) => e.id === slug);
}

export async function summarize(post: PostEntry, href = postHref(post.id)): Promise<PostSummary> {
  const { title, summary, publishDate, updatedDate, category, tags, cover, coverAlt, featured, content } = post.data;
  const { id: categoryId, label } = categoryById(category);
  const md = content.length > 0 ? portableTextToMarkdown(content as any) : '';
  return {
    id: post.id,
    href,
    title,
    summary,
    publishDate,
    updatedDate,
    author: await authorOf(post),
    category: { id: categoryId, label },
    tags,
    cover: await resolveImage(cover ?? undefined),
    coverAlt,
    readingMinutes: readingMinutes(md),
    featured,
  };
}

export async function recapsByEvent(): Promise<Map<string, string>> {
  const recaps = new Map<string, string>();
  for (const post of await getPosts()) {
    const slug = post.data.eventSlug;
    if (slug && !recaps.has(slug)) recaps.set(slug, postHref(post.id));
  }
  return recaps;
}

export async function latestPosts(count = 3, exclude?: string): Promise<PostSummary[]> {
  const posts = (await getPosts()).filter((p) => p.id !== exclude).slice(0, count);
  return Promise.all(posts.map((p) => summarize(p)));
}

export function categoriesInUse<T extends { category: { id: string } }>(posts: T[]) {
  return POST_CATEGORIES_ORDER.map((c) => ({
    ...c,
    count: posts.filter((p) => p.category.id === c.id).length,
  })).filter((c) => c.count > 0);
}

export function tagsInUse<T extends { tags: string[] }>(posts: T[]) {
  const tags = new Map<string, { slug: string; label: string; count: number }>();
  for (const post of posts) {
    for (const label of new Set(post.tags)) {
      const slug = tagSlug(label);
      if (!slug) continue;
      const tag = tags.get(slug) ?? { slug, label, count: 0 };
      tag.count += 1;
      tags.set(slug, tag);
    }
  }
  return [...tags.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
