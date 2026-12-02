import { load as parseYaml } from 'js-yaml';
import * as z from 'astro/zod';
import { getEmDashCollection, getMenu, getSiteSettings } from 'emdash';
import rawSettings from '../data/site.yml?raw';
import type { EmDashMedia } from './images';

const linkSchema = z.object({ label: z.string(), href: z.string() });

const settingsSchema = z.object({
  title: z.string(),
  tagline: z.string(),
  homeTitle: z.string().optional(),
  description: z.string(),
  established: z.number(),
  homeBase: z.string().default(''),
  nav: z.array(linkSchema).min(1),
  footerNav: z.array(linkSchema).default([]),
  primaryCta: linkSchema,
  social: z.object({
    instagram: z.string().optional(),
    facebookGroup: z.string().optional(),
    discord: z.string().optional(),
    youtube: z.string().optional(),
    tiktok: z.string().optional(),
    email: z.string(),
  }),
  discordServerId: z.string().default(''),
  search: z
    .object({
      googleSiteVerification: z.string().default(''),
      bingSiteVerification: z.string().default(''),
      aiCrawlers: z.enum(['allow', 'search-only', 'block']).default('allow'),
    })
    .prefault({}),
  datadogRum: z
    .object({
      applicationId: z.string().default(''),
      clientToken: z.string().default(''),
      remoteConfigurationId: z.string().default(''),
      site: z.string().default('datadoghq.com'),
      service: z.string().default('the-leftovers'),
      env: z.string().default('production'),
      sessionSampleRate: z.number().min(0).max(100).default(100),
      sessionReplaySampleRate: z.number().min(0).max(100).default(0),
      defaultPrivacyLevel: z.enum(['mask', 'mask-user-input', 'allow']).default('mask-user-input'),
    })
    .prefault({}),
  gtmId: z.string().default(''),
  facebookPagePlugin: z
    .object({
      enabled: z.boolean().default(false),
      pageUrl: z.string().default(''),
    })
    .prefault({}),
  instagramWidget: z
    .object({
      provider: z.string().default(''),
      scriptSrc: z.string().default(''),
      elementClass: z.string().default(''),
    })
    .prefault({}),
  mailingList: z.object({
    provider: z.string().default(''),
    formAction: z.union([z.url(), z.literal('')]).default(''),
    emailFieldName: z.string().default('email'),
    hiddenFields: z.record(z.string(), z.string()).default({}),
  }),
  preorderForm: z
    .object({
      provider: z.string().default(''),
      endpoint: z.string().default(''),
      turnstileSiteKey: z.string().default(''),
      googleFormFields: z.record(z.string(), z.string()).default({}),
    })
    .prefault({}),
  shop: z
    .object({
      bonfireUrl: z.string().default(''),
      alwaysOpenUrl: z.string().default(''),
    })
    .prefault({}),
  leagues: z
    .array(
      z.object({
        name: z.string(),
        logo: z.union([z.string(), z.custom<EmDashMedia>()]),
        logoAlt: z.string(),
      })
    )
    .default([]),
  footerNote: z.string(),
  eventProcess: z
    .object({
      steps: z.array(z.object({ title: z.string(), body: z.string() })).default([]),
      feeNote: z.string().default(''),
    })
    .prefault({}),
  join: z
    .object({
      appUrl: z.string().default(''),
      appTitle: z.string().default(''),
      appBody: z.string().default(''),
      appButton: z.string().default('Sign up'),
      provider: z.string().default(''),
      endpoint: z.string().default(''),
      fieldMap: z.record(z.string(), z.string()).default({}),
      events: z.array(z.string()).default([]),
      paymentMethods: z
        .array(z.object({ label: z.string(), handle: z.string().optional() }))
        .default([]),
    })
    .prefault({}),
});

/** Static fallback parsed from site.yml so sync consumers never crash. */
export const site = settingsSchema.parse(parseYaml(rawSettings));
export type SiteSettings = typeof site;

/**
 * Live EmDash settings: merges EmDash Site Settings, Primary/Footer Menus,
 * and the `site_config` singleton entry, with `site.yml` values as fallbacks.
 */
