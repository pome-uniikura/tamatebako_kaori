/**
 * 転職活動の画面部品（会社の一覧・ステータスバー・入力シート）。
 * 画面はシンプルに: 一覧では 1 社 2 行・ボタン 1 つ。そのほかの操作は会社の詳細に入れる。
 */
import type { Application, Stage, StageType } from './storage';
import { todayKey } from './storage';
import {
  addApp,
  advance,
  canUndo,
  currentStep,
  DEFAULT_STAGES,
  deleteApp,
  editApp,
  goBack,
  prevPosition,
  isMyTurn,
  loadCareer,
  newStage,
  nextPosition,
  progressIndex,
  setOutcome,
  setPosition,
  setStatusDetail,
  statusText,
  STEPS,
  stepsOf,
  TYPE_LABEL,
  undo,
  uid,
} from './career';
import { daysUntil } from './progress';

export interface CertOption {
  id: string;
  name: string;
}

export interface CareerEnv {
  base: string;
  certs: CertOption[];
  /** データが変わったら画面を描き直す */
  rerender: () => void;
}

/* ---------- 表示の小物 ---------- */

export const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
const WD = ['日', '月', '火', '水', '木', '金', '土'];

/** 2027-01-15 → 1/15(金)、2027-01-15T14:00 → 1/15(金) 14:00 */
export function fmtWhen(v: string): string {
  const d = new Date(v.length > 10 ? v : `${v}T00:00:00`);
  const date = `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})`;
  return v.length > 10 ? `${date}\u00a0${v.slice(11, 16)}` : date;
}

/** 期限までの日数の印 */
export function dueBadge(v: string): string {
  const days = daysUntil(v.slice(0, 10));
  const cls = days < 0 ? 'due-over' : days <= 3 ? 'due-soon' : 'due-later';
  const text = days < 0 ? `${-days}日超過` : days === 0 ? '今日' : days === 1 ? '明日' : `あと${days}日`;
  return `<span class="due ${cls}">${text}</span>`;
}

/* ---------- 元に戻すの案内 ---------- */

let toastTimer = 0;
export function toast(env: CareerEnv, message: string): void {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.innerHTML = `<span>${esc(message)}</span>${canUndo() ? '<button type="button" class="toast-undo">元に戻す</button>' : ''}`;
  t.querySelector('.toast-undo')?.addEventListener('click', () => {
    undo();
    t.remove();
    env.rerender();
  });
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.remove(), 6000);
}

/* ---------- シート（ダイアログ） ---------- */

/**
 * 入力シート。<dialog> は端末によって動きが違うので使わず、画面に重ねる div で作る。
 * iPhone でキーボードが出ても隠れないよう、見えている範囲（visualViewport）に合わせる。
 */
function sheet(title: string, body: string, submitLabel = '保存'): { dlg: HTMLElement; form: HTMLFormElement; done: Promise<boolean>; close: () => void } {
  document.querySelector('.sheet-overlay')?.remove();
  const dlg = document.createElement('div');
  dlg.className = 'sheet-overlay';
  dlg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${title.replace(/<[^>]*>/g, '')}">
    <form class="sheet-form" novalidate>
      <div class="sheet-head"><h2>${title}</h2><button type="button" class="sheet-close" aria-label="閉じる">×</button></div>
      <div class="sheet-body">${body}</div>
      <p class="sheet-error small" role="alert"></p>
      <div class="sheet-actions"><button type="button" class="btn" data-cancel>キャンセル</button><button type="button" class="btn btn-primary" data-ok>${submitLabel}</button></div>
    </form>
  </div>`;
  document.body.append(dlg);
  document.documentElement.classList.add('sheet-open');
  const form = dlg.querySelector('form')!;
  const vv = window.visualViewport;
  const fit = () => {
    if (!vv) return;
    dlg.style.top = `${vv.offsetTop}px`;
    dlg.style.height = `${vv.height}px`;
  };
  fit();
  vv?.addEventListener('resize', fit);
  vv?.addEventListener('scroll', fit);
  let finish: (ok: boolean) => void = () => {};
  const done = new Promise<boolean>((resolve) => (finish = resolve));
  const close = (ok = false) => {
    vv?.removeEventListener('resize', fit);
    vv?.removeEventListener('scroll', fit);
    dlg.remove();
    document.documentElement.classList.remove('sheet-open');
    finish(ok);
  };
  dlg.querySelector('.sheet-close')!.addEventListener('click', () => close());
  dlg.querySelector('[data-cancel]')!.addEventListener('click', () => close());
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) close();
  });
  const submit = () => {
    const errorBox = dlg.querySelector('.sheet-error')!;
    try {
      const check = (form as HTMLFormElement & { validate?: () => string | null }).validate?.();
      if (check) {
        errorBox.textContent = check;
        errorBox.scrollIntoView({ block: 'nearest' });
        return;
      }
    } catch (err) {
      errorBox.textContent = `入力を確認できませんでした（${String(err)}）`;
      return;
    }
    close(true);
  };
  dlg.querySelector('[data-ok]')!.addEventListener('click', submit);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    submit();
  });
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
  });
  return { dlg, form, done, close: () => close() };
}

const val = (form: HTMLFormElement, name: string) => ((form.elements.namedItem(name) as HTMLInputElement | null)?.value ?? '').trim();

function certSelect(env: CareerEnv, selected?: string): string {
  const opts = env.certs.map((c) => `<option value="${c.id}"${c.id === selected ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
  return `<select name="certId">${opts}<option value=""${selected === '' ? ' selected' : ''}>そのほかのテスト（SPI など）</option></select>`;
}




/* ---------- 共通 ---------- */

function withValidate(form: HTMLFormElement, fn: () => string | null): void {
  (form as HTMLFormElement & { validate?: () => string | null }).validate = fn;
}

const live = (a: Application) => a.outcome === 'active' || a.outcome === 'offer';

function certOf(env: CareerEnv, a: Application): CertOption | undefined {
  const s = a.stages[a.current];
  return s?.type === 'webtest' ? env.certs.find((c) => c.id === s.certId) : undefined;
}

const addDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return todayKey(d);
};

