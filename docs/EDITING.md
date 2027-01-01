# Editing the site

For whoever's running the site. **You don't need a GitHub account or any code
tools, and you can't break the site by typing in the wrong box** — drafts stay
private until you click **Publish**, and missing image descriptions are caught
automatically before anything goes live.

Everything below happens in **EmDash Admin Studio**. To get there, go to
**`theleftoverspb.com/admin`**, or click **Admin login** at the very bottom of
any page. (Its full address is `https://theleftoverspb.com/_emdash/admin`, and
`http://localhost:4321/_emdash/admin` when running locally.)

Sign in with **Google**, **Discord**, an **Email sign-in link**, or a
**Passkey**. Anyone can see the sign-in screen, but only people who've been
invited can get in: an admin invites new editors from **Users** in the
sidebar. Once you're in, the sidebar lists your content: **Landing pages**,
**Blog posts**, **Page copy**,
**Events**, **Photo galleries**, **Videos**, **FAQs**, **Pre-order drops**,
**Shop items**, **Sponsors**, **Team & Site Config**, plus **Bylines**,
**Taxonomies**, **Sections**, **Widgets**, **Menus**, and **Media**.

**Drafts save safely; clicking Publish updates the live site immediately** — no
waiting for a background build.

---

## Organizers & author bylines

**Bylines** (`/_emdash/admin/bylines`) holds the people who run The Leftovers
and write blog recaps (not players, who rotate by event). Each byline powers
both **blog post author credits** and any landing page with a **Team members**
block (such as the About draft):

- Set **Display name**, **Role / Title** (required), **Bio**, and optional
  **Avatar** photo (make sure the photo has alt text in the Media Library).
- **Website URL**, **Public Contact Email**, and social links (**Instagram**,
  **Facebook**, **TikTok**, **YouTube**) are optional — only filled links show.
- **Display Order** (`1`, `2`, `3`…) controls card order, and **Show in Team
  Members Block** controls whether the card appears on the site while still
  allowing the person to be credited on blog posts.

---

## Reusable Sections & Widgets

- **Sections** (`/_emdash/admin/sections`) are reusable rich-text callouts
  (such as *How Event Sign-Up Works* or *Free-Agent Roster Callout*). Type `/`
  inside any blog post, page, or pre-order pitch editor to drop one in.
- **Widgets** (`/_emdash/admin/widgets`) manage the **Footer blurb**, **Footer
  navigation columns**, and the **Blog categories/topics rail** without touching
  code.

---

## Adding an event

**Events → Add entry.** Name and start date are required. Add the location as
soon as you know it, with the full address: Google needs a venue and city before
it can show the event in search, so an event without one is left out.

**Include the year in the name**, like *Lone Star Open 2026*, so you can tell the
same event apart across seasons in this list.

Players never sign up through the league link. *League event page* is for details
and results; the card's **Request a spot** button goes to the Join page, which
sends players to sign up on the player app, and the event captain registers each
squad. Requests close the day after the
*Late through* date in **Fee deadlines**.

**Fees:** copy the rows from the league's fee table into **League fees (per
team)**, only for the divisions we enter. Enter whole dollars, and add the three
dates in **Fee deadlines**. The Events page shows the next event that has fees.

**Squads:** add every Leftovers squad from the league's team list, with its
division. The site counts them for you.

**Requests stay open until the event ends.** The **Request a spot** button doesn't
depend on the league's fee deadlines. To stop taking players sooner, tick **Closed
to new players** and the button is replaced with a note saying so.

**You do not need to mark an event as past.** Leave *Status override* empty and
the site works it out from the date — an event stays "upcoming" through the end
of its last day and moves itself to "Played" after that. The override field is
only there for the odd case where reality disagrees with the calendar.

After the event, come back to the same entry and fill in each squad's **Final
place** and **Teams in the division** from the league's Places page. The card
works out the best finish from those. Optionally add:

- **Finish** — replaces the worked-out best finish, e.g. `2nd of 12`
- **Result summary** — a sentence or two

To change the numbered steps on the Events and Join pages, go to **Site settings
→ How event sign-up works**.

---

## Shop items

**Shop items → Add entry.** These are teaser cards only — the actual checkout
happens on Bonfire. The **Buy link** is the Bonfire campaign or product URL.

- **Status: Pre-order** puts it in "Open Pre-Orders" at the top of the shop
  page and, if you set **Pre-order window closes**, drives a countdown.
- **Status: Available** puts it under "Always Available".
- **Status: Sold out** greys it out and removes the buy button, so a closed
  batch stays visible without taking orders it can't fill.

When a batch closes, flip the item to **Sold out** rather than deleting it.

---

## Homepage photo slider

Every photo in **Photo galleries** shows on the [Gallery](/gallery) page, one gallery
per event, so to add one there, add it to a gallery with its alt text. Visitors can
click any photo to see it full size and zoom in. To remove a photo from the site,
delete it from its gallery.

**Photo galleries → Game day.** Every photo in this gallery shows in the
homepage slider, in list order.

- **Alt text** is required. Describe what's visible and name nobody.
- **Headline** is the big line on that photo, like *"Off the break"*. Keep it
  to two or three words: on a phone it fills the width.
