// 計算の基礎（割合・増減率・概算）
import { comma, roundTo, spreadChoices } from './lib.mjs';

const T = {
  percentOf(rng) {
    const a = rng.int(12, 96) * rng.pick([10, 25, 50]);
    const p = rng.pick([4, 6, 8, 12, 15, 18, 24, 35, 45, 65, 85]);
    const v = (a * p) / 100;
    return { q: `${comma(a)} の ${p}% はいくつか。`, c: v, digits: 1, exp: `${comma(a)} × ${p / 100} = ${comma(v, 1)}\n「% → 小数」は 100 で割ります（${p}% = ${p / 100}）。`, extra: [a * p / 10] };
  },
  rate(rng) {
    const a = rng.int(8, 60) * 10;
    const r = rng.pick([-25, -20, -15, -12, -8, 5, 8, 12, 15, 20, 25, 30, 40]);
    const b = (a * (100 + r)) / 100;
    if (!Number.isInteger(b)) return null;
    const up = r > 0;
    return {
      q: `ある商品の価格が ${comma(a)} 円から ${comma(b)} 円になった。何 % ${up ? '値上がり' : '値下がり'}したか。`,
      c: Math.abs(r),
      digits: 1,
      unit: '%',
      exp: `変化した額 ÷ 元の額 で求めます。\n${comma(Math.abs(b - a))} ÷ ${comma(a)} = ${Math.abs(r) / 100} → ${Math.abs(r)}%\n変化した後の額（${comma(b)}）で割らないように注意しましょう。`,
      extra: [roundTo((Math.abs(b - a) / b) * 100, 1)],
    };
  },
  reverse(rng) {
    const x = rng.int(6, 90) * 10;
    const r = rng.pick([10, 20, 25, 30, 40, 50, -10, -20, -25]);
    const y = (x * (100 + r)) / 100;
    if (!Number.isInteger(y)) return null;
    return {
      q: `ある数を ${Math.abs(r)}% ${r > 0 ? '増やす' : '減らす'}と ${comma(y)} になった。元の数はいくつか。`,
      c: x,
      exp: `元の数 × ${(100 + r) / 100} = ${comma(y)}\n元の数 = ${comma(y)} ÷ ${(100 + r) / 100} = ${comma(x)}\n${comma(y)} × ${(100 - r) / 100} と計算するのはよくある間違いです。`,
      extra: [(y * (100 - r)) / 100],
    };
  },
  nested(rng) {
    const a = rng.pick([20, 25, 30, 40, 45, 60, 75, 80]);
    const b = rng.pick([10, 15, 20, 25, 30, 40, 50]);
    const v = (a * b) / 100;
    const ctx = rng.pick([
      ['社員', '女性', '管理職'],
      ['回答者', '学生', '「満足」と答えた人'],
      ['来場者', '県外から来た人', '宿泊した人'],
    ]);
    return {
      q: `${ctx[0]}の ${a}% が${ctx[1]}で、${ctx[1]}のうち ${b}% が${ctx[2]}である。${ctx[2]}の${ctx[1]}は、${ctx[0]}全体の何 % か。`,
      c: v,
      digits: 1,
      unit: '%',
      exp: `割合の割合は掛け算です。\n${a / 100} × ${b / 100} = ${roundTo(v / 100, 4)} → ${comma(v, 1)}%`,
      extra: [a + b, Math.abs(a - b)],
    };
  },
  frac(rng) {
    const pairs = [[1, 8], [3, 8], [5, 8], [7, 8], [1, 16], [3, 16], [1, 40], [3, 40], [7, 20], [9, 25], [13, 20], [11, 25], [17, 50], [3, 125], [7, 4], [5, 2]];
    const [n, d] = rng.pick(pairs);
    const v = (n / d) * 100;
    // 選択肢はほかの分数の百分率（きれいな数どうしで比べる）
    const others = rng.sample(pairs.filter(([a, b]) => a / b !== n / d).map(([a, b]) => (a / b) * 100), 3);
    const all = [...others, v].sort((a, b) => a - b);
    return { q: `${n}/${d} を百分率で表すと何 % か。`, fixed: { choices: all.map((x) => `${comma(x, 2)}%`), answer: all.indexOf(v) }, exp: `${n} ÷ ${d} = ${n / d} → ${comma(v, 2)}%
分母を 100 にそろえる（${d} × ${roundTo(100 / d, 3)} = 100）と考えても求められます。` };
  },
  approx(rng) {
    const a = rng.int(1200, 9800);
    const b = rng.pick([0.198, 0.252, 0.331, 0.489, 0.751, 1.21, 1.48, 2.02, 0.0975]);
    const v = a * b;
    return {
      q: `${comma(a)} × ${b} に最も近いものはどれか。`,
      c: Math.round(v),
      step: 0.3,
      exp: `概算: ${comma(Math.round(a / 100) * 100)} × ${roundTo(b, 2)} ≒ ${comma(Math.round((Math.round(a / 100) * 100 * roundTo(b, 2)) / 10) * 10)}\n正確には ${comma(roundTo(v, 2), 2)}。選択肢の間が広いときは、上 2 桁で計算すれば十分です。`,
    };
  },
  twoYears(rng) {
    const a = rng.pick([10, 20, 25, 30, 40, 50]);
    const b = rng.pick([10, 20, 25, 30, 40]);
    const v = (1 + a / 100) * (1 - b / 100) * 100 - 100;
    if (Math.abs(v) < 0.5) return null;
    return {
      q: `ある店の売上高は、1 年目に ${a}% 増え、2 年目に ${b}% 減った。最初と比べて何 % ${v > 0 ? '増えた' : '減った'}か。`,
      c: Math.abs(roundTo(v, 1)),
      digits: 1,
      unit: '%',
      exp: `増減率は足し算ではなく掛け算で重ねます。\n${1 + a / 100} × ${1 - b / 100} = ${roundTo(1 + v / 100, 4)}\nよって ${comma(Math.abs(roundTo(v, 1)), 1)}% ${v > 0 ? '増加' : '減少'}。${a - b === 0 ? '同じ率で増えて減っても元には戻りません。' : ''}`,
      extra: [Math.abs(a - b) || 1],
    };
  },
  amount(rng) {
    const total = rng.int(12, 96) * 100;
    const p = rng.pick([12.5, 15, 22, 35, 37.5, 42, 64]);
    const v = (total * p) / 100;
    return { q: `全体 ${comma(total)} 人のうち ${p}% が「はい」と答えた。「はい」と答えた人は何人か。`, c: v, exp: `${comma(total)} × ${p / 100} = ${comma(v)}（人）`, unit: '人' };
  },
  discount(rng) {
    const price = rng.int(8, 60) * 100;
    const off = rng.pick([1, 2, 3, 4]);
    const sale = (price * (10 - off)) / 10;
    return {
      q: `定価の ${off} 割引きで売ると ${comma(sale)} 円だった。定価はいくらか。`,
      c: price,
      unit: '円',
      exp: `${off} 割引き = 定価の ${(10 - off) / 10} 倍。\n定価 = ${comma(sale)} ÷ ${(10 - off) / 10} = ${comma(price)}（円）`,
      extra: [(sale * (10 + off)) / 10],
    };
  },
};

