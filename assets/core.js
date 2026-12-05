/* core.js — what every game system shares: XML and escaping helpers, dice,
 * small render helpers, and the registry of game systems.
 *
 * Load order: core.js, then each system's parser and renderer
 * (assets/systems/*.js), then app.js. Classic scripts sharing globals, no
 * modules, so the page still works when opened straight from disk.
 *
 * A game system is registered under an id and supplies:
 *   label            "Level Up A5E", "Pathfinder 1E", …
 *   detect(xmlDoc)   true if this export is in the system's format
 *   parse(xmlDoc)    → character object (every string already HTML-escaped)
 *   render(ch)       fill the sheet skeleton in index.html
 *   summary(ch)      one line for the smoke test
 * The character object must also carry what the roster card and the smoke test
 * read: name, race, level, classes [{name, level}], hp {current, total},
 * ac {total}, skills [], spells [], cohorts [].
 */
'use strict';

// ===== ESCAPING =====
const esc = (s) => String(s).replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
const unesc = (s) => String(s).replace(/&(amp|lt|gt|quot|#39);/g, (_, e) => ({ amp:'&', lt:'<', gt:'>', quot:'"', '#39':"'" }[e]));

// ===== XML =====
// Scoped direct-child queries — FG XML nests full stat blocks (cohorts, item
// spells, power actions) whose tag names shadow the parent's, so never search
// descendants.
const q = (el, path) => el ? el.querySelector(`:scope > ${path}`) : null;
const qa = (el, path) => el ? Array.from(el.querySelectorAll(`:scope > ${path}`)) : [];

const rawText = (node) => node ? node.textContent.trim() : '';
const getText = (node) => esc(rawText(node));
const getNum = (node) => node ? (parseInt(node.textContent.trim(), 10) || 0) : 0;
const getNumOr = (node, fallback) => node ? getNum(node) : fallback;
const fmt = (n) => n >= 0 ? `+${n}` : `${n}`;
// FG writes "-" in fields that do not apply to an item
const dashless = (s) => s === '-' ? '' : s;
// A windowreference's <recordname> ends in "@Module Name": the rulebook module a record came from
const moduleOf = (linkNode) => esc((rawText(q(linkNode, 'recordname')).split('@')[1] || '').trim());
// FG string fields keep line breaks as real newlines or as a literal "\n"
const textToHtml = (s) => esc(s).replace(/\r\n|\r|\n|\\n/g, '<br>');

const ABILITY_NAMES = ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'];
const ABILITY_ABBR = { strength:'STR', dexterity:'DEX', constitution:'CON', intelligence:'INT', wisdom:'WIS', charisma:'CHA' };

// FG "formattedtext" (p/b/i/h/list/link/table) → safe HTML
function ftToHtml(node) {
  if (!node) return '';
  function conv(n) {
    if (n.nodeType === 3) return esc(n.textContent);
    if (n.nodeType !== 1) return '';
    const tag = n.tagName.toLowerCase();
    const inner = Array.from(n.childNodes).map(conv).join('');
    switch (tag) {
      case 'p': return inner.trim() ? `<p>${inner}</p>` : '';
      case 'b': return `<b>${inner}</b>`;
      case 'i': return `<em>${inner}</em>`;
      case 'u': return `<u>${inner}</u>`;
      case 'h': return `<div class="ft-h">${inner}</div>`;
      case 'frame': return `<div class="ft-frame">${inner}</div>`;
      case 'list': return `<ul>${inner}</ul>`;
      case 'li': return `<li>${inner}</li>`;
      case 'table': return `<table class="ft-table">${inner}</table>`;
      case 'tr': return `<tr>${inner}</tr>`;
      case 'td': return `<td>${inner}</td>`;
      case 'linklist': {
        const links = Array.from(n.querySelectorAll('link')).map(l =>
          `<span class="link-ref">${Array.from(l.childNodes).map(conv).join('')}</span>`
        ).join(' · ');
        return `<div class="linklist">${links}</div>`;
      }
      case 'link': return `<span class="link-ref">${inner}</span>`;
      default: return inner;
    }
  }
  return Array.from(node.childNodes).map(conv).join('');
}

// A node that may be either a plain string or formattedtext
const anyTextToHtml = (node) => !node ? '' : (node.children.length ? ftToHtml(node) : textToHtml(rawText(node)));

// Published rulebooks, by module name. Anything else is the GM's own module,
// usually named after a person; the site is public, so it is called "homebrew".
const isPublishedModule = (module) =>
  /level up|a5e|^dd\b|^d&amp;d|guide|codex|gazette|menagerie|handbook|manual|compendium|pfrpg|pathfinder|bestiary|3\.5e|srd|core rulebook|player'?s|ultimate|advanced|occult/i.test(module);

// ===== DICE =====
// FG writes dice as "d6", "2d6", or a list like "d6,d6". Count them per die size.
function parseDice(str) {
  const counts = {};
  (str || '').split(/[,+\s]+/).forEach(tok => {
    const m = tok.match(/^(\d*)d(\d+)$/i);
    if (m) counts[m[2]] = (counts[m[2]] || 0) + (parseInt(m[1], 10) || 1);
  });
  return counts;
}

function formatRoll(counts, mod) {
  const dice = Object.keys(counts).sort((a, b) => b - a).map(d => `${counts[d]}d${d}`).join('+');
  if (!dice) return `${mod}`;
  return dice + (mod ? fmt(mod) : '');
}

// Combine clauses that share a damage type, the way FG rolls them:
// [{dice:'d4',mod:4,type:'bludgeoning'},{dice:'d6',mod:1,type:'bludgeoning'}] → 1d6+1d4+5 bludgeoning
// A clause may give `counts` (already parsed) instead of `dice`.
function mergeRolls(clauses) {
  const byType = new Map();
  clauses.forEach(cl => {
    if (!byType.has(cl.type)) byType.set(cl.type, { counts: {}, mod: 0 });
    const acc = byType.get(cl.type);
    Object.entries(cl.counts || parseDice(cl.dice)).forEach(([d, n]) => { acc.counts[d] = (acc.counts[d] || 0) + n; });
    acc.mod += cl.mod;
  });
  return Array.from(byType, ([type, acc]) => ({
    roll: formatRoll(acc.counts, acc.mod),
    type: esc(type.split(',').map(s => s.trim()).filter(Boolean).join(', ')),
  })).filter(r => r.roll !== '0');
}

// ===== RENDER HELPERS =====
const ordinal = (n) => n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const classLine = (ch) => ch.classes.map(c =>
  `${c.name} ${c.level}${c.specialization ? ` (${c.specialization})` : ''}`).join(' / ');
const hpColor = (pct) => pct > 50 ? '#4da86e' : pct > 25 ? '#d4a843' : '#c44040';
const hpPercent = (hp) => hp.total > 0 ? Math.round((hp.current / hp.total) * 100) : 0;
const setHtml = (id, html) => { document.getElementById(id).innerHTML = html; };

// Attack / save / damage / heal / effect chips for a power's FG automation
function actionChips(actions) {
  if (!actions || !actions.length) return '';
  const icons = { attack: '🎯', save: '🛡', damage: '💥', heal: '💚', effect: '✧' };
  return `<div class="act-chips">${actions.map(a =>
    `<span class="act-chip act-${a.kind}">${icons[a.kind] || ''} ${a.text}</span>`).join('')}</div>`;
}

function selectTab(tabId) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tabId));
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === `tab-${tabId}`));
}

