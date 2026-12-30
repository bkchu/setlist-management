---
name: The Sunday Setlist
description: A focused, document-feeling setlist manager for worship teams — warm dark, hairline structure, single honey accent.
colors:
  bg-base: "oklch(14% 0.008 60)"
  bg-elevated: "oklch(18% 0.008 60)"
  bg-sunken: "oklch(11% 0.006 60)"
  bg-overlay: "oklch(20% 0.008 60)"
  fg-default: "oklch(92% 0.008 60)"
  fg-muted: "oklch(68% 0.008 60)"
  fg-dim: "oklch(50% 0.006 60)"
  fg-on-accent: "oklch(18% 0.04 60)"
  border-hairline: "oklch(28% 0.005 60)"
  border-strong: "oklch(38% 0.005 60)"
  accent: "oklch(78% 0.13 75)"
  accent-muted: "oklch(58% 0.09 75)"
  accent-soft: "oklch(30% 0.04 75)"
  destructive: "oklch(60% 0.18 25)"
  destructive-soft: "oklch(28% 0.06 25)"
  success: "oklch(70% 0.10 150)"
  warning: "oklch(75% 0.14 85)"
typography:
  display:
    fontFamily: '"Geist", ui-sans-serif, system-ui, sans-serif'
    fontSize: "1.625rem"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.015em"
  headline:
    fontFamily: '"Geist", ui-sans-serif, system-ui, sans-serif'
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  title:
    fontFamily: '"Geist", ui-sans-serif, system-ui, sans-serif'
    fontSize: "0.9375rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.005em"
  body:
    fontFamily: '"Geist", ui-sans-serif, system-ui, sans-serif'
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: "0"
  label:
    fontFamily: '"Geist", ui-sans-serif, system-ui, sans-serif'
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "0.005em"
  mono:
    fontFamily: '"Geist Mono", ui-monospace, SFMono-Regular, monospace'
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "0"
rounded:
  none: "0px"
  sm: "4px"
  md: "6px"
  lg: "8px"
  pill: "9999px"
spacing:
  px: "1px"
  "0.5": "2px"
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
  "10": "40px"
  "12": "48px"
  "16": "64px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.fg-on-accent}"
    typography: "{typography.title}"
    rounded: "{rounded.md}"
    padding: "8px 14px"
    height: "32px"
  button-primary-hover:
    backgroundColor: "{colors.accent-muted}"
    textColor: "{colors.fg-on-accent}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.fg-default}"
    typography: "{typography.title}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
    height: "32px"
  button-ghost-hover:
    backgroundColor: "{colors.bg-elevated}"
    textColor: "{colors.fg-default}"
  button-destructive:
    backgroundColor: "transparent"
    textColor: "{colors.destructive}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
    height: "32px"
  input-text:
    backgroundColor: "{colors.bg-sunken}"
    textColor: "{colors.fg-default}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
    height: "34px"
  chip-key:
    backgroundColor: "transparent"
    textColor: "{colors.fg-default}"
    typography: "{typography.mono}"
    rounded: "{rounded.sm}"
    padding: "2px 6px"
    height: "22px"
  row-list:
    backgroundColor: "transparent"
    textColor: "{colors.fg-default}"
    typography: "{typography.body}"
    rounded: "{rounded.none}"
    padding: "10px 16px"
    height: "44px"
  row-list-hover:
    backgroundColor: "{colors.bg-elevated}"
    textColor: "{colors.fg-default}"
  row-list-active:
    backgroundColor: "{colors.bg-elevated}"
    textColor: "{colors.accent}"
  sidebar-item:
    backgroundColor: "transparent"
    textColor: "{colors.fg-muted}"
    typography: "{typography.title}"
    rounded: "{rounded.md}"
    padding: "6px 10px"
    height: "30px"
  sidebar-item-active:
    backgroundColor: "{colors.bg-elevated}"
    textColor: "{colors.fg-default}"
  card:
    backgroundColor: "{colors.bg-elevated}"
    textColor: "{colors.fg-default}"
    rounded: "{rounded.lg}"
    padding: "20px"
---

# Design System: The Sunday Setlist

## 1. Overview

**Creative North Star: "The Lectern."**