- **Kicker** is the small gold line above it, like *"NXL · 2026"*. Leave it
  empty and the slide uses the gallery title instead.
- A photo with no headline shows only its kicker, so leaving both empty
  gives you the gallery title ("Game day") on that slide.

---

## Videos

**Videos** holds the team's videos. The one with **Show on the home page**
ticked is the **Watch promo** button next to "Join a squad" at the top of the
homepage: it opens the video in a pop-up player. Untick it and the button
disappears.

- **Video file** is an MP4 under 50 MB. Phone and camera files are usually
  bigger, so send the original to whoever maintains the site. They run one
  command that shrinks it, grabs a poster still and drafts the captions.
- **Poster image** is the still shown before it plays. Its **alt text** is
  required, like every other image.
- **Captions (.vtt)** are the words on screen while it plays. Drafts come from automatic transcription, which mishears names and
  paintball slang. **Read them before you publish.** Open the `.vtt` and change
  only the words; leave the timing lines (`00:00:04.120 --> 00:00:07.900`)
  alone. A video with no talking can leave captions empty.
- **Captions on at the start**: untick it when the video already has
  subtitles in the picture, or the two sets of words stack up. Viewers can
  still switch captions on with the player's CC button.
- **Published** is the date it first went up. Google shows it in video results.

---

## Site settings

**Site settings** holds the things that aren't content: nav labels, social
links, the contact email, the Discord invite, the mailing-list endpoint and the
Bonfire store URL. Changing a social URL here changes it in the footer, the
community page and the contact page at once.

Two fields control how the site shows up in Google:

- **Homepage search title** is the blue headline Google shows for the
  homepage. Keep it under about 60 characters, brand first.
- **Default meta description** is the grey text under it, used by any page
  that doesn't have its own. Keep it under about 155 characters, or Google
  cuts it off with "…".

**Search engines & AI crawlers** holds the Google Search Console and Bing
verification codes (usually not needed: see `docs/SEO.md`) and whether AI
bots like ChatGPT and Claude may read the site. "Allow all" gives the most
visibility; Google and Bing search are allowed whatever you pick.

The image shown when someone shares a link (on Facebook, iMessage, Discord)
is a designed card, not a setting. If it needs changing, ask whoever
maintains the code.

Two fields unlock features that are currently showing link-out cards instead:

- **Discord server ID** — *the team doesn't run a Discord right now, so leave
  the Discord invite and this field blank, and all Discord buttons and
  sections stay hidden.* If a server starts: add the invite link, then paste
  the numeric ID here, and the Community page renders Discord's live widget
  (member count and an inline invite) instead of a button. The server has to
  be public, and the widget has to be enabled in Discord's own Server
  Settings → Widget.
- **Instagram feed widget** — Instagram has no usable live-feed API, so a photo
  grid needs a third-party service (Elfsight, Juicer, SnapWidget all have free
  tiers). Paste its script URL and element class here. **Tell whoever maintains
  the code**, because the site has a strict security policy that has to
  allowlist the new script or the browser will block it.

The **Facebook group has no equivalent** — Facebook doesn't allow embedding
group posts at all, by anyone. The group button is the most that's possible, so
please don't plan a page section around a group feed.

---

## Page copy

**Page copy** holds the body text and SEO fields for Contact, Shop and
Community, and for the Terms and Privacy Policy.

**Short version** is a list of plain-language points shown in a card above
the page text. The Terms and Privacy Policy use it. Keep each point to one
sentence, and when you change the policy, check the points still match it.
The player app links to both pages when people sign up.

**Extra page sections** adds the same ready-made sections as Landing pages
(photo band, CTA strip, FAQ, gallery and the rest) to the bottom of a page,
after its own text. Click **Add block**, pick a section, fill it in and
publish. Leave it empty and the page looks as it always has. It works on
Events, Join, Contact, Shop, Community, Gallery, Blog and the Privacy Policy.

The **SEO** section is worth filling in properly:

- **Search-result title** — up to about 60 characters. This is the blue link
  text on Google.
- **Meta description** — up to about 155 characters. This is the grey text
  under it. Write it as a pitch, not a summary of the page structure.

Leave them blank and the site falls back to the page title and the site
description, which is fine but generic.

**Hide from search engines** keeps a page out of Google: it's left out of the
sitemap and the AI summary (`/llms.txt`) too. The page still works for anyone
with the link. Shop and Community are ticked right now; untick
one (and add it back to the nav in Site settings) to bring it back. Pre-order
drops have the same box.

---

## Building a landing page

**Landing pages** is the page builder. You stack ready-made sections, and the
site handles the design, so a page always looks like the rest of the site.

1. Open **Landing pages** and click **Add an entry**. The **Page title** sets
   the address (a page called "Summer Camp" lives at `/summer-camp`), so pick
   it carefully. It can't reuse an existing address like `/join`: the site
   won't update until you rename it.
2. Leave **Status** on **Draft**.
3. Choose a **Hero**. It always comes first and holds the page's main heading.
   Leave **Ornate** to the homepage, and use **Logo**, **Photo background** or
   **Text only** elsewhere.
