# Fantasy Grounds 3.5E / Pathfinder 1E Character XML

Read by `assets/systems/d20-parser.js`. Cross-referenced from the Pathfinder exports in
`characters/` (Blade, Fizzwick, Ivorsan, Lishka, Reichelle, Shavrak, Sly, Smashy, Streeaka,
Zandar) and from FG's own ruleset scripts (`3.5E.pak`, `PFRPG.pak` in the FG data folder's
`rulesets/`; each is a zip). Where a rule below names a script, that script is the authority:
**when the sheet disagrees with FG, FG wins** — fix the parser and update this file.

## One format, two games

FG's PFRPG ruleset is a thin layer on its 3.5E ruleset (`<importruleset source="3.5E" />`), so
both write the same XML. The root's `release` attribute lists the ruleset chain, top layer first,
without naming it:

| Export | `release` |
|---|---|
| Pathfinder 1E | `1.1\|3.5E:19\|CoreRPG:8` (PFRPG 1.1 on 3.5E 19) |
| D&D 3.5E | `19\|CoreRPG:8` |
| Level Up A5E (for comparison) | `9\|CoreRPG:7` |

The parser calls an export Pathfinder when `release` contains `|3.5E:` or any `recordname` points
into a `PFRPG`/`Pathfinder` module. A d20 export is recognised by `character > saves > fortitude`
or `character > attackbonus > base`. Pathfinder-only differences that matter here: CMB/CMD
instead of grapple, concentration checks, ability damage counted in pairs.

## What FG stores vs what the viewer computes

FG writes most totals into the export, and the viewer shows them as stored:
`abilities > X > score`, `saves > X > total`, `ac > totals > general|touch|flatfooted|cmd`,
`attackbonus > melee|ranged|grapple > total`, `initiative > total`, `speed > final`,
`skilllist > * > total`, `hp > total`, `encumbrance > *load`.

It does **not** store spell DCs, spell damage, or (reliably) weapon damage; those are computed below.
`npm run check` compares the parts FG *does* store (ability bonuses, weapon `attackviewN`) with the
viewer's own numbers and fails on any difference.

## Abilities

`abilities > {strength…charisma}`: `base`, `score` (final), `bonus` (stored modifier),
`bonusmodifier`, `damage`, `abilperms` (named permanent adjustments).

Ability bonus (`ActorManager35E.getAbilityBonus`):
`floor((score − damage − 10) / 2) + bonusmodifier`; in Pathfinder `damage` is first rounded
toward zero to an even number. A stat name may be prefixed `half` or `double`.

## Attack bonuses and weapons

`attackbonus > base` is BAB. `attackbonus > melee|ranged|grapple` each have `ability` (optional
override), `abilitymod`, `size`, `misc`, `temporary`, `total`.

`weaponlist > *` (`campaign/scripts/char_weapon.lua`, `CharManager.getWeaponAttackRollStructures`):

| Field | Meaning |
|---|---|
| `type` | 0 melee, 1 ranged, 2 combat maneuver (uses the grapple line) |
| `attackstat` | optional; else the line's `ability`; else STR (melee/CM) or DEX (ranged) |
| `attacks` | number of iterative attacks shown |
| `bonus` | weapon enhancement, added to every attack |
| `attackNmodifier` | extra per-iterative modifier |
| `attackviewN` | FG's own computed attack N — used by the smoke test |
| `critatkrange` | threat range low end (19 → 19–20) |
| `damagelist > *` | `dice`, `bonus`, `stat`, `statmult`, `statmax`, `critmult`, `type` |
| `rangeincrement`, `maxammo`, `ammo`, `carried`, `properties` | as named |

Attack N = BAB + ability bonus + line `size` + `misc` + `temporary` + weapon `bonus` +
`attackNmodifier` − 5 × (N − 1).

Damage clause = dice + `bonus` + ability bonus, where the ability bonus is first capped at
`statmax` (if > 0), and **only if positive** multiplied by `statmult` and rounded down (two-handed
×1.5, off-hand ×0.5). Clauses sharing a type are merged for display.

## Spells

Four containers hold spell sets, each FG tab of its own:

| Container | Shown as |
|---|---|
| `spellset` | class spellcasting (also scrolls, spell-like blocks the player put there) |
| `otherspellset` | special abilities |
| `itemspellset` | item spells (wands, staves) |
| `weaponspellset` | weapon powers |

A set: `label`, `castertype` (`spontaneous`, `points`, or empty = prepared), `cl`,
`dc > ability|abilitymod|misc|total`, `cc > misc` (concentration misc), `sp` (spell penetration
misc), `points`/`pointsused`, `availablelevel0…9` (per-day slots),
`levels > levelN > { level, spells > * , totalcast, totalprepared, maxprepared }`.

A spell (`levels > levelN > spells > *`): `name`, `school`, `level` (class list text),
`castingtime`, `range`, `effect`/`target`/`area`, `duration`, `save`, `sr`, `components`,
`shortdescription`, `description` (string, literal `\n`) and/or `description_full` (formatted),
`prepared` (times prepared), `cast` (times cast), `actions > *`.

Per-day use: spontaneous sets spend `availablelevelN` per cast (sum of `cast`); prepared sets
show each spell's `prepared − cast`.

