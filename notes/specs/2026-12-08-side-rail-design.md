# Side rail and pill menu: design (approved by the owner 2026-12-08)

Kept outside `docs/` because `node build.mjs` wipes that folder.

## Intent
The owner wants the old slide-out side menu replaced by the "Side Navigation" look of a Pinterest reference
(Pierre Sù, Behance "Clean Interfaces Archive", day 14): a slim floating pill, a round brand mark on top,
icon-only items, and the current item held in a filled circle. It comes in a frosted-glass version and a dark version.
They want wildlife icons. The header's text links should no longer repeat the categories.

## Approaches considered
- A. The rail repeats the site sections (Home, Animals, Plants, Birds, Insects, Posts). **Chosen by the owner**, with the header links changed to About, Advertise and RSS feed so nothing repeats.
- B. The rail jumps between home page sections and its highlight follows the scroll. Not chosen.
- To keep category links on large screens away from the home page: bring back the ☰ button there (**chosen**, the builder's call that the owner approved), or show the rail on every page (rejected: the owner wants no side menu on the other page headers).

## Decisions
1. **Header, 1080px and wider, every page:** the text links are About (`/about/`), Advertise (`/advertise/`) and RSS feed (`/rss.xml`). The current page gets the underline (`aria-current`).
2. **Home page rail, 1080px and wider:** a frosted-glass pill placed absolutely inside the home hero, on the left and vertically centred. It scrolls away with the hero and is not fixed.
   - Items: Home (the round logo mark, lit on the home page), Animals (paw), Plants (leaf), Birds (bird), Insects (butterfly), Posts (binoculars).
   - Each name shows as a tooltip chip on hover and keyboard focus, and stays in the accessible name.
   - The hero's text moves right so nothing sits under the rail. Below 1080px there is no rail.
3. **☰ menu:** on every page under 1080px, and from 1080px on every page except home. It opens the dark pill from the reference.
   - The pill holds the same six items, with their names always visible beside it.
   - The section the reader is in gets the filled circle, and its icon turns from outline to solid. The link carries `aria-current` (`page` on the section's own page, `true` inside it).
   - A close button sits at the top of the pill.
   - About · Advertise · RSS feed sit under the pill.
   - The menu stays a modal `<dialog>`: focus stays inside, Escape and a backdrop click close it, and focus goes back to the ☰ button.
4. **Icons:** paw-print, leaf, bird, binoculars and home come from Hairline (MIT, outline and solid), and their paths are added to `static/assets/icons.svg`. A butterfly is drawn to match. Solid versions are used for the current item.
5. **Kept elsewhere:** the old menu's other links (sub-sections, Red List, team, contact, credits, social) stay in the footer and on the category pages.

## Non-goals
- No change to page heroes other than the home hero.
- No new libraries or frameworks.

## Constraints
- Static HTML, CSS and JS only.
- Light and dark themes.
- Reduced motion respected.
- 44px touch targets.
- Works without JS (the ☰ button links to `/sitemap/`).

## Left to the builder
Exact sizes, glass blur and tint, tooltip motion, the open and close animation, and how the pill fits short landscape phones.

## Later owner changes (2026-12-08)
- The rail also shows on the five category pages (and their numbered pages), with that category lit. `page({ rail: true })` wraps the hero in `.rail-host` and hides the ☰ button from 1080px.
- Motion: the liquid drop in `site.js` (`fluidPill`) runs on two springs, one per end. Entrances and tooltips use a `linear()` spring curve. Moving between rail pages uses a cross-document view transition (opt-in on rail pages only). Sizes are fluid by viewport width and height. Landscape phones put the extra links beside the pill.
- Pitfall: the entrance animations leave transforms on the `li`s, which makes them offsetParents, so the drop measures positions by walking the offsetParent chain.
