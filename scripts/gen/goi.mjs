// TG-WEB 新型 言語の語彙問題（同義語・対義語・ことわざ・慣用句）
import { DOUIGO, DOUIGO_HARD, KOTOWAZA, KOTOWAZA_HARD, TAIGIGO, TAIGIGO_HARD } from './goi-data.mjs';

/** 選択肢に使ってよい組（同じ組・同じ tag の組は除く） */
const others = (list, item) => list.filter((x) => x !== item && (!item.tag || x.tag !== item.tag));

export function genDouigo(rng, { id, domain, hard = false }) {
  const out = [];
  const list = hard ? DOUIGO_HARD : DOUIGO;
  const all = hard ? [...DOUIGO, ...DOUIGO_HARD] : DOUIGO;
  for (const set of list) {
    for (const w of set.w) {
      const answer = rng.pick(set.w.filter((x) => x !== w));
      const pool = others(all, set).flatMap((x) => x.w).filter((x) => !set.w.includes(x));
      const wrong = rng.sample(pool, 4);
      const choices = rng.shuffle([answer, ...wrong]);
      out.push({
        id: id(),
        domain,
        type: 'single',
        ...(hard ? { hard: true } : {}),
        question: `「${w}」と最も意味が近い語はどれか。`,
        choices,
        answer: [choices.indexOf(answer)],
        explanation: `「${set.w.join('」「')}」は、どれも「${set.m}」という意味です。`,
      });
    }
  }
  return out;
}

/** 意味から語を選ぶ（難問） */
export function genDouigoMeaning(rng, { id, domain }) {
  const all = [...DOUIGO, ...DOUIGO_HARD];
  const out = [];
  for (const set of DOUIGO_HARD) {
    const answer = rng.pick(set.w);
    const pool = others(all, set).flatMap((x) => x.w);
    const choices = rng.shuffle([answer, ...rng.sample(pool, 4)]);
    out.push({ id: id(), domain, type: 'single', hard: true, question: `「${set.m}」という意味の語はどれか。`, choices, answer: [choices.indexOf(answer)], explanation: `「${set.w.join('」「')}」が「${set.m}」という意味です。` });
  }
  return out;
}

/** 対義語の組み合わせを選ぶ（難問） */
export function genTaigigoPair(rng, { id, domain }) {
  const out = [];
  const words = TAIGIGO_HARD.flatMap((p) => p.w);
  const isPair = (a, b) => [...TAIGIGO, ...TAIGIGO_HARD].some((p) => p.w.includes(a) && p.w.includes(b));
  for (const pair of TAIGIGO_HARD) {
    const correct = `${pair.w[0]} ― ${pair.w[1]}`;
    const wrong = new Set();
    while (wrong.size < 3) {
      const [a, b] = rng.sample(words, 2);
      if (a === b || isPair(a, b)) continue;
      wrong.add(`${a} ― ${b}`);
    }
    const choices = rng.shuffle([correct, ...wrong]);
    const [m0, m1] = pair.m.split('／');
    out.push({ id: id(), domain, type: 'single', hard: true, question: '対義語の組み合わせとして正しいものはどれか。', choices, answer: [choices.indexOf(correct)], explanation: `「${pair.w[0]}」（${m0}）と「${pair.w[1]}」（${m1}）が対義語です。ほかの組み合わせは、反対の意味になっていません。` });
  }
  return out;
}

export function genTaigigo(rng, { id, domain, hard = false }) {
  const out = [];
  const list = hard ? TAIGIGO_HARD : TAIGIGO;
  const all = hard ? [...TAIGIGO, ...TAIGIGO_HARD] : TAIGIGO;
  for (const pair of list) {
    const [m0, m1] = pair.m.split('／');
    for (const [a, b, ma, mb] of [
      [pair.w[0], pair.w[1], m0, m1],
      [pair.w[1], pair.w[0], m1, m0],
    ]) {
      const pool = others(all, pair).flatMap((x) => x.w).filter((x) => !pair.w.includes(x));
      const wrong = rng.sample(pool, 4);
      const choices = rng.shuffle([b, ...wrong]);
      out.push({
        id: id(),
        domain,
        type: 'single',
        ...(hard ? { hard: true } : {}),
        question: `「${a}」の対義語として最も適切なものはどれか。`,
        choices,
        answer: [choices.indexOf(b)],
        explanation: `「${a}」（${ma}）の対義語は「${b}」（${mb}）です。`,
      });
    }
  }
  return out;
}