### Spell actions (`scripts/manager_spell.lua`)

Action nodes are named `cast`, `cast-1`, `damage`, `zeffect-1`, …; read their `type` child, and
order by `order`. Paths below are relative to the spell set.

- **Save DC** (`getActionSaveDC`), using the set's `dc > ability` and `dc > misc`:
  - `savedctype` = `fixed`: `savedcmod`
  - `casterlevel`: 10 + ability bonus + `dc.misc` + floor(`cl` / 2) + `savedcmod`
  - otherwise: 10 + ability bonus + `dc.misc` + spell level (`levelN > level`) + `savedcmod`
  (`dc > total` is 10 + abilitymod + misc, i.e. the DC before spell level.)
- **Attack** (`getCastActionData`): `atktype` melee / ranged / mtouch / rtouch / cm.
  `atkmod` + BAB + ability bonus + `size` + `misc` of the ranged, grapple (cm) or melee line;
  ability is that line's `ability` or DEX (ranged) / STR. Temporary modifiers are *not* added.
- **Caster level check** (`getActionCLC`): `cl` + `sp` + action `clcmod`.
- **Damage / heal** (`getActionDamage`, `getActionHeal`): per clause, the dice are repeated
  `max(1, value(dicestat))` times, where `dicestat` ∈ `cl`, `halfcl` = floor((cl+0.5)/2),
  `oddcl` = floor((cl+1.5)/2), `thirdcl` = floor(cl/3), or an ability; capped at `dicestatmax`
  when positive. Modifier = `bonus` + floor(value(`stat`, capped at `statmax`) × max(`statmult`, 0.5)).
  `healtype` = `temp` → temporary hit points.
- **Effect duration** (`getActionEffectDuration`): `durdice` repeated by `durdicestat` as above,
  plus `durmod` + floor(value(`durstat`, capped at `dmaxstat`) × max(`durmult`, 1)), in `durunit`
  (`round` default, `minute`, `hour`, `day`).
- **Concentration** (Pathfinder): `cl` + ability bonus + `cc > misc`. 3.5E uses the
  Concentration skill instead, so the viewer does not show it there.

## Skills

`skilllist > *`: `label`, `sublabel` (Knowledge / Craft / Perform specialty), `statname`,
`ranks`, `misc`, `state` (1 = class skill), `armorcheckmultiplier` (> 0 = armor check penalty
applies), `total` (stored, shown as is).

## Features

- `specialabilitylist > *` — class abilities: `name`, `level`, `source` (class), `type`, `text`.
- `traitlist > *` — racial traits (`source` = race; `type` "Racial Trait"), and sometimes
  character traits typed `Trait - …`.
- `featlist > *` — feats: `name`, `type` (General, Combat, Class Feat, Trait …), `prerequisites`,
  `summary`, `flavor`, `benefit` / `normal` / `special` (formatted) or `text`. Pathfinder character
  traits are usually here with `type` = `Trait`.

## Inventory

`inventorylist > *`: `name`, `type`, `subtype`, `count`, `weight`, `cost`, `carried`
(0 / 1 / 2 = equipped), `location` (container it sits in), `slot`, `aura`, `cl`, `damage`,
`damagetype`, `critical`, `range`, `ac`, `maxstatbonus`, `checkpenalty`, `spellfailure`,
`charges` / `max_charges`, `properties`, `prerequisites` (construction requirements),
`description`.

- `isidentified = 0`: show only `nonid_name` and `nonidentified` — the real name is a spoiler.
- `dm_privatenotes`: **the GM's notes. Never read it.**

`coins > *` (`name`, `amount`); `encumbrance` has `load`, `lightload`, `mediumload`,
`heavyload`, `liftoverhead`, `liftoffground`, `pushordrag`, `armorcheckpenalty`,
`armormaxstatbonus` (+ `armormaxstatbonusactive`), `spellfailure`.

## Cohorts

`cohorts > *` are NPC records (summons, animal companions) with string stat lines:
`type`, `ac`, `hd`, `hp`/`hptotal`, `wounds`, `init`, `speed`, `atk`, `fullatk`, `spacereach`,
`babgrp` ("Base Atk +2; CMB +5; CMD 17"), `fortitudesave`/`reflexsave`/`willsave`, ability scores
as plain numbers (`strength` …), `feats`, `skills`, `senses`, `languages`, `specialqualities`,
`aura`, `cr`, `specialabilities > *`, `text`.

Familiars, eidolons and animal companions that the players run as full characters (Sly, Streeaka,
Smashy) are exported as their own `<character>` and appear on the roster like any PC.

## Other top-level fields

`name`, `race` (+ `racelink`), `level`, `size`, `alignment`, `deity`, `gender`, `age`, `height`,
`weight`, `appearance`, `notes` (string), `notes_main` (formatted), `senses`, `heropoint`,
`exp` / `expneeded`, `classes > *` (`name`, `level`, `favored`, `shortcut` → class module,
`skillranks`), `hp` (`total`, `wounds`, `temporary`, `nonlethal`), `ac > sources > *` (AC
breakdown), `defenses > sr > total`, `languagelist`, `proficiencylist`, `effectlist` (live combat
effects — not shown), `portrait` / `token` (paths into the GM's campaign folder — not shown).
