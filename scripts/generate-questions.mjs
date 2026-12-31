// 計算問題・図表問題・TG-WEB の図形などを自動で作る（npm run generate）
// 乱数の種を固定しているので、何度実行しても同じ問題になる（問題 ID も変わらない）。
// 手書きの問題は src/data/text/<科目>/<名前>.txt に書き、このスクリプトで JSON にする（書き方は scripts/gen/textq.mjs）。
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { idMaker, makeRng } from './gen/lib.mjs';
import { genShisoku } from './gen/shisoku.mjs';
import { genZuhyo } from './gen/zuhyo.mjs';
import { genKuuran } from './gen/kuuran.mjs';
import { genKeisan, genKeisanHard } from './gen/keisan.mjs';
import { genAngou, genDice, genHitofude, genShugo, genSuiron, genTenkai } from './gen/tgweb.mjs';
import { parseMultiFiles, parseTextQuestions } from './gen/textq.mjs';
import { genDouigo, genDouigoMeaning, genKotowaza, genKotowazaHard, genTaigigo, genTaigigoPair } from './gen/goi.mjs';
import { genUsotsuki, genUsotsukiRandom } from './gen/usotsuki.mjs';
import { genSetsuzoku } from './gen/setsuzoku.mjs';
import { genNarabekae } from './gen/narabekae.mjs';
import { genAngouHard, genDiceHard, genDiceNet, genHitofudeHard, genShugoHard } from './gen/tgweb-hard.mjs';

const root = new URL('..', import.meta.url).pathname;
const qDir = join(root, 'src/data/questions');

/** 日本語と英数字の間に半角スペースを入れる（サイト全体の表記に合わせる） */
const space = (s) =>
  s.replace(/([぀-ヿ一-鿿])([A-Za-z0-9])/g, '$1 $2').replace(/([A-Za-z0-9%])([぀-ゟ一-鿿])/g, '$1 $2');
const tidy = (q) => ({ ...q, question: space(q.question), explanation: space(q.explanation) });

function write(cert, name, data) {
  mkdirSync(join(qDir, cert), { recursive: true });
  const body = Array.isArray(data) ? data.map(tidy) : { passages: data.passages, questions: data.questions.map(tidy) };
  writeFileSync(join(qDir, cert, `${name}.json`), `${JSON.stringify(body, null, 1)}\n`);
  const n = Array.isArray(data) ? data.length : data.questions.length;
  console.log(`${cert}/${name}.json: ${n} 問`);
}

// はじめに: 計算の基礎
write('guide', 'keisan-generated', genKeisan(makeRng(101), { count: 140, id: idMaker('gd-keisan'), domain: 'keisan' }));

write('guide', 'keisan-hard', genKeisanHard(makeRng(111), { count: 110, id: idMaker('gd-keisanh'), domain: 'keisan' }));

// 玉手箱 計数
write('tamatebako-keisu', 'shisoku-generated', genShisoku(makeRng(201), { count: 300, id: idMaker('tbk-shisoku'), domain: 'shisoku' }));
write(
  'tamatebako-keisu',
  'zuhyo-generated',
  genZuhyo(makeRng(202), {
    count: 180,
    id: idMaker('tbk-zuhyo'),
    passageId: idMaker('tbk-zuhyo-fig'),
    domain: 'zuhyo',
    weights: { trend: 4, share: 3, bar: 2, pie: 2, product: 2, density: 1 },
  }),
);
write('tamatebako-keisu', 'kuuran-generated', genKuuran(makeRng(203), { count: 120, id: idMaker('tbk-kuuran'), domain: 'kuuran', weights: { product: 3, linear: 2, ratio: 2, growth: 2, work: 2, scale: 1 } }));

// TG-WEB 新型 計数（4 択・やさしめ）
write('tgweb-new-keisu', 'shisoku-generated', genShisoku(makeRng(301), { count: 150, id: idMaker('tnk-shisoku'), domain: 'shisoku', easy: true, nChoices: 4 }));
write(
  'tgweb-new-keisu',
  'zuhyo-generated',
  genZuhyo(makeRng(302), {
    count: 120,
    id: idMaker('tnk-zuhyo'),
    passageId: idMaker('tnk-zuhyo-fig'),
    domain: 'zuhyo',
    weights: { trend: 2, bar: 2, pie: 2, product: 2 },
    nChoices: 4,
  }),
);

// TG-WEB 従来型 計数
write('tgweb-keisu', 'angou-generated', genAngou(makeRng(401), { count: 40, id: idMaker('tgk-angou'), domain: 'angou' }));
write('tgweb-keisu', 'shugo-generated', genShugo(makeRng(402), { count: 60, id: idMaker('tgk-shugo'), domain: 'shugo' }));
write('tgweb-keisu', 'suiron-generated', genSuiron(makeRng(403), { count: 50, id: idMaker('tgk-suiron'), domain: 'suiron' }));
write('tgweb-keisu', 'suiron-usotsuki', genUsotsuki(makeRng(407), { id: idMaker('tgk-uso'), domain: 'suiron' }));
write('tgweb-keisu', 'zukei-generated', [
  ...genTenkai(makeRng(404), { count: 30, id: idMaker('tgk-tenkai'), domain: 'zukei' }),
  ...genHitofude(makeRng(405), { count: 24, id: idMaker('tgk-hitofude'), domain: 'zukei' }),
  ...genDice(makeRng(406), { count: 16, id: idMaker('tgk-dice'), domain: 'zukei' }),
]);

