// TG-WEB 従来型 計数の難問（図形・集合・確率・数列・暗号）
import { Frac, comma } from './lib.mjs';
import { EN_WORDS, JA_WORDS, KANA_POS, cubeNets, foldNet, netSvg, numChoices, shiftChar } from './tgweb.mjs';

const H = { hard: true };
const C = (n, r) => {
  let v = 1;
  for (let i = 0; i < r; i++) v = (v * (n - i)) / (i + 1);
  return Math.round(v);
};
/** 「a/b = 約分した値」（約分できないときは a/b だけ） */
const fr = (a, b) => { const x = new Frac(a, b); return x.n === a && x.d === b ? `${a}/${b}` : `${a}/${b} = ${x.toString(true)}`; };
const fact = (n) => (n <= 1 ? 1 : n * fact(n - 1));

/* ---------- サイコロの展開図：空いた面の目 ---------- */

export function genDiceNet(rng, { count, id, domain }) {
  const { nets, transforms, norm } = cubeNets();
  const out = [];
  const seen = new Set();
  while (out.length < count) {
    const cells = norm(rng.pick(nets).map(rng.pick(transforms)));
    const faces = foldNet(cells);
    // 向かい合う面（0-1, 2-3, 4-5）に 1-6, 2-5, 3-4 を割り当てる
    const pairs = rng.shuffle([
      [1, 6],
      [2, 5],
      [3, 4],
    ]).map((p) => (rng.chance(0.5) ? p : [p[1], p[0]]));
    const num = (f) => pairs[Math.floor(f / 2)][f % 2];
    // 3 つの組から 1 面ずつ見せる
    const shownFaces = [0, 2, 4].map((f) => f + rng.int(0, 1));
    const hiddenFaces = shownFaces.map((f) => (f % 2 === 0 ? f + 1 : f - 1));
    const target = rng.pick(hiddenFaces);
    const labels = faces.map((f) => (shownFaces.includes(f) ? String(num(f)) : f === target ? 'ア' : ''));
    const key = labels.join() + JSON.stringify(cells);
    if (seen.has(key)) continue;
    seen.add(key);
    const opp = target % 2 === 0 ? target + 1 : target - 1;
    const ans = num(target);
    const svg = netSvg(cells, labels);
    out.push({
      id: id(),
      domain,
      type: 'single',
      ...H,
      question: '向かい合う面の目の和が 7 になるサイコロの展開図がある。組み立てたとき、「ア」の面の目はいくつか。',
      figure: { kind: 'svg', title: 'サイコロの展開図', svg, alt: `サイコロの展開図。見えている目: ${shownFaces.map(num).join('、')}。空いている面のうち 1 つが「ア」` },
      choices: ['1', '2', '3', '4', '5', '6'],
      answer: [ans - 1],
      explanation: `「ア」の面と向かい合うのは、${num(opp)} が書かれた面です（一直線に並ぶ 3 面の両端、または面を回転させて一直線に並べ直して確かめる）。\n向かい合う面の和は 7 なので、ア = 7 − ${num(opp)} = ${ans}。\n見えていない目（${hiddenFaces.map(num).sort().join('・')}）のうちどれかを、消去法ではなく「向かい合う面」から決めるのがポイントです。`,
    });
  }
  return out;
}

/* ---------- 一筆書き：書き足す線の本数 ---------- */

function bigGraph(rng, W, Hh) {
  const idx = (x, y) => y * W + x;
  const edges = [];
  for (let y = 0; y < Hh; y++)
    for (let x = 0; x < W; x++) {
      if (x < W - 1 && rng.chance(0.72)) edges.push([idx(x, y), idx(x + 1, y)]);
      if (y < Hh - 1 && rng.chance(0.72)) edges.push([idx(x, y), idx(x, y + 1)]);
    }
  for (let y = 0; y < Hh - 1; y++)
    for (let x = 0; x < W - 1; x++) {
      if (!rng.chance(0.35)) continue;
      edges.push(rng.chance(0.5) ? [idx(x, y), idx(x + 1, y + 1)] : [idx(x + 1, y), idx(x, y + 1)]);
    }
  const nodes = [...new Set(edges.flat())];
  const adj = new Map(nodes.map((n) => [n, []]));
  for (const [a, b] of edges) {
    adj.get(a).push(b);
    adj.get(b).push(a);
  }
  const seen = new Set([nodes[0]]);
  const st = [nodes[0]];
  while (st.length) for (const m of adj.get(st.pop())) if (!seen.has(m)) (seen.add(m), st.push(m));
  if (seen.size !== nodes.length || nodes.length < W * Hh - 1) return null;
  return { edges, nodes, deg: new Map(nodes.map((n) => [n, adj.get(n).length])), W };
}

