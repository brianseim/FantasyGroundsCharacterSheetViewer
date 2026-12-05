/* d20-parser.js — Fantasy Grounds 3.5E-family export → character object.
 *
 * One parser covers D&D 3.5E and Pathfinder 1E: FG's PFRPG ruleset is layered
 * on its 3.5E ruleset and writes the same XML. Pathfinder is told apart only
 * to label the sheet and to call grapple "CMB".
 *
 * Every string that leaves this file is HTML-escaped (getText) or sanitized
 * rich text (ftToHtml). Numbers are computed the way FG computes them; the
 * rules, with the FG script each comes from, are in docs/FG_d20_XML_Structure.md.
 */
'use strict';

(() => {

const SAVE_NAMES = [['fortitude', 'Fortitude', 'Fort'], ['reflex', 'Reflex', 'Ref'], ['will', 'Will', 'Will']];
const SCHOOLS = ['abjuration', 'conjuration', 'divination', 'enchantment', 'evocation', 'illusion', 'necromancy', 'transmutation', 'universal'];
const SPELLSET_KINDS = [
  ['spellset', 'class'], ['otherspellset', 'other'], ['itemspellset', 'item'], ['weaponspellset', 'weapon'],
];

function isPathfinder(xmlDoc) {
  // A PFRPG export's release reads "<PFRPG version>|3.5E:<version>|CoreRPG:<version>";
  // a plain 3.5E export starts with the 3.5E version itself.
  const release = xmlDoc.documentElement.getAttribute('release') || '';
  if (/\|3\.5E:/.test(release)) return true;
  return Array.from(xmlDoc.querySelectorAll('recordname'))
    .some(n => /@\s*(PFRPG|Pathfinder)/i.test(n.textContent));
}

function parseCharacter(xmlDoc) {
  const c = xmlDoc.querySelector('character');
  if (!c) return null;
  const pf = isPathfinder(xmlDoc);
  const str = (tag) => getText(q(c, tag));
  const num = (tag) => getNum(q(c, tag));

  // ----- Abilities -----
  // FG (ActorManager35E.getAbilityBonus): (score − damage − 10) / 2 rounded down,
  // plus a flat bonus modifier. Pathfinder only counts ability damage in pairs.
  const abilities = {};
  ABILITY_NAMES.forEach(ab => {
    const node = q(c, `abilities > ${ab}`);
    if (!node) return;
    const score = getNum(q(node, 'score'));
    let damage = getNum(q(node, 'damage'));
    if (pf) damage = damage >= 0 ? Math.floor(damage / 2) * 2 : Math.ceil(damage / 2) * 2;
    abilities[ab] = {
      score,
      damage: getNum(q(node, 'damage')),
      bonus: Math.floor((score - damage - 10) / 2) + getNum(q(node, 'bonusmodifier')),
    };
  });
  const bab = num('attackbonus > base');
  function abilityBonus(stat) {
    if (!stat) return 0;
    const half = /^half/.test(stat), dbl = /^double/.test(stat);
    const name = stat.replace(/^(half|double)/, '');
    let v = name === 'bab' ? bab : (abilities[name]?.bonus ?? 0);
    if (dbl) v *= 2;
    if (half) v = Math.floor(v / 2);
    return v;
  }

  // ----- Identity -----
  const name = str('name');
  const race = str('race');
  const level = num('level');
  const size = str('size');
  const details = [
    ['alignment', 'Alignment'], ['deity', 'Deity'], ['gender', 'Gender'], ['age', 'Age'],
    ['height', 'Height'], ['weight', 'Weight'],
  ].map(([tag, label]) => ({ label, value: str(tag) })).filter(d => d.value);
  const narrative = [
    ['appearance', 'Appearance'], ['notes', 'Notes'], ['notes_main', 'More Notes'],
  ].map(([tag, label]) => ({ label, html: anyTextToHtml(q(c, tag)) })).filter(d => d.html);

  const classes = qa(c, 'classes > *').map(cl => ({
    name: getText(q(cl, 'name')),
    level: getNum(q(cl, 'level')),
    favored: getNum(q(cl, 'favored')),
    specialization: '',
    module: moduleOf(q(cl, 'shortcut')),
  })).filter(cl => cl.name);

  const sources = [
    { label: 'Race', name: race, module: moduleOf(q(c, 'racelink')) },
    ...classes.map(cl => ({ label: 'Class', name: cl.name, module: cl.module })),
  ].filter(s => s.name || s.module).map(s => ({ ...s, homebrew: !!s.module && !isPublishedModule(s.module) }));

  // ----- Hit points -----
  const hp = {
    total: num('hp > total'),
    wounds: num('hp > wounds'),
    temporary: num('hp > temporary'),
    nonlethal: num('hp > nonlethal'),
  };
  hp.current = Math.max(0, hp.total - hp.wounds);

  // ----- Defenses: FG stores the totals -----
  const acSrc = (tag) => num(`ac > sources > ${tag}`);
  const ac = {
    total: num('ac > totals > general'),
    touch: num('ac > totals > touch'),
    flatfooted: num('ac > totals > flatfooted'),
    cmd: num('ac > totals > cmd'),
    parts: [
      ['armor', acSrc('armor')], ['shield', acSrc('shield')], ['ability', acSrc('abilitymod') + acSrc('abilitymod2')],
      ['size', acSrc('size')], ['natural', acSrc('naturalarmor')], ['deflection', acSrc('deflection')],
      ['dodge', acSrc('dodge')], ['misc', acSrc('misc')], ['temp', acSrc('temporary')],
    ].filter(([, v]) => v).map(([label, value]) => ({ label, value })),
  };
  const sr = num('defenses > sr > total');

  const saves = SAVE_NAMES.map(([key, label, short]) => {
    const node = q(c, `saves > ${key}`);
    return {
      key, label, short,
      total: getNum(q(node, 'total')),
      base: getNum(q(node, 'base')),
      ability: getNum(q(node, 'abilitymod')) + getNum(q(node, 'abilitymod2')),
      misc: getNum(q(node, 'misc')),
      temporary: getNum(q(node, 'temporary')),
    };
  });

  // ----- Attack bonuses -----
  const atkLine = (kind) => {
    const node = q(c, `attackbonus > ${kind}`);
    return {
      total: getNum(q(node, 'total')),
      ability: rawText(q(node, 'ability')),
      size: getNum(q(node, 'size')),
      misc: getNum(q(node, 'misc')),
      temporary: getNum(q(node, 'temporary')),
    };
  };
  const attack = { melee: atkLine('melee'), ranged: atkLine('ranged'), grapple: atkLine('grapple') };
  // Iterative attacks from base attack bonus: +11/+6/+1
  const babLine = [bab, bab - 5, bab - 10, bab - 15].filter((v, i) => i === 0 || v > 0).map(fmt).join('/');

  const initiative = num('initiative > total');
  const speed = {
    total: num('speed > final') || num('speed > total'),
    base: num('speed > base'),
    armor: num('speed > armor'),
    special: str('speed > special'),
  };

  // ----- Skills -----
  const skills = qa(c, 'skilllist > *').map(sk => {
    const label = getText(q(sk, 'label'));
    const sub = getText(q(sk, 'sublabel'));
    return {
      name: sub ? `${label} (${sub})` : label,
      total: getNum(q(sk, 'total')),
      ranks: getNum(q(sk, 'ranks')),
      classSkill: getNum(q(sk, 'state')) === 1,
      stat: rawText(q(sk, 'statname')),
      acp: getNum(q(sk, 'armorcheckmultiplier')) > 0,
    };
  }).filter(s => s.name).sort((a, b) => a.name.localeCompare(b.name));

  // ----- Inventory -----
  const inventory = qa(c, 'inventorylist > *').map(item => {
    const trueName = getText(q(item, 'name'));
    if (!trueName) return null;
    // Unidentified items must not leak their real name or description to players.
    // <dm_privatenotes> is the GM's and is never read.
    const identified = getNumOr(q(item, 'isidentified'), 1) !== 0;
    const base = {
      identified,
      type: getText(q(item, 'type')),
      count: getNum(q(item, 'count')),
      weight: parseFloat(q(item, 'weight')?.textContent || '0') || 0,
      carried: getNum(q(item, 'carried')),   // 0 = not carried, 1 = carried, 2 = equipped
      location: getText(q(item, 'location')),
    };
    if (!identified) {
      return {
        ...base,
        name: getText(q(item, 'nonid_name')).replace(/(<br>|\s)+$/, '') || 'Unidentified item',
        subtype: '', slot: '', cost: '', aura: '', cl: 0, damage: '', critical: '', range: 0,
        ac: 0, maxDex: null, checkPenalty: 0, spellFailure: 0, charges: null,
        properties: '', prerequisites: '', spells: [],
        desc: textToHtml(rawText(q(item, 'nonidentified'))),
      };
    }
    const dmgType = dashless(getText(q(item, 'damagetype')));
    const damage = dashless(getText(q(item, 'damage')));
    const isArmor = /armor|shield/i.test(rawText(q(item, 'type'))) || getNum(q(item, 'ac')) > 0;
    const maxCharges = getNum(q(item, 'max_charges'));
    return {
      ...base,
      name: trueName,
      subtype: getText(q(item, 'subtype')),
      slot: dashless(getText(q(item, 'slot'))),
      cost: getText(q(item, 'cost')),
      aura: getText(q(item, 'aura')),
      cl: getNum(q(item, 'cl')),
      damage: damage ? `${damage}${dmgType ? ' ' + dmgType.toLowerCase() : ''}` : '',
      critical: dashless(getText(q(item, 'critical'))),
      range: getNum(q(item, 'range')),
      ac: getNum(q(item, 'ac')),
      maxDex: isArmor && q(item, 'maxstatbonus') && getNum(q(item, 'ac')) > 0 ? getNum(q(item, 'maxstatbonus')) : null,
      checkPenalty: getNum(q(item, 'checkpenalty')),
      spellFailure: getNum(q(item, 'spellfailure')),
      charges: maxCharges > 0 ? { max: maxCharges, used: getNum(q(item, 'charges')) } : null,
      properties: dashless(getText(q(item, 'properties'))),
      prerequisites: getText(q(item, 'prerequisites')),
      spells: qa(item, 'spells > *')
        .filter(s => /spell/.test(rawText(q(s, 'link > class'))))
        .map(s => ({ name: getText(q(s, 'name')), module: moduleOf(q(s, 'link')) }))
        .filter(s => s.name),
      desc: ftToHtml(q(item, 'description')),
    };
  }).filter(Boolean);

  const coins = qa(c, 'coins > *').map(cn => ({
    name: getText(q(cn, 'name')),
    amount: getNum(q(cn, 'amount')),
  })).filter(co => co.name);

  const enc = {
    load: num('encumbrance > load'),
    light: num('encumbrance > lightload'),
    medium: num('encumbrance > mediumload'),
    heavy: num('encumbrance > heavyload'),
    liftOverHead: num('encumbrance > liftoverhead'),
    liftOffGround: num('encumbrance > liftoffground'),
    pushOrDrag: num('encumbrance > pushordrag'),
    armorCheckPenalty: num('encumbrance > armorcheckpenalty'),
    armorMaxDex: num('encumbrance > armormaxstatbonusactive') ? num('encumbrance > armormaxstatbonus') : null,
    spellFailure: num('encumbrance > spellfailure'),
  };

  // ----- Weapons (FG char_weapon.lua: calcAttackBonus / onDamageChanged) -----
  const WEAPON_KINDS = ['Melee', 'Ranged', pf ? 'CMB' : 'Grapple'];
  const weapons = qa(c, 'weaponlist > *').map(w => {
    const wName = getText(q(w, 'name'));
    if (!wName) return null;
    const typeNum = getNum(q(w, 'type'));   // 0 = melee, 1 = ranged, 2 = combat maneuver
    const line = typeNum === 1 ? attack.ranged : typeNum === 2 ? attack.grapple : attack.melee;
    const stat = rawText(q(w, 'attackstat')) || line.ability || (typeNum === 1 ? 'dexterity' : 'strength');
    const nAttacks = Math.max(getNum(q(w, 'attacks')), 1);
    const attacks = Array.from({ length: nAttacks }, (_, i) =>
      bab + abilityBonus(stat) + line.size + line.misc + line.temporary
      + getNum(q(w, 'bonus')) + getNum(q(w, `attack${i + 1}modifier`)) - 5 * i);

    const clauses = UtilitySorted(qa(w, 'damagelist > *')).map(d => {
      const dStat = rawText(q(d, 'stat'));
      let mod = getNum(q(d, 'bonus'));
      if (dStat) {
        let ab = abilityBonus(dStat);
        const max = getNum(q(d, 'statmax'));
        if (max > 0) ab = Math.min(ab, max);
        const mult = getNumOr(q(d, 'statmult'), 1);
        if (ab > 0 && mult !== 1) ab = Math.floor(mult * ab);
        mod += ab;
      }
      return { dice: rawText(q(d, 'dice')), mod, type: rawText(q(d, 'type')), critMult: getNumOr(q(d, 'critmult'), 2) };
    });
    const critRange = getNumOr(q(w, 'critatkrange'), 20);
    const critMult = clauses[0]?.critMult || 2;
    const maxAmmo = getNum(q(w, 'maxammo'));
    return {
      name: wName,
      kind: WEAPON_KINDS[typeNum] || 'Melee',
      stat,
      attacks,
      damage: mergeRolls(clauses),
      crit: `${critRange < 20 ? `${critRange}–20` : '20'}/×${critMult}`,
      range: getNum(q(w, 'rangeincrement')),
      properties: getText(q(w, 'properties')),
      carried: getNum(q(w, 'carried')),
      ammo: maxAmmo > 0 ? { max: maxAmmo, used: getNum(q(w, 'ammo')) } : null,
    };
  }).filter(Boolean);

  // ----- Spells (FG manager_spell.lua) -----
  // Each spell set is one class's casting (or a block of spell-like abilities,
  // item charges, …). A spell sits at spellset > levels > levelN > spells > *.
  function parseSpellSet(set, kind) {
    const cl = getNum(q(set, 'cl'));
    const dcStat = rawText(q(set, 'dc > ability'));
    const dcMisc = getNum(q(set, 'dc > misc'));
    const casterType = rawText(q(set, 'castertype'));   // "spontaneous", "points", or "" (prepared)

    // getActionMod: caster-level-derived values for scaling dice and modifiers
    const clStat = (s, max) => {
      let v;
      if (!s) v = 0;
      else if (s === 'cl') v = cl;
      else if (s === 'halfcl') v = Math.floor((cl + 0.5) / 2);
      else if (s === 'oddcl') v = Math.floor((cl + 1.5) / 2);
      else if (s === 'thirdcl') v = Math.floor(cl / 3);
      else v = abilityBonus(s);
      if (v > 0 && max > 0) v = Math.max(Math.min(v, max), 0);
      return v;
    };
    const scaledClauses = (listNode) => UtilitySorted(qa(listNode, '*')).map(d => {
      const counts = parseDice(rawText(q(d, 'dice')));
      const times = Math.max(clStat(rawText(q(d, 'dicestat')), getNum(q(d, 'dicestatmax'))), 1);
      Object.keys(counts).forEach(k => { counts[k] *= times; });
      let mod = getNum(q(d, 'bonus'));
      const s = rawText(q(d, 'stat'));
      if (s) mod += Math.floor(clStat(s, Math.max(getNum(q(d, 'statmax')), 0)) * Math.max(getNumOr(q(d, 'statmult'), 1), 0.5));
      return { counts, mod, type: rawText(q(d, 'type')) };
    });

    const ATK_LABELS = { melee: 'Melee', ranged: 'Ranged', mtouch: 'Melee touch', rtouch: 'Ranged touch', cm: pf ? 'CMB' : 'Grapple' };
    const SAVE_LABELS = { fortitude: 'Fort', reflex: 'Ref', will: 'Will' };
    const UNIT = { minute: 'min', hour: 'hr', day: 'day', round: 'rd', '': 'rd' };

    function parseActions(spell, spellLevel) {
      const actions = UtilitySorted(qa(spell, 'actions > *'));
      const castNode = actions.find(a => rawText(q(a, 'type')) === 'cast');
      // getActionSaveDC
      const saveDC = () => {
        const t = rawText(q(castNode, 'savedctype'));
        const mod = getNum(q(castNode, 'savedcmod'));
        if (t === 'fixed') return mod;
        if (t === 'casterlevel') return 10 + abilityBonus(dcStat) + dcMisc + Math.floor(cl / 2) + mod;
        return 10 + abilityBonus(dcStat) + dcMisc + spellLevel + mod;
      };
      const out = [];
      actions.forEach(a => {
        const type = rawText(q(a, 'type'));
        if (type === 'cast') {
          const atkType = rawText(q(a, 'atktype'));
          if (atkType) {
            // getCastActionData: BAB + ability + size + misc of the matching attack line
            const ranged = atkType === 'rtouch' || atkType === 'ranged';
            const line = ranged ? attack.ranged : atkType === 'cm' ? attack.grapple : attack.melee;
            const stat = line.ability || (ranged ? 'dexterity' : 'strength');
            const total = getNum(q(a, 'atkmod')) + line.size + line.misc + bab + abilityBonus(stat);
            out.push({ kind: 'attack', text: `${ATK_LABELS[atkType] || esc(atkType)} ${fmt(total)}` });
          }
          const saveType = rawText(q(a, 'savetype'));
          if (saveType) {
            const half = rawText(q(a, 'onmissdamage')) === 'half' ? ' · half' : '';
            out.push({ kind: 'save', text: `${SAVE_LABELS[saveType] || esc(saveType)} DC ${saveDC()}${half}` });
          }
        } else if (type === 'damage') {
          mergeRolls(scaledClauses(q(a, 'damagelist'))).forEach(r =>
            out.push({ kind: 'damage', text: `${r.roll}${r.type ? ' ' + r.type : ''}` }));
        } else if (type === 'heal') {
          const clauses = scaledClauses(q(a, 'heallist')).map(cl2 => ({ ...cl2, type: '' }));
          const temp = rawText(q(a, 'healtype')) === 'temp';
          mergeRolls(clauses).forEach(r => out.push({ kind: 'heal', text: `${temp ? 'Temp HP' : 'Heal'} ${r.roll}` }));
        } else if (type === 'effect') {
          const label = rawText(q(a, 'label'));
          if (!label) return;
          // getActionEffectDuration
          const counts = parseDice(rawText(q(a, 'durdice')));
          const times = Math.max(clStat(rawText(q(a, 'durdicestat')), getNum(q(a, 'durdicestatmax'))), 1);
          Object.keys(counts).forEach(k => { counts[k] *= times; });
          let n = getNum(q(a, 'durmod'));
          const s = rawText(q(a, 'durstat'));
          if (s) n += Math.floor(clStat(s, Math.max(getNum(q(a, 'dmaxstat')), 0)) * Math.max(getNumOr(q(a, 'durmult'), 1), 1));
          const hasDice = Object.keys(counts).length > 0;
          const dur = hasDice || n ? ` · ${formatRoll(counts, n)} ${UNIT[rawText(q(a, 'durunit'))] || 'rd'}` : '';
          const self = rawText(q(a, 'targeting')) === 'self' ? ' · self' : '';
          out.push({ kind: 'effect', text: `${esc(label)}${dur}${self}` });
        }
      });
      return out;
    }

    const levels = [];
    for (let i = 0; i <= 9; i++) {
      const lvNode = q(set, `levels > level${i}`);
      const perDay = getNum(q(set, `availablelevel${i}`));
      const spellsHere = qa(lvNode, 'spells > *').map(sp => {
        const nm = getText(q(sp, 'name'));
        if (!nm) return null;
        const schoolRaw = getText(q(sp, 'school'));
        const descFull = q(sp, 'description_full');
        return {
          name: nm,
          level: i,
          school: schoolRaw,
          schoolKey: SCHOOLS.find(s => schoolRaw.toLowerCase().startsWith(s)) || '',
          prepared: getNum(q(sp, 'prepared')),
          cast: getNum(q(sp, 'cast')),
          castingTime: getText(q(sp, 'castingtime')),
          range: getText(q(sp, 'range')),
          duration: getText(q(sp, 'duration')),
          target: getText(q(sp, 'effect')) || getText(q(sp, 'target')) || getText(q(sp, 'area')),
          components: getText(q(sp, 'components')),
          save: dashless(getText(q(sp, 'save'))),
          sr: dashless(getText(q(sp, 'sr'))),
          classLevels: getText(q(sp, 'level')),
          summary: getText(q(sp, 'shortdescription')),
          description: descFull && descFull.children.length ? ftToHtml(descFull) : textToHtml(rawText(q(sp, 'description'))),
          actions: parseActions(sp, getNumOr(q(lvNode, 'level'), i)),
        };
      }).filter(Boolean);
      if (!spellsHere.length) continue;
      const totalCast = spellsHere.reduce((n, sp) => n + sp.cast, 0);
      levels.push({ level: i, perDay, cast: totalCast, spells: spellsHere });
    }
    if (!levels.length) return null;
    return {
      kind,
      label: getText(q(set, 'label')),
      casterType,
      cl,
      dcStat,
      dcBase: 10 + abilityBonus(dcStat) + dcMisc,   // add the spell level
      // Pathfinder concentration check (3.5E uses the Concentration skill instead)
      concentration: pf ? cl + getNum(q(set, 'cc > misc')) + abilityBonus(dcStat) : null,
      // Caster level check against spell resistance (getActionCLC, before per-spell modifiers)
      clCheck: cl + getNum(q(set, 'sp')),
      points: casterType === 'points' ? { max: getNum(q(set, 'points')), used: getNum(q(set, 'pointsused')) } : null,
      levels,
    };
  }

  const spellSets = SPELLSET_KINDS.flatMap(([tag, kind]) =>
    qa(c, `${tag} > *`).map(set => parseSpellSet(set, kind))).filter(Boolean);
  const spells = spellSets.flatMap(s => s.levels.flatMap(l => l.spells));

  // ----- Class features, traits, feats -----
  // Feats and special abilities spread their text over benefit / normal / special,
  // or keep it all in <text>.
  function bodyOf(node) {
    const text = ftToHtml(q(node, 'text'));
    const flavor = getText(q(node, 'flavor'));
    const prereq = getText(q(node, 'prerequisites'));
    const parts = [
      flavor ? `<p><em>${textToHtml(unesc(flavor))}</em></p>` : '',
      prereq ? `<p><b>Prerequisites:</b> ${prereq}</p>` : '',
    ];
    const benefit = ftToHtml(q(node, 'benefit'));
    const normal = ftToHtml(q(node, 'normal'));
    const special = ftToHtml(q(node, 'special'));
    if (benefit) parts.push(`<div class="ft-h">Benefit</div>${benefit}`);
    if (normal) parts.push(`<div class="ft-h">Normal</div>${normal}`);
    if (special) parts.push(`<div class="ft-h">Special</div>${special}`);
    if (text) parts.push(text);
    const summary = getText(q(node, 'summary'));
    if (!benefit && !text && summary) parts.push(`<p>${textToHtml(unesc(summary))}</p>`);
    return parts.join('');
  }
  const featureOf = (n) => ({
    name: getText(q(n, 'name')),
    level: getNum(q(n, 'level')),
    source: getText(q(n, 'source')),
    type: getText(q(n, 'type')),
    summary: getText(q(n, 'summary')),
    desc: bodyOf(n),
  });
  const specialAbilities = qa(c, 'specialabilitylist > *').map(featureOf).filter(f => f.name);
  const traits = qa(c, 'traitlist > *').map(featureOf).filter(f => f.name);
  const feats = qa(c, 'featlist > *').map(featureOf).filter(f => f.name);

  // ----- Cohorts: summons, companions — each a 3.5E/PF NPC stat block -----
  const cohorts = qa(c, 'cohorts > *').map(co => {
    const hpTotal = getNum(q(co, 'hptotal')) || getNum(q(co, 'hp'));
    const wounds = getNum(q(co, 'wounds'));
    const coAbilities = {};
    ABILITY_NAMES.forEach(ab => {
      const node = q(co, ab);
      if (node) { const s = getNum(node); coAbilities[ab] = { score: s, bonus: Math.floor((s - 10) / 2) }; }
    });
    return {
      name: getText(q(co, 'name')),
      type: getText(q(co, 'type')),
      ac: getText(q(co, 'ac')),
      hp: { total: hpTotal, wounds, current: Math.max(0, hpTotal - wounds), temporary: getNum(q(co, 'hptemp')) },
      hd: getText(q(co, 'hd')),
      init: getNum(q(co, 'init')),
      speed: getText(q(co, 'speed')),
      cr: getText(q(co, 'cr')),
      saves: { fort: getNum(q(co, 'fortitudesave')), ref: getNum(q(co, 'reflexsave')), will: getNum(q(co, 'willsave')) },
      abilities: coAbilities,
      stats: [
        ['Melee / Attack', 'atk'], ['Full Attack', 'fullatk'], ['Space / Reach', 'spacereach'],
        ['Combat', 'babgrp'], ['Special Attacks', 'specialattacks'], ['Special Qualities', 'specialqualities'],
        ['Aura', 'aura'], ['Feats', 'feats'], ['Skills', 'skills'], ['Senses', 'senses'], ['Languages', 'languages'],
      ].map(([label, tag]) => ({ label, value: textToHtml(rawText(q(co, tag))) })).filter(s => s.value && s.value !== '-'),
      abilitiesList: qa(co, 'specialabilities > *').map(a => ({
        name: getText(q(a, 'name')),
        desc: anyTextToHtml(q(a, 'desc') || q(a, 'text')),
      })).filter(a => a.name),
      lore: ftToHtml(q(co, 'text')),
    };
  }).filter(co => co.name);

  return {
    systemLabel: pf ? 'Pathfinder 1E' : 'D&D 3.5E',
    pf,
    name, race, level, size, details, narrative, sources, classes,
    senses: str('senses'),
    heroPoints: num('heropoint'),
    exp: num('exp'), expNeeded: num('expneeded'),
    abilities, hp, ac, sr, saves, bab, babLine, attack, initiative, speed,
    skills, inventory, coins, enc, weapons,
    spellSets, spells,
    specialAbilities, traits, feats, cohorts,
    languages: qa(c, 'languagelist > *').map(l => getText(q(l, 'name'))).filter(Boolean),
    proficiencies: qa(c, 'proficiencylist > *').map(p => getText(q(p, 'name'))).filter(Boolean),
  };
}

// FG orders list entries by their <order> field when present (getNodeSortedChildren)
function UtilitySorted(nodes) {
  if (!nodes.some(n => q(n, 'order'))) return nodes;
  return [...nodes].sort((a, b) => getNum(q(a, 'order')) - getNum(q(b, 'order')));
}

registerSystem('d20', {
  label: 'D&D 3.5E / Pathfinder 1E',
  detect: (xmlDoc) => !!xmlDoc.querySelector('character > saves > fortitude, character > attackbonus > base'),
  parse: parseCharacter,
});

})();