export function genKeisan(rng, { count, id, domain }) {
  const names = Object.keys(T);
  const out = [];
  const seen = new Set();
  while (out.length < count) {
    const t = T[rng.pick(names)](rng);
    if (!t || seen.has(t.q)) continue;
    seen.add(t.q);
    if (t.fixed) {
      out.push({ id: id(), domain, type: 'single', question: t.q, choices: t.fixed.choices, answer: [t.fixed.answer], explanation: t.exp });
      continue;
    }
    const digits = t.digits ?? 0;
    const unit = t.unit ?? '';
    const { choices, answer } = spreadChoices(rng, t.c, {
      n: 4,
      digits,
      step: t.step ?? 0.2,
      extra: t.extra ?? [],
      format: (v) => `${comma(v, digits)}${unit === '%' ? '%' : unit ? ` ${unit}` : ''}`,
    });
    out.push({ id: id(), domain, type: 'single', question: t.q, choices, answer: [answer], explanation: t.exp });
  }
  return out;
}

/* ---------- 難問：2 段階以上の割合の計算 ---------- */
const TH = {
  profit(rng) {
    const cost = rng.int(8, 60) * 100;
    const up = rng.pick([20, 25, 30, 40, 50]);
    const off = rng.pick([10, 15, 20, 25]);
    const list = (cost * (100 + up)) / 100;
    const sale = (list * (100 - off)) / 100;
    const gain = sale - cost;
    if (!Number.isInteger(sale) || gain === 0) return null;
    return {
      q: `原価 ${comma(cost)} 円の商品に ${up}% の利益を見込んで定価をつけたが、売れなかったので定価の ${off}% 引きで売った。利益（損失のときはマイナス）はいくらか。`,
      c: gain,
      unit: '円',
      signed: true,
      exp: `定価 = ${comma(cost)} × ${(100 + up) / 100} = ${comma(list)} 円\n売価 = ${comma(list)} × ${(100 - off) / 100} = ${comma(sale)} 円\n利益 = ${comma(sale)} − ${comma(cost)} = ${comma(gain)} 円\n「${up}% − ${off}%」のように率を引き算するのは誤りです。`,
      extra: [(cost * (up - off)) / 100],
    };
  },
  salt(rng) {
    const a = rng.int(2, 8) * 50;
    const b = rng.int(2, 8) * 50;
    const p = rng.pick([4, 5, 6, 8, 10, 12]);
    const q = rng.pick([2, 3, 15, 16, 20]);
    const salt = (a * p) / 100 + (b * q) / 100;
    const c = (salt / (a + b)) * 100;
    return {
      q: `${p}% の食塩水 ${a} g と ${q}% の食塩水 ${b} g を混ぜると、何 % の食塩水になるか。`,
      c: Math.round(c * 10) / 10,
      digits: 1,
      unit: '%',
      exp: `食塩の量: ${a} × ${p / 100} + ${b} × ${q / 100} = ${Math.round(salt * 100) / 100} g\n濃度 = ${Math.round(salt * 100) / 100} ÷ ${a + b} × 100 ≒ ${Math.round(c * 10) / 10}%\n濃度どうしの平均（${(p + q) / 2}%）をとるのは、食塩水の量が同じときだけです。`,
      extra: [(p + q) / 2],
    };
  },
  compound(rng) {
    const r = [rng.pick([10, 20, 25, 30]), -rng.pick([10, 20, 25]), rng.pick([10, 15, 20])];
    const f = r.reduce((acc, x) => acc * (1 + x / 100), 1);
    const v = (f - 1) * 100;
    if (Math.abs(v) < 0.5) return null;
    return {
      q: `ある商品の価格が、1 年目に ${r[0]}% 上がり、2 年目に ${-r[1]}% 下がり、3 年目に ${r[2]}% 上がった。最初と比べて約何 % ${v > 0 ? '上がった' : '下がった'}か。`,
      c: Math.round(Math.abs(v) * 10) / 10,
      digits: 1,
      unit: '%',
      exp: `(1 + ${r[0] / 100}) × (1 − ${-r[1] / 100}) × (1 + ${r[2] / 100}) = ${Math.round(f * 10000) / 10000}\nよって約 ${Math.round(Math.abs(v) * 10) / 10}% ${v > 0 ? '上昇' : '下落'}。足し算（${r[0] + r[1] + r[2]}%）では求められません。`,
      extra: [Math.abs(r[0] + r[1] + r[2])],
    };
  },
  nestedReverse(rng) {
    const a = rng.pick([20, 25, 30, 40, 60]);
    const b = rng.pick([15, 20, 25, 35, 40]);
    const total = rng.int(4, 30) * 100;
    const x = (total * a * b) / 10000;
    if (!Number.isInteger(x)) return null;
    return {
      q: `ある会社の社員のうち ${a}% が技術職で、技術職のうち ${b}% が女性である。技術職の女性が ${x} 人のとき、社員は全部で何人か。`,
      c: total,
      unit: '人',
      exp: `技術職の女性は社員全体の ${a / 100} × ${b / 100} = ${(a * b) / 10000}（${(a * b) / 100}%）。\n社員 = ${x} ÷ ${(a * b) / 10000} = ${comma(total)} 人`,
      extra: [(x * 100) / a, (x * 100) / b],
    };
  },
  average(rng) {
    const n = rng.int(4, 9);
    const m1 = rng.int(55, 80);
    const m2 = m1 + rng.pick([1, 2, 3, -1, -2]);
    const x = m2 * (n + 1) - m1 * n;
    if (x <= 0 || x > 100) return null;
    return {
      q: `${n} 人のテストの平均点は ${m1} 点だった。そこに 1 人が加わったところ、${n + 1} 人の平均点は ${m2} 点になった。加わった人の点数は何点か。`,
      c: x,
      unit: '点',
      exp: `合計点で考えます。\n${n} 人の合計 = ${m1} × ${n} = ${m1 * n} 点、${n + 1} 人の合計 = ${m2} × ${n + 1} = ${m2 * (n + 1)} 点\n加わった人 = ${m2 * (n + 1)} − ${m1 * n} = ${x} 点`,
      extra: [m2 + (m2 - m1), m2],
    };
  },
  work(rng) {
    const pairs = [[10, 15], [12, 18], [6, 12], [20, 30], [12, 24], [10, 40], [9, 18], [15, 30]];
    const [a, b] = rng.pick(pairs);
    const days = (a * b) / (a + b);
    return {
      q: `ある仕事を、A は 1 人で ${a} 日、B は 1 人で ${b} 日で終える。2 人が一緒に働くと何日で終えるか。`,
      c: Math.round(days * 10) / 10,
      digits: 1,
      unit: '日',
      exp: `仕事全体を 1 とすると、1 日あたり A は 1/${a}、B は 1/${b}。\n2 人で 1/${a} + 1/${b} = ${a + b}/${a * b}\n日数 = 1 ÷ ${a + b}/${a * b} = ${a * b}/${a + b} = ${Math.round(days * 10) / 10} 日`,
      extra: [(a + b) / 2],
    };
  },
  speed(rng) {
    const pairs = [[40, 60], [30, 60], [60, 90], [40, 80], [45, 90], [50, 75]];
    const [a, b] = rng.pick(pairs);
    const v = (2 * a * b) / (a + b);
    return {
      q: `ある道のりを、行きは時速 ${a} km、帰りは時速 ${b} km で往復した。往復の平均の速さは時速何 km か。`,
      c: Math.round(v * 10) / 10,
      digits: 1,
      unit: 'km',
      exp: `道のりを ${a * b} km（${a} と ${b} の公倍数）とすると、行き ${b} 時間・帰り ${a} 時間。\n平均の速さ = 往復 ${2 * a * b} km ÷ ${a + b} 時間 = ${Math.round(v * 10) / 10} km\n（${a} + ${b}）÷ 2 = ${(a + b) / 2} とするのは誤りです。`,
      extra: [(a + b) / 2],
    };
  },
};

