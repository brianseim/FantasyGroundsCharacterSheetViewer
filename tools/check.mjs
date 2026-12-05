// Smoke test: load the real page in jsdom, exercise the party roster, routing
// and every tab for each published character, and fail on anything that looks
// broken.
//
//   npm run check                   published characters (characters/manifest.json)
//   npm run check -- Zea2.xml       plus extra exports, loaded through the upload path
//   npm run check -- --dump eamon   also print the parsed object for one character
//
// Exits non-zero on any problem, so it is safe to gate a commit on.
import { JSDOM } from 'jsdom';
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { assetRefs } from './stamp.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const dumpIdx = args.indexOf('--dump');
const dumpId = dumpIdx >= 0 ? args.splice(dumpIdx, 2)[1] : null;

const problems = [];
const fail = (who, msg) => problems.push(`${who}: ${msg}`);

// ---- manifest ----
const manifest = JSON.parse(await readFile(path.join(root, 'characters/manifest.json'), 'utf8'));
const campaigns = manifest.campaigns || [{ id: 'party', characters: manifest.characters || [] }];
const entries = campaigns.flatMap(cg => cg.characters || []);
const campaignIds = new Set();
for (const cg of campaigns) {
  if (!/^[a-z0-9-]+$/.test(cg.id || '')) fail('manifest', `campaign id "${cg.id}" must be lowercase letters, digits and dashes`);
  if (campaignIds.has(cg.id)) fail('manifest', `duplicate campaign id "${cg.id}"`);
  campaignIds.add(cg.id);
}
const ids = new Set();
for (const entry of entries) {
  if (!/^[a-z0-9-]+$/.test(entry.id || '')) fail('manifest', `id "${entry.id}" must be lowercase letters, digits and dashes`);
  if (ids.has(entry.id)) fail('manifest', `duplicate id "${entry.id}"`);
  ids.add(entry.id);
  if (!existsSync(path.join(root, 'characters', entry.file))) fail('manifest', `"${entry.file}" does not exist in characters/`);
}
for (const cg of campaigns) for (const entry of cg.characters || []) {
  if (entry.companionOf === undefined) continue;
  if (entry.companionOf === entry.id) fail('manifest', `"${entry.id}" cannot be its own companion`);
  else if (!(cg.characters || []).some(e => e.id === entry.companionOf)) fail('manifest', `"${entry.id}" is a companion of "${entry.companionOf}", which is not in campaign "${cg.id}"`);
  else if ((cg.characters || []).find(e => e.id === entry.companionOf).companionOf) fail('manifest', `"${entry.id}" belongs to "${entry.companionOf}", which is itself a companion`);
}
const listed = new Set(entries.map(e => e.file));
for (const f of await readdir(path.join(root, 'characters'))) {
  if (f.toLowerCase().endsWith('.xml') && !listed.has(f)) fail('manifest', `characters/${f} is not listed, so it will not appear on the site`);
}

// ---- cache-busting stamps (Cloudflare caches assets/ for hours) ----
for (const ref of await assetRefs(await readFile(path.join(root, 'index.html'), 'utf8'))) {
  if (ref.stamp !== ref.want) fail('index.html', `${ref.file} is stamped "${ref.stamp || 'nothing'}" but its contents hash to ${ref.want} — run npm run stamp`);
}

// ---- page ----
const pageUrl = pathToFileURL(path.join(root, 'index.html')).href;
const dom = await JSDOM.fromFile(path.join(root, 'index.html'), {
  runScripts: 'dangerously',
  resources: 'usable',
  url: pageUrl,
  pretendToBeVisual: true,
  beforeParse(window) {
    window.scrollTo = () => {};
    // jsdom has no fetch; serve the site's own files from disk like GitHub Pages would
    window.fetch = async (url) => {
      const file = fileURLToPath(new URL(url, pageUrl));
      if (!file.startsWith(root) || !existsSync(file)) return { ok: false, status: 404 };
      const body = await readFile(file, 'utf8');
      return { ok: true, status: 200, text: async () => body, json: async () => JSON.parse(body) };
    };
  },
});
const { window } = dom;
const doc = window.document;
const scriptErrors = [];
window.addEventListener('error', e => scriptErrors.push(e.message));
if (doc.readyState !== 'complete') await new Promise(resolve => window.addEventListener('load', resolve));

const run = (code) => window.eval(code);
// app.js startup is async (manifest + character fetches); wait for it to finish
for (let i = 0; i < 100 && !doc.getElementById('home-loading')?.hidden; i++) {
  await new Promise(resolve => setTimeout(resolve, 20));
}
scriptErrors.forEach(m => fail('page', `script error: ${m}`));
if (run('typeof parseXml') !== 'function' || run('typeof renderCharacter') !== 'function') {
  fail('page', 'assets did not load (parseXml / renderCharacter missing)');
}
if (!doc.getElementById('home-loading')?.hidden) fail('page', 'startup never finished (still "Loading the party…")');

// ---- roster ----
const partySize = run('party.length');
if (partySize !== entries.length) fail('roster', `${partySize} of ${entries.length} characters loaded`);
if (doc.querySelectorAll('.roster-card').length !== partySize) fail('roster', 'roster cards do not match the party');
run(`navigate('?c=no-such-character')`);
if (doc.getElementById('home-msg').hidden) fail('routing', 'an unknown ?c= id should show a message on the home page');

