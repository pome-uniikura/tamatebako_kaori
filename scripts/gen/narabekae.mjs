// TG-WEB 従来型 言語「並べ替え」の難問。
// src/data/narabekae/*.txt に、正しい順序で文を書く（### の後ろは解き方のヒント）。
// 文をランダムに並べ替えてア〜カの記号を付け、何番目にくるか（または正しい順序）を問う。
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const KANA = ['ア', 'イ', 'ウ', 'エ', 'オ', 'カ'];

function readItems(dir) {
  if (!existsSync(dir)) return [];
  const items = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.txt')).sort()) {
    for (const block of readFileSync(join(dir, f), 'utf8').split(/^### /m).slice(1)) {
      const [hint, ...lines] = block.split('\n');
      const sents = lines.map((l) => l.trim()).filter((l) => l && !l.startsWith('//'));
      if (sents.length < 5 || sents.length > 6) throw new Error(`${f}: 文は 5〜6 個にしてください（${hint}）`);
      items.push({ hint: hint.trim(), sents });
    }
  }
  return items;
}

export function genNarabekae(rng, { dir, id, domain }) {
  const out = [];
  readItems(dir).forEach((item, n) => {
    const k = item.sents.length;
    // 表示の順番（記号）をランダムに決める。正しい順序のままにはしない
    let perm;
    do perm = rng.shuffle([...Array(k).keys()]);
    while (perm.every((v, i) => v === i));
    // perm[i] = 記号 KANA[i] の文が正しい順序で何番目か
    const labelOf = (orderIdx) => KANA[perm.indexOf(orderIdx)];
    const correctSeq = item.sents.map((_, j) => labelOf(j));
    const listText = perm.map((orderIdx, i) => `${KANA[i]}：${item.sents[orderIdx]}`).join('\n');
    const exp = `正しい順序は ${correctSeq.join(' → ')} です。\n${item.hint}`;
    if (n % 3 === 2) {
      // 正しい順序を選ぶ問題。となり合う 2 つを入れ替えた並びを不正解にする
      const wrongs = new Set();
      for (let t = 0; wrongs.size < 4 && t < 50; t++) {
        const a = correctSeq.slice();
        const i = rng.int(0, k - 2);
        [a[i], a[i + 1]] = [a[i + 1], a[i]];
        if (rng.chance(0.4)) {
          const j = rng.int(0, k - 2);
          [a[j], a[j + 1]] = [a[j + 1], a[j]];
        }
        const sq = a.join(' → ');
        if (sq !== correctSeq.join(' → ')) wrongs.add(sq);
      }
      const choices = rng.shuffle([correctSeq.join(' → '), ...wrongs]);
      out.push({
        id: id(),
        domain,
        type: 'single',
        hard: true,
        question: `次の${KANA[0]}〜${KANA[k - 1]}の文を並べ替えて意味の通る文章にするとき、正しい順序はどれか。\n${listText}`,
        choices,
        answer: [choices.indexOf(correctSeq.join(' → '))],
        explanation: exp,
      });
    } else {
      const pos = [2, 3, 4, 5, 3, 4, 2, 5, 6, 3][n % 10];
      const p = Math.min(pos, k);
      const choices = KANA.slice(0, k);
      out.push({
        id: id(),
        domain,
        type: 'single',
        hard: true,
        question: `次の${KANA[0]}〜${KANA[k - 1]}の文を並べ替えて意味の通る文章にするとき、${p === k ? '最後' : `${p} 番目`}にくるものはどれか。\n${listText}`,
        choices,
        answer: [choices.indexOf(correctSeq[p - 1])],
        explanation: exp,
      });
    }
  });
  return out;
}
