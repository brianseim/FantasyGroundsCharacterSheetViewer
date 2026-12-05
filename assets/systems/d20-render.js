/* d20-render.js — 3.5E / Pathfinder 1E character object (from d20-parser.js) → HTML.
 *
 * Fills the same sheet skeleton and uses the same styles as the A5E renderer.
 * Values on the character object are already HTML-escaped by the parser.
 */
'use strict';

(() => {

const ABBR = (stat) => ABILITY_ABBR[stat] || '';
const CARRIED = { 2: 'Equipped', 1: 'Carried', 0: 'Not carried' };

function renderHeader(ch) {
  const meta = [
    ['Alignment', ch.details.find(d => d.label === 'Alignment')?.value],
    ['Deity', ch.details.find(d => d.label === 'Deity')?.value],
    ['Size', ch.size],
    ['Base Attack', ch.babLine],
  ].filter(([, v]) => v);

  setHtml('cs-header', `
    <div class="portrait-frame"><span class="portrait-initial">${ch.name.charAt(0) || '?'}</span></div>
    <div class="header-info">
      <div class="char-name">${ch.name}</div>
      <div class="char-subtitle"><span>${ch.race}</span> · <span>${classLine(ch)}</span> · <span>Level ${ch.level}</span></div>
      <div class="char-meta">
        ${meta.map(([label, value]) => `
        <div class="char-meta-item">
          <span class="char-meta-label">${label}</span>
          <span class="char-meta-value">${value}</span>
        </div>`).join('')}
      </div>
    </div>
    <div class="header-badges">
      <div class="badge">${ch.systemLabel}</div>
      ${ch.pf || ch.heroPoints ? `<div class="badge${ch.heroPoints > 0 ? ' active' : ''}">⭐ ${plural(ch.heroPoints, 'Hero Point')}</div>` : ''}
      ${ch.expNeeded ? `<div class="badge">📖 ${ch.exp.toLocaleString()} / ${ch.expNeeded.toLocaleString()} XP</div>` : ''}
    </div>
  `);
}

function renderStatsBar(ch) {
  const pct = hpPercent(ch.hp);
  const color = hpColor(pct);
  const acParts = ch.ac.parts.map(p => `${p.label} ${fmt(p.value)}`).join(' · ');
  const cmb = ch.attack.grapple.total;

  setHtml('cs-stats-bar', `
    <div class="stat-block stat-hp">
      <div class="stat-label">Hit Points</div>
      <div class="stat-value hp-disp" style="color:${color}">${ch.hp.current} <span class="stat-of">/ ${ch.hp.total}</span></div>
      <div class="hp-bar-wrap"><div class="hp-bar-fill" style="width:${pct}%; background:${color}"></div></div>
      ${ch.hp.temporary > 0 ? `<div class="stat-sub">+${ch.hp.temporary} temp</div>` : ''}
      ${ch.hp.nonlethal > 0 ? `<div class="stat-sub stat-warn">${ch.hp.nonlethal} nonlethal</div>` : ''}
    </div>
    <div class="stat-block stat-ac" title="10${acParts ? ' · ' + acParts : ''}">
      <div class="stat-label">Armor Class</div>
      <div class="stat-value blue">${ch.ac.total}</div>
      <div class="stat-sub">touch ${ch.ac.touch} · flat-footed ${ch.ac.flatfooted}</div>
    </div>
    <div class="stat-block">
      <div class="stat-label">Initiative</div>
      <div class="stat-value">${fmt(ch.initiative)}</div>
    </div>
    <div class="stat-block"${ch.speed.special ? ` title="${ch.speed.special}"` : ''}>
      <div class="stat-label">Speed</div>
      <div class="stat-value">${ch.speed.total}</div>
      <div class="stat-sub">${ch.speed.armor ? `ft (base ${ch.speed.base})` : 'ft'}${ch.speed.special ? ' +' : ''}</div>
    </div>
    <div class="stat-block" title="Base attack bonus ${ch.babLine}">
      <div class="stat-label">Melee Attack</div>
      <div class="stat-value gold">${fmt(ch.attack.melee.total)}</div>
      <div class="stat-sub">ranged ${fmt(ch.attack.ranged.total)}</div>
    </div>
    ${ch.pf ? `
    <div class="stat-block">
      <div class="stat-label">CMB</div>
      <div class="stat-value">${fmt(cmb)}</div>
      <div class="stat-sub">CMD ${ch.ac.cmd}</div>
    </div>` : `
    <div class="stat-block">
      <div class="stat-label">Grapple</div>
      <div class="stat-value">${fmt(cmb)}</div>
    </div>`}
    ${ch.sr ? `
    <div class="stat-block">
      <div class="stat-label">Spell Resist.</div>
      <div class="stat-value">${ch.sr}</div>
    </div>` : ''}
  `);
}

function renderAbilities(ch) {
  setHtml('sidebar-abilities', `
    <div class="section-title">Ability Scores</div>
    <div class="abilities-grid">
      ${ABILITY_NAMES.map(ab => {
        const a = ch.abilities[ab];
        if (!a) return '';
        return `
          <div class="ability-box"${a.damage ? ` title="${a.damage} ability damage"` : ''}>
            <div class="ability-name">${ABILITY_ABBR[ab]}</div>
            <div class="ability-score">${a.score}</div>
            <div class="ability-mod">${fmt(a.bonus)}</div>
            ${a.damage ? `<div class="ability-save-val stat-warn">−${a.damage} dmg</div>` : ''}
          </div>
        `;
      }).join('')}
    </div>
  `);
}

function renderSaves(ch) {
  setHtml('sidebar-saves', `
    <div class="section-title">Saving Throws</div>
    <div class="saves-list">
      ${ch.saves.map(s => {
        const breakdown = [`base ${fmt(s.base)}`, `ability ${fmt(s.ability)}`, s.misc ? `misc ${fmt(s.misc)}` : '', s.temporary ? `temp ${fmt(s.temporary)}` : '']
          .filter(Boolean).join(' · ');
        return `
          <div class="save-row" title="${breakdown}">
            <div class="save-name">${s.label}</div>
            <div class="save-bonus">${fmt(s.total)}</div>
          </div>
          <div class="save-note save-breakdown">${breakdown}</div>
        `;
      }).join('')}
    </div>
  `);
}

function renderSkills(ch) {
  setHtml('sidebar-skills', `
    <div class="section-title">Skills</div>
    <div class="skill-legend">● class skill · ranks in grey</div>
    <div class="skills-list">
      ${ch.skills.map(sk => `
        <div class="skill-row ${sk.ranks ? 'proficient' : ''}" title="${sk.ranks} rank${sk.ranks === 1 ? '' : 's'}${sk.classSkill ? ' · class skill' : ''}${sk.acp ? ' · armor check penalty applies' : ''}">
          <div class="prof-pip ${sk.classSkill ? 'filled' : ''}"></div>
          <div class="skill-name">${sk.name}${sk.acp ? '<sup class="skill-acp">*</sup>' : ''}</div>
          <div class="skill-stat">${sk.ranks ? `<span class="skill-ranks">${sk.ranks}r</span> ` : ''}${ABBR(sk.stat)}</div>
          <div class="skill-bonus">${fmt(sk.total)}</div>
        </div>
      `).join('')}
    </div>
    <div class="save-note">* armor check penalty applies</div>
  `);
}

function renderCombatTab(ch) {
  const weapons = [...ch.weapons].sort((a, b) => b.carried - a.carried);
  const weaponsHtml = weapons.length === 0
    ? '<div class="no-items" style="padding:16px">No weapons listed.</div>'
    : `<div class="table-scroll"><table>
        <thead><tr><th>Weapon</th><th>Attack</th><th>Damage</th><th>Crit</th></tr></thead>
        <tbody>
          ${weapons.map(w => `<tr class="${w.carried === 0 ? 'row-dim' : ''}">
              <td>
                <div class="weapon-name">${w.carried === 2 ? '🟢 ' : ''}${w.name}</div>
                <div class="weapon-type">${w.kind} · ${ABBR(w.stat)}${w.range ? ` · ${w.range} ft` : ''} · ${CARRIED[w.carried] || ''}</div>
                ${w.properties && w.properties !== '-' ? `<div class="weapon-props">${w.properties}</div>` : ''}
                ${w.ammo ? `<div class="weapon-type">Ammo ${w.ammo.max - w.ammo.used}/${w.ammo.max}</div>` : ''}
              </td>
              <td><span class="weapon-atk">${w.attacks.map(fmt).join('/')}</span></td>
              <td><span class="weapon-dmg">${w.damage.map(d =>
                `${d.roll} <span class="dmg-type">${d.type}</span>`).join('<br>') || '—'}</span></td>
              <td><span class="weapon-props">${w.crit}</span></td>
            </tr>`).join('')}
        </tbody>
      </table></div>`;

  const line = (label, a, extra) => `
    <div class="sense-item"><div class="sense-label">${label}</div><div class="sense-val">${fmt(a.total)}</div>${extra ? `<div class="stat-sub">${extra}</div>` : ''}</div>`;

  // Spell-like and special abilities with FG automation belong next to the weapons
  const quick = ch.spellSets.filter(s => s.kind !== 'class').flatMap(s => s.levels.flatMap(l => l.spells.map(sp => ({ sp, set: s }))))
    .filter(({ sp }) => sp.actions.length);
  const quickHtml = quick.map(({ sp, set }) => `
    <div class="action-card${sp.description ? ' expandable' : ''}">
      <div class="action-header">
        <span class="action-icon">✦</span>
        <span class="action-name">${sp.name}</span>
        ${set.label ? `<span class="action-group">${set.label}</span>` : ''}
        ${sp.description ? `<span class="action-chevron">▶</span>` : ''}
      </div>
      ${actionChips(sp.actions)}
      ${sp.description ? `<div class="action-desc card-body">${sp.description}</div>` : ''}
    </div>`).join('');

  setHtml('tab-combat', `
    <div class="weapons-wrap">
      <div class="table-header"><div class="table-header-title">⚔️ Weapons & Attacks</div></div>
      ${weaponsHtml}
      <div class="table-note">Full attack shows each iterative attack. Damage includes ability modifiers as Fantasy Grounds rolls them.</div>
    </div>
    <div class="tab-section">
      <div class="section-title">Attack Bonuses</div>
      <div class="senses-row">
        <div class="sense-item"><div class="sense-label">Base Attack</div><div class="sense-val">${ch.babLine}</div></div>
        ${line('Melee', ch.attack.melee)}
        ${line('Ranged', ch.attack.ranged)}
        ${line(ch.pf ? 'CMB' : 'Grapple', ch.attack.grapple)}
        ${ch.pf ? `<div class="sense-item"><div class="sense-label">CMD</div><div class="sense-val">${ch.ac.cmd}</div></div>` : ''}
      </div>
    </div>
    ${quickHtml ? `
    <div class="tab-section">
      <div class="section-title">Special Abilities & Item Powers</div>
      <div class="actions-grid">${quickHtml}</div>
    </div>` : ''}
  `);
}

function spellLink(ch, name) {
  const plain = unesc(name).replace(/\s*[[(].*?[\])]/g, '').trim();
  if (ch.pf) return `https://aonprd.com/SpellDisplay.aspx?ItemName=${encodeURIComponent(plain)}`;
  // d20srd.org names spell pages in lower camelCase: "Magic Missile" → magicMissile
  const words = plain.toLowerCase().replace(/['’]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
  const slug = words.map((w, i) => i ? w.charAt(0).toUpperCase() + w.slice(1) : w).join('');
  return `https://www.d20srd.org/srd/spells/${slug}.htm`;
}

function renderSpellsTab(ch) {
  const pipRow = (max, remaining) => Array.from({ length: Math.min(max, 30) }, (_, i) =>
    `<div class="slot-pip ${i < remaining ? 'available' : 'used'}" title="${i < remaining ? 'Available' : 'Used'}"></div>`).join('');
  const KIND_TITLES = { class: '', other: 'Special Abilities', item: 'Item Spells', weapon: 'Weapon Powers' };

  function spellCard(sp, set) {
    const spontaneous = set.casterType === 'spontaneous';
    const usage = spontaneous ? (sp.cast ? `cast ${sp.cast}×` : '')
      : sp.prepared ? `${Math.max(sp.prepared - sp.cast, 0)}/${sp.prepared} prepared` : '';
    const meta = [['Cast Time', sp.castingTime], ['Range', sp.range], ['Target / Effect', sp.target], ['Duration', sp.duration],
      ['Save', sp.save], ['SR', sp.sr], ['Components', sp.components]]
      .filter(([, v]) => v)
      .map(([lbl, v]) => `<div class="spell-meta"><span class="spell-meta-lbl">${lbl}</span><span class="spell-meta-val">${v}</span></div>`)
      .join('');
    const hasBody = sp.description || sp.summary;
    const unprepared = !spontaneous && set.kind === 'class' && !sp.prepared;
    return `
      <div class="spell-card${hasBody ? ' expandable' : ''}${unprepared ? ' unprepared' : ''}">
        <div class="spell-card-header">
          ${!spontaneous && set.kind === 'class' ? `<div class="spell-prepared-dot ${sp.prepared ? 'prepared' : ''}" title="${sp.prepared ? 'Prepared' : 'Not prepared'}"></div>` : ''}
          <div class="spell-name">${sp.name}</div>
          ${usage ? `<span class="spell-flag" title="${spontaneous ? 'Times cast today' : 'Remaining / prepared'}">${usage}</span>` : ''}
          ${sp.schoolKey ? `<span class="spell-school-tag school-${sp.schoolKey}">${sp.schoolKey}</span>` : ''}
          ${hasBody ? `<span class="spell-chevron">▶</span>` : ''}
        </div>
        ${sp.summary ? `<div class="spell-summary">${sp.summary}</div>` : ''}
        ${meta ? `<div class="spell-meta-row">${meta}</div>` : ''}
        ${actionChips(sp.actions)}
        ${hasBody ? `<div class="spell-desc-body card-body">
          ${sp.school || sp.classLevels ? `<p class="spell-tags-line">${[sp.school, sp.classLevels].filter(Boolean).join(' · ')}</p>` : ''}
          ${sp.description}
          ${set.kind === 'class' || set.kind === 'item' ? `<a class="spell-ext-link" href="${spellLink(ch, sp.name)}" target="_blank" rel="noopener">↗ View on ${ch.pf ? 'Archives of Nethys' : 'd20srd.org'}</a>` : ''}
        </div>` : ''}
      </div>
    `;
  }

  function setHtmlFor(set) {
    const isCaster = set.dcStat && set.kind === 'class';
    const typeLabel = set.casterType === 'spontaneous' ? 'Spontaneous' : set.casterType === 'points' ? 'Spell points' : 'Prepared';
    const levelsHtml = set.levels.map(lv => {
      // Per-day slots: spontaneous casters spend them per cast, prepared casters fill them
      const used = set.casterType === 'spontaneous' ? lv.cast
        : lv.spells.reduce((n, sp) => n + Math.min(sp.cast, sp.prepared), 0);
      const slots = lv.perDay > 0 && lv.perDay <= 30 && set.kind === 'class' ? `
        <span class="slot-pips">${pipRow(lv.perDay, Math.max(lv.perDay - used, 0))}</span>
        <span class="spell-level-count">${Math.max(lv.perDay - used, 0)}/${lv.perDay} per day</span>` : '';
      return `
      <div class="spell-level-group">
        <div class="spell-level-header">
          <span class="spell-level-badge">${lv.level === 0 ? 'Level 0' : `${ordinal(lv.level)} Level`}</span>
          ${slots || `<span class="spell-level-count">${plural(lv.spells.length, set.kind === 'class' ? 'spell' : 'entry')}</span>`}
        </div>
        <div class="spell-cards-list">${lv.spells.map(sp => spellCard(sp, set)).join('')}</div>
      </div>`;
    }).join('');
    const stats = [
      set.cl ? ['Caster Level', set.cl] : null,
      isCaster ? ['Save DC', `${set.dcBase} + spell level`] : null,
      isCaster && set.concentration !== null ? ['Concentration', fmt(set.concentration)] : null,
      isCaster ? ['vs. Spell Resist.', `${fmt(set.clCheck)}`] : null,
      isCaster ? ['Ability', ABBR(set.dcStat)] : null,
      set.kind === 'class' ? ['Casting', typeLabel] : null,
      set.points ? ['Points', `${set.points.max - set.points.used}/${set.points.max}`] : null,
    ].filter(Boolean);
    return `
      <div class="spellset">
        <div class="spellset-title">${set.label || KIND_TITLES[set.kind] || 'Spells'}${set.label && KIND_TITLES[set.kind] ? ` <span class="spellset-kind">${KIND_TITLES[set.kind]}</span>` : ''}</div>
        ${stats.length ? `<div class="spell-casting-info">
          ${stats.map(([label, val], i) => `${i ? '<div class="spell-info-rule"></div>' : ''}
          <div class="spell-info-item"><div class="spell-info-label">${label}</div><div class="spell-info-val">${val}</div></div>`).join('')}
        </div>` : ''}
        ${levelsHtml}
      </div>`;
  }

  // Real spellcasting classes (they have a casting ability) first, biggest first;
  // then scrolls, spell-like abilities, item and weapon powers
  const order = { class: 0, other: 1, item: 2, weapon: 3 };
  const size = (s) => s.levels.reduce((n, l) => n + l.spells.length, 0);
  const sets = [...ch.spellSets].sort((a, b) => order[a.kind] - order[b.kind]
    || !!b.dcStat - !!a.dcStat || size(b) - size(a));
  setHtml('tab-spells', sets.map(setHtmlFor).join('') || '<div class="no-items">No spells known.</div>');
}

function renderInventoryTab(ch) {
  const coinsHtml = ch.coins.length ? `
    <div class="coins-wrap">
      <div class="section-title" style="margin-bottom:0">Currency</div>
      <div class="coins-row">
        ${ch.coins.map(c => `
          <div class="coin-item">
            <div class="coin-name">${c.name}</div>
            <div class="coin-amount coin-${c.name.toLowerCase()}">${c.amount.toLocaleString()}</div>
          </div>`).join('')}
      </div>
    </div>` : '';

  const e = ch.enc;
  const state = e.heavy && e.load > e.heavy ? 'Overloaded' : e.medium && e.load > e.medium ? 'Heavy load'
    : e.light && e.load > e.light ? 'Medium load' : 'Light load';
  const encColor = /Overloaded|Heavy/.test(state) ? '#c44040' : state === 'Medium load' ? '#d4a843' : '#4da86e';
  const encPct = e.heavy > 0 ? Math.min(100, Math.round((e.load / e.heavy) * 100)) : 0;
  const encHtml = `
    <div class="encumbrance-bar-wrap">
      <div class="encumb-info">
        <span class="encumb-label">Encumbrance — <span style="color:${encColor}">${state}</span></span>
        <span class="encumb-val">${e.load} / ${e.heavy} lbs</span>
      </div>
      <div class="encumb-bar"><div class="encumb-fill" style="width:${encPct}%; background:${encColor}"></div></div>
      <div class="encumb-details">
        <span>Light ≤ ${e.light}</span><span>Medium ≤ ${e.medium}</span><span>Heavy ≤ ${e.heavy}</span>
        ${e.liftOverHead ? `<span>Lift overhead ${e.liftOverHead}</span>` : ''}
        ${e.pushOrDrag ? `<span>Push/drag ${e.pushOrDrag}</span>` : ''}
        ${e.armorCheckPenalty ? `<span>Armor check ${e.armorCheckPenalty}</span>` : ''}
        ${e.armorMaxDex !== null ? `<span>Max Dex ${fmt(e.armorMaxDex)}</span>` : ''}
        ${e.spellFailure ? `<span>Arcane spell failure ${e.spellFailure}%</span>` : ''}
      </div>
    </div>`;

  function itemTags(item) {
    const tags = [];
    const tag = (cls, label) => tags.push(`<span class="inv-tag ${cls}">${label}</span>`);
    if (!item.identified) tag('tag-stowed', 'Unidentified');
    if (item.aura) tag('tag-magic', 'Magic');
    if (item.carried === 2) tag('tag-equipped', 'Equipped');
    if (item.carried === 0) tag('tag-stowed', 'Not Carried');
    if (item.slot && !/^none$/i.test(item.slot)) tag('tag-common', item.slot);
    if (item.location) tag('tag-common', `in ${item.location}`);
    return tags.join('');
  }

  const typeOrder = ['Weapon', 'Armor', 'Wondrous Item', 'Ring', 'Rod', 'Staff', 'Wand', 'Scroll', 'Potion'];
  const grouped = {};
  ch.inventory.forEach(item => { (grouped[item.type || 'Other'] = grouped[item.type || 'Other'] || []).push(item); });
  const rank = (t) => t === 'Other' ? 999 : (typeOrder.indexOf(t) === -1 ? 99 : typeOrder.indexOf(t));
  const sortedTypes = Object.keys(grouped).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));

  const itemsHtml = sortedTypes.map(type => `
    <div class="inv-category">
      <div class="inv-cat-title">${type}</div>
      <div class="inv-items-grid">
        ${grouped[type].sort((a, b) => b.carried - a.carried).map(item => {
          const armor = [
            item.ac ? `AC ${fmt(item.ac)}` : '',
            item.maxDex !== null ? `max Dex ${fmt(item.maxDex)}` : '',
            item.checkPenalty ? `check ${item.checkPenalty}` : '',
            item.spellFailure ? `spell failure ${item.spellFailure}%` : '',
          ].filter(Boolean).join(' · ');
          const weapon = [item.damage, item.critical, item.range ? `${item.range} ft` : ''].filter(Boolean).join(' · ');
          const extra = [
            item.aura ? `<p><b>Aura:</b> ${item.aura}${item.cl ? `; <b>CL</b> ${ordinal(item.cl)}` : ''}</p>` : '',
            item.prerequisites ? `<p><b>Construction:</b> ${item.prerequisites}</p>` : '',
          ].join('');
          const body = item.desc + extra;
          return `
          <div class="inv-card${body ? ' expandable' : ''}${item.count === 0 ? ' inv-empty' : ''}">
            <div class="inv-card-header">
              <div class="inv-name">${item.name}</div>
              ${item.count !== 1 ? `<div class="inv-count">×${item.count}</div>` : ''}
              ${body ? `<span class="action-chevron">▶</span>` : ''}
            </div>
            <div class="inv-tags">${itemTags(item)}</div>
            ${item.subtype ? `<div class="inv-weight">${item.subtype}</div>` : ''}
            ${weapon ? `<div class="inv-weight" style="color:var(--orange)">${weapon}</div>` : ''}
            ${armor ? `<div class="inv-weight" style="color:var(--blue-bright)">${armor}</div>` : ''}
            ${item.charges ? `<div class="inv-weight">⚡ ${item.charges.max - item.charges.used}/${item.charges.max} charges</div>` : ''}
            ${item.spells.map(sp => `<div class="inv-weight">📜 Holds the spell <b>${sp.name}</b></div>`).join('')}
            ${item.cost ? `<div class="inv-weight">💰 ${item.cost}</div>` : ''}
            ${item.weight > 0 ? `<div class="inv-weight">⚖ ${item.weight} lb${item.weight !== 1 ? 's' : ''}</div>` : ''}
            ${item.properties ? `<div class="inv-weight" style="font-style:italic">${item.properties}</div>` : ''}
            ${body ? `<div class="inv-desc card-body">${body}</div>` : ''}
          </div>
        `; }).join('')}
      </div>
    </div>
  `).join('');

  setHtml('tab-inventory', coinsHtml + encHtml + `<div id="items-list">${itemsHtml || '<div class="no-items">No items.</div>'}</div>`);
}

function renderFeaturesTab(ch) {
  function featureCard(f, badge) {
    const tag = f.type && f.type !== f.source ? f.type : '';
    return `
      <div class="feature-card${f.desc ? ' expandable' : ''}">
        <div class="feature-header">
          <div class="feature-level-badge">${badge}</div>
          <div class="feature-name">${f.name}</div>
          ${tag ? `<div class="feature-spec">${tag}</div>` : ''}
          ${f.desc ? `<span class="action-chevron">▶</span>` : ''}
        </div>
        ${f.summary && !f.desc.includes(f.summary) ? `<div class="spell-summary">${f.summary}</div>` : ''}
        ${f.desc ? `<div class="feature-body card-body">${f.desc}</div>` : ''}
      </div>
    `;
  }
  const section = (title, list, badgeOf) => list.length ? `
    <div class="feature-group">
      <div class="feature-group-title">${title}</div>
      <div class="features-list">${list.map(f => featureCard(f, badgeOf(f))).join('')}</div>
    </div>` : '';

  // Class abilities, one section per class (FG's "source"), by level
  const bySource = {};
  ch.specialAbilities.forEach(f => { (bySource[f.source || 'Other'] = bySource[f.source || 'Other'] || []).push(f); });
  const classSections = Object.entries(bySource).map(([src, list]) =>
    section(`${src} Abilities`, list.sort((a, b) => a.level - b.level), f => f.level > 0 ? `Lv ${f.level}` : '—'));

  // Character traits (PF) are kept in the feat list with type "Trait"
  const isTrait = (f) => /^trait/i.test(unesc(f.type));
  const featBadge = (f) => esc((unesc(f.type) || 'Feat').replace(/^Class Feat$/i, 'Class').split(/[\s-]/)[0]).slice(0, 8) || 'Feat';

  setHtml('tab-features', [
    ...classSections,
    section('Feats', ch.feats.filter(f => !isTrait(f)), featBadge),
    section('Character Traits', [...ch.feats.filter(isTrait), ...ch.traits.filter(t => /^trait\b/i.test(unesc(t.type)))], () => 'Trait'),
    section('Racial Traits', ch.traits.filter(t => !/^trait\b/i.test(unesc(t.type))), t => t.source ? t.source.slice(0, 8) : '—'),
  ].join('') || '<div class="no-items">No features listed.</div>');
}

function renderCompanionsTab(ch) {
  setHtml('tab-companions', ch.cohorts.map(co => {
    const pct = hpPercent(co.hp);
    const color = hpColor(pct);
    return `
      <div class="cohort-card">
        <div class="cohort-head">
          <div>
            <div class="cohort-name">${co.name}</div>
            <div class="cohort-sub">${co.type}</div>
          </div>
          <div class="cohort-hp">
            <div class="stat-label">Hit Points</div>
            <div class="cohort-hp-val" style="color:${color}">${co.hp.current} <span class="stat-of">/ ${co.hp.total}</span></div>
            <div class="hp-bar-wrap"><div class="hp-bar-fill" style="width:${pct}%; background:${color}"></div></div>
          </div>
        </div>
        <div class="cohort-stats">
          <div><span class="cohort-lbl">AC</span> ${co.ac}</div>
          ${co.hd ? `<div><span class="cohort-lbl">HD</span> ${co.hd}</div>` : ''}
          <div><span class="cohort-lbl">Init</span> ${fmt(co.init)}</div>
          ${co.speed ? `<div><span class="cohort-lbl">Speed</span> ${co.speed}</div>` : ''}
          <div><span class="cohort-lbl">Saves</span> Fort ${fmt(co.saves.fort)}, Ref ${fmt(co.saves.ref)}, Will ${fmt(co.saves.will)}</div>
          ${co.cr ? `<div><span class="cohort-lbl">CR</span> ${co.cr}</div>` : ''}
        </div>
        <div class="cohort-abilities">
          ${ABILITY_NAMES.map(ab => co.abilities[ab] ? `
            <div class="cohort-ability">
              <div class="ability-name">${ABILITY_ABBR[ab]}</div>
              <div class="cohort-ability-mod">${fmt(co.abilities[ab].bonus)}</div>
              <div class="ability-score">${co.abilities[ab].score}</div>
            </div>` : '').join('')}
        </div>
        ${co.stats.length ? `<div class="cohort-lines">
          ${co.stats.map(s => `<div><span class="cohort-lbl">${s.label}</span> ${s.value}</div>`).join('')}
        </div>` : ''}
        ${co.abilitiesList.length ? `
          <div class="cohort-section">
            <div class="cohort-section-title">Special Abilities</div>
            ${co.abilitiesList.map(a => `<p><b>${a.name}${a.desc ? '.' : ''}</b> ${a.desc}</p>`).join('')}
          </div>` : ''}
        ${co.lore ? `
          <div class="cohort-lore expandable">
            <div class="cohort-lore-toggle"><span class="action-chevron">▶</span> Description &amp; lore</div>
            <div class="feature-body card-body">${co.lore}</div>
          </div>` : ''}
      </div>
    `;
  }).join(''));
}

function renderInfoTab(ch) {
  const summary = [
    ['Race', ch.race], ['Class', classLine(ch)], ['Level', ch.level], ['Game System', ch.systemLabel],
    ...ch.details.map(d => [d.label, d.value]),
    ['Favored Class', ch.classes.filter(c => c.favored).map(c => c.name).join(', ')],
  ].filter(([, v]) => v !== '' && v !== undefined);
  const divider = '<div class="gold-divider"></div>';

  setHtml('tab-info', `
    <div class="section-card">
      <div class="info-section">
        <div class="info-section-title">Character Summary</div>
        <div class="summary-grid">
          ${summary.map(([label, value]) => `<div><span class="summary-lbl">${label}</span><br>${value}</div>`).join('')}
        </div>
      </div>

      ${ch.narrative.map(n => `${divider}
      <div class="info-section">
        <div class="info-section-title">${n.label}</div>
        <div class="rich-text">${n.html}</div>
      </div>`).join('')}

      ${divider}
      <div class="info-section">
        <div class="info-section-title">Languages</div>
        <div class="lang-tags">
          ${ch.languages.map(l => `<div class="lang-tag">${l}</div>`).join('') || '<div class="no-items">None listed.</div>'}
        </div>
      </div>

      ${divider}
      <div class="info-section">
        <div class="info-section-title">Senses & Movement</div>
        <div class="senses-row">
          <div class="sense-item"><div class="sense-label">Speed</div><div class="sense-val">${ch.speed.total} ft</div></div>
          ${ch.speed.special ? `<div class="sense-item"><div class="sense-label">Special Movement</div><div class="sense-val">${ch.speed.special}</div></div>` : ''}
          ${ch.size ? `<div class="sense-item"><div class="sense-label">Size</div><div class="sense-val">${ch.size}</div></div>` : ''}
          ${ch.senses ? `<div class="sense-item"><div class="sense-label">Senses</div><div class="sense-val">${ch.senses}</div></div>` : ''}
        </div>
      </div>

      ${divider}
      <div class="info-section">
        <div class="info-section-title">Proficiencies</div>
        <div class="prof-items">
          ${ch.proficiencies.map(p => `<div class="prof-item">${p}</div>`).join('') || '<div class="no-items">None listed.</div>'}
        </div>
      </div>

      ${ch.sources.length ? `${divider}
      <div class="info-section">
        <div class="info-section-title">Rulebook Sources</div>
        <div class="summary-grid">
          ${ch.sources.map(s => `<div><span class="summary-lbl">${s.label}${s.name ? ` · ${s.name}` : ''}</span><br>${s.homebrew ? 'Homebrew module (the GM’s own)' : s.module || '<span class="source-manual">Entered by hand — not linked to a rulebook</span>'}</div>`).join('')}
        </div>
      </div>` : ''}
    </div>
  `);
}

function renderAll(ch) {
  renderHeader(ch);
  renderStatsBar(ch);
  renderAbilities(ch);
  renderSaves(ch);
  renderSkills(ch);
  renderCombatTab(ch);
  renderSpellsTab(ch);
  renderInventoryTab(ch);
  renderFeaturesTab(ch);
  renderCompanionsTab(ch);
  renderInfoTab(ch);
  showTabs({ spells: ch.spellSets.length > 0, companions: ch.cohorts.length > 0 });
}

registerSystem('d20', {
  render: renderAll,
  summary: (ch) =>
    `${ch.systemLabel}: ${ch.race}, ${ch.classes.map(c => `${c.name} ${c.level}`).join('/')} | HP ${ch.hp.current}/${ch.hp.total}` +
    ` AC ${ch.ac.total}/${ch.ac.touch}/${ch.ac.flatfooted} | BAB ${ch.babLine} | saves ${ch.saves.map(s => `${s.short} ${fmt(s.total)}`).join(' ')}` +
    ` | ${ch.spellSets.length} spell sets, ${ch.spells.length} spells, ${ch.weapons.length} weapons, ${ch.inventory.length} items,` +
    ` ${ch.specialAbilities.length + ch.traits.length + ch.feats.length} features, ${ch.cohorts.length} companions`,
});

})();