function bigSvg(g) {
  const S = 62;
  const pad = 14;
  const xy = (n) => [pad + (n % g.W) * S, pad + Math.floor(n / g.W) * S];
  const rows = Math.max(...g.nodes.map((n) => Math.floor(n / g.W))) + 1;
  const lines = g.edges.map(([a, b]) => {
    const [x1, y1] = xy(a);
    const [x2, y2] = xy(b);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`;
  });
  const dots = g.nodes.map((n) => {
    const [x, y] = xy(n);
    return `<circle cx="${x}" cy="${y}" r="4" fill="currentColor"/>`;
  });
  const Wpx = pad * 2 + S * (g.W - 1);
  const Hpx = pad * 2 + S * (rows - 1);
  return `<svg viewBox="0 0 ${Wpx} ${Hpx}" width="${Wpx}" height="${Hpx}" xmlns="http://www.w3.org/2000/svg">${lines.join('')}${dots.join('')}</svg>`;
}

export function genHitofudeHard(rng, { count, id, domain }) {
  const out = [];
  while (out.length < count) {
    const g = bigGraph(rng, 4, 3);
    if (!g) continue;
    const odd = g.nodes.filter((n) => g.deg.get(n) % 2 === 1).length;
    if (odd < 4 && rng.chance(0.8)) continue;
    const ans = Math.max(0, odd / 2 - 1);
    if (ans > 4) continue;
    const choices = ['0 本（そのまま書ける）', '1 本', '2 本', '3 本', '4 本'];
    out.push({
      id: id(),
      domain,
      type: 'single',
      ...H,
      question: '次の図形を一筆書きできるようにするには、少なくとも何本の線を書き加える必要があるか。線は図の中の 2 つの点を結ぶものとし、すでにある線と同じ 2 点を結んでもよい。',
      figure: { kind: 'svg', title: '図形', svg: bigSvg(g), alt: `点と線の図形。奇数本の線が集まる点は ${odd} 個` },
      choices,
      answer: [ans],
      explanation: `線が奇数本集まる点（奇数点）を数えると ${odd} 個です。\n線を 1 本書き加えると、その両端の点の線の本数が 1 本ずつ増えるので、奇数点を 2 個減らせます。\n一筆書きには奇数点が 0 個か 2 個であればよいので、必要な本数は (${odd} − 2) ÷ 2 = ${ans} 本${odd < 2 ? '（もともと書ける）' : ''}。\n図の点 1 つずつに線の本数を書き込んで数えると、数え漏れを防げます。`,
    });
  }
  return out;
}

/* ---------- サイコロ：長い転がし ---------- */

export function genDiceHard(rng, { count, id, domain }) {
  const out = [];
  const names = { R: '右', L: '左', B: '奥', F: '手前' };
  const roll = {
    R: (s) => ({ ...s, right: s.top, bottom: s.right, left: s.bottom, top: s.left }),
    L: (s) => ({ ...s, left: s.top, top: s.right, right: s.bottom, bottom: s.left }),
    B: (s) => ({ ...s, back: s.top, top: s.front, front: s.bottom, bottom: s.back }),
    F: (s) => ({ ...s, front: s.top, top: s.back, back: s.bottom, bottom: s.front }),
  };
  const back = { R: 'L', L: 'R', B: 'F', F: 'B' };
  const askNames = { right: '右', back: '奥', bottom: '下', left: '左' };
  const seen = new Set();
  while (out.length < count) {
    const top = rng.int(1, 6);
    const front = rng.pick([1, 2, 3, 4, 5, 6].filter((v) => v !== top && v !== 7 - top));
    const right = rng.pick([1, 2, 3, 4, 5, 6].filter((v) => ![top, 7 - top, front, 7 - front].includes(v)));
    let s = { top, bottom: 7 - top, front, back: 7 - front, right, left: 7 - right };
    const moves = [];
    const len = rng.int(5, 7);
    while (moves.length < len) {
      const m = rng.pick(['R', 'L', 'B', 'F']);
      if (moves.length && back[moves[moves.length - 1]] === m) continue;
      moves.push(m);
    }
    const trace = [];
    for (const m of moves) {
      s = roll[m](s);
      trace.push(`${names[m]} → 上 ${s.top}・手前 ${s.front}・右 ${s.right}`);
    }
    const askKey = rng.pick(Object.keys(askNames));
    const q = `向かい合う面の目の和が 7 になるサイコロを、上の面が ${top}、手前の面が ${front}、右の面が ${right} になるように置いた。これを ${moves.map((m) => names[m]).join('、')}の順に 1 回ずつ転がしたとき、${askNames[askKey]}の面の目はいくつか。`;
    if (seen.has(q)) continue;
    seen.add(q);
    const ans = s[askKey];
    out.push({
      id: id(),
      domain,
      type: 'single',
      ...H,
      question: q,
      choices: ['1', '2', '3', '4', '5', '6'],
      answer: [ans - 1],
      explanation: `「上・手前・右」の 3 面だけを表に書いて追いかけます（反対側は 7 から引く）。\n最初 → 上 ${top}・手前 ${front}・右 ${right}\n${trace.join('\n')}\n最後は 上 ${s.top}・手前 ${s.front}・右 ${s.right} なので、${askNames[askKey]}の面は ${ans}。\nコツ：「右 → 左」のように同じ向きと逆向きが続けば打ち消し合います。また、同じ向きに 4 回転がすと元に戻ります。`,
    });
  }
  return out;
}

/* ---------- 集合・確率・場合の数・数列（難） ---------- */

function fracChoices(_rng, x, wrongs) {
  const list = [x];
  for (const w of [...wrongs, new Frac(x.n + 1, x.d), new Frac(x.n, x.d + 1), new Frac(Math.max(1, x.n - 1), x.d), new Frac(x.d - x.n > 0 ? x.d - x.n : x.n + 2, x.d)]) {
    if (list.length >= 5) break;
    if (w.value > 0 && w.value < 1 && !list.some((v) => v.eq(w))) list.push(w);
  }
  if (list.length < 5) return null;
  const sorted = list.sort((a, b) => a.value - b.value);
  return { choices: sorted.map((f) => f.toString(true)), answer: sorted.findIndex((f) => f.eq(x)) };
}

const hardShugo = {
  exactlyOne(rng) {
    const r = { a: rng.int(5, 30), b: rng.int(5, 30), c: rng.int(5, 30), ab: rng.int(2, 15), bc: rng.int(2, 15), ca: rng.int(2, 15), abc: rng.int(1, 9), none: rng.int(2, 20) };
    const N = Object.values(r).reduce((x, y) => x + y, 0);
    const A = r.a + r.ab + r.ca + r.abc;
    const B = r.b + r.ab + r.bc + r.abc;
    const Cc = r.c + r.bc + r.ca + r.abc;
    const AB = r.ab + r.abc;
    const BC = r.bc + r.abc;
    const CA = r.ca + r.abc;
    const one = r.a + r.b + r.c;
    const [x, y, z] = rng.pick([
      ['英語', '中国語', '韓国語'],
      ['新聞', 'テレビ', 'ラジオ'],
      ['書店', 'ネット通販', '図書館'],
    ]);
    return {
      q: `${N} 人に${x}・${y}・${z}を利用しているか聞いた。${x}は ${A} 人、${y}は ${B} 人、${z}は ${Cc} 人が利用しており、${x}と${y}の両方は ${AB} 人、${y}と${z}の両方は ${BC} 人、${z}と${x}の両方は ${CA} 人、3 つすべては ${r.abc} 人だった。1 つだけを利用している人は何人か。`,
      c: one,
      extra: [A + B + Cc - AB - BC - CA + r.abc, one + r.abc],
      exp: `ベン図を内側から埋めます。\n3 つすべて: ${r.abc}\n${x}と${y}だけ: ${AB} − ${r.abc} = ${r.ab}、${y}と${z}だけ: ${BC} − ${r.abc} = ${r.bc}、${z}と${x}だけ: ${CA} − ${r.abc} = ${r.ca}\n${x}だけ: ${A} − ${r.ab} − ${r.ca} − ${r.abc} = ${r.a}、${y}だけ: ${r.b}、${z}だけ: ${r.c}\n1 つだけ = ${r.a} + ${r.b} + ${r.c} = ${one}（人）\n式で書くと A + B + C − 2 ×（2 つずつの重なり）+ 3 ×（3 つすべて）です。`,
    };
  },
  probBalls(rng) {
    const red = rng.int(3, 6);
    const white = rng.int(2, 5);
    const n = red + white;
    const kind = rng.pick(['bothRed', 'atLeastWhite', 'oneEach']);
    const total = C(n, 2);
    if (kind === 'bothRed') {
      const x = new Frac(C(red, 2), total);
      return { q: `袋の中に赤玉 ${red} 個と白玉 ${white} 個が入っている。同時に 2 個取り出すとき、2 個とも赤玉である確率はいくらか。`, frac: x, wrongs: [new Frac(red * red, n * n), new Frac(red, n)], exp: `取り出し方は全部で ${n}C2 = ${total} 通り。2 個とも赤は ${red}C2 = ${C(red, 2)} 通り。\n確率は ${fr(C(red, 2), total)}` };
    }
    if (kind === 'atLeastWhite') {
      const x = new Frac(total - C(red, 2), total);
      return { q: `袋の中に赤玉 ${red} 個と白玉 ${white} 個が入っている。同時に 2 個取り出すとき、少なくとも 1 個が白玉である確率はいくらか。`, frac: x, wrongs: [new Frac(white, n), new Frac(red * white, total)], exp: `「少なくとも 1 個が白」は「2 個とも赤」の反対です。\n2 個とも赤の確率 = ${C(red, 2)}/${total}\n1 − ${C(red, 2)}/${total} = ${fr(total - C(red, 2), total)}\n「少なくとも」は反対の場合を 1 から引くのが速い解き方です。` };
    }
    const x = new Frac(red * white, total);
    return { q: `袋の中に赤玉 ${red} 個と白玉 ${white} 個が入っている。同時に 2 個取り出すとき、赤玉と白玉が 1 個ずつである確率はいくらか。`, frac: x, wrongs: [new Frac(2 * red * white, n * n), new Frac(1, 2)], exp: `全部で ${n}C2 = ${total} 通り。赤 1 個の選び方 ${red} 通り × 白 1 個の選び方 ${white} 通り = ${red * white} 通り。\n確率は ${fr(red * white, total)}` };
  },
  probDice(rng) {
    const kind = rng.pick(['prodEven', 'sumAtLeast', 'diff']);
    let cnt = 0;
    let desc;
    let rule;
    if (kind === 'prodEven') {
      for (let i = 1; i <= 6; i++) for (let j = 1; j <= 6; j++) if ((i * j) % 2 === 0) cnt++;
      desc = '出た目の積が偶数になる';
      rule = '積が奇数になるのは 2 つとも奇数のときだけ（3 × 3 = 9 通り）。偶数は 36 − 9 = 27 通り';
    } else if (kind === 'sumAtLeast') {
      const k = rng.int(8, 10);
      for (let i = 1; i <= 6; i++) for (let j = 1; j <= 6; j++) if (i + j >= k) cnt++;
      desc = `出た目の和が ${k} 以上になる`;
      rule = `和が ${k} 以上の組を書き出すと ${cnt} 通り`;
    } else {
      const k = rng.int(2, 3);
      for (let i = 1; i <= 6; i++) for (let j = 1; j <= 6; j++) if (Math.abs(i - j) === k) cnt++;
      desc = `出た目の差が ${k} になる`;
      rule = `差が ${k} の組（大小の 2 つのサイコロを区別する）を書き出すと ${cnt} 通り`;
    }
    const x = new Frac(cnt, 36);
    return { q: `大小 2 つのサイコロを同時に投げるとき、${desc}確率はいくらか。`, frac: x, wrongs: [new Frac(cnt, 21), new Frac(Math.ceil(cnt / 2), 36)], exp: `目の出方は全部で 6 × 6 = 36 通り。\n${rule}。\n確率は ${fr(cnt, 36)}` };
  },
  circle(rng) {
    const n = rng.int(5, 7);
    if (rng.chance(0.5)) return { q: `${n} 人が円形のテーブルに座る。座り方は何通りか（回転して同じになるものは同じとみなす）。`, c: fact(n - 1), extra: [fact(n), fact(n - 1) / 2], exp: `円順列は、1 人を固定して残りを並べると考えます。\n(${n} − 1)! = ${fact(n - 1)}（通り）` };
    return { q: `${n} 人が円形のテーブルに座るとき、特定の 2 人が隣り合う座り方は何通りか（回転して同じになるものは同じとみなす）。`, c: 2 * fact(n - 2), extra: [fact(n - 2), 2 * fact(n - 1)], exp: `隣り合う 2 人をひとまとまりにすると、${n - 1} 個の円順列で (${n - 1} − 1)! = ${fact(n - 2)} 通り。\nまとまりの中の並び方が 2 通りあるので、${fact(n - 2)} × 2 = ${2 * fact(n - 2)}（通り）` };
  },
  repeat(rng) {
    const k = rng.int(3, 4);
    const m = rng.int(3, 5);
    if (rng.chance(0.5)) return { q: `○・△・□ など ${k} 種類の記号を使って、${m} 個を一列に並べる。同じ記号を何回使ってもよいとき、並べ方は何通りか。`, c: k ** m, extra: [m ** k, k * m], exp: `1 個ごとに ${k} 通りの選び方があるので、${k} を ${m} 回掛けます（重複順列）。\n${k}^${m} = ${k ** m}（通り）` };
    const n = rng.int(5, 8);
    return { q: `${n} 人の中から委員 3 人を選び、そのうち 1 人を委員長にする。選び方は何通りか。`, c: C(n, 3) * 3, extra: [n * (n - 1) * (n - 2), C(n, 3)], exp: `委員 3 人の選び方 ${n}C3 = ${C(n, 3)} 通り、その中から委員長を選ぶ方法が 3 通り。\n${C(n, 3)} × 3 = ${C(n, 3) * 3}（通り）\n（委員長を先に ${n} 通り選び、残りから委員 2 人を ${n - 1}C2 通り選んでも同じ）` };
  },
  seqHard(rng) {
    const kind = rng.pick(['second', 'rec', 'mixed']);
    let seq;
    let rule;
    if (kind === 'second') {
      const a = rng.int(1, 10);
      const d0 = rng.int(1, 4);
      const dd0 = rng.int(1, 3);
      const ddd = rng.int(1, 2);
      seq = [a];
      let d = d0;
      let dd = dd0;
      for (let i = 1; i < 7; i++) {
        seq.push(seq[i - 1] + d);
        d += dd;
        dd += ddd;
      }
      rule = `差は ${seq.slice(1).map((v, i) => v - seq[i]).join(', ')}。その差（階差）がさらに ${ddd} ずつ増える`;
    } else if (kind === 'rec') {
      const m = rng.pick([2, 3]);
      const c = rng.pick([-1, 1, 2, -2, 3]);
      seq = [rng.int(1, 5)];
      for (let i = 1; i < 6; i++) seq.push(seq[i - 1] * m + c);
      rule = `前の数を ${m} 倍して ${c > 0 ? `${c} を足す` : `${-c} を引く`}`;
    } else {
      const a = rng.int(2, 9);
      seq = [a];
      for (let i = 1; i < 7; i++) seq.push(i % 2 === 1 ? seq[i - 1] * 2 : seq[i - 1] - rng.int(1, 1) * 3);
      rule = '「2 倍する」と「3 を引く」を交互にくり返す';
    }
    if (new Set(seq).size !== seq.length || seq.some((v) => v <= 0)) return { q: '', c: 0 };
    const hide = rng.chance(0.5) ? seq.length - 1 : rng.int(3, seq.length - 2);
    return { q: `次の数列の □ に入る数はどれか。\n${seq.map((v, i) => (i === hide ? '□' : String(v))).join(', ')}`, c: seq[hide], spread: [1, 2, 3, 4, 6, 8, 10], exp: `規則: ${rule}。\nよって □ = ${seq[hide]}\n差をとっても規則が見えないときは、差の差、比、「前の数との関係」の順に調べます。` };
  },
};

export function genShugoHard(rng, { count, id, domain }) {
  const out = [];
  const seen = new Set();
  const names = Object.keys(hardShugo);
  while (out.length < count) {
    const t = hardShugo[rng.pick(names)](rng);
    if (!t.q || seen.has(t.q)) continue;
    let ch;
    if (t.frac) ch = fracChoices(rng, t.frac, t.wrongs);
    else {
      if (!(t.c > 0)) continue;
      const spread = t.spread ?? (t.c < 30 ? [1, 2, 3, 4, 5] : [2, 4, 6, 8, 10, 12].map((x) => Math.max(1, Math.round((x * t.c) / 60))));
      ch = numChoices(rng, t.c, spread, 5, (t.extra ?? []).filter((v) => Number.isInteger(v) && v !== t.c));
    }
    if (!ch || new Set(ch.choices).size !== 5) continue;
    seen.add(t.q);
    out.push({ id: id(), domain, type: 'single', ...H, question: t.q, choices: ch.choices, answer: [ch.answer], explanation: t.exp });
  }
  return out;
}

/* ---------- 暗号（難） ---------- */

const hardAngou = {
  alternate(rng) {
    const [w1, w2] = rng.sample(EN_WORDS.filter((w) => w.length >= 4), 2);
    const k = rng.int(1, 3);
    const enc = (w) => [...w].map((c, i) => shiftChar(c, i % 2 === 0 ? k : -k)).join('');
    const ans = enc(w2);
    const wrongs = [[...w2].map((c) => shiftChar(c, k)).join(''), [...w2].map((c, i) => shiftChar(c, i % 2 === 0 ? -k : k)).join(''), [...w2].map((c, i) => shiftChar(c, i % 2 === 0 ? k + 1 : -k)).join(''), [...w2].map((c, i) => shiftChar(c, i + 1)).join('')];
    return { q: `ある暗号では「${w1}」を「${enc(w1)}」と表す。この暗号で「${w2}」を表したものはどれか。`, ans, wrongs, exp: `奇数番目の文字はアルファベット順で ${k} つ後ろ、偶数番目の文字は ${k} つ前にずらしています。\n例: ${w1[0]}→${enc(w1)[0]}（+${k}）、${w1[1]}→${enc(w1)[1]}（−${k}）\n「${w2}」→「${ans}」` };
  },
  sum(rng) {
    const [w1, w2, w3] = rng.sample(EN_WORDS.filter((w) => w.length <= 5), 3);
    const val = (w) => [...w].reduce((a, c) => a + c.charCodeAt(0) - 64, 0);
    const ans = String(val(w3));
    const wrongs = [val(w3) + 1, val(w3) - 1, val(w3) + w3.length, [...w3].reduce((a, c) => a + 27 - (c.charCodeAt(0) - 64), 0)].map(String);
    return { q: `ある暗号では「${w1}」を「${val(w1)}」、「${w2}」を「${val(w2)}」と表す。この暗号で「${w3}」を表したものはどれか。`, ans, wrongs, exp: `A = 1、B = 2 …… Z = 26 として、各文字の番号を足し合わせています。\n例: ${w1} → ${[...w1].map((c) => c.charCodeAt(0) - 64).join(' + ')} = ${val(w1)}\n「${w3}」→ ${[...w3].map((c) => c.charCodeAt(0) - 64).join(' + ')} = ${ans}` };
  },
  nextRow(rng) {
    const words = JA_WORDS.filter((w) => [...w].every((k) => { const p = KANA_POS.get(k); return p[0] <= 6; }));
    const [w1, w2] = rng.sample(words, 2);
    const ROWS = ['あいうえお', 'かきくけこ', 'さしすせそ', 'たちつてと', 'なにぬねの', 'はひふへほ', 'まみむめも'];
    const enc = (w) => [...w].map((k) => { const [r, c] = KANA_POS.get(k); return `${r + 1}${c}`; }).join('・');
    const ans = enc(w2);
    const plain = (w) => [...w].map((k) => KANA_POS.get(k).join('')).join('・');
    const swapped = (w) => [...w].map((k) => { const [r, c] = KANA_POS.get(k); return `${c}${r + 1}`; }).join('・');
    const minus = (w) => [...w].map((k) => { const [r, c] = KANA_POS.get(k); return `${r}${c + 1}`; }).join('・');
    void ROWS;
    return { q: `ある暗号では「${w1}」を「${enc(w1)}」と表す。この暗号で「${w2}」を表したものはどれか。`, ans, wrongs: [plain(w2), swapped(w2), minus(w2), enc(w1)].filter((x) => x !== ans), exp: `五十音表の「行の番号 + 1」と「段の番号」を並べています（あ行 = 1、か行 = 2 … の 1 つ先の数）。\n例:「${w1[0]}」は ${KANA_POS.get(w1[0])[0]} 行目・${KANA_POS.get(w1[0])[1]} 段目 →「${enc(w1[0])}」\n「${w2}」→「${ans}」\nそのまま行と段を並べた形（${plain(w2)}）と比べて、1 けた目だけが 1 大きいことに気づけるかがポイントです。` };
  },
  revPos(rng) {
    const [w1, w2] = rng.sample(EN_WORDS.filter((w) => w.length >= 4), 2);
    const enc = (w) => [...w].reverse().map((c, i) => shiftChar(c, i + 1)).join('');
    const ans = enc(w2);
    const wrongs = [[...w2].map((c, i) => shiftChar(c, i + 1)).join(''), [...w2].reverse().map((c) => shiftChar(c, 1)).join(''), [...w2].reverse().map((c, i) => shiftChar(c, i)).join(''), [...w2].reverse().map((c, i) => shiftChar(c, -(i + 1))).join('')];
    return { q: `ある暗号では「${w1}」を「${enc(w1)}」と表す。この暗号で「${w2}」を表したものはどれか。`, ans, wrongs, exp: `文字の順番を逆にしてから、1 文字目を 1 つ後ろ、2 文字目を 2 つ後ろ……とずらしています。\n「${w1}」→ 逆順「${[...w1].reverse().join('')}」→「${enc(w1)}」\n「${w2}」→ 逆順「${[...w2].reverse().join('')}」→「${ans}」\n2 つの規則が組み合わさった暗号は、まず文字数・文字の種類が元の言葉と対応しているかを確かめると見抜きやすくなります。` };
  },
};

export function genAngouHard(rng, { count, id, domain }) {
  const out = [];
  const seen = new Set();
  const names = Object.keys(hardAngou);
  while (out.length < count) {
    const t = hardAngou[rng.pick(names)](rng);
    if (seen.has(t.q)) continue;
    const wrongs = [...new Set(t.wrongs)].filter((w) => w !== t.ans);
    if (wrongs.length < 4) continue;
    seen.add(t.q);
    const list = rng.shuffle([t.ans, ...rng.sample(wrongs, 4)]);
    out.push({ id: id(), domain, type: 'single', ...H, question: t.q, choices: list, answer: [list.indexOf(t.ans)], explanation: t.exp });
  }
  return out;
}

export { comma };