/* ---------- ステータスの表示 ---------- */

/** 各社のステータスバー（段階ごとに、細かいステータスの数だけ区切る） */
export function statusBar(a: Application): string {
  const pos = progressIndex(a);
  const stopped = !live(a);
  const mine = isMyTurn(a);
  let k = 0;
  return `<span class="sbar" aria-hidden="true">${a.stages
    .map(
      (_, i) =>
        `<span class="sbar-segs">${stepsOf(a, i)
          .map(() => {
            const cls = k < pos ? 'done' : k === pos ? (stopped ? 'stop' : mine ? 'now me' : 'now') : '';
            k++;
            return `<span class="seg ${cls}"></span>`;
          })
          .join('')}</span>`,
    )
    .join('')}</span>`;
}

/** ステータスの文言と期限・日時 */
function statusHtml(a: Application): string {
  const s = a.stages[a.current];
  const step = currentStep(a);
  let when = '';
  if (live(a) && step.owner === 'me') when = a.due ? `${fmtWhen(a.due)}まで ${dueBadge(a.due)}` : '<span class="due due-unset">期限未定</span>';
  if (live(a) && step.owner === 'event') when = s.schedule ? `${fmtWhen(s.schedule)} ${dueBadge(s.schedule)}` : '<span class="due due-unset">日時未定</span>';
  return `<span class="st-text">${esc(statusText(a))}</span>${when ? ` <span class="st-when">${when}</span>` : ''}`;
}

function nextButton(a: Application, cls = ''): string {
  if (!live(a)) return '';
  const step = currentStep(a);
  if (!nextPosition(a) || !step.action) return '';
  return `<button type="button" class="btn btn-sm btn-next ${cls}" data-act="next" data-app="${a.id}">${esc(step.action)}</button>`;
}

/** 一覧の 1 社分（2 行） */
export function rowHtml(a: Application): string {
  const mine = isMyTurn(a);
  return `<li class="co${mine ? ' is-me' : ''}${live(a) ? '' : ' is-closed'}" id="app-${a.id}">
    <div class="co-top">
      <button type="button" class="co-name" data-act="detail" data-app="${a.id}"><span class="dot" aria-hidden="true"></span>${esc(a.company)}${a.outcome === 'offer' ? ' <span class="tag tag-success">内定</span>' : ''}</button>
      ${nextButton(a, mine ? 'btn-primary' : '')}
    </div>
    <button type="button" class="co-status" data-act="detail" data-app="${a.id}">${statusBar(a)}<span class="co-st">${statusHtml(a)}</span></button>
  </li>`;
}

/* ---------- 期限・日時を聞く（ほとんど 1 タップ） ---------- */

