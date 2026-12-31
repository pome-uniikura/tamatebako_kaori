// ビルド後の HTML と問題データで、日本語と数字・英字の間の半角スペースを
// 改行しないスペース（NBSP）に置き換える。
// 狭い画面で「20」と「問」が別の行に分かれるような、不自然な改行を防ぐ。
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dist = new URL('../dist/', import.meta.url).pathname;
const J = '\\u3000-\\u30ff\\u3400-\\u9fff\\uf900-\\ufaff\\uff00-\\uffef';
const RE = new RegExp(`(?<=[${J}]) (?=[^\\s${J}<])|(?<=[^\\s${J}>]) (?=[${J}])`, 'g');
export const glue = (t) => t.replace(RE, '\u00a0');

function walk(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

/** HTML のテキスト部分だけを置き換える（タグ・script・style・pre の中は触らない） */
function fixHtml(html) {
  let skip = null;
  return html
    .split(/(<[^>]*>)/)
    .map((part) => {
      if (part.startsWith('<')) {
        const m = /^<(\/?)(script|style|pre|textarea)\b/i.exec(part);
        if (m) skip = m[1] ? null : m[2].toLowerCase();
        return part;
      }
      return skip ? part : glue(part);
    })
    .join('');
}

const SKIP_KEYS = new Set(['id', 'domain', 'figure', 'svg', 'lang', 'type']);
function fixJson(v, key = '') {
  if (SKIP_KEYS.has(key)) return v;
  if (typeof v === 'string') return glue(v);
  if (Array.isArray(v)) return v.map((x) => fixJson(x));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fixJson(x, k)]));
  return v;
}

let html = 0;
let json = 0;
for (const p of walk(dist)) {
  if (p.endsWith('.html')) {
    const src = readFileSync(p, 'utf8');
    const out = fixHtml(src);
    if (out !== src) (writeFileSync(p, out), html++);
  } else if (p.includes('/data/') && p.endsWith('.json')) {
    const src = readFileSync(p, 'utf8');
    const out = JSON.stringify(fixJson(JSON.parse(src)));
    if (out !== src) (writeFileSync(p, out), json++);
  }
}
console.log(`NBSP: HTML ${html} 件、問題データ ${json} 件を調整しました`);
