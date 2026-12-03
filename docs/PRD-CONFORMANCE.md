# PRD conformance audit

Checked section by section against the PRD, which is committed verbatim at
[`docs/PRD.md`](PRD.md). The original is `_reference/the-leftovers-website-PRD.md`
(358 lines, md5 `b0bbf4e3deede168bdb3f9d4c7a27435`). This file records what
shipped, what deviates and why, and what is deliberately not built.

Sections are dated where they were written, and later passes are appended
rather than rewritten. For **current state and open work in one place**, read
[HANDOFF.md](HANDOFF.md). The most recent pass is
[Nov 2026: EmDash CMS & Cloudflare Workers migration](#nov-2026-emdash-cms--cloudflare-workers-migration).

Legend: **Done** · **Deviation** (built differently, with reason) ·
**Not built** (out of Phase 1 scope, or blocked on a decision)

---

## §2 Goals

| Goal | Status | Where |
|---|---|---|
| 1. Real home reflecting the brand, not a template | Done | Custom brand components in `src/components/brand/`, no UI kit |
| 2. Non-developer can update roster/events/stats without Git | Done | `.pages.yml` + [EDITING.md](EDITING.md) |
| 3. Funnel to community and shop without an e-commerce stack | Done | `/community`, `/shop` link out; no cart |
| 4. Stats page that feels like stats, not a spreadsheet | Done | `/stats` — derived rates, sortable island, gold leader row |
| 5. Free/near-free infra, no monthly bill | Done | GitHub Pages now, Cloudflare Pages ready. $0 |
| 6. Mobile-first, performance, SEO as shaping constraints | Done | Measured: 100/100/100/100 mobile, all 8 pages |

### Non-goals — all honoured
No PBLeague sync, no self-hosted payments, no accounts, no CMS-driven
inventory. Nothing in the repo does any of these.

## §4 Tech stack

Astro · Tailwind + CSS custom properties · islands only where state is real ·
Pages CMS · GitHub · CI on push · native form to the email provider — **as
specified**, except the island *framework* (React, not Svelte) and the host,
both below.

**Deviation — hosting.** The PRD recommends Cloudflare Pages (§4.1) and this
ships on **GitHub Pages**, its documented fallback, at the team's request.
The Cloudflare config (`wrangler.toml`, `_headers`, `_redirects`) is committed
and unused. The real cost is that **the strict CSP and security headers in
`public/_headers` are not active**, since that's a Cloudflare feature. Switch
path in [DEPLOY.md](DEPLOY.md).

**Deviation — UI framework.** §4 specifies Svelte for islands and says to
avoid React "unless a specific feature later demands it". The team chose
**React 19 + shadcn/ui** for tooling and maintainability (shadcn registry
access). Measured cost: the client runtime goes from 15 KB gzipped to 66 KB,
and total JS from 17 KB to 90 KB. Every island is `client:visible`, so
nothing loads until scrolled to and the mobile scores held at 100 — LCP
improved to 1.5s because the homepage countdown stopped loading eagerly. The
tradeoff would start to bite if an island ever moves above the fold.

shadcn ships no second palette: its tokens are redefined in terms of brand
tokens in `global.css`, so registry components land on-brand.

**Deviation — analytics (updated Nov 2026).** Cloudflare Web Analytics is a
Cloudflare-only feature. In Nov 2026 the team added **Google Tag Manager**
(`GTM-KPXD7QD6`) / Google Analytics, gated behind `CookieConsent.tsx` with
Google Consent Mode v2 (`analytics_storage` defaults to `'denied'` and `gtm.js`
only loads once the visitor clicks **Accept analytics**) to comply with EU
ePrivacy / GDPR requirements for European events, alongside `/privacy` and
`/terms` pages. The earlier "no trackers, no cookies" footer claim was removed.

### The islands decision, as built

Originally two Svelte islands. Now React, and the list has grown with the
forms (updated Nov 2026):

| Interactive thing | How it's built | JS cost |
|---|---|---|
| Sortable/filterable stat table | React island, SSR'd as a full `<table>` first | ~5 KB + runtime |
| Event countdown | React island, SSR'd via an Astro wrapper that pins the first value | ~1.3 KB + runtime |
| Photo slideshow | React island on shadcn/ui Carousel (Embla) | ~24 KB + runtime |
| Events month calendar | React island; day links are plain anchors | small + runtime |
| Pre-order form + gallery | React islands on `/preorder/[slug]` | form + runtime |
| Join request form | React island on `/join` | form + runtime |
| Cookie / analytics consent | React island (`CookieConsent.tsx`) in `BaseLayout`, gating GTM behind opt-in | small + runtime |
| Mobile nav toggle | ~30 lines of vanilla JS | negligible |
| FAQ accordion | Native `<details>` | **0** |
| Sponsor marquee | CSS animation | **0** |
| Hero video variant | Declarative `<video autoplay muted>` | **0** |

Total at the time of the React move: ~280 KB raw / ~90 KB gzipped, nearly
all of it the React runtime, which the later islands share. Every island is
`client:visible`.

## §5 Site map

**Superseded Oct 2026** — see "Page merge" below. Originally built as speced:
`/` `/about` `/roster` `/stats` `/events` `/shop` `/community` `/contact` —
**all done**, plus a 404. `/about`, `/roster` and `/stats` now redirect to
`/team`, which combines all three.

`/news` is marked *(phase 2, optional)* in the PRD and is **not built**.
`public/_redirects` 302s `/news` → `/events` so early links don't 404 (inert
on GitHub Pages — see §4 deviation).

