# Changelog

## Unreleased

- Fix: a slot thinner than the touch zone of its edges could not be opened. A tap that drags nothing now opens the nearest thin slot, or the slot under it.
- Fix: a tap that trembles by a few pixels no longer moves the edge.
- Fix: a wide element was drawn vertically until the first edit or resize.
- Fix: a drag interrupted by a rebuild, a new `value` or a move in the DOM no longer blocks every later drag; a value set by the app during a drag is kept.
- Fix: a form submitted before any edit now contains the value.
- Fix: on the dial, a cancelled pointer restores the slot instead of committing the move.
- Tests: the element runs in a real browser, from the source and from the minified bundle.
- License changed from MIT to AGPL-3.0-only. Versions up to 0.9.0 stay under MIT.

## 0.9.0

- Narrow slot cards turn their text vertical (time, name, values along the card) instead of wrapping letter by letter; only the icon and summary drop out on the thinnest cards.
- An unnamed slot reads as its model ("Comfort"), not "Slot 3", on cards, handles, the editor and screen-reader announcements; the model name is no longer repeated under the label.
- Week bar: below 560px the day tabs take their own full row, so all seven days stay visible.
- Dial: the hour labels sit inside the drawing and no longer get clipped at the edges.
- `organic`: the spectrum bar is a rounded bar, no longer an oval blob.
- Ten new themes in `dayrhythm/themes`: Sakura, Nordic, Dune, Abyss, Newsprint, Vapor, Espresso, Candy, Contrast (high legibility), E-ink (greyscale for e-paper). `ThemeId` now lists all 23.
- Fix: `nextChange` returned the wrong weekday when several weekdays share one saved day.
- Fix: `slotRanges`, `activeSlotAt` and `nextChange` skip a slot with an invalid time instead of throwing; an unknown weekday now throws a `RangeError` instead of returning a wrong slot.
- Fix: a saved day containing a slot with an invalid time no longer breaks the editor; the slot is dropped and reported with an `error` event.
- Fix: `el.days` set before the element is connected is no longer lost.
- Fix: the shipped code no longer uses `??` and `?.`, a syntax error that stopped the whole page on browsers and WebViews older than Chrome 80. Below Chrome 86 the page still has to polyfill `replaceChildren`.
- Fix: model icons in the picker stay readable on dark colours.
- Fix: the label and summary at the centre of the dial no longer overlap in `arcade`, `lumen`, `midnight` and `kiln`.
- Types: `themes` is declared in the main entry; `withLineIcons` declares its `names` option.
- `dist/dayrhythm-packs.js` carries only the icons the packs use: 38 KB instead of 200 KB.
- `npm run size` fails above the hard limit (40 KB gzip for the element bundle) and runs before every site deploy.
- Docs: `docs/API.md` trimmed to the current API; real screenshots in the README.
- Site: theme picker scrolls on one row; on phones every nav link and the dark mode button stay on screen.

## 0.8.2

- Fix: the track is now exactly the 24 h axis. Card size is strictly proportional to duration (no minimum card size, no padding or border floor, zero-length pieces take no space), drag handles take no room in the flow, and the now line is placed on the track at the clock fraction of the axis (it used to sit inside its card, so it drifted from the clock position whenever slots were added, removed or moved). Narrow cards clip their content; the full slot text is the card's tooltip. `--dr-card-min` is gone; card padding moved to `slot-content`.
- New: `--dr-slot-ink` on every slot card, `#111` or `#fff` by the luminance of the slot colour, for solid coloured cards (README, Theming).
- Daily `origin="midnight"`: the piece before the first slot (the last slot continuing past midnight) now shows that slot's card at full colour, instead of a faded empty box.
- Slot editor: the current model's fields come right under name and time, always visible; the model grid below scrolls on its own. Range fields are one compact row (name, slider, value) with a 40px touch target.

## 0.8.1

- `withLineIcons(pack, { names: true })` puts icon names instead of SVG markup in the pack (for pages that registered the icon set; keeps the JSON short).
- Site: the playground offers all thirteen themes and shows the packs with line icons; the home page adds Glow and Arcade.

## 0.8.0

- **Rich themes.** New skin hooks: `--dr-slot-color` on cards, spectrum segments and dial arcs (`--dr-next-color` on segments), `data-active` / `data-off` on segments and arcs, `now-dot`, dial `dial-ticks`, `dial-tick-minor`, `dial-hand`, `dial-hub`, `dial-guide`, `--dr-dial-inner` / `--dr-dial-outer`, per-arc gradients (`--dr-arc-gradient`), and `&`-prefixed skin keys for the root. See docs/API.md, "Skin hooks for rich themes". Built-in themes unchanged.
- **Five new themes** in `dayrhythm/themes`: Glow, Arcade, Lumen, Midnight, Kiln (thirteen in all).
- **Icons by name.** A model `icon` may be a registered name (`"sunrise"`, `"lucide:moon-star"`): `icons.register(map)`, rendered inline and coloured by the theme. `dayrhythm/icons` ships 478 Lucide icons with `icons/catalog.json` (category, English and Italian keywords); `dist/dayrhythm-icons.min.js` registers them. `withLineIcons(pack)` gives any pack line icons. SVG markup in `icon` is sanitized and inlined.
- **AI skill** in `skill/dayrhythm`: turns a use case into a validated config JSON (models, fields, presets, icons by meaning, theme).
- Fix: the Now badge stays inside its card; slot names and setting names end with an ellipsis on narrow horizontal cards too.