// ---- per-character checks ----
function checkSheet(who, ch, opts = {}) {
  const sheet = doc.getElementById('sheet');
  if (sheet.style.display === 'none') { fail(who, 'sheet is not visible'); return; }
  const text = sheet.textContent;
  for (const bad of ['undefined', 'NaN', '[object Object]']) {
    const at = text.indexOf(bad);
    if (at >= 0) fail(who, `sheet contains "${bad}" near: …${text.slice(Math.max(0, at - 60), at + 30).replace(/\s+/g, ' ')}…`);
  }
  if (!ch.name) fail(who, 'no character name');
  if (!ch.level) fail(who, 'no level');
  if (!ch.classes.length) fail(who, 'no classes');
  if (!ch.hp.total) fail(who, 'no hit points');
  if (ch.skills.length < 10) fail(who, `only ${ch.skills.length} skills`);
  if (!doc.querySelector('.char-name')?.textContent.trim()) fail(who, 'header has no name');

  // Every visible tab opens and has content
  for (const btn of doc.querySelectorAll('#tab-nav .tab-btn')) {
    if (btn.hidden) continue;
    btn.click();
    const panel = doc.getElementById(`tab-${btn.dataset.tab}`);
    if (!panel.classList.contains('active')) fail(who, `tab "${btn.dataset.tab}" did not open`);
    if (!panel.children.length) fail(who, `tab "${btn.dataset.tab}" is empty`);
  }
  if (ch.cohorts.length && doc.querySelectorAll('.cohort-card').length !== ch.cohorts.length) fail(who, 'companions not rendered');
  if (ch.spells.length && doc.querySelectorAll('.spell-card').length !== ch.spells.length) fail(who, 'spell cards do not match spells');

  // Cards expand on click
  const card = sheet.querySelector('.expandable');
  if (card) {
    card.firstElementChild.click();
    if (!card.classList.contains('expanded')) fail(who, 'clicking a card did not expand it');
  }

  // Owner and companion sheets link to each other
  if (opts.entry) {
    const links = [...doc.querySelectorAll('#sheet-links:not([hidden]) .sheet-link')].map(a => new window.URLSearchParams(a.getAttribute('href').slice(1)).get('c'));
    const want = opts.entry.companionOf ? [opts.entry.companionOf] : entries.filter(e => e.companionOf === opts.entry.id).map(e => e.id);
    if (links.join() !== want.join()) fail(who, `companion links ${JSON.stringify(links)}, expected ${JSON.stringify(want)}`);
  }

  // The party chips in the top bar list only this character's campaign
  const chips = [...doc.querySelectorAll('.party-chip')].filter(a => !a.hidden);
  if (opts.campaign && !chips.some(a => a.classList.contains('active'))) fail(who, 'top bar does not mark the open character');
  if (opts.campaign && chips.some(a => a.dataset.campaign !== opts.campaign)) fail(who, 'top bar lists characters from another campaign');

  console.log(`✓ ${who.padEnd(10)} ${ch.name} — ${run(`SYSTEMS[${JSON.stringify(ch.system)}].summary`)(ch)}`);
  if (dumpId === who) console.log(JSON.stringify(ch, null, 2));
}

// d20 exports also store some numbers FG computed itself; ours must agree
// (FG wins — see docs/FG_d20_XML_Structure.md).
function crossCheckD20(who, xmlText, ch) {
  if (ch.system !== 'd20') return;
  const c = new window.DOMParser().parseFromString(xmlText, 'text/xml').querySelector('character');
  const kids = (el, tag) => [...el.children].filter(k => k.tagName === tag);
  const val = (el, ...tags) => { for (const t of tags) el = el && kids(el, t)[0]; return el ? Number(el.textContent.trim()) : NaN; };
  for (const ab of ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma']) {
    const stored = val(c, 'abilities', ab, 'bonus');
    if (!Number.isNaN(stored) && stored !== ch.abilities[ab]?.bonus) fail(who, `${ab} bonus ${ch.abilities[ab]?.bonus}, FG has ${stored}`);
  }
  [...(kids(c, 'weaponlist')[0]?.children || [])].forEach((w, i) => {
    const mine = ch.weapons[i]?.attacks || [];
    mine.forEach((atk, n) => {
      const stored = val(w, `attackview${n + 1}`);
      if (!Number.isNaN(stored) && stored !== atk) fail(who, `weapon #${i + 1} attack ${n + 1} is ${atk}, FG has ${stored}`);
    });
  });
}

// Published characters: through the router, exactly as a visitor's link would
for (const cg of campaigns) for (const entry of cg.characters || []) {
  try {
    run(`navigate('?c=${entry.id}')`);
    const ch = run(`party.find(p => p.id === '${entry.id}')?.ch`);
    if (!ch) { fail(entry.id, 'did not load — see errors above'); continue; }
    checkSheet(entry.id, ch, { campaign: cg.id, entry });
    crossCheckD20(entry.id, await readFile(path.join(root, 'characters', entry.file), 'utf8'), ch);
  } catch (e) {
    fail(entry.id, `threw: ${e.stack || e}`);
  }
}

// Extra exports named on the command line: through the upload path
for (const extra of args) {
  const who = path.basename(extra);
  try {
    window.__xml = await readFile(path.resolve(extra), 'utf8');
    const ch = run('(() => { const ch = parseXml(window.__xml); showSheet(ch, null); return ch; })()');
    checkSheet(who, ch);
    crossCheckD20(who, window.__xml, ch);
  } catch (e) {
    fail(who, `threw: ${e.stack || e}`);
  }
}

if (problems.length) {
  console.error(`\n${problems.length} problem(s):`);
  problems.forEach(p => console.error(`  ✗ ${p}`));
  process.exit(1);
}
console.log(`\nAll ${entries.length + args.length} character(s) OK.`);
process.exit(0);