## §6 Content model

All seven collections exist with the specified fields: `players`, `events`,
`results`, `sponsors`, `products`, `pages`, `site-settings`. Schemas in
`src/content.config.ts`, CMS forms in `.pages.yml`.

**The required-alt rule is enforced in both places** — `photoAlt`, `coverAlt`,
`imageAlt` and `logoAlt` sit next to every image field and are marked
`required` in `.pages.yml`.

Two deliberate departures, both in the same direction — *keep derivable values
out of the CMS so they can't go stale or contradict each other*:

1. **`events.status`** is specified as an editable `upcoming | past` field. It
   is present but **optional, and treated as an override**. Upcoming/past is
   derived from the date (`src/lib/events.ts`), so nobody has to remember to
   flip a flag the Monday after a tournament. §13 names content upkeep as the
   project's main risk; this removes one chore from it.
2. **`results`** collects raw counts only. Every rate, total and standing on
   `/stats` and the homepage is computed in `src/lib/stats.ts`. A hand-typed
   win rate would eventually disagree with the counts it came from.

**Addition:** a `faqs` collection, not in §6. It feeds the About page
accordion and the `FAQPage` structured data in §10.3.

## §7 Component library

All 12 traditional and all 6 custom components exist.

| Component | Status |
|---|---|
| Hero — image / video bg / text-only | Done (4 variants incl. `brand` for the mockup hero) |
| Two-column, Three-column, CTA strip, Callout | Done |
| Profile/bio card, Gallery/masonry, Sponsor marquee | Done |
| Countdown, FAQ accordion, Newsletter, Social embed | Done |
| PlayerCard (incl. dashed OPEN SLOT variant w/ mascot) | Done |
| EventCard (date badge, tag, CTA, terraced footer) | Done |
| StatLeaderboardTable (sortable, gold top row) | Done |
| TerracedDivider, MascotCallout, SponsorMarquee | Done |