A worship setlist is a service order: a small, sacred document a leader hands to a team. The interface should feel like that document — a focused page on a quiet desk, lit by a single warm lamp. Nothing on the page demands attention for itself; the words, dates, keys, and song names carry all the meaning. The tool is the lectern, not the sermon.

The system rejects every "music app" reflex: no neon-green-on-black DAW costume, no glow effects, no glassmorphism, no card grids tiled across the dashboard pretending each tile is equally important. It also rejects the generic shadcn default — the look of components arranged without conviction. Every surface is composed of warm dark neutrals, hairline borders, and a single muted honey accent used like punctuation. Density is precise (Linear); breathing room is generous between regions (Things 3).

**Key Characteristics:**

- Warm dark neutrals (slight orange-yellow hue, not cold blue).
- One accent — muted honey — used on ≤10% of any surface.
- Hairline 1px borders carry structure; shadows are nearly absent.
- Rows, not cards. Cards exist only for true single objects.
- Fixed type scale (1.18 ratio), one family with mono for data.
- Tight radius scale (4 / 6 / 8 px). Nothing softer.
- Motion is 150–200ms ease-out-quart, state-conveying only.

## 2. Colors: The Warm Lamp Palette

A warm dark palette tuned for evening planning. Hue centered around 60° (warm gray-orange) for neutrals, 75° (honey/amber) for the single accent. Chroma intentionally low everywhere except the accent — the eye should rest, not be pulled.

### Primary

- **Honey Accent** (`oklch(78% 0.13 75)`): the single voice. Used for the primary CTA, current-selection indicators, today's-date marker, active sidebar item, focus ring. Never as decoration, never as a background flood.

### Neutral

- **Lamp-Lit Black** (`oklch(14% 0.008 60)`): the base canvas. Main content surface. Warm enough to read as "evening room", not "monitor in a server closet".
- **Sunken Slate** (`oklch(11% 0.006 60)`): the sidebar, drawer, and input field background. One step deeper than base — recedes.
- **Elevated Slate** (`oklch(18% 0.008 60)`): cards, hover-state row backgrounds, popover surfaces. One step above base.
- **Overlay Slate** (`oklch(20% 0.008 60)`): modal and command-palette surfaces. The only altitude above Elevated.
- **Paper White** (`oklch(92% 0.008 60)`): primary text. Warm white, never pure white. Pairs against base for >12:1 contrast.
- **Margin Gray** (`oklch(68% 0.008 60)`): secondary text — dates, metadata, song key labels.
- **Whisper Gray** (`oklch(50% 0.006 60)`): tertiary text and placeholder copy. The least-emphasized legible text.
- **Hairline** (`oklch(28% 0.005 60)`): the default 1px border. Almost invisible against base; carries structure without weight.
- **Strong Hairline** (`oklch(38% 0.005 60)`): emphasized borders — focused inputs, table header dividers.

### Semantic

- **Destructive Coral** (`oklch(60% 0.18 25)`): delete actions, error states. Warm red — harmonizes with the palette, doesn't fight it.
- **Quiet Success** (`oklch(70% 0.10 150)`): success toasts only. Muted. Never used for a CTA or primary affordance.
- **Warning Amber** (`oklch(75% 0.14 85)`): empty-this-week warnings, near-miss states. Close to the accent in hue, deliberately — these are warnings *from* the system, not separate voices.

### Named Rules

**The One Voice Rule.** The honey accent is used on ≤10% of any rendered surface. If you have two amber elements competing in the viewport, one is wrong. Demote it.

**The Warm Black Rule.** The base canvas is never `#000` and never cool. If a value reads cold-blue against a warm wall, it's wrong. The scene is "kitchen-table laptop under a warm overhead light," not "SRE console at 2am."

**The Hairline Rule.** Borders are 1px. Side-stripe accents (`border-left: 3px solid amber`) are forbidden — every border is full and uniform. Emphasis is always type weight, color, or scale.

## 3. Typography

**Display Font:** Geist (with `ui-sans-serif, system-ui, -apple-system, sans-serif` fallback).
**Body Font:** Geist (same family, same fallback).
**Mono Font:** Geist Mono (with `ui-monospace, SFMono-Regular, Menlo, monospace` fallback) — used exclusively for data: song keys, durations, dates rendered numerically, time signatures.