## 0.7.3

- Fix (narrow screens): on a vertical track a slot's name no longer breaks one letter per line ("E v e n i n g"). Name and setting stay on one line and end with an ellipsis when short of room; below 24rem the setting's summary is hidden (it is in the editor).

## 0.7.2

- Fix (touch): scrolling a phone page no longer moves the slots it crosses, and edges still drag at once. 0.7.1 made every edge drag at once, so on a vertical track a scroll that started on an edge moved it. Now the page scrolls across edges; the grip in the middle of an edge drags at once; elsewhere on a vertical track's edge a still press (`touch-hold`, 300 ms again) grabs it; horizontal tracks drag at once and a vertical swipe scrolls the page.

## 0.7.1

- Fix (touch): edges move at once again when dragged with a finger. Since 0.6.0 an edge waited for a 300 ms still press, and a normal swipe on it neither dragged it nor scrolled the page, so on phones dragging looked broken. `touch-hold` now defaults to `0`; set it (e.g. `300`) to bring the hold back.
- Fix (touch): no more blue tap-highlight square on Android when tapping the dial or other parts of the component.

## 0.7.0

- **JSON themes.** `theme` takes a theme object as well as a name: `{ id, light, dark?, shape?, skin? }`, plain JSON (also as the `theme` attribute). Registered themes (`themes.register(theme)`) are used by name. The built-in themes use the same format internally.
- **Eight themes** in the optional `dayrhythm/themes` set (`dist/dayrhythm-themes.min.js` registers them on `DayRhythm.themes`): Dose, Blueprint, Console, Terminal, Ultraviolet, Brutal, Garden, Sticker. Gallery: `site/themes.html`.
- Fix: a `value` inside a config set after the element was connected (`el.config = { ...pack, value }`) was ignored, so the slots kept the default models ("Unknown"). It now replaces the value, as at connection. The home page demo showed this.
- Fix: a message variable passed but empty (a slot without a model) showed the raw placeholder, `Unknown ({id})`; it now shows `?`.
- Site: new look for every page (designed with Hallmark) and a themes gallery, `site/themes.html`.

## 0.6.0

- **Touch: hold to drag** (`touch-hold`, default 300 ms). On touch screens an edge moves only after a short still press; a tap or a swipe that lands on an edge no longer drags it. `touch-hold="0"` restores the immediate drag.
- Fix: setting `clockOffset` (e.g. a periodic clock sync with the device) rebuilt the whole component and closed an open editor dialog. It now only moves the now line. Setting any other option to the value it already has no longer rebuilds either.

## 0.5.0

- **Dial layout** (`layout="dial"`): the day as a 24-hour ring. Slots are arcs, knobs on the ring move slot starts (drag or keyboard, with the same push/min-gap/lock rules as the strip), tap an arc to edit it; the centre shows the time, the active slot and the time left. Example: `examples/dial.html`.
- Internals: the renderer is split into `src/ui/render/` modules and the slot editing commands moved to `src/ui/commands.js`; public API unchanged.
- Build scripts run on Windows (`npx` through npm's CLI).

## 0.4.0

- **Smoother dragging**: the edge stays under the finger (within a few pixels) for the whole drag. The position is computed from an exact model of the track layout instead of from the cards being resized, and the two cards next to the dragged edge drop their minimum size while dragging, so a slot can be squeezed down to `min-gap`.
- `min-gap` defaults to **5 minutes** (was 30): slots can be very short.

## 0.3.0

- The weekly view defaults to the **week bar with the selected day in focus** (`week-layout="tabs"`): tap a day on the bar to see and edit only that day. The seven-row view is still available with `week-layout="rows"`.
- `week="off"` with a weekly value now shows one day (the `day` option, else the selected day, else today) as a daily schedule, instead of an empty, locked timeline.
- Fix: the `value` and `day` attributes present in the HTML at first connection were ignored.

## 0.2.0

- Weekly schedules are shown as **seven horizontal rows** (one 24 h row per day, hour axis on top), each editable in place: drag the edges, tap a band to edit it, tap the day to select it for Add / Copy. New option `week-layout` (`rows` default, `tabs` = previous one-day-at-a-time view).
- Dragging an edge **pushes the neighbouring slots** instead of stopping at the minimum gap (`push`, default on; also for the keyboard). New core function `pushBoundary`.
- The dragged edge follows the finger exactly: the pointer is mapped through the real card sizes (short slots are drawn larger than their share, which used to make the edge drift).

## 0.1.0 (unreleased)

First version.

- `<day-rhythm>` web component: daily and weekly schedules, draggable edges and seam, unlimited slots, week bar (top/bottom/off/auto, prev/next, copy-to), saved days and presets, editor dialog with per-model fields.
- One JSON `config` (attribute, property or `<script type="application/json">` child), per-part `classes`, `render="light"`, `::part()`, CSS variables.
- Themes: organic (light/dark), neutral, flat, none. Locales: `en`, `it`. 12h/24h.
- Pure core (`dayrhythm/core`, ESM + CJS) with conformance vectors.
- React wrapper (`dayrhythm/react`), hand-written types, JSON Schema.
- 16 packs, demo pages, playground and pack gallery.
- The library has no Apply button, staged/live mode or dirty tracking: it emits `input` and `change`, the host app decides when to save.
