# Fantasy Grounds Character Sheet Viewer

Character sheets for our parties, straight from Fantasy Grounds exports — Level Up A5E,
Pathfinder 1E and D&D 3.5E.

**▶ https://characters.evod.me/**

Pick your character on the home page (grouped by campaign) and bookmark the link — each sheet has its own address
(for example `https://characters.evod.me/?c=eamon`), and the address remembers which tab you had open.

## What you can see

For Pathfinder / 3.5E characters the tabs are the same, with that game's numbers: Fort/Ref/Will,
touch and flat-footed AC, CMB/CMD (or grapple), iterative attacks, skill ranks and class skills,
spells per spell set with per-day uses and each spell's DC, attack and damage as FG rolls them.
The list below describes the Level Up A5E sheet.

- **Combat** — weapons with attack bonus and damage as Fantasy Grounds rolls them, class and
  species actions, death saves
- **Spells** — slots or spell points remaining, every spell with its attack / save DC / damage,
  full description, and a "prepared only" filter
- **Inventory** — currency, encumbrance, attuned items, everything carried with descriptions,
  armor limits (Stealth disadvantage, Strength needed) and the spell a scroll holds
- **Features** — class features, heritage / culture / campaign traits, feats
- **Companions** — full stat blocks for familiars and other companions
- **Info** — biography, journal notes, languages, senses, proficiencies, which rulebook each part
  of the character came from, XP

The sidebar also says when saving throws include a bonus from an item, and the Armor Class box
warns when worn armor gives disadvantage on Stealth.

Sheets are a snapshot from the last export, so hit points and spell slots show where things stood
at that moment.

You can also view any other Fantasy Grounds A5E, Pathfinder 1E or 3.5E character export: open *View a different
character export* on the home page and drop the XML file in. It is read in your browser and never
uploaded.

## Updating the sheets (GM)

1. In Fantasy Grounds, export the character to XML.
2. Put the file in `characters/` and point that character's entry in
   `characters/manifest.json` at it (update the `updated` date too). Characters are grouped by
   campaign there; the game system is worked out from the file. For a familiar, eidolon or
   animal companion that has its own export, add `"companionOf": "<owner's id>"` — it is then
   listed next to its owner and the two sheets link to each other.
3. Remove the old export, commit, and push to `main`. The site updates in a minute or two.

```json
{ "campaigns": [
  { "id": "level-up", "name": "Level Up A5E Campaign", "characters": [
    { "id": "eamon", "file": "Eamon7.xml", "updated": "2026-11-17" }
  ] },
  { "id": "pathfinder", "name": "Pathfinder Campaign", "characters": [
    { "id": "zandar", "file": "Zandar8.xml", "updated": "2026-12-04" },
    { "id": "sly",    "file": "Sly4.xml",    "updated": "2026-12-04", "companionOf": "zandar" }
  ] }
] }
```

Keep each `id` the same between exports so players' bookmarks keep working.

The site is served at **characters.evod.me** through GitHub Pages' custom domain; the `CNAME`
file in the repo root holds that setting, so leave it in place.

## Development

Plain HTML, CSS and JavaScript — no build step. See [CLAUDE.md](CLAUDE.md) for the layout and
conventions, and [docs/](docs/) for each export format.

```
npm install      # once
npm run check    # smoke-test every published character
npm run stamp    # after editing assets/: refresh the cache-busting ?v= stamps in index.html
npm run serve    # preview at http://localhost:8080
```