**Character:** A single family family carries the whole UI. Geist is modern, slightly geometric, neutral — it doesn't add personality, it gets out of the way. Geist Mono handles musical and temporal data; the typographic switch is itself a signal ("this is a key, not a name").

### Hierarchy

Fixed rem scale, 1.18 ratio between adjacent steps. No fluid `clamp()` typography — users view product UI at consistent DPI; fluid display headlines look worse in a sidebar than they do on a hero.

- **Display** (600, 1.625rem / 26px, line-height 1.15, letter-spacing −0.015em): dashboard hero — *"Sunday, May 18"*. Used at most once per page. Never as a section header.
- **Headline** (600, 1.25rem / 20px, line-height 1.25, letter-spacing −0.01em): page titles, setlist names on the setlist detail page.
- **Title** (600, 0.9375rem / 15px, line-height 1.35): card titles, table row titles, sidebar group labels, button labels.
- **Body** (400, 0.875rem / 14px, line-height 1.55): paragraphs, descriptions, form helper text. Cap line length at 65–75ch for any prose region.
- **Label** (500, 0.75rem / 12px, line-height 1.3): form field labels, metadata captions, microcopy under inputs.
- **Mono** (500, 0.8125rem / 13px): song keys (`Em`, `G`), durations (`4:32`), tempos (`72 BPM`), numeric dates in tables (`05/18`).

### Named Rules

**The One Family Rule.** No display/body pairing. No serif anywhere. Geist Sans carries headings, buttons, labels, prose, data labels; Geist Mono carries data values only. Anything else is forbidden.

**The Display-Per-Page Rule.** Display type appears at most once per page, anchoring the primary user action. A page with two Display headers has lost its hierarchy.

**The Mono-For-Data Rule.** If the value is musical (key, time, tempo, duration, count), it's Mono. If the value is narrative (song name, person, description), it's Sans. The switch is the affordance; users learn to scan by it.

## 4. Elevation

The system is flat by doctrine. Depth is conveyed through **tonal layering** — the three neutral surface tokens (sunken / base / elevated / overlay) carry hierarchy. Shadows exist for two purposes only: popovers/dropdowns and modals that float above the page.

### Shadow Vocabulary

- **Ambient-low** (`box-shadow: 0 4px 16px -4px oklch(0% 0 0 / 0.5)`): popovers, dropdowns, hover cards. Just enough to separate from the surface beneath.
- **Ambient-modal** (`box-shadow: 0 16px 40px -12px oklch(0% 0 0 / 0.6)`): dialogs and command palettes. Used at most once on screen at a time.

No glow shadows. The three `--shadow-glow-*` tokens from the legacy system are deleted.

### Named Rules

**The Flat-By-Default Rule.** Surfaces are flat at rest. Use tonal layering (sunken/elevated) to distinguish regions, not shadow.

**The No-Glow Rule.** Glow effects (colored box-shadow on hover, ring-with-spread on buttons) are forbidden. Focus uses a 1px solid `accent` ring at offset 2px; never a fuzzy glow.

## 5. Components

### Buttons

- **Shape:** 6px radius (`rounded.md`). No pills, no full-round buttons except the icon-only sidebar collapser.
- **Primary:** Honey accent background, dark text (`fg-on-accent`). 8px / 14px padding, 32px height. Used for the one primary action per page (create setlist, save, send).
- **Ghost:** Transparent background, default text. 8px / 12px padding. Used for secondary actions, toolbar buttons, table-row actions.
- **Destructive:** Transparent background, `destructive` text. Same shape as Ghost. Only the most consequential delete actions earn this color; everything else is a Ghost button in a confirm step.
- **Hover:** Primary fades to `accent-muted`; Ghost fades to `bg-elevated`.
- **Focus:** 1px solid `accent` ring at `outline-offset: 2px`. No box-shadow.
- **Disabled:** 40% opacity, `cursor: not-allowed`. No gray overlay.

### Inputs / Fields

- **Style:** `bg-sunken` background, `hairline` 1px border, 6px radius, 8px / 12px padding, 34px height. Geist Sans body type.
- **Focus:** Border becomes `strong hairline`, ring becomes 1px solid `accent` at 2px offset.
- **Error:** Border becomes `destructive`, helper text below in `destructive` color. No red background flood.
- **Placeholder:** `whisper gray`.
- **Disabled:** 40% opacity, no cursor change beyond `not-allowed`.