// Hide the tabs a character has nothing for (show = { spells: false, … })
function showTabs(show) {
  document.querySelectorAll('#tab-nav .tab-btn').forEach(btn => {
    const visible = show[btn.dataset.tab] !== false;
    btn.hidden = !visible;
    if (!visible && btn.classList.contains('active')) selectTab('combat');
  });
}

// ===== GAME SYSTEMS =====
const SYSTEMS = {};
// Parser and renderer of one system live in separate files; each adds its part.
function registerSystem(id, part) {
  SYSTEMS[id] = Object.assign(SYSTEMS[id] || { id }, part);
}

// The system whose detect() accepts the export. A system marked `fallback`
// (A5E: older 5E-family exports carry no reliable marker) is tried last.
function systemFor(xmlDoc) {
  const all = Object.values(SYSTEMS).sort((a, b) => !!a.fallback - !!b.fallback);
  return all.find(s => s.detect && s.detect(xmlDoc)) || null;
}

function parseCharacterXml(xmlDoc) {
  const system = systemFor(xmlDoc);
  if (!system) return null;
  const ch = system.parse(xmlDoc);
  if (!ch) return null;
  ch.system = system.id;
  ch.systemLabel = ch.systemLabel || system.label;
  return ch;
}

function renderCharacter(ch) {
  SYSTEMS[ch.system].render(ch);
}

// Party roster card for the home page; `note` (already HTML) goes under the class line
function rosterCardHtml(entry, ch, note = '') {
  const pct = hpPercent(ch.hp);
  const color = hpColor(pct);
  return `
    <a class="roster-card${note ? ' roster-companion' : ''}" href="?c=${encodeURIComponent(entry.id)}" data-id="${esc(entry.id)}">
      <div class="portrait-frame roster-portrait"><span class="portrait-initial">${ch.name.charAt(0) || '?'}</span></div>
      <div class="roster-info">
        <div class="roster-name">${ch.name}</div>
        <div class="roster-sub">${ch.race} · ${classLine(ch)}</div>
        ${note ? `<div class="roster-note">${note}</div>` : ''}
        <div class="roster-stats">
          <span style="color:${color}">HP ${ch.hp.current}/${ch.hp.total}</span>
          <span>AC ${ch.ac.total}</span>
          <span>Level ${ch.level}</span>
        </div>
        <div class="hp-bar-wrap"><div class="hp-bar-fill" style="width:${pct}%; background:${color}"></div></div>
      </div>
    </a>
  `;
}
