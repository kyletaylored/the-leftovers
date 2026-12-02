import { getImage } from 'astro:assets';
import { getEmDashCollection } from 'emdash';
import { isEmDashMedia, mediaUrl, resolveImage, type EmDashMedia } from './images';
import { isoDateTime } from './format';

export interface VideoEntry {
  id: string;
  data: {
    title: string;
    description: string;
    file: string;
    poster: EmDashMedia | string;
    posterAlt: string;
    captions?: string;
    captionsLang: string;
    captionsOn: boolean;
    uploadDate: Date;
    showOnHome: boolean;
    order: number;
  };
}

function mapVideo(raw: { id: string; data: Record<string, any> }): VideoEntry {
  const d = raw.data;
  const poster = d.poster as EmDashMedia;
  return {
    id: raw.id,
    data: {
      title: String(d.title ?? ''),
      description: String(d.description ?? ''),
      file: String(d.video_url ?? ''),
      poster,
      posterAlt: poster?.alt ?? String(d.title ?? ''),
      captions: d.captions_url ? String(d.captions_url) : undefined,
      captionsLang: d.captions_lang ? String(d.captions_lang) : 'en',
      captionsOn: d.captions_on !== false,
      uploadDate: d.upload_date ? new Date(String(d.upload_date)) : new Date(),
      showOnHome: Boolean(d.show_on_home),
      order: typeof d.sort_order === 'number' ? d.sort_order : 100,
    },
  };
}

export async function getVideos(): Promise<VideoEntry[]> {
  const { entries } = await getEmDashCollection('videos', { limit: 50 });
  return entries
    .map((e) => mapVideo({ id: e.id, data: e.data as Record<string, any> }))
    .sort((a, b) => a.data.order - b.data.order || a.id.localeCompare(b.id));
}

export async function homeVideo(): Promise<VideoEntry | undefined> {
  const videos = await getVideos();
  return videos.find((v) => v.data.showOnHome);
}

export async function videoSchema(video: VideoEntry, site: URL) {
  const { title, description, file, poster, uploadDate } = video.data;
  const asset = await resolveImage(poster);
  let thumbnailUrl: string | undefined;
  if (asset) {
    if (isEmDashMedia(asset)) {
      const u = mediaUrl(asset);
      thumbnailUrl = u ? new URL(u, site).href : undefined;
    } else {
      const thumb = await getImage({ src: asset, width: 1280, format: 'jpg' });
      thumbnailUrl = new URL(thumb.src, site).href;
    }
  }
  return {
    '@type': 'VideoObject',
    name: title,
    description,
    uploadDate: isoDateTime(uploadDate),
    contentUrl: new URL(file, site).href,
    ...(thumbnailUrl ? { thumbnailUrl } : {}),
    publisher: { '@id': new URL('/#team', site).href },
  };
}