### Chips (song-key chips, status chips)

- **Style:** Transparent background, `hairline` 1px border, 4px radius, 2px / 6px padding. Mono type at 13px.
- **Reading:** A chip is a *notation*, not a tag. Don't fill them.
- **State chips (Empty, Ready, Past):** same shape, with text color shifting to `fg-muted` (Past), `accent` (Ready / today), or `destructive` (Empty when imminent).

### Row-list (dominant pattern)

The primary repeating component for setlists, songs, and most list views.

- **Shape:** No radius, no border on row itself. Rows are separated by a single `hairline` 1px bottom border.
- **Padding:** 10px vertical / 16px horizontal, 44px row height (mobile-tap-safe).
- **Hover:** Background fades to `bg-elevated` over 150ms ease-out-quart. No translate, no shadow, no scale.
- **Active / selected:** Background `bg-elevated` + title text color `accent`. A 1px solid `accent` left edge (full-height, 1px wide — *this is the only sanctioned vertical accent stripe in the system and it is exactly 1px*).
- **Action affordances:** Right-aligned ghost icon buttons. With a mouse they appear at row hover via opacity, not via mount. On touch they are always visible.

### List search

The search on a page that lists things narrows that list. It never opens a second list over it. Songs and Setlists work this way. Build a new one from `use-list-search.ts` and the parts in `components/list-search/`.

- **Field:** the input style, full width of the list, search icon on the left. At rest the placeholder says how much there is: "Search 122 songs". While searching, the right end shows "8 of 122" in Mono and a clear button.
- **Position:** stays at the top while the list scrolls, on `bg-base`, with the list's own top hairline under it. No shadow.
- **Matches:** the typed letters keep `fg-default` and the rest of the name drops to `fg-muted`. Never the accent: eight honey words on one page break the One Voice Rule.
- **Matches outside the name:** a row always shows why it is there. A phone gives a matching artist its own line, and setlist results show the whole date ("Sun, May 31, 2026"), in `fg-default` when the date is what matched.
- **Order:** songs put the best match first. Setlists stay newest first, because people look for a service by when it was.
- **No match:** one row says so and offers to add what was typed. The closest names follow, if there are any.
- **Keyboard:** Enter or the down arrow moves to the first row, arrows move between rows, Escape clears.
- **Back:** the search is in the page address, so going back from a row returns to the same results and the same place.

### Picking a song

Adding a song to a setlist starts with the search, never with a choice between a song there is and a new one. Built from `song-picker.tsx`, with the same field, matches and keys as a list search.

- **Every song shows up.** One that is already in the setlist says "In this setlist" and can't be picked. Leaving it out reads as "we don't have it", and people then add it again.
- **A row tells songs apart:** title and artist, then when it was last played, in which key, and which charts it has.
- **Create comes after the results** and takes the typed words as the title. While a title is typed, songs that may be the same one are listed under it, ready to use instead. It never blocks: two songs can share a name.
- **The key it was last played in is picked already.** Setlists still to come don't count as played.
- **Held at the top of the screen,** so the keyboard covers the end of the list and not the search.

### Cards (used sparingly)

- **Shape:** 8px radius (`rounded.lg`). 20px internal padding. `bg-elevated` background, no border, no shadow at rest.
- **Use case:** Single highlighted object on a page — *"This Sunday: [name]"* dashboard hero. Not for repeating content.
- **Forbidden uses:** Card grids of equal-weight tiles, nested cards (card inside card is always wrong), cards as a substitute for rows.

### Sidebar

- **Background:** `bg-sunken`.
- **Width:** 240px expanded, 56px collapsed. Persistent on desktop, drawer (vaul) on mobile.
- **Items:** 6px / 10px padding, 30px height, 6px radius. `fg-muted` default, `fg-default` hover, `bg-elevated` background + `fg-default` text + 1px `accent` left edge when active.
- **Typography:** Title size (15px), 500 weight.
- **Sections:** label groups in 12px `fg-dim` uppercase letter-spaced labels, never bordered.

### Dialog / Modal

