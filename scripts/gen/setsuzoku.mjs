// TG-WEB 従来型 言語「空欄補充」の難問：本文の文頭の接続語を空欄にする
// 選択肢には、正解と働きがはっきり違う接続語だけを使う（入れても意味が通ってしまう語は入れない）。
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const GROUPS = {
  逆接: ['しかし', 'だが', 'ところが', 'けれども'],
  結果: ['そのため', 'だから', 'したがって', 'その結果'],
  添加: ['また', 'さらに', 'しかも', 'そのうえ'],
  言換: ['つまり', 'すなわち', '要するに'],
  例示: ['たとえば'],
  補足: ['ただし', 'もっとも', 'なお'],
  対比: ['一方', '一方で', 'その一方で'],
  結論: ['だからこそ', 'そこで'],
};
/** まぎらわしい組（互いの不正解に使わない） */
const CLOSE = {
  逆接: ['補足', '対比'],
  補足: ['逆接', '対比'],
  対比: ['逆接', '補足'],
  結果: ['結論'],
  結論: ['結果'],
  言換: [],
  添加: [],
  例示: [],
};
const ROLE = {
  逆接: '前の内容から予想されることと反対の内容が続く（逆接）',
  結果: '前の内容が原因・理由となり、その結果が続く（順接）',
  添加: '前の内容に同じ方向の内容を付け加える（添加）',
  言換: '前の内容を別の言葉で言い直す・まとめる（言いかえ）',
  例示: '前の内容の具体例を挙げる（例示）',
  補足: '前の内容を認めたうえで、条件や例外を付け加える（補足・制限）',
  対比: '前の内容と別の面を並べて比べる（対比）',
  結論: '前の内容を受けて、それに応じた考えや行動を述べる',
};

const groupOf = (word) => Object.entries(GROUPS).find(([, ws]) => ws.includes(word))?.[0];

function passagesFrom(root) {
  const texts = [];
  const dir = join(root, 'src/data/text-multi');
  for (const f of readdirSync(dir).filter((x) => x.startsWith('ja-'))) {
    for (const block of readFileSync(join(dir, f), 'utf8').split(/^### /m).slice(1)) {
      texts.push(block.split(/^\[[A-Z]+\]/m)[0].split('\n').slice(1).join('\n').trim());
    }
  }
  return texts;
}

export function genSetsuzoku(rng, { root, id, domain, limit = 200 }) {
  const out = [];
  const words = Object.values(GROUPS).flat().sort((a, b) => b.length - a.length);
  for (const text of passagesFrom(root)) {
    for (const para of text.split(/\n{2,}/)) {
      const sents = para.split(/(?<=。)/).map((x) => x.trim()).filter(Boolean);
      for (let i = 1; i < sents.length; i++) {
        const w = words.find((x) => sents[i].startsWith(`${x}、`));
        if (!w) continue;
        const g = groupOf(w);
        const otherGroups = Object.keys(GROUPS).filter((x) => x !== g && !CLOSE[g].includes(x));
        const wrong = rng.sample(otherGroups, 4).map((x) => rng.pick(GROUPS[x].filter((y) => y.length <= 4)));
        const choices = rng.shuffle([w, ...wrong]);
        const before = sents[i - 1];
        const after = sents[i].slice(w.length);
        out.push({
          id: id(),
          domain,
          type: 'single',
          hard: true,
          question: `文中の（　）に入る最も適切な語はどれか。\n${before}（　）${after}`,
          choices,
          answer: [choices.indexOf(w)],
          explanation: `前後の関係は「${ROLE[g]}」なので、「${w}」が入ります。\nほかの選択肢の働き: ${wrong.map((x) => `「${x}」＝${ROLE[groupOf(x)].replace(/（.*）/, '')}`).join('、')}`,
        });
        if (out.length >= limit) return out;
      }
    }
  }
  return out;
}