export async function openAskSheet(env: CareerEnv, appId: string): Promise<void> {
  const a = loadCareer().apps.find((x) => x.id === appId);
  if (!a) return;
  const step = currentStep(a);
  const s = a.stages[a.current];
  const isEvent = step.owner === 'event';
  if (step.owner !== 'me' && !isEvent) return;
  const quick = isEvent
    ? ''
    : `<div class="quick">${[
        ['今日', addDays(0)],
        ['明日', addDays(1)],
        ['3日後', addDays(3)],
        ['1週間後', addDays(7)],
        ['未定', ''],
      ]
        .map(([l, v]) => `<button type="button" class="btn quick-btn" data-due="${v}">${l}</button>`)
        .join('')}</div>`;
  const body = `${
    s.type === 'webtest' && !isEvent ? `<label class="fld"><span>テストの種類</span>${certSelect(env, s.certId)}</label>` : ''
  }
    <p class="small muted">${isEvent ? '面接の日時を入れてください（未定なら空のまま）。' : 'いつまでにやる？'}</p>
    ${quick}
    <label class="fld"><span>${isEvent ? '日時' : '日付を選ぶ'}</span><input type="${isEvent ? 'datetime-local' : 'date'}" name="when" value="${isEvent ? (s.schedule ?? '') : (a.due ?? '')}" /></label>`;
  const { form, done, close } = sheet(`${esc(a.company)}：${esc(s.name)} ${esc(step.label)}`, body, '保存');
  const save = (v: string) => {
    if (isEvent) setStatusDetail(a.id, { schedule: v || undefined });
    else setStatusDetail(a.id, { due: v || undefined, ...(s.type === 'webtest' ? { certId: val(form, 'certId') } : {}) });
    env.rerender();
  };
  form.querySelectorAll<HTMLElement>('[data-due]').forEach((b) =>
    b.addEventListener('click', () => {
      save(b.dataset.due ?? '');
      close();
    }),
  );
  if (await done) save(val(form, 'when'));
}

/* ---------- ステータスを選び直す ---------- */

export async function openPickSheet(env: CareerEnv, appId: string): Promise<void> {
  const a = loadCareer().apps.find((x) => x.id === appId);
  if (!a) return;
  const cur = `${a.current}:${a.step ?? 0}`;
  const groups = a.stages
    .map(
      (s, i) =>
        `<fieldset class="pick-group"><legend>${esc(s.name)}</legend>${stepsOf(a, i)
          .map(
            (d, j) =>
              `<label class="pick-row${d.owner === 'me' ? ' is-me' : ''}"><input type="radio" name="pos" value="${i}:${j}"${`${i}:${j}` === cur ? ' checked' : ''} /><span>${esc(d.label)}</span></label>`,
          )
          .join('')}</fieldset>`,
    )
    .join('');
  const { form, done } = sheet(`${esc(a.company)}：ステータスを選ぶ`, `<p class="small muted">赤はあなたの番。飛ばしたいときや押し間違えたときに。</p>${groups}`, '決定');
  if (!(await done)) return;
  const v = form.querySelector<HTMLInputElement>('input[name="pos"]:checked')?.value;
  if (!v || v === cur) return;
  const [i, j] = v.split(':').map(Number);
  setPosition(a.id, i, j);
  env.rerender();
  toast(env, `${a.company}：${a.stages[i].name} ${stepsOf(a, i)[j].label}`);
  await openAskSheet(env, a.id);
}

/* ---------- 会社の詳細（不合格・辞退・編集などはここ） ---------- */

export async function openDetailSheet(env: CareerEnv, appId: string): Promise<void> {
  const a = loadCareer().apps.find((x) => x.id === appId);
  if (!a) return;
  const cert = certOf(env, a);
  const step = currentStep(a);
  const sub = [a.dept, a.role].filter(Boolean).map(esc).join(' ・ ');
  const body = `
    ${sub ? `<p class="small muted detail-sub">${sub}</p>` : ''}
    <div class="detail-status${isMyTurn(a) ? ' is-me' : ''}">${statusBar(a)}<p>${statusHtml(a)}</p></div>
    <div class="detail-main">
      <div class="detail-move">
        ${backButton(a)}
        ${nextButton(a, 'btn-primary detail-next')}
      </div>
      ${live(a) && (step.owner === 'me' || step.owner === 'event') ? `<button type="button" class="btn" data-d="ask">${step.owner === 'event' ? '日時を変える' : '期限を変える'}</button>` : ''}
      ${cert ? `<a class="btn" href="${env.base}/certs/${cert.id}/">${esc(cert.name)}を対策する</a>` : ''}
    </div>
    ${a.note ? `<p class="small app-note">${esc(a.note)}</p>` : ''}
    <div class="detail-more">
      <button type="button" class="btn btn-sm" data-d="pick">ステータスを選び直す</button>
      <button type="button" class="btn btn-sm" data-d="edit">編集（部門・役職・備考・段階）</button>
      ${
        live(a)
          ? `${a.outcome === 'active' ? '<button type="button" class="btn btn-sm btn-outline-danger" data-d="rejected">不合格</button>' : ''}
             <button type="button" class="btn btn-sm" data-d="declined">${a.outcome === 'offer' ? '内定を辞退' : '辞退'}</button>`
          : ''
      }
    </div>`;
  const { dlg, close } = sheet(esc(a.company), body, '閉じる');
  dlg.querySelector('[data-cancel]')?.remove();
  dlg.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-d], [data-act="next"], [data-act="back"]');
    if (!b) return;
    const act = b.dataset.d ?? b.dataset.act;
    close();
    if (act === 'next') return doNext(env, a);
    if (act === 'back') return doBack(env, a);
    if (act === 'ask') return void openAskSheet(env, a.id);
    if (act === 'pick') return void openPickSheet(env, a.id);
    if (act === 'edit') return void openAppSheet(env, a);
    if (act === 'rejected' || act === 'declined' || act === 'reopen') {
      setOutcome(a.id, act === 'reopen' ? 'active' : act);
      env.rerender();
      toast(env, `${a.company}：${act === 'rejected' ? '不合格' : act === 'declined' ? '辞退' : '選考中に戻しました'}`);
    }
  });
}