// ---- 難問（hard: true。選択肢が近い・計算や推論の手順が多い） ----
write('tamatebako-keisu', 'shisoku-hard', genShisoku(makeRng(211), { count: 250, id: idMaker('tbk-shisokuh'), domain: 'shisoku', hard: true }));
write(
  'tamatebako-keisu',
  'zuhyo-hard',
  genZuhyo(makeRng(212), { count: 220, id: idMaker('tbk-zuhyoh'), passageId: idMaker('tbk-zuhyoh-fig'), domain: 'zuhyo', hard: true, weights: { index: 2, trendHard: 3, perCapita: 2 } }),
);
write('tamatebako-keisu', 'kuuran-hard', genKuuran(makeRng(213), { count: 140, id: idMaker('tbk-kuuranh'), domain: 'kuuran', hard: true, weights: { twoVar: 3, threeFactor: 2 } }));
write('tgweb-new-keisu', 'shisoku-hard', genShisoku(makeRng(311), { count: 150, id: idMaker('tnk-shisokuh'), domain: 'shisoku', hard: true, easy: true, nChoices: 4 }));
write(
  'tgweb-new-keisu',
  'zuhyo-hard',
  genZuhyo(makeRng(312), { count: 120, id: idMaker('tnk-zuhyoh'), passageId: idMaker('tnk-zuhyoh-fig'), domain: 'zuhyo', hard: true, nChoices: 4, weights: { index: 1, trendHard: 2, perCapita: 1 } }),
);
write('tgweb-keisu', 'suiron-hard', genSuiron(makeRng(413), { count: 60, id: idMaker('tgk-suironh'), domain: 'suiron', people: 6, hard: true }));
write('tgweb-keisu', 'usotsuki-hard', genUsotsukiRandom(makeRng(417), { count: 40, id: idMaker('tgk-usoh'), domain: 'suiron' }));
write('tgweb-keisu', 'zukei-hard', [
  ...genDiceNet(makeRng(414), { count: 40, id: idMaker('tgk-dicenet'), domain: 'zukei' }),
  ...genHitofudeHard(makeRng(415), { count: 30, id: idMaker('tgk-hitofudeh'), domain: 'zukei' }),
  ...genDiceHard(makeRng(416), { count: 35, id: idMaker('tgk-diceh'), domain: 'zukei' }),
]);
write('tgweb-keisu', 'shugo-hard', genShugoHard(makeRng(412), { count: 105, id: idMaker('tgk-shugoh'), domain: 'shugo' }));
write('tgweb-keisu', 'angou-hard', genAngouHard(makeRng(411), { count: 105, id: idMaker('tgk-angouh'), domain: 'angou' }));

write('tgweb-gengo', 'narabekae-hard', genNarabekae(makeRng(422), { dir: join(root, 'src/data/narabekae'), id: idMaker('tgg-narh'), domain: 'narabekae' }));
write('tgweb-gengo', 'kuuran-setsuzoku', genSetsuzoku(makeRng(421), { root, id: idMaker('tgg-kuuset'), domain: 'kuuran' }));

// TG-WEB 新型 言語（語彙の一覧から作る）
write('tgweb-new-gengo', 'douigo-generated', genDouigo(makeRng(501), { id: idMaker('tng-douigo'), domain: 'douigo' }));
write('tgweb-new-gengo', 'taigigo-generated', genTaigigo(makeRng(502), { id: idMaker('tng-taigigo'), domain: 'taigigo' }));
write('tgweb-new-gengo', 'kotowaza-generated', genKotowaza(makeRng(503), { id: idMaker('tng-kotowaza'), domain: 'kotowaza' }));
write('tgweb-new-gengo', 'douigo-hard', genDouigo(makeRng(511), { id: idMaker('tng-douigoh'), domain: 'douigo', hard: true }));
write('tgweb-new-gengo', 'taigigo-hard', genTaigigo(makeRng(512), { id: idMaker('tng-taigigoh'), domain: 'taigigo', hard: true }));
write('tgweb-new-gengo', 'douigo-meaning', genDouigoMeaning(makeRng(514), { id: idMaker('tng-douigom'), domain: 'douigo' }));
write('tgweb-new-gengo', 'taigigo-pair', genTaigigoPair(makeRng(515), { id: idMaker('tng-taigigop'), domain: 'taigigo' }));
write('tgweb-new-gengo', 'kotowaza-hard', genKotowazaHard(makeRng(513), { id: idMaker('tng-kotowazah'), domain: 'kotowaza' }));

// 手書きの問題（src/data/text/<科目>/<名前>.txt → src/data/questions/<科目>/<名前>.json）
const textDir = join(root, 'src/data/text');
for (const cert of existsSync(textDir) ? readdirSync(textDir) : []) {
  for (const file of readdirSync(join(textDir, cert)).filter((f) => f.endsWith('.txt'))) {
    const data = parseTextQuestions(join(textDir, cert, file));
    write(cert, file.replace(/\.txt$/, ''), data.passages.length ? data : data.questions);
  }
}

// 1 つの本文に複数の形式の問題を書いたファイル（src/data/text-multi/*.txt）
const multiDir = join(root, 'src/data/text-multi');
if (existsSync(multiDir)) {
  const files = readdirSync(multiDir).filter((f) => f.endsWith('.txt')).sort().map((f) => join(multiDir, f));
  for (const t of Object.values(parseMultiFiles(files))) if (t.data.questions.length) write(t.cert, t.name, t.data);
}