**Gap worth naming: some of these aren't placed on a page yet.** As of
Nov 2026 `Gallery` is on the homepage, and the unplaced list is in
[HANDOFF.md §7](HANDOFF.md#7-open-work-in-priority-order). The original note:
`TwoColumn`, `ProfileCard` and `Gallery`. They're complete and typed, but
they're library stock until something uses them, and each is waiting on
content that doesn't exist: `Gallery` needs event photos, `ProfileCard` needs
a captain/coach bio, `TwoColumn` needs an image for the About page. Dropping
them onto a page with placeholder content would have looked like progress and
produced worse pages.

Likewise the **Hero `video` variant** is implemented and render-tested but no
page uses it — there's no footage in the repo.

## §8 Feature specs

**§8.1 Stats.** Built as v1 structured manual entry, exactly as specified.
`/stats` renders whatever is in `results`; the page says plainly where the
numbers come from and why there's no sync. Phase 2 CSV import and phase 3
PBLI outreach **not built** (correctly — they're later phases).

**§8.2 Shop.** Bonfire recommendation followed. `products` renders teaser
cards that link out; **zero payment or PCI surface** on our infra. Pre-order
batch mechanic is first-class: `preorderCloses` drives a countdown, and
`sold-out` keeps a closed batch visible without taking orders.

**§8.3 Social.** Each channel built to its actual constraint:

| Channel | Built as |
|---|---|
| Facebook group | Link-out only. Groups cannot be embedded by anyone — the component says so in a comment so nobody re-litigates it |
| Instagram | Third-party widget slot, configured from site settings. Unconfigured, it renders a link-out card, not an empty hole |
| Discord | Official free widget, needs only a server ID; falls back to a link-out card. **Oct 2026: the team doesn't run a Discord**, so `social.discord` is empty and all Discord UI hides itself. `/join` replaced "ask in the Discord" |
| Mailing list | Native `<form>` posting straight to the provider. No PII touches our infra |

## §9 Design system

Colour tokens (near-black, crimson, gold, forest, tan) as CSS custom
properties exposed to Tailwind via `@theme`. All four type roles: wordmark,
headline sans (Anton), gold ribbed numerals **as a CSS treatment rather than a
typeface**, and body (Inter). `font-display: swap` throughout.

**Wordmark face, updated:** it started as Permanent Marker, subset to the
glyphs in "THE LEFTOVERS". It's now the **licensed CC Monster Mash Worn**, the
face from the official logo art. It is **deliberately not subset**, because the
licence forbids derivative works. The licence is per-domain with a pageview
allowance (see `ATTRIBUTIONS.md`). The homepage hero uses the official logo
*image*, and the `Wordmark` component is the small nav/footer lockup.

Motifs — `TerracedDivider`, ruyi clouds, lanterns, takeout-box mascot — are
reusable SVG components, so the OPEN SLOT card, the 404 and the newsletter
block share one mascot.

**Deviation:** §9 says treat the wordmark as a static SVG asset rather than
live text. It's a single self-contained SVG component, but the glyphs are
`<text>` pinned with `textLength`/`lengthAdjust` inside a fixed viewBox —
which delivers what the requirement was *for* (identical metrics whether the
brush face loaded, is loading, or failed; no layout shift) without hand-
tracing paths for art that isn't licensed yet. Swapping in real logo art
means replacing two nodes in `Wordmark.astro`.

## §10 Non-functional

**§10.1 Mobile-first.** Single-column base everywhere, columns added upward at
`sm`/`md`/`lg` and never removed. Hamburger nav behind a lightweight island
with the primary CTA kept *outside* it. 44×44px minimum targets. Flat motifs
are SVG; photography goes through `<Image>` with responsive `srcset` and
lazy-loading below the fold. Tested on the throttled Lighthouse mobile
preset, not desktop.

**§10.2 Performance.** Target was ≥90 mobile on all four categories.
**Measured 100/100/100/100 on all eight pages**; LCP 1.5–1.7s (budget 2.5s),
CLS 0 (budget 0.1), TBT 0ms. Fonts self-hosted, subset, `swap`, preloaded.

**§10.3 SEO.** `@astrojs/sitemap`, generated `robots.txt`, canonical URLs,
per-page title/description/OG/Twitter from the `pages` collection's SEO
fields. JSON-LD: `SportsTeam` sitewide, `Person` nested under the team on
`/roster`, `SportsEvent` per tournament, `Product` with price/availability,
`FAQPage` on `/about`. One `<h1>` per page — `PageHeader` owns it and no card
component can introduce a competing one. Roster ↔ stats ↔ events cross-link.

**§10.4 Accessibility.** WCAG AA contrast measured, not assumed — full table
in the [README](../README.md#contrast-wcag-aa). The finding that shaped the
palette: the locked crimson scores **2.18** as text on the near-black base, so
`crimson` is a fill and `crimson-400` is the text variant. Semantic HTML and
keyboard operation for all three interactive things; the stat table sorts via
real `<th>` buttons with `aria-sort`.

## §11 Editorial workflow

As specified: GitHub access is CMS access, day-to-day edits happen entirely in
the Pages CMS UI, every save is a commit to `main` that rebuilds and deploys,
and structural changes go through normal review. Written up for the
non-developer in [EDITING.md](EDITING.md).

One safety property worth stating: `npm run build` is `astro check && astro
build`, so a content file that doesn't match its schema **fails the build
rather than deploying**. The worst case of a bad CMS save is a stale site,
never a broken one.

## §12 Phased rollout

**Phase 1 — complete**, including the launch requirements §12 is explicit
about not deferring (mobile-first layout, CWV budget, sitemap, robots,
per-page SEO metadata and structured data).

**Ahead of schedule:** `/stats` with the manual entry workflow is listed as
Phase 2 and is fully built — the content model made it nearly free.

**Not built (correctly):** CSV import tooling, Snipcart evaluation, PBLI data
partnership. The `/news` recap posts were built in Nov 2026 as `/blog` (see the
note at the end of this file).

## §13 Risks & open questions

| Item | State |
|---|---|
| Stats entry is manual labour, needs an owner | Unchanged — a people problem. Tooling minimises it: counts only, everything else derived |
| Facebook group can't be embedded | Handled and documented in three places so no one designs around a group feed |
| Free-tier caps to monitor | Unchanged — nothing to build |
| **Domain & DNS** | **Resolved** — theleftoverspb.com, live in `astro.config.mjs` and `public/CNAME` |
| Who owns content edits day to day | **Still open.** Tooling is done; the person isn't named |

### Open items added by implementation

1. Security headers inactive until the Cloudflare move (§4 deviation above).
2. No Discord (Oct 2026). `social.discord` is empty, so Discord UI hides itself.
3. Instagram widget unconfigured → link-out card. Allowlist its script origin
   in `public/_headers` when adding it.
4. `mailingList.formAction` is empty (it was a placeholder Buttondown
   endpoint), so the newsletter block points to the community links.
5. `.pages.yml` uses `pattern: {regex: …}` for URL field validation, which I
   could not confirm against the Pages CMS docs (their fields page 404s).
   If the CMS rejects the config, that's the first thing to remove — Zod
   already enforces the same rules at build time.

---

## style-2 UI sheet deltas

The PRD is the contract, and where it and the mockups disagree the PRD wins.
But `docs/design/ui-components.webp` is more prescriptive at component level
than §7's prose, and comparing the two turns up the following. None of it is
broken; all of it is a fidelity choice someone should make on purpose.

### Sheet specifies, not built (status as of the Sept 2026 design-handoff pass — see below)

| # | Sheet | Built | Notes |
|---|---|---|---|
| 1 | **Sold-out badge is crimson filled** | **Now matches** — crimson fill, bone text | Grey read as "inactive"; crimson reads as "gone" |
| 2 | **Leading stat row is SOLID gold with dark text** | **Now matches** — solid gold, ink text | Done while porting the table to React. The ribbed gold numeral would vanish on a gold row, so the leader's jersey number renders as flat ink digits |
| 3 | **Tertiary / text-link button** (gold, underlined) | **Built** — `Button` `variant="tertiary"` | Shipped in the design-handoff pass. Still no page uses it yet |
| 4 | **Disabled button state** (grey) | **Built** — `Button` `disabled` prop | Real `disabled` attribute on `<button>`; `aria-disabled` + `tabindex="-1"` on `<a>`, since anchors have no native disabled state |
| 5 | **Event date badge includes day-of-week** ("SAT" above "SEP 20") | **Built** — `EventCard` | `dayOfWeek()` already existed in `lib/format.ts`, just unused until now |
| 6 | **Ruyi clouds in event/player card corners** | **Built on `PlayerCard`** | Deterministic variant/flip derived from the player's own data (number/name), so no call site needs a new prop. `EventCard` still has none — the handoff's before/after didn't show one there |
| 7 | **Toast / feedback notification** ("Thanks for joining the crew!") | **Built Nov 2026** (`Toast.astro`), no trigger yet | Still no consumer with a reason to trigger one — the newsletter form posts to the provider and leaves the page. The component exists, and placing it is the open part |
| 8 | **Visible labels above form fields** | **Now matches everywhere** | `PreorderForm` already used real labels. The one remaining `sr-only` instance (`NewsletterBlock`'s email field) is fixed in the design-handoff pass |

### Where the sheet and the PRD actively conflict — now resolved

**PlayerCard.** §7 specified "big ghost-type jersey number **behind** photo,
gold ribbed-numeral treatment, name bar, role tag"; the sheet showed the
numeral **beside** the photo in a gold frame, with the name in a crimson
banner and the role in a pill, plus corner clouds. Previously built to the
PRD text. **The Sept 2026 design-handoff explicitly resolves this as a
deliberate decision** — "going with the sheet's version as the new canonical
card" — and `PlayerCard.astro` now matches it: photo/numeral-panel side by
side, crimson name-plate, pill role badge, low-opacity corner cloud.

### Homepage layout

**Nov 2026 update:** `homepage-mockup-b` is now what's built and live on
`/`, after a review round at `/preview/home-b`: the ornate sand hero, the
full-bleed `ImpactBand` manifesto (with the "0 tryouts / 0 bench spots /
100% playing time" stats, which are copy rather than derived data), the
full-width showcase slider, a `TwoColumn` "How it works" CTA, and a crimson
free-agents `ImpactBand` in place of the next-up band, since there is no
confirmed next event yet. The original note follows.

`homepage-mockup-a` is what's built. `homepage-mockup-b` adds a full-bleed
action photo with the *"Paintball builds better people"* manifesto line and
inline stats, plus a crimson full-width next-up band. Both are photography
problems, not code problems — and the manifesto band is the obvious home for
the `TwoColumn` component that currently ships unused (§7 gap above).

---

## Design-handoff audit (Sept 2026)

A second design pass landed as
`_reference/design_handoff_leftovers_audit/` — a Storybook plus rebuilt
mockups for all 7 top-level pages, explicitly "condensed from
docs/PRD-CONFORMANCE.md" (its own words). It resolves most of the style-2
deltas above (updated in the table) and adds new material the PRD never
speced. Published as Artifacts for the team to browse — see the links at the
end of this section — since these are reference HTML, not production code
(the bundle's own README says so explicitly: "do not copy the HTML/inline-
styles directly into the repo").

### What shipped from this pass

- **`TerracedDivider`** redrawn. The original was a sharp procedural zigzag —
  a mountain *skyline*, not a mountain *terrace*. Now a `style` prop with
  three redraws (`rice-terrace` default, `pagoda`, `refined-peaks`); the
  ruyi clouds needed no change (already licensed vector art, already fine).
- **6 new icons** — `cart`, `leaderboard`, `sponsor`, `camera`, `check`,
  `sold-out` — added to `Icon.astro`, same 24×24/1.8-stroke language as the
  existing 12.
- **`Button`** gained `variant="tertiary"` and a `disabled` prop (deltas #3,
  #4 above).
- **`PlayerCard`** reworked per the resolved PRD/sheet conflict above.
- **`EventCard`** gained the day-of-week line (delta #5).
- **`NewsletterBlock`**'s one remaining `sr-only` label fixed (delta #8).

Verified: `astro check` clean, mobile Lighthouse re-run on home/roster/events
(97–100 perf, 100 a11y, CLS 0 across repeated runs — one 0.147 CLS reading
didn't reproduce across three clean re-runs, consistent with this box's
known Lighthouse noise rather than a real shift).

### Discrepancies found between the handoff's README and its own content

Worth recording because the README is prose *about* the bundle, and prose
drifts from the thing it describes:

- **Terraced trim.** The README's summary says to replace the divider "with
  the smooth pagoda-roofline silhouette." The Storybook itself presents
  **three** options and says "pick one," defaults its own live previews and
  code appendix to **rice-terrace** (Option A), and the actual `EventCard`
  mockup explicitly says "terraced footer updated to Option A." Meanwhile
  the `Home.dc.html` hero mockup's own divider uses the **pagoda** path.
  Read charitably, this isn't a contradiction — it's a per-placement choice
  the system was built to support (`style` is a prop, not a global switch) —
  but the README's one-line summary overstates it as a single global
  decision. Implemented as: `rice-terrace` default everywhere, `pagoda`
  only on the homepage `Hero`, matching what the mockups actually show
  rather than what the prose claims.
- **New icon list.** The README lists "cart, location pin, stat/leaderboard,
  calendar-date, gear/marker, chat, check, chevron, social" as needed
  additions. `pin`, `calendar`, `chat`, `chevron` and all four social icons
  already existed (confirmed against `Icon.astro` before touching it); the
  Storybook's own "12 existing + 6 new" icon grid is the accurate count and
  is what got built.

### New material not yet built — needs a decision, not a guess

> **Status update (Nov 2026):** almost all of this has since shipped:
> - Built: `FeatureRow`, `PricingCard`, `ProductGrid` (on `/shop`), `Gallery`,
>   all the `Slideshow` carousel variants, `FormField`/`RadioGroup`/`CheckboxGroup`,
>   and `Toast`.
> - The **brush-stroke Button was built and then reverted** (Oct 2026), because
>   it wasn't working out. Don't rebuild it without asking.
> - Still waiting on photography: the 7-page photo reassembly.
> - Still waiting on a business decision: "Sponsor a Slot".
>
> The text below is the original Sept 2026 note.

None of this shipped in this pass. Each needs either a real photography
answer or a call the team should make, not one I should make for them:

- **Brush-stroke `Button` variant** (`brush-primary`/`brush-outline`) — an
  irregular hand-drawn SVG background behind the label. Exact path data is
  in the bundle's Home hero CTAs; not wired up because making it the
  homepage default is a bigger visual departure than the other button
  additions and deserves a look first, not a silent swap.
- **`Toast.astro`** — static component only, no trigger anywhere on the
  site yet (same reasoning as delta #7 above).
- **`FormField` / `RadioGroup` / `CheckboxGroup`** — speculative: no page
  currently has a form that needs them. The bundle frames these as prep for
  a future contact/roster-enquiry form that doesn't exist yet.
- **5 net-new marketing organisms** (`FeatureRow`, `PricingCard`, 3×
  `Gallery`, `ProductGrid`) and the **full 7-page reassembly**
  (manifesto section, crew slider, "From the Field" teaser, etc.) — the
  large remaining piece. Every image slot in the mockups is a labelled
  striped placeholder; real photography has to land before these can ship
  as actual pages, not mockup HTML with fake content standing in as if real.
- **Worth a business-side look, not just a design one:** the `PricingCard`
  section's example set includes a **"Sponsor a Slot" tier** ($125/event,
  covers one free agent's entry, name on the roster page, socials
  shoutout) — a real monetisation idea shown as a mockup example, not
  sourced from any existing content file. Flagging it here so it doesn't
  get lost as "just an example."

### Reference links (private Artifacts, this account)

- [Design Storybook](https://claude.ai/artifact/U7z7FKdBokERWqJD5XSHoa) — start here
- [Home](https://claude.ai/artifact/AtephDpywCKpW8d977HQN9) · [Roster](https://claude.ai/artifact/BKsYm7F2x879MPa4fWj4tC) · [Events](https://claude.ai/artifact/GYSwah3RSHryUvo4194fE9) · [Shop](https://claude.ai/artifact/5VyMEPBeEBNGuizQaPrCcd) · [About](https://claude.ai/artifact/SCwDP3SZiSN53ghRRUNsXr) · [Contact](https://claude.ai/artifact/HCBM1aWUuW8cedyvgfc5ce) · [Community](https://claude.ai/artifact/DFSYteUw27XmC4aXGeYirY)

The source bundle lives at `_reference/design_handoff_leftovers_audit/`
(gitignored, matching the other `_reference/` material — not committed).

### Honest note on sequencing

The brand guide and `homepage-1` drove the build. I did not review
`style-2`/`homepage-3` in detail until after implementation, when they were
added to the README — which is why these deltas surfaced late rather than
being decided up front. Nothing here contradicts the PRD; it's fidelity
against a sheet that is more specific than the spec it accompanies.

---

## Additions beyond the PRD

Things now in the repo that §6/§7 don't mention, and why.

| Addition | Why |
|---|---|
| `galleries` collection + `Slideshow` | A free-agent team's best recruiting asset is photos of people playing. §7 has a masonry gallery but no carousel, and the team asked for one. `GallerySlideshow.astro` renders the shared mascot empty state until photos exist, so it's safe to ship before the photography |
| `faqs` collection | Feeds the About accordion and the `FAQPage` structured data in §10.3 |
| Facebook **Page** embed | §8.3 ruled out an embedded feed on the assumption the team ran a *Group*, which genuinely cannot be embedded. The team's presence is a **Page** (`facebook.com/leftoverspb`), and Meta's Page Plugin does embed Pages. Wired behind `facebookPagePlugin.enabled`, **off by default**: the plugin loads Meta's SDK and sets cookies, which would make the footer's "no trackers, no cookies" line untrue. Turning it on means changing that copy and allowlisting `facebook.net`/`facebook.com` in `_headers` |
| shadcn token bridge | Keeps one colour system instead of two (see the §4 deviation) |

---

## Page merge: About + Roster + Stats → Team (Oct 2026)

The three pages covered the same subject (who we are / who's playing / how
we're doing) split across three clicks. Combined into one `/team` page with
an in-page jump nav (Story / Crew / Open Slots / Gallery / Stats / FAQ),
plus a new Gallery section reusing `GallerySlideshow` — team photos are
"team content" the merged page is better positioned to show than a standalone
roster list was.

**§5 deviation, tracked explicitly:** the site map is now `/` `/team`
`/events` `/shop` `/community` `/contact`, five nav items instead of eight.

**Old URLs don't 404.** `/about`, `/roster` and `/stats` are now thin
meta-refresh redirect pages (`src/pages/{about,roster,stats}.ts`, not
`.astro` — no reason to load the full layout/font set for a page nobody
reads) pointing at `/team#story`, `/team#crew` and `/team#stats`
respectively. This exists because **GitHub Pages ignores
`public/_redirects` entirely** (Cloudflare-only feature — see
docs/DEPLOY.md), so a meta-refresh is the redirect mechanism that actually
works on the current host. `public/_redirects` is updated to the correct
mapping anyway, so the Cloudflare move needs no follow-up edit. The three
stub routes are excluded from the sitemap (`astro.config.mjs`'s `sitemap()`
filter) since they 200 but aren't real pages.

**Every page now opens with a hero, not just a title block.** `PageHeader`
gained an `images` prop: zero images keeps the original styled motif header
(topo texture + ruyi cloud — never blocked on photography), one image is a
static backdrop, and two or more cross-fade on a slow pure-CSS loop (no JS —
same staggered `animation-delay` technique as `SponsorMarquee`). Fed from a
new `heroImages` field on the `pages` collection, decorative by default. All
of `/team`, `/events`, `/contact`, `/community` and `/shop` are wired to it;
`/events` gained a `pages/events.md` entry it didn't have before, for the
same CMS-editable-hero consistency. `preorder/[slug]` is a deliberate
exception — it already has its own jersey-mockup gallery, so a second
rotating hero would compete with it rather than add anything.

**Events also gained a real calendar** (`Calendar.tsx` +
`EventsCalendar.astro`): a month grid, not just upcoming/played lists.
Marked days are plain `#slug` anchors that jump to the matching `EventCard`
below and work with zero JS; only month-to-month navigation is a client
island. Opens on the month of the next upcoming event — never a blank
"January." Added to the design-handoff Storybook (§04) as a reference too,
republished to the same Artifact URL.

**Form-field style drift, caught and fixed.** Three separate places
(`NewsletterBlock`, `PreorderForm`, `StatLeaderboardTable`) had each
independently typed out an approximation of the design-handoff's "visible
label" form-field spec, and all three had drifted from it (and from each
other) — wrong background shade (`ink-900` instead of `ink-800`), wrong
label letter-spacing (`0.18em` instead of `0.12em`), and a suppressed focus
ring where the spec wants a visible 2px gold outline. Consolidated into
`.field-label` / `.field-input` in `global.css`, one source of truth all
three now reference instead of retyping.

---

## Nov 2026: design system codified

The `_reference/Leftovers_Design_Storybook` reference was ported into the repo
as working documentation, built from production components rather than
mockup HTML.

- **`/design` page** (`src/pages/design.astro`). It shows every component
  with real collection data, plus tokens, motifs, icons, textures and a
  **component index** table. It's `noindex` and kept out of the sitemap. The
  audit and code-appendix sections of the reference were dropped, because
  everything in them had already shipped.
- **New components the reference showed and the repo lacked:** `Pill`,
  `Toast`, `AgendaList`, `ImagePlaceholder`. `Slideshow` also gained
  `single`/`hero` layouts, thumbnail indicators and a crimson caption flag.
  Its default output is unchanged.
- **Shared design data in `src/lib/`.** `icons.ts` (moved out of `Icon.astro`),
  `palette.ts` and `textures.ts` are read by both `/design` and Storybook, so
  the two can't drift apart.
- **Storybook Foundations.** Colors, Typography, Icons and Textures stories,
  with play tests that check the tokens resolve to their documented hex values
  and that every texture tile is served. `.storybook/fonts.css` loads the real
  brand fonts, since Storybook doesn't run Astro's font API.
- **Textures.** `.bg-sand(-bold)` comes from the jersey's contour lines, and
  `.bg-seigaiha(-bold)` is the traditional wave-scale pattern. Both are
  generated seamless SVG tiles (`scripts/make-pattern-tiles.mjs`), with their
  source art in `src/assets/img/brand/`. `<Section tone="sand|seigaiha">` is
  supported, but **no public page uses them yet**.
- **Fixes:** the `FormField` textarea placeholder never showed (there was
  whitespace inside the element). `MascotCallout` now accepts an `h4` heading.
- **Process.** `AGENTS.md` is now tracked and carries the rules: check
  `/design` first, and ship each component change together with its example,
  index row and story.

## Nov 2026: the team's website feedback

From the team's feedback doc (`_reference/The Leftovers Paintball/LEFTOVERS
WEBSITE EDITS.pdf`) and its Google Form. Each of these departs from the PRD or
from earlier decisions here.

- **Headline font: Gasoek One replaces Anton (§9).** The doc asks for Gasoek
  One on all headers. It was already loaded as a preview option, so it is now
  `--font-headline` and Anton, its Fontsource dev dependency and the `/design`
  comparison are gone. It is wide and heavy, so keep headlines short.
- **Team, Events, Shop and Community are hidden.** The doc asks to hide them
  "entirely for now". They still build but are `noindex`, out of the sitemap,
  out of the nav and footer, and unlinked from visible pages (since 4 Nov 2026,
  `seo.noindex: true` in their content files; the sitemap follows the tag). This overrides PRD §5's page list for now. The
  community-channels, open-slots and "From the Field" blocks left the homepage
  for the same reason, and so did the homepage's team-member and season
  counters (they counted placeholder players).
- **Homepage hero uses `.bg-sand`.** First public use of the sand texture.
- **Homepage calendar reads "2027 Season Loading…".** It no longer shows the
  placeholder event, so the page no longer emits `SportsEvent` structured data.
- **Join form wording follows the Google Form.** Ranking, division and format
  options match the form exactly (it now offers 3v3, 5v5, X-Ball, 10v10 and
  Mechanical, and a Beginner / Unranked ranking). Country is free text and
  there is a new optional Facebook profile link. The Event dropdown is
  `join.events` in `site.yml`, not the events collection.
- **Two real sponsors added.** Infamous Paintball and Kinetic Paintball, from
  the doc's partnership paragraph. They show on Contact through the new
  `LogoStrip` component. League logos are `leagues` in `site.yml`.
- **New component: `LogoStrip`.** A static centred logo row, because the
  scrolling `SponsorMarquee` doesn't suit two or three logos.
- **Join form: preferred position and a country picker (4 Nov 2026).** The
  Google Form gained a required "Preferred position" checkbox question (Snake
  Front through Versatile / Any), mirrored on the site with at least one box
  required. Country is now a searchable picker (`CountryCombobox`) instead of
  free text, pre-filled from the browser's language. It posts one canonical
  English name, so the Google Form's question stays short text.
- **Search indexing is content-driven, plus `llms.txt` (4 Nov 2026).** The
  CMS "Hide from search engines" box (`seo.noindex`, on pages and pre-orders)
  now drives the robots meta tag, and a small build integration
  (`integrations/sitemap-noindex.mjs`) drops every `noindex` page from the
  sitemap, replacing the hand-kept exclusion list. robots.txt gained an AI
  crawler policy setting (`search.aiCrawlers`) and `/llms.txt` was added.
  Neither is in §10.3; both are build-time files with no runtime cost.
- **Datadog RUM added, behind the same consent as GTM (4 Nov 2026).** Real
  User Monitoring and 20% Session Replay, so the team can see real load
  times and errors. The SDK is a lazily imported, self-hosted chunk that
  only loads after **Accept analytics**; form input is masked in replays.
  Disclosed on `/privacy`. See `docs/ANALYTICS.md`.
- **Landing page builder added (5 Nov 2026).** Not in the PRD. The team can
  compose pages in Pages CMS from a `landing` collection, using its `block`
  field, rendered by `BlockRenderer`. Chosen over TinaCMS (its visual editor
  needs a server runtime and caps the free tier at two users), Sveltia and
  Decap (previews can't render `.astro`), and CloudCannon (no free plan). The
  tradeoff is no live preview, so drafts build at `/preview/<slug>` instead.
- **`/events` calendar replaced by a season view (5 Nov 2026).** The team plays
  about one event a month at most, so a one-month grid was mostly empty.
  `SeasonStrip` shows each year on one line above its results. `Calendar` stays
  on `/design` in case a season gets busy.
- **Players don't register with the league themselves (5 Nov 2026).** Each event
  has a captain who sorts join requests into squads, collects event fees and
  registers the teams. `registrationUrl` became `eventUrl`, and the upcoming
  card's CTA now goes to `/join`.
- **Roster and hand-entered stats removed (5 Nov 2026).** The `results`
  collection, player stats and the `players` roster (§6, §8.1) are gone, at the
  owner's request. Players rotate by event and nobody was entering stat lines;
  squads and places already live on each event. `team` now lists organizers.
- **Requests close with the event, not the league's deadline (5 Nov 2026).** The
  late-fee date used to close "Request a spot", but it only sets what a team
  pays. Requests now stay open until the event ends, unless the new
  `closedToRequests` box is ticked.
- **Sponsors on every page (5 Nov 2026).** `SponsorBand` sits above the footer,
  through `BaseLayout`, using the existing `LogoStrip`.
- **`/team` removed (5 Nov 2026).** At the owner's request, ahead of a planned
  `/about` page listing team members. `/about` and `/roster` redirect home
  until then. The `team` collection stays, unused, ready for that page.
- **`/about` is a hidden draft (6 Nov 2026).** At the owner's request it's a
  `landing` entry at `/preview/about` rather than the hand-built page in §5, so
  the team can edit it in Pages CMS. `/about` still redirects home until it's
  published.
- **Redirect stubs are `.astro` pages (6 Nov 2026).** `/about`, `/roster` and
  `/stats` were `.ts` endpoints, which build to files with no extension. GitHub
  Pages served those as downloads, so the redirects never ran.
- **`/gallery` added (5 Nov 2026).** Not in §5's site map. A footer-only photo
  page, using a new `grid` indicator on `Slideshow` that loads photos as
  they're reached rather than all at once.
- **Player platform decided (6 Nov 2026).** The owner lifted the no-accounts rule
  for player management only. Requests, squad placement, payments and rosters
  move to a separate private app, because the Google Form and hand-kept Sheet
  don't scale to the number of squads per event. This site stays static, and
  §4's no-backend non-goals still hold for it. Discord, dropped in Oct 2026, is
  being reconsidered for squad chat and isn't decided.
- **Fonts are no longer preloaded (6 Nov 2026).** The §10.2 note above says
  "preloaded", which stopped being true here. Gasoek One came from Google as
  ~90 Korean unicode-range slices, and every one was preloaded: 504KB of font
  ahead of the hero logo, and a 5.0s mobile LCP in PageSpeed Insights. Gasoek
  now ships as local Latin files from `@fontsource/gasoek-one`, and no face is
  preloaded, because on throttled mobile even the remaining three delayed the
  logo (LCP ~1.0s with them, ~0.7s without; CLS 0 either way). The stylesheet
  also stays external despite the "render-blocking" warning: inlining it made
  FCP faster but LCP slower (~1.2s), because the fonts and textures it names
  are then discovered at once and compete with the logo.
- **`/news` built as `/blog` (10 Nov 2026).** §5 and §12 call the phase-2
  recap section `/news`. It's built as a `posts` collection at `/blog`,
  because the owner asked for a blog: recaps are one kind of post alongside
  announcements and news. `/news` redirects to `/blog` (a meta-refresh stub,
  plus `public/_redirects` for Cloudflare). A post can name its event, and that
  event's card links back with "Read the recap". Drafts preview at
  `/preview/blog/<slug>`, like landing pages. `/blog` is noindex until the
  first post is published, so Google never indexes an empty page.
- **Site search with Pagefind (10 Nov 2026).** The PRD has no search. The owner
  asked for one like Astro Starlight's, so `npm run build` now runs Pagefind
  over `dist/` and `/search` queries the static index in the browser. There's
  still no backend and nothing third-party: the index is files on this site.
  Two knock-ons: `script-src` gains `'wasm-unsafe-eval'` (Pagefind's
  WebAssembly; it doesn't allow JS `eval`), and `SiteSearch` is the one island
  that sits above the fold, because on `/search` the box is the page. It still
  hydrates `client:visible` over a server-rendered GET form, and `/search` is
  noindex, so it doesn't affect any page Lighthouse scores for search.
  Indexed: every page that isn't noindex, `<main>` only. Blog posts carry
  category, tag and year filters. Posts also gained a fixed `category` (one
  per post) alongside free-form tags, with static archive pages for both.
- **Self-hosted video with captions (10 Nov 2026).** The PRD has no video.
  The owner asked for a promo video on the home page, with captions. It's
  served from `public/video/` (same origin), not YouTube or Vimeo, so the
  CSP and the consent-gated analytics rule need no exceptions: an embed
  would set cookies before consent and need `frame-src`. Video can't go
  through `<Image>`, so it's the second kind of media in `public/` (after the
  fixed-URL tiles), with a 50 MB per-file ceiling from GitHub. Captions are
  WebVTT next to the video. Drafts come from
  `scripts/prepare-video.py`, which runs Whisper locally, so footage never
  goes to a transcription service.
- **`/join` signs people up on the player app (10 Nov 2026).** The owner chose
  to stop taking join requests through the Google Form while the player app is
  tested. `/join` keeps its steps and FAQs, and its **Sign up** button links
  to `app.theleftoverspb.com`, where new accounts wait for the team to let them
  in. This site still holds no accounts: it's a link out, so no CSP change.
  `join.appUrl` in `site.yml` controls it, and clearing it brings the form back.

---

## Nov 2026: EmDash CMS & Cloudflare Workers migration

At the owner's request, the site migrated from **Pages CMS + GitHub Pages** to
**EmDash CMS (`emdash@1.6`) + Cloudflare Workers (D1 + R2 + KV)** (with local
development running on `@astrojs/node` + SQLite `./data.db` + `./uploads`):

- **Why:** Pages CMS required every non-technical content editor to create a
  GitHub account, lacked a real visual block-building UI for the site's 15
  marketing/landing blocks, and required waiting ~2 minutes per commit for
  GitHub Actions to rebuild static HTML before previewing a draft.
- **What changed:**
  - **Admin Studio (`/_emdash/admin`):** Editors sign in on a Leftovers-branded
    login screen (`/_emdash/admin/login`) via Google OAuth, Discord OAuth,
    passwordless Email Magic Links (`cloudflareEmail`), or WebAuthn passkeys
    with zero GitHub involvement, edit drafts live, preview immediately at
    `/preview/<slug>` and `/preview/blog/<slug>`, and publish instantly without
    waiting on CI rebuilds.
  - **Homepage promoted to `landing/home` blocks:** `/` now renders from the
    published `home` entry in the `landing` collection through
    `BlockRenderer.astro`, while keeping `WebSite` + `SportsTeam` JSON-LD on `/`.
  - **Live FTS5 search (`/search`):** EmDash's SQLite/D1 FTS5 `search()`
    replaced static build-time Pagefind, removing `'wasm-unsafe-eval'` from
    `script-src` in the CSP and making search work under `npm run dev`.
  - **Active strict CSP on SSR (`src/middleware.ts`):** Moving to Cloudflare
    Workers finally activates the strict CSP and hardening headers (previously
    inert on GitHub Pages) across all SSR responses, while allowing same-origin
    framing on `/design` and `/preview/*` and exempting `/_emdash/*`.
  - **Required `alt` text policy (`src/plugins/require-media-alt.ts`):**
    Replaces the `.pages.yml` static field check with an EmDash
    `content:beforePublish` / `content:beforeSchedule` policy plugin that blocks
    publishing any entry whose images lack `alt` text in both the entry and the
    Media Library.
  - **Non-goals still honoured:** Player accounts, squad placement, payments and
    checkout remain out of this site (in `platform/` or external providers).
- **30 Nov 2026, deploys:** code pushed to `main` is deployed by Cloudflare's
  Workers Builds instead of a GitHub Actions workflow, so no Cloudflare API
  token is stored in this public repo. `.github/workflows/ci.yml` still builds
  every pull request.
- **3 Dec 2026, sitemap (§10.3):** `@astrojs/sitemap` and
  `integrations/sitemap-noindex.mjs` only work on a static build, so the
  migration left the site on EmDash's built-in sitemap. That one listed `/home`
  instead of `/`, one `/events` per event, and none of the hand-built pages,
  while robots.txt still pointed at a `/sitemap-index.xml` that returned 404.
  `/sitemap.xml` is now generated on request by `src/lib/sitemap.ts` from the
  same `noindex` settings the pages use; `/sitemap-index.xml` serves the same
  file for anything that still has the old address. The trade-off: hand-built
  pages are listed by name there, so a new page in `src/pages` needs a line.
  The same fix applies to `/llms.txt` and `/blog/rss.xml`: EmDash leaves SEO
  settings out of collection listings, so both had been listing pages hidden
  from search. They now use the `*WithSeo()` helpers in `src/lib/`.
