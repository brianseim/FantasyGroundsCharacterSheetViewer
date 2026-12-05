# Fantasy Grounds Character Sheet Viewer

A static site that shows tabletop parties' character sheets. The GM exports each character from
Fantasy Grounds as XML, commits the files here, and GitHub Pages serves the viewer so players can
open their own sheet from any browser or phone. Supported game systems (FG rulesets):

| System id | Rulesets | Files |
|---|---|---|
| `a5e` | Level Up Advanced 5E on CoreRPG (5E family; the fallback) | `assets/systems/a5e-*.js`, `docs/FG_A5E_XML_Structure.md` |
| `d20` | Pathfinder 1E (PFRPG) and D&D 3.5E — one XML format | `assets/systems/d20-*.js`, `docs/FG_d20_XML_Structure.md` |

- Live site: https://characters.evod.me/ (custom domain, set by the `CNAME` file; the old
  `nietsneflow.github.io/FantasyGroundsCharacterSheetViewer/` address redirects there). Keep `CNAME`
  in the repo root — deleting it takes the site off the domain.
- Repo: `brianseim/FantasyGroundsCharacterSheetViewer` — **public**. Pages deploys from `main` at `/`,
  so pushing to `main` publishes within a minute or two. Anyone with the link can read everything
  in `characters/`; there is no login.

## Layout

| Path | What it is |
|---|---|
| `index.html` | Markup only: top bar, home (rosters + upload), sheet skeleton shared by all systems |
| `assets/core.js` | Shared helpers (escaping, scoped queries, dice, render bits), the system registry, roster card |
| `assets/systems/<id>-parser.js` | FG XML → plain character object for one system. No page access |
| `assets/systems/<id>-render.js` | That system's character object → HTML for the header, sidebar and each tab |
| `assets/app.js` | Campaign rosters, `?c=` routing, upload, font switcher, click handling |
| `assets/style.css` | All styles |
| `characters/*.xml` | The published exports |
| `characters/manifest.json` | Campaigns, and which exports are published in each under what id |
| `docs/FG_*_XML_Structure.md` | Export format and FG's rules, per system — read before touching a parser |
| `tools/check.mjs` | Smoke test (jsdom) |

No build step, no framework, no modules: classic `<script>` tags sharing globals, in the order
core → each system's parser and renderer → app. Keep it that way — the page must also work when
opened straight from disk (upload-only mode), which rules out ES modules. Each system file is
wrapped in an IIFE and only talks to the rest through `registerSystem(id, {...})`.

### Adding a game system

1. `assets/systems/<id>-parser.js`: `registerSystem('<id>', { label, detect(xmlDoc), parse(xmlDoc) })`.
   `detect` must be specific; only A5E is `fallback: true`. The object must carry the fields
   listed at the top of `core.js` (roster card and smoke test read them).
2. `assets/systems/<id>-render.js`: `registerSystem('<id>', { render(ch), summary(ch) })`. Fill
   the existing skeleton ids; call `showTabs()` for optional tabs.
3. Add both `<script>` tags to `index.html` before `app.js` (then `npm run stamp`), and a
   `docs/FG_<id>_XML_Structure.md`.

Another *source* for an existing system (MythWeavers, a live FG campaign database) should produce
the same character object as that system's parser, so the renderer needs no change.

## Commands

```
npm install          # once; only jsdom, for the smoke test
npm run check        # parse + render every published character, exercise routing and tabs
npm run check -- Zea2.xml "Chomsky Burgle.xml"   # also run extra local exports
npm run check -- --dump eamon                     # print one parsed character object
npm run stamp        # refresh the ?v= cache-busting stamps in index.html after editing assets/
npm run serve        # http://localhost:8080 (the roster needs http; file:// cannot fetch)
```

Run `npm run check` after any change to `assets/` or `characters/`. Older exports sitting in the
repo root (git-ignored) make good regression fixtures — pass them as extra arguments; Zea is the
only A5E non-caster. For d20 exports the check also compares the numbers FG stored itself
(ability bonuses, weapon attack views) with the parser's.

FG's ruleset sources are on the GM's machine under `%APPDATA%\SmiteWorks\Fantasy Grounds\rulesets\*.pak`
(zip files of Lua + XML); that is where the rules in `docs/` came from.

## Publishing or updating a character

1. Put the new export in `characters/` (any filename).
2. Edit `characters/manifest.json`: point the character's entry at the new file and bump `updated`.
   Keep the `id` stable — it is the player's bookmark (`?c=<id>`). New character → new entry
   under its campaign, id in lowercase-with-dashes and unique across *all* campaigns. A new
   campaign is a new `{ "id", "name", "characters": [] }` in `campaigns`; the system is detected
   from each file, not declared. A familiar, eidolon or animal companion exported as its own
   character gets `"companionOf": "<owner id>"` (same campaign): it is listed after its owner and
   the two sheets link to each other.
3. Delete the superseded export from `characters/` (the check fails on unlisted XML there).
4. `npm run check`, then commit and push.

Root-level `*.xml` is git-ignored on purpose: only `characters/` is ever published.

## Conventions that matter

- **Escaping.** `parser.js` HTML-escapes every string (`getText`) and sanitizes rich text
  (`ftToHtml`). `render.js` therefore interpolates character values straight into `innerHTML`.
  Never read XML text in the renderer, and never return an unescaped string from the parser
  (`rawText` is for comparisons and lookups only).
- **Scoped queries.** Always use `q()` / `qa()` (`:scope >` direct children). Cohorts, item spells
  and power actions repeat tag names like `name`, `hp`, `coins`; a descendant query silently
  returns the wrong node.
- **Unidentified items.** `isidentified = 0` means the players have not identified it; show
  `nonid_name` / `nonidentified` and nothing else. The real name is a spoiler.
- **GM-only fields.** d20 items carry `dm_privatenotes`; never read it.
- **Reskinned items.** An item's `<spells>` container mostly lists the templates FG forged it
  from; that is a spoiler too. Show only entries linked to a spell record (`reference_spell`).
- **Public site.** Module names from `…link > recordname` are shown as "Rulebook Sources", but a
  module that is not a published book is labelled "Homebrew module" instead of by name.
- **`carried`**: 0 not carried, 1 carried, 2 equipped (FG counts armor toward AC only at 2).
- **Cache-busting.** Cloudflare sits in front of characters.evod.me and caches `assets/` for
  hours, while `index.html` is always fresh — an edited script or stylesheet would go out next to
  stale copies of the others. Every `assets/` URL in `index.html` therefore carries
  `?v=<hash of the file>`. After changing anything in `assets/`, run `npm run stamp`;
  `npm run check` fails until you do.
- **Expand/collapse.** Add class `expandable` to a card and `card-body` to its hidden part; one
  delegated listener in `app.js` does the rest. No inline `onclick`.
- **Optional tabs.** Spells and Companions hide themselves when a character has none
  (`showTabs` in each system's `renderAll`).
- The numbers shown (attack bonuses, save DCs, damage) are computed the way FG computes them;
  the rules are written up in the system's `docs/FG_*_XML_Structure.md`. When a sheet disagrees
  with FG, FG wins — fix the parser and record the rule in that doc.

## Known gaps

- Portraits: the export only has a path into the GM's campaign folder, so sheets show an initial.
- Spell links go by name to a5e.tools (A5E), Archives of Nethys (PF1) or d20srd.org (3.5E);
  homebrew spells 404 there.
- No 3.5E export has been seen yet; the d20 parser handles it from the shared format, but
  check the first one against FG.
- The sheet is a snapshot of the last export (HP, slots used, etc.), not live data.