export async function getSite(): Promise<SiteSettings> {
  try {
    const [emSettings, primaryMenu, footerMenu, configRes] = await Promise.all([
      getSiteSettings(),
      getMenu('primary'),
      getMenu('footer'),
      getEmDashCollection('site_config', { limit: 1 }),
    ]);

    const cfg = (configRes.entries[0]?.data ?? {}) as Record<string, any>;
    const navItems =
      primaryMenu && primaryMenu.items.length > 0
        ? primaryMenu.items.map((i) => ({ label: i.label, href: i.url }))
        : site.nav;
    const footerItems =
      footerMenu
        ? footerMenu.items.map((i) => ({ label: i.label, href: i.url }))
        : site.footerNav;

    const leagues = Array.isArray(cfg.leagues) && cfg.leagues.length > 0
      ? cfg.leagues.map((l: any) => ({
          name: String(l.name ?? ''),
          logo: l.logo as EmDashMedia | string,
          logoAlt: (typeof l.logo === 'object' && l.logo?.alt) ? String(l.logo.alt) : `${l.name} logo`,
        }))
      : site.leagues;

    const steps = Array.isArray(cfg.event_process_steps) && cfg.event_process_steps.length > 0
      ? cfg.event_process_steps.map((s: any) => ({
          title: String(s.title ?? ''),
          body: String(s.body ?? ''),
        }))
      : site.eventProcess.steps;

    const joinEvents = Array.isArray(cfg.join_events)
      ? cfg.join_events.map((e: any) => String(e.label ?? '')).filter(Boolean)
      : site.join.events;

    const joinPayments = Array.isArray(cfg.join_payment_methods) && cfg.join_payment_methods.length > 0
      ? cfg.join_payment_methods.map((pm: any) => ({
          label: String(pm.label ?? ''),
          ...(pm.handle ? { handle: String(pm.handle) } : {}),
        }))
      : site.join.paymentMethods;

    return {
      title: emSettings.title || site.title,
      tagline: emSettings.tagline || site.tagline,
      homeTitle: cfg.home_title || site.homeTitle,
      description: cfg.default_description || site.description,
      established: typeof cfg.established === 'number' ? cfg.established : site.established,
      homeBase: cfg.home_base ?? site.homeBase,
      nav: navItems,
      footerNav: footerItems,
      primaryCta: {
        label: cfg.primary_cta_label || site.primaryCta.label,
        href: cfg.primary_cta_href || site.primaryCta.href,
      },
      social: {
        instagram: emSettings.social?.instagram ?? site.social.instagram,
        facebookGroup: emSettings.social?.facebook ?? site.social.facebookGroup,
        youtube: emSettings.social?.youtube ?? site.social.youtube,
        tiktok: cfg.tiktok_url ?? site.social.tiktok,
        discord: cfg.discord_url ?? site.social.discord,
        email: cfg.contact_email || site.social.email,
      },
      discordServerId: cfg.discord_server_id ?? site.discordServerId,
      search: {
        googleSiteVerification: emSettings.seo?.googleVerification ?? site.search.googleSiteVerification,
        bingSiteVerification: emSettings.seo?.bingVerification ?? site.search.bingSiteVerification,
        aiCrawlers:
          cfg.ai_crawlers === 'allow' || cfg.ai_crawlers === 'search-only' || cfg.ai_crawlers === 'block'
            ? cfg.ai_crawlers
            : site.search.aiCrawlers,
      },
      datadogRum: cfg.datadog_rum && typeof cfg.datadog_rum === 'object'
        ? { ...site.datadogRum, ...cfg.datadog_rum }
        : site.datadogRum,
      gtmId: cfg.gtm_id ?? site.gtmId,
      facebookPagePlugin: {
        enabled: typeof cfg.facebook_plugin_enabled === 'boolean' ? cfg.facebook_plugin_enabled : site.facebookPagePlugin.enabled,
        pageUrl: cfg.facebook_page_url ?? site.facebookPagePlugin.pageUrl,
      },
      instagramWidget: {
        provider: cfg.instagram_provider ?? site.instagramWidget.provider,
        scriptSrc: cfg.instagram_script_src ?? site.instagramWidget.scriptSrc,
        elementClass: cfg.instagram_element_class ?? site.instagramWidget.elementClass,
      },
      mailingList: {
        provider: cfg.mailing_list_provider ?? site.mailingList.provider,
        formAction: cfg.mailing_list_action ?? site.mailingList.formAction,
        emailFieldName: cfg.mailing_list_email_field || site.mailingList.emailFieldName,
        hiddenFields: site.mailingList.hiddenFields,
      },
      preorderForm: {
        provider: cfg.preorder_provider ?? site.preorderForm.provider,
        endpoint: cfg.preorder_endpoint ?? site.preorderForm.endpoint,
        turnstileSiteKey: cfg.preorder_turnstile_key ?? site.preorderForm.turnstileSiteKey,
        googleFormFields:
          cfg.preorder_field_map && typeof cfg.preorder_field_map === 'object'
            ? (cfg.preorder_field_map as Record<string, string>)
            : site.preorderForm.googleFormFields,
      },
      shop: {
        bonfireUrl: cfg.shop_bonfire_url ?? site.shop.bonfireUrl,
        alwaysOpenUrl: cfg.shop_always_open_url ?? site.shop.alwaysOpenUrl,
      },
      leagues,
      footerNote: cfg.footer_note || site.footerNote,
      eventProcess: {
        steps,
        feeNote: cfg.fee_note ?? site.eventProcess.feeNote,
      },
      join: {
        appUrl: cfg.join_app_url ?? site.join.appUrl,
        appTitle: cfg.join_app_title ?? site.join.appTitle,
        appBody: cfg.join_app_body ?? site.join.appBody,
        appButton: cfg.join_app_button || site.join.appButton,
        provider: cfg.join_provider ?? site.join.provider,
        endpoint: cfg.join_endpoint ?? site.join.endpoint,
        fieldMap:
          cfg.join_field_map && typeof cfg.join_field_map === 'object'
            ? (cfg.join_field_map as Record<string, string>)
            : site.join.fieldMap,
        events: joinEvents,
        paymentMethods: joinPayments,
      },
    };
  } catch (err) {
    console.warn('[settings] Falling back to static site.yml settings:', err);
    return site;
  }
}