- **Surface:** `bg-overlay`, 8px radius, 20px padding, no border.
- **Overlay:** `oklch(0% 0 0 / 0.55)` scrim.
- **Shadow:** `Ambient-modal`.
- **Used for:** Destructive confirms only. Creation flows use inline forms or right-edge drawers (vaul). The current `setlist-form` modal becomes a drawer.

### Command Palette (cmdk)

- **Trigger:** `⌘K` (already wired via cmdk).
- **Surface:** `bg-overlay`, centered, 480px width, 8px radius, `Ambient-modal` shadow.
- **Input:** No border, transparent background, full-width header. Bottom hairline separates from results.
- **Results:** Row-list pattern; selected row gets accent left edge.

### Touch (iPad first)

The iPad is the primary device. The sizes above are the mouse layout; touch gets its own.

- **Detect the input, not the width.** Use the `touch:` variant (`pointer: coarse`) and the `mouse:` variant (`hover: hover` and `pointer: fine`). An iPad is wider than `md` and has no mouse, so `md:` must never stand in for "has a mouse".
- **Hit area:** every tappable control is at least 44px by 44px on touch. Buttons, inputs, selects, menu items, tabs, chips and nav items grow to 44px. A control that must stay small (checkbox, switch, drag handle, inline text link) takes the `tap-target` class, which adds an invisible 44px hit area.
- **Icons:** 18px inside text buttons and fields, 20px in icon-only buttons and navigation. 14px is the mouse size.
- **Hover:** hover styles apply only with a mouse (`hoverOnlyWhenSupported`). Nothing is hidden behind hover on touch; on iPad Safari a hover-revealed control costs the first tap.
- **Inputs:** 16px text on touch. iPhone Safari zooms the page on focus below that.
- **Check:** the touch audit script in the wiki (setlist-management, harness folder) lists any tappable control under 44px at iPad and iPhone sizes. It should report zero.

### Brand mark ("Set in Lines", December 2026)

An S drawn in parallel honey lines (`#E8AA4E`) on a superellipse tile. It replaced the lowercase-s chip.

- **Tile color:** in the app and the browser tab favicons the tile is warm charcoal `#241E1A`. The logo pack's ink `#0C0806` is the same as `bg-base`, so on the app's pages the tile disappeared. Icons shown against a wallpaper or a lighter background keep the ink tile: `apple-touch-icon.png`, `icon-192.png`, `icon-512.png` and `og-image.png`.

- **Size picks the drawing.** The mark has four drawings. Below 24px it uses two heavy lines, 24 to 29px and 30 to 39px each get a four-line drawing tuned for that size, and 40px and up use the master. `SundaySetlistLogo` takes a `size` in pixels and picks the drawing; never scale one drawing with CSS.
- **Where it sits:** 28px next to the product name (sidebar, login), 40px above a centered page title (onboarding, reset password).
- **Files:** `public/favicon-v2.svg` is the 32px drawing on the charcoal tile; `favicon-16x16-v2.png`, `favicon-32x32-v2.png`, `apple-touch-icon-v2.png` (full-bleed, iOS rounds it), `icon-192-v2.png` and `icon-512-v2.png` (pre-shaped tile, for `site.webmanifest`), and `og-image.png` (1200x630 link preview). Safari can hold on to an icon by its address, so a changed icon gets a new file name. `apple-touch-icon.png` stays as a copy because iOS also looks there on its own. `favicon.ico` holds the 16 and 32 pixel PNGs, because browsers and iOS ask for it without a link, and without it Netlify sends its own logo.
- Keep a quarter of the tile's width clear around it. Never stretch it on one axis.

## 6. Do's and Don'ts

### Do:

- **Do** size for touch with `touch:` and reveal-on-hover with `mouse:`; never with a width breakpoint.
- **Do** use OKLCH for every color value. Never `#000`, never `#fff`, never raw hex if a token exists.
- **Do** use the honey accent on ≤10% of any surface (The One Voice Rule).
- **Do** use rows for repeating content; reserve cards for single highlighted objects.
- **Do** use 1px hairline borders for all structure. No 2-3px borders, no side-stripe accents wider than 1px.
- **Do** use Geist Sans for all text and Geist Mono only for keys/durations/numeric dates (The Mono-For-Data Rule).
- **Do** keep the type scale fixed: Display 26 / Headline 20 / Title 15 / Body 14 / Label 12 / Mono 13. No fluid clamp on UI type.
- **Do** use tonal layering for depth (`bg-sunken` → `bg-base` → `bg-elevated` → `bg-overlay`).
- **Do** ship every interactive component with default, hover, focus-visible, active, disabled, loading, and error states.
- **Do** use skeletons for loading, never spinners in content regions.
- **Do** use empty states that name the noun and the action: *"No songs yet. Add the first."*
- **Do** keep motion to 150–200ms ease-out-quart, state-conveying only.