export function genKotowaza(rng, { id, domain }) {
  const out = [];
  const firstKanyo = KOTOWAZA.findIndex((k) => k.p === '手を焼く');
  const isKanyo = (k) => KOTOWAZA.indexOf(k) >= firstKanyo;
  for (const k of KOTOWAZA) {
    const pool = others(KOTOWAZA, k).filter((x) => x.m !== k.m && isKanyo(x) === isKanyo(k));
    const wrong = rng.sample([...new Set(pool.map((x) => x.m))], 3);
    const choices = rng.shuffle([k.m, ...wrong]);
    out.push({
      id: id(),
      domain,
      type: 'single',
      ...(k.h ? { hard: true } : {}),
      question: `${k.y ? '四字熟語' : isKanyo(k) ? '慣用句' : 'ことわざ'}「${k.p}」の意味として最も適切なものはどれか。`,
      choices,
      answer: [choices.indexOf(k.m)],
      explanation: `「${k.p}」は「${k.m}」という意味です。${
        k.tag
          ? `\n似た意味のことば: ${KOTOWAZA.filter((x) => x.tag === k.tag && x !== k)
              .map((x) => `「${x.p}」`)
              .join('')}`
          : ''
      }`,
    });
  }
  // 似た意味のことわざを選ぶ問題
  const tags = [...new Set(KOTOWAZA.filter((k) => k.tag).map((k) => k.tag))];
  for (const tag of tags) {
    const group = KOTOWAZA.filter((k) => k.tag === tag && !isKanyo(k));
    if (group.length < 2) continue;
    for (const k of group) {
      const answer = rng.pick(group.filter((x) => x !== k));
      const pool = KOTOWAZA.filter((x) => x.tag !== tag && !isKanyo(x) && x.m !== k.m);
      const wrong = rng.sample(pool, 3).map((x) => x.p);
      const choices = rng.shuffle([answer.p, ...wrong]);
      out.push({
        id: id(),
        domain,
        type: 'single',
        question: `「${k.p}」と似た意味のことわざはどれか。`,
        choices,
        answer: [choices.indexOf(answer.p)],
        explanation: `「${k.p}」は「${k.m}」、「${answer.p}」は「${answer.m}」という意味で、似た意味を表します。`,
      });
    }
  }
  return out;
}

/** よく誤解される意味（難問で、ひっかけの選択肢に必ず入れる） */
const MISUSE = {
  檄を飛ばす: '元気のない人を激励して、がんばらせる',
  役不足: '力量に対して、与えられた役目が重すぎること',
  流れに棹さす: '物事の流れや時流に逆らうこと',
  琴線に触れる: '相手の気にさわり、怒らせる',
  枯れ木も山の賑わい: '年をとった人がいると、場がにぎやかになること',
  他山の石: '他人のよい行いを、自分の手本にすること',
  杞憂: '将来のことを心配し、前もって備えておくこと',
  間髪を入れず: 'ほんのわずかな時間をおいてから',
  お茶を濁す: '話の内容をあいまいにして、相手を怒らせる',
  敵に塩を送る: '争っている相手に、さらに追い打ちをかけること',
};

/** 難しいことわざ・慣用句・四字熟語の意味 */
export function genKotowazaHard(rng, { id, domain }) {
  const out = [];
  const firstKanyo = KOTOWAZA.findIndex((k) => k.p === '手を焼く');
  const kindOf = (k) => k.kind ?? (KOTOWAZA.indexOf(k) >= firstKanyo ? 'kanyo' : 'kotowaza');
  const all = [...KOTOWAZA, ...KOTOWAZA_HARD];
  const label = { kotowaza: 'ことわざ・故事成語', kanyo: '慣用句', yoji: '四字熟語' };
  for (const k of KOTOWAZA_HARD) {
    const pool = [...new Set(all.filter((x) => x !== k && x.m !== k.m && kindOf(x) === kindOf(k)).map((x) => x.m))];
    const trap = MISUSE[k.p];
    const wrong = trap ? [trap, ...rng.sample(pool, 2)] : rng.sample(pool, 3);
    const choices = rng.shuffle([k.m, ...wrong]);
    out.push({
      id: id(),
      domain,
      type: 'single',
      hard: true,
      question: `${label[kindOf(k)]}「${k.p}」の意味として最も適切なものはどれか。`,
      choices,
      answer: [choices.indexOf(k.m)],
      explanation: `「${k.p}」は「${k.m}」という意味です。${trap ? `\n「${trap}」という意味だと誤解されやすいので注意しましょう。` : ''}`,
    });
  }
  // 意味から、ことわざ・慣用句を選ぶ
  for (const k of KOTOWAZA_HARD.filter((x) => x.kind !== 'yoji')) {
    const same = all.filter((x) => x !== k && kindOf(x) === kindOf(k) && x.m !== k.m && (!k.tag || x.tag !== k.tag));
    const wrong = rng.sample(same, 3).map((x) => x.p);
    const choices = rng.shuffle([k.p, ...wrong]);
    out.push({
      id: id(),
      domain,
      type: 'single',
      hard: true,
      question: `「${k.m}」という意味の${label[kindOf(k)]}はどれか。`,
      choices,
      answer: [choices.indexOf(k.p)],
      explanation: `「${k.p}」は「${k.m}」という意味です。`,
    });
  }
  // 意味から四字熟語を選ぶ
  const yoji = KOTOWAZA_HARD.filter((k) => k.kind === 'yoji');
  for (const k of yoji) {
    const wrong = rng.sample(yoji.filter((x) => x !== k), 3).map((x) => x.p);
    const choices = rng.shuffle([k.p, ...wrong]);
    out.push({
      id: id(),
      domain,
      type: 'single',
      hard: true,
      question: `「${k.m}」という意味の四字熟語はどれか。`,
      choices,
      answer: [choices.indexOf(k.p)],
      explanation: `「${k.p}」は「${k.m}」という意味です。\nほかの選択肢: ${wrong.map((w) => `「${w}」＝${yoji.find((x) => x.p === w).m}`).join('、')}`,
    });
  }
  return out;
}
