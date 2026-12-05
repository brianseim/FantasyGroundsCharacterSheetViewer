// Cache-busting: give every stylesheet and script that index.html loads from
// assets/ a ?v=<hash of its contents>, so browsers and the Cloudflare cache in
// front of characters.evod.me fetch the new file as soon as it changes.
//
//   npm run stamp           rewrite index.html with current hashes
//   (tools/check.mjs fails when a stamp is missing or out of date)
//
// Line endings are normalised before hashing, so a Windows checkout and the
// published copy get the same stamp.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// href="assets/…" or src="assets/…", with or without an existing ?v=
export const ASSET_REF = /((?:href|src)=")(assets\/[^"?]+)(?:\?v=([^"]*))?(")/g;

export async function assetHash(rel) {
  const text = (await readFile(path.join(root, rel), 'utf8')).replace(/\r\n/g, '\n');
  return createHash('sha256').update(text).digest('hex').slice(0, 10);
}

// [{ file, stamp, want }] for every assets/ reference in index.html
export async function assetRefs(html) {
  const refs = [];
  for (const m of html.matchAll(ASSET_REF)) refs.push({ file: m[2], stamp: m[3] || '', want: await assetHash(m[2]) });
  return refs;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const indexPath = path.join(root, 'index.html');
  let html = await readFile(indexPath, 'utf8');
  const hashes = new Map((await assetRefs(html)).map(r => [r.file, r.want]));
  const next = html.replace(ASSET_REF, (_, attr, file, _old, quote) => `${attr}${file}?v=${hashes.get(file)}${quote}`);
  if (next === html) {
    console.log('index.html: asset stamps already current.');
  } else {
    await writeFile(indexPath, next);
    console.log(`index.html: stamped ${hashes.size} asset(s).`);
  }
}