### Don't:

- **Don't** ship generic unchanged shadcn output — every primitive gets re-skinned to the system before it's used.
- **Don't** use neon-on-black music-app aesthetics. No `#39FF14`, no `#00FF7F`, no `#39ff14`-adjacent values. The accent is muted honey, not electric green.
- **Don't** use SaaS cream (beige + pastel + soft-rounded). Radii cap at 8px.
- **Don't** use glassmorphism. No `backdrop-filter: blur`, no semi-transparent white-tinted surfaces. The deleted `--shadow-glass` token does not return.
- **Don't** use glow effects. The `--shadow-glow-*` tokens are deleted. Focus is a 1px ring, not a fuzzy halo.
- **Don't** stack equal-weight cards in grids. If three cards are competing on a dashboard, two are wrong.
- **Don't** use side-stripe `border-left` greater than 1px. The single 1px accent left edge on the active row/sidebar item is the only sanctioned stripe.
- **Don't** use display fonts in UI labels, button text, table headers. Geist only.
- **Don't** use gradient text (`background-clip: text` on a gradient). Solid colors only.
- **Don't** introduce modals for creation. Use inline forms or right-edge drawers.
- **Don't** decorate motion. No bouncing buttons, no elastic carousels, no orchestrated page-load sequences.
- **Don't** use em dashes (`—`) in UI copy. Use commas, colons, or periods. (Yes, this DESIGN.md uses them; UI copy may not.)

## Words

One name for each thing, on every screen. Say what happened, then what to do next.

- **Chart**: the uploaded PDF or photo. Not "file", "page", "sheet music" or "chord sheet".
- **Team's key**: the key everyone plays the song in. The large letter, in the setlist and on the chart, is always this one, and it always has these words under it.
- **Chart in D**: the key of the chords on the uploaded chart. The app goes by those chords, not by the key the chart was saved under. "Fix key" in the chart's menu is the only place to correct it.
- **Original**: the chart as it was uploaded, with nothing drawn over it.
- **Capo 3**, with "A shapes" under it: what one guitarist plays. Never "in A" and never "A, capo 3", which read as if the song were in A. In a setlist a person can only pick a capo; another key can only be looked at, on the song page and in quick access.
- **Everyone** or **only you**: said wherever a change reaches others, or doesn't. A button that changes something for the team ends with "for everyone". Not "for the whole team". A window where every field is shared opens with "The whole team sees these changes."
- **A change says who made it and when**: "You changed the key from C to E today." "You picked capo 4 (C shapes) today, just for you." Never "You play E chords", which reads like a fact about the song.
- **Check** chords the app isn't sure of, marked "?". **Fix** a chord or a key that is wrong. **Set** a key that is missing. **Remove** a chart. Not "delete".
- **Notes**: what the team should know about a song in one setlist. **Section order**: the parts in the order they're played, which can be typed in the notes. In a setlist both stay behind one "Notes" button and open in place; the row never shows their text on its own. "New notes" means they changed since this person last read them, on this device.
- **The song's video**: the YouTube video a song brings into every setlist. A setlist can have another one, or none. A change made in a setlist asks how far it goes, with **Only this setlist** picked first and **Every time** beside it, and one line under them says what happens in the other setlists. Past setlists never change. A video is always offered with its picture and start time, because "the last one" means nothing without them.
- Errors start with "Couldn't" and end with the next step: "Couldn't save the key. Try again."
- Buttons name what happens: "Back to C for everyone", "Use capo 4", "Remove chart".
- **One sentence, one button.** A message says one thing that is the case and offers one thing to do about it. When the button is the other way to do it, it starts with "Or", or the two read as opposite orders. Red is only for a song that can't be played as it is.
- **Whoever changed the team's key can take it back in one tap.** Everyone else goes through "Change for everyone", because undoing someone else's choice should take a thought.