export function genKeisanHard(rng, { count, id, domain }) {
  const names = Object.keys(TH);
  const out = [];
  const seen = new Set();
  while (out.length < count) {
    const t = TH[rng.pick(names)](rng);
    if (!t || seen.has(t.q)) continue;
    seen.add(t.q);
    const digits = t.digits ?? 0;
    const unit = t.unit ?? '';
    const fmt = (v) => `${comma(v, digits)}${unit === '%' ? '%' : ` ${unit}`}`;
    let choices;
    let answer;
    if (t.signed) {
      // 利益・損失は正負をまたぐ選択肢にする
      const base = Math.abs(t.c) || 100;
      const cands = [t.c, -t.c, t.c + base * 0.5, t.c - base * 0.5, ...(t.extra ?? [])].map((v) => Math.round(v)).filter((v, i, a) => a.indexOf(v) === i);
      const pick = [t.c, ...rng.sample(cands.filter((v) => v !== t.c), 3)].sort((a, b) => a - b);
      if (pick.length < 4) continue;
      choices = pick.map((v) => `${v < 0 ? '−' : ''}${comma(Math.abs(v))} 円`);
      answer = pick.indexOf(t.c);
    } else ({ choices, answer } = spreadChoices(rng, t.c, { n: 4, digits, step: 0.1, extra: t.extra ?? [], format: fmt }));
    out.push({ id: id(), domain, type: 'single', hard: true, question: t.q, choices, answer: [answer], explanation: t.exp });
  }
  return out;
}
