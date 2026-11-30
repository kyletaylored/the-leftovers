import { getEmDashCollection, type PortableTextBlock } from 'emdash';
import type { EmDashMedia } from './images';

export interface EventLocation {
  venue: string;
  street?: string;
  city: string;
  region?: string;
  postalCode?: string;
  country: string;
  mapUrl?: string;
}

export interface EventFee {
  format: string;
  division: string;
  early: number;
  regular: number;
  late: number;
}

export interface EventSquad {
  name: string;
  division: string;
  place?: number;
  fieldSize?: number;
}

export interface EventEntry {
  id: string;
  data: {
    title: string;
    league?: string;
    startDate: Date;
    endDate?: Date;
    location?: EventLocation;
    eventUrl?: string;
    feeDeadlines?: {
      early?: Date;
      regular?: Date;
      late?: Date;
    };
    closedToRequests: boolean;
    fees: EventFee[];
    squads: EventSquad[];
    status?: 'upcoming' | 'past';
    cover?: EmDashMedia | string;
    coverAlt?: string;
    resultSummary?: string;
    placement?: string;
    notes?: PortableTextBlock[];
  };
}

const toDate = (val: unknown): Date | undefined => {
  if (!val) return undefined;
  if (val instanceof Date) return val;
  const d = new Date(String(val));
  return Number.isNaN(d.getTime()) ? undefined : d;
};

function mapEventEntry(raw: { id: string; data: Record<string, any> }): EventEntry {
  const d = raw.data;
  const startDate = toDate(d.start_date) ?? new Date();
  const endDate = toDate(d.end_date);
  const location: EventLocation | undefined =
    d.venue && d.city
      ? {
          venue: String(d.venue),
          street: d.street ? String(d.street) : undefined,
          city: String(d.city),
          region: d.region ? String(d.region) : undefined,
          postalCode: d.postal_code ? String(d.postal_code) : undefined,
          country: d.country ? String(d.country) : 'US',
          mapUrl: d.map_url ? String(d.map_url) : undefined,
        }
      : undefined;

  const early = toDate(d.fee_early);
  const regular = toDate(d.fee_regular);
  const late = toDate(d.fee_late);
  const feeDeadlines = early || regular || late ? { early, regular, late } : undefined;

  const cover = d.cover as EmDashMedia | undefined;

  return {
    id: raw.id,
    data: {
      title: String(d.title ?? ''),
      league: d.league ? String(d.league) : undefined,
      startDate,
      endDate,
      location,
      eventUrl: d.event_url ? String(d.event_url) : undefined,
      feeDeadlines,
      closedToRequests: Boolean(d.closed_to_requests),
      fees: Array.isArray(d.fees)
        ? d.fees.map((f: any) => ({
            format: String(f.format ?? ''),
            division: String(f.division ?? ''),
            early: Number(f.early ?? 0),
            regular: Number(f.regular ?? 0),
            late: Number(f.late ?? 0),
          }))
        : [],
      squads: Array.isArray(d.squads)
        ? d.squads.map((s: any) => ({
            name: String(s.name ?? ''),
            division: String(s.division ?? ''),
            place: typeof s.place === 'number' ? s.place : undefined,
            fieldSize: typeof s.field_size === 'number' ? s.field_size : undefined,
          }))
        : [],
      status: d.status_override === 'upcoming' || d.status_override === 'past' ? d.status_override : undefined,
      cover,
      coverAlt: cover?.alt ?? String(d.title ?? ''),
      resultSummary: d.result_summary ? String(d.result_summary) : undefined,
      placement: d.placement ? String(d.placement) : undefined,
      notes: Array.isArray(d.notes) ? d.notes : undefined,
    },
  };
}

export function isUpcoming(event: EventEntry, now = new Date()): boolean {
  if (event.data.status) return event.data.status === 'upcoming';
  const end = event.data.endDate ?? event.data.startDate;
  return end.getTime() + 24 * 60 * 60 * 1000 > now.getTime();
}

export function isTakingRequests(event: EventEntry, now = new Date()): boolean {
  return isUpcoming(event, now) && !event.data.closedToRequests;
}

export const seasonOf = (event: EventEntry) => event.data.startDate.getUTCFullYear();

export const shortTitle = (event: EventEntry) => event.data.title.replace(/\s+\d{4}$/, '');

export const fullTitle = (event: EventEntry) => `${shortTitle(event)} ${seasonOf(event)}`;

export function bestFinish(event: EventEntry) {
  return event.data.squads
    .filter((squad) => squad.place)
    .sort((a, b) => (a.place ?? 0) - (b.place ?? 0))[0];
}

export function addressLine(location: NonNullable<EventEntry['data']['location']>) {
  const place = [location.city, [location.region, location.postalCode].filter(Boolean).join(' ')];
  return [location.street, ...place].filter(Boolean).join(', ');
}

export async function getEvents() {
  const { entries } = await getEmDashCollection('events', { limit: 100 });
  const all = entries.map((e) => mapEventEntry({ id: e.id, data: e.data as Record<string, any> }));
  const upcoming = all
    .filter((e) => isUpcoming(e))
    .sort((a, b) => a.data.startDate.getTime() - b.data.startDate.getTime());
  const past = all
    .filter((e) => !isUpcoming(e))
    .sort((a, b) => b.data.startDate.getTime() - a.data.startDate.getTime());
  return { all, upcoming, past, next: upcoming[0] };
}