function backButton(a: Application): string {
  const p = prevPosition(a);
  if (!p) return '';
  const label = live(a) ? `${a.stages[p.stage].name}：${stepsOf(a, p.stage)[p.step].label}` : '選考中';
  return `<button type="button" class="btn btn-back" data-act="back" data-app="${a.id}"><span>← 戻す</span><small>${esc(label)}</small></button>`;
}

function doBack(env: CareerEnv, a: Application): void {
  goBack(a.id);
  env.rerender();
  const moved = loadCareer().apps.find((x) => x.id === a.id)!;
  toast(env, `${a.company}：${statusText(moved)}に戻しました`);
}

function doNext(env: CareerEnv, a: Application): void {
  advance(a.id);
  env.rerender();
  const moved = loadCareer().apps.find((x) => x.id === a.id)!;
  toast(env, `${a.company}：${statusText(moved)}`);
  const owner = currentStep(moved).owner;
  if (owner === 'me' || owner === 'event') openAskSheet(env, a.id);
}

/* ---------- 応募の追加（最小限）・編集 ---------- */

export async function openAppSheet(env: CareerEnv, app?: Application): Promise<void> {
  const stages: Stage[] = app ? (JSON.parse(JSON.stringify(app.stages)) as Stage[]) : DEFAULT_STAGES.map((s) => ({ id: uid(), ...s }));
  const details = `
    <div class="fld-2">
      <label class="fld"><span>部門</span><input name="dept" maxlength="60" value="${esc(app?.dept ?? '')}" autocomplete="off" /></label>
      <label class="fld"><span>役職</span><input name="role" maxlength="60" value="${esc(app?.role ?? '')}" autocomplete="off" /></label>
    </div>
    <label class="fld"><span>備考</span><textarea name="note" rows="3" maxlength="2000">${esc(app?.note ?? '')}</textarea></label>
    <div class="fld"><span>選考の段階</span>
      <ol class="stage-editor" data-stages></ol>
      <div class="add-stage-row small">
        <button type="button" class="btn btn-sm" data-add="interview">＋面接</button>
        <button type="button" class="btn btn-sm" data-add="webtest">＋WEBテスト</button>
        <button type="button" class="btn btn-sm" data-add="other">＋その他</button>
      </div>
    </div>`;
  const body = `
    <label class="fld"><span>社名</span><input name="company" maxlength="60" value="${esc(app?.company ?? '')}" autocomplete="off" /></label>
    ${app ? '' : '<label class="fld"><span>いまどこ？</span><select name="start" data-start></select></label>'}
    ${app ? details : `<details class="more-fields"><summary>詳しく入力（部門・役職・備考・段階）</summary>${details}</details>`}
    ${app ? '<button type="button" class="btn btn-danger btn-sm" data-delete>この応募を削除</button>' : ''}`;
  const { form, done, close } = sheet(app ? '編集' : '応募を追加', body, app ? '保存' : '追加');
  const list = form.querySelector<HTMLOListElement>('[data-stages]')!;
  const startSel = form.querySelector<HTMLSelectElement>('[data-start]');

  const typeOptions = (t: StageType) =>
    (['docs', 'webtest', 'interview', 'other', 'offer'] as StageType[]).map((x) => `<option value="${x}"${x === t ? ' selected' : ''}>${x === 'webtest' ? 'テスト' : TYPE_LABEL[x]}</option>`).join('');
  const drawStart = () => {
    if (!startSel) return;
    const prev = startSel.value || '0:0';
    startSel.innerHTML = stages
      .map((s, i) => STEPS[s.type ?? 'other'].map((d, j) => `<option value="${i}:${j}">${esc(s.name)}：${esc(d.label)}</option>`).join(''))
      .join('');
    startSel.value = [...startSel.options].some((o) => o.value === prev) ? prev : '0:0';
  };
  const draw = () => {
    list.innerHTML = stages
      .map(
        (s, i) => `<li data-i="${i}">
          <input class="stage-name" value="${esc(s.name)}" maxlength="20" aria-label="段階 ${i + 1} の名前" />
          <select class="stage-type" aria-label="段階 ${i + 1} の種類">${typeOptions(s.type ?? 'other')}</select>
          <button type="button" class="icon-btn" data-remove ${stages.length <= 2 ? 'disabled' : ''} aria-label="${esc(s.name)} を削除">×</button>
        </li>`,
      )
      .join('');
    drawStart();
  };
  draw();
  list.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.classList.contains('stage-name')) stages[Number(t.closest('li')!.dataset.i)].name = t.value.trim();
    drawStart();
  });
  list.addEventListener('change', (e) => {
    const t = e.target as HTMLSelectElement;
    if (!t.classList.contains('stage-type')) return;
    stages[Number(t.closest('li')!.dataset.i)].type = t.value as StageType;
    drawStart();
  });
  list.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('[data-remove]');
    if (!btn) return;
    stages.splice(Number(btn.closest('li')!.dataset.i), 1);
    draw();
  });
  form.querySelectorAll<HTMLElement>('[data-add]').forEach((b) =>
    b.addEventListener('click', () => {
      const at = stages.findIndex((s) => s.type === 'offer');
      stages.splice(at >= 0 ? at : stages.length, 0, newStage(stages, b.dataset.add as StageType));
      draw();
    }),
  );
  form.querySelector('[data-delete]')?.addEventListener('click', () => {
    if (!app || !confirm(`「${app.company}」を削除します。よろしいですか？`)) return;
    deleteApp(app.id);
    close();
    env.rerender();
    toast(env, '削除しました');
  });
  withValidate(form, () => (!val(form, 'company') ? '社名を入れてください' : stages.some((s) => !s.name) ? '段階の名前が空のものがあります' : null));
  if (!app) setTimeout(() => (form.elements.namedItem('company') as HTMLInputElement).focus(), 50);

  if (!(await done)) return;
  const fields = { company: val(form, 'company'), dept: val(form, 'dept'), role: val(form, 'role'), note: (form.elements.namedItem('note') as HTMLTextAreaElement).value.trim() };
  if (app) {
    editApp(app.id, fields, stages);
    env.rerender();
    toast(env, '保存しました');
    return;
  }
  const [i, j] = (startSel?.value ?? '0:0').split(':').map(Number);
  const created = addApp(fields, stages, { stage: i, step: j });
  env.rerender();
  toast(env, `「${fields.company}」を追加しました`);
  // あなたの番から始まるときは、そのまま期限を聞く
  const owner = STEPS[stages[i].type ?? 'other'][j].owner;
  if (owner === 'me' || owner === 'event') await openAskSheet(env, created.id);
}

/* ---------- ボタンの動き（ページ全体に 1 つだけ付ける） ---------- */

export function wireActions(env: CareerEnv, root: HTMLElement): void {
  // 思わぬエラーで「何も起こらない」ように見えないよう、画面に出す
  const report = (msg: string) => {
    document.querySelector('.toast')?.remove();
    const t = document.createElement('div');
    t.className = 'toast toast-error';
    t.setAttribute('role', 'alert');
    t.textContent = `うまく動きませんでした：${msg}`;
    document.body.append(t);
    setTimeout(() => t.remove(), 8000);
  };
  window.addEventListener('error', (e) => report(e.message));
  window.addEventListener('unhandledrejection', (e) => report(String(e.reason)));

  root.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!btn) return;
    const app = loadCareer().apps.find((a) => a.id === btn.dataset.app);
    if (btn.dataset.act === 'add') openAppSheet(env);
    if (!app) return;
    if (btn.dataset.act === 'next') doNext(env, app);
    if (btn.dataset.act === 'back') doBack(env, app);
    if (btn.dataset.act === 'detail') openDetailSheet(env, app.id);
  });
}