4. Under **Sections**, add sections and fill them in. Drag the handle on a
   section to move it.
5. Click **Save** and open `/preview/your-page-slug` (for example `/preview/about`)
   to review your draft right away. Search engines can't see drafts.
6. When it looks right, click **Publish**. If any photo is missing alt text,
   EmDash will tell you which image needs a description before publishing. Once
   published, the page is live immediately at `/your-page-slug` (and `/` for the
   `home` entry). Nothing links to a new page until you add it under **Menus**
   or link to it from another page.

| Section | Use it for |
|---|---|
| **Photo band** | A big action photo with bold copy. The strongest section |
| **Big statement** | A few large lines of text, centred, with optional decorative rules |
| **Team members** | Everyone in Team Members as large cards that alternate sides, in sort order |
| **Quote** | Someone's exact words with their name, plus an optional line for where or when, a link to the original and a photo. With a photo it's a wide band, and **Quote side** picks left or right; without one it's large and centred. Keep quotes short, and don't put two photo bands next to each other. Get their OK before quoting them by name |
| **Divider** | A decorative rule between two sections on the same background |
| **Photo gallery** | A slider of one of your Photo galleries |
| **Photo and text** | A calm boxed section, with numbered steps if you need them |
| **Announcement panel** | A boxed notice, with league logos if you want them |
| **Three columns** | Short points side by side, three to a row. Each can have an icon. **Layout** puts the icon above or beside the title, or centres everything; **Icon style** picks a square or a circle |
| **Feature row** | One photo beside a short pitch. **Show as** can frame an app screenshot in a phone or a browser window instead, uncropped |
| **Text** | Plain paragraphs. Leave a blank line between them |
| **Call to action strip** | A full-width band asking people to do one thing |
| **Newsletter signup** | The mailing-list form |
| **FAQs** | The questions from the FAQs section. They also show on the Join page |
| **Latest blog posts** | The newest blog posts, as photo cards or a compact list. Hidden until a post is published |

Two rules keep pages looking right:

- **Don't put two full-width photo sections in a row** (Photo band, Photo
  gallery). Put something calmer between them, like Photo and text.
- **Every photo needs alt text** describing what's in it.

---

## Writing a blog post

**Blog posts** are event recaps, announcements and team news. They live at
`/blog`.

1. Open **Blog posts** and click **Add an entry**. The **Title** sets the
   post's address, so pick it carefully.
2. Leave **Status** on **Draft**.
3. Fill in the **Publish date** and a **Summary**: one or two sentences, under
   200 characters. The summary shows on the post's card and in Google.
4. Pick a **Category**: News, Recap, Gear or Training. It's the badge on the
   post's card and a filter on the blog page. Then pick yourself as **Author**. For a recap, pick the **Event** too: the post
   links to the event, and the event's card on the Events page gets a "Read the
   recap" button.
5. Add a **Cover photo** (landscape works best) and its **alt text**. Without a
   photo the card shows the mascot, which is fine.
6. Tags are optional. Add a couple of short ones, like "Bushball" or
   "Fundraiser", and reuse the same ones so they stay tidy. Each tag gets its
   own page listing its posts, linked from the bottom of the post. (Don't
   repeat the category as a tag.)
7. Write the post. You can add headings, lists, links and photos. Every photo
   needs a description, for the same reason as alt text.
8. Click **Save** and open `/preview/blog/your-post-slug` to check your draft
   immediately. Search engines can't see drafts.
9. When it looks right, click **Publish**. The post goes live immediately at
   `/blog/your-post-slug` and appears at the top of `/blog` and in site search.

Tick **Feature at the top of the blog** to show a post in the large slot at the
top of `/blog` even after newer posts arrive. Reading time is worked out for
you.

If you correct a post later, set **Updated date**. It shows in small print
under the byline on the post itself, not on the cards.

The blog page has a filter row: a chip for each category with posts, the most
used tags, and a search box. Every page and post on the site can also be
searched at `/search` (the magnifying glass in the navigation). Search picks up
changes with each publish; hidden pages and drafts never appear in it.

The blog page stays hidden from Google until the first post is published.
It's not in the navigation yet: add **Blog** (`/blog`) under **Navigation** in
**Site settings** when you're ready for people to find it.

---

## Using an AI assistant

You can let an AI app (ChatGPT, Claude, Copilot, Gemini and others) read and
edit the site's content for you. In the admin sidebar, click **Connect your AI** (below
**Settings**). Choose your app, follow its steps, then paste the prompt into
your first chat. When you sign in, untick any permissions you don't need, like
**Full administrative access**.

The assistant signs in as you, so it can only do what your account can. Ask it
to save drafts, and check them before you publish. To stop it, remove the
connector in your app.

## What to do if something looks wrong

1. **Check you saved.** Then give it 60 seconds and hard-refresh.
2. **Still wrong after a couple of minutes?** The build probably failed, which
   means something didn't match what the site expects. The live site is
   untouched — it's still serving the last good version, so nothing is broken
   for visitors. Tell whoever maintains the code and mention what you edited.
