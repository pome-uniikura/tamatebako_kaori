/**
 * 転職活動の画面部品（応募カード・ステータスバー・入力シート・やることの一覧）。
 * ダッシュボード（トップ）と応募一覧のページで共通に使う。
 */
import type { Application, CareerData, CareerTask, Stage, StageType, TaskKind } from './storage';
import {
  addApp,
  advance,
  agenda,
  allSteps,
  canUndo,
  currentStep,
  DEFAULT_STAGES,
  deleteApp,
  deleteTask,
  editApp,
  loadCareer,
  newStage,
  nextPosition,
  progressIndex,
  saveTask,
  setOutcome,
  setPosition,
  setStatusDetail,
  statusText,
  STEPS,
  stepsOf,
  toggleTask,
  TYPE_LABEL,
  undo,
  uid,
  type Owner,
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
const checked = (form: HTMLFormElement, name: string) => Boolean((form.elements.namedItem(name) as HTMLInputElement | null)?.checked);

function certSelect(env: CareerEnv, selected?: string): string {
  const opts = env.certs.map((c) => `<option value="${c.id}"${c.id === selected ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
  return `<select name="certId">${opts}<option value=""${selected === '' ? ' selected' : ''}>そのほかのテスト（SPI など）</option></select>`;
}

function dueInputs(due?: string, unknown = false): string {
  return `<div class="fld"><span>期限</span>
    <div class="due-row"><input type="date" name="due" value="${due ?? ''}" /><label class="inline-check"><input type="checkbox" name="dueUnknown"${unknown ? ' checked' : ''} /> 未定</label></div>
    <p class="small muted due-hint">回答や受検には期限があることが多いので、決まっていれば入れておきましょう。まだわからなければ「未定」を選び、決まったらやることの一覧から入れられます。</p>
  </div>`;
}


const KIND_LABEL: Record<TaskKind, string> = { reply: '回答・連絡', webtest: 'WEBテスト', docs: '書類', other: 'その他' };
const DONE_LABEL: Record<TaskKind, string> = { webtest: '受験済み', reply: '回答済み', docs: '提出済み', other: '対応済み' };

function withValidate(form: HTMLFormElement, fn: () => string | null): void {
  (form as HTMLFormElement & { validate?: () => string | null }).validate = fn;
}

function wireDue(form: HTMLFormElement): void {
  const due = form.elements.namedItem('due') as HTMLInputElement | null;
  const unknown = form.elements.namedItem('dueUnknown') as HTMLInputElement | null;
  if (!due || !unknown) return;
  due.addEventListener('input', () => {
    if (due.value) unknown.checked = false;
  });
  unknown.addEventListener('change', () => {
    if (unknown.checked) due.value = '';
  });
}

const dueMissing = (form: HTMLFormElement) => !val(form, 'due') && !checked(form, 'dueUnknown');
const DUE_ERROR = '期限を入れるか、「未定」にチェックを入れてください';

/* ---------- ステータスの表示 ---------- */

const OWNER_BADGE: Record<Owner, string> = {
  me: '<span class="owner owner-me">あなたの番</span>',
  them: '<span class="owner owner-them">先方待ち</span>',
  event: '<span class="owner owner-event">予定</span>',
  done: '',
};

function certOf(env: CareerEnv, a: Application): CertOption | undefined {
  const s = a.stages[a.current];
  return s?.type === 'webtest' ? env.certs.find((c) => c.id === s.certId) : undefined;
}

/** ステータスの行（あなたの番・ステータス・期限） */
function statusLine(env: CareerEnv, a: Application): string {
  const step = currentStep(a);
  const live = a.outcome === 'active' || a.outcome === 'offer';
  const owner = live ? step.owner : 'done';
  const s = a.stages[a.current];
  const cert = certOf(env, a);
  let when = '';
  if (live && owner === 'me') when = a.due ? `<span class="nowrap">${fmtWhen(a.due)}まで</span> ${dueBadge(a.due)}` : `<button type="button" class="due due-unset" data-act="ask" data-app="${a.id}">期限未定・入れる</button>`;
  if (live && owner === 'event') when = s.schedule ? `<span class="nowrap">📅 ${fmtWhen(s.schedule)}</span> ${dueBadge(s.schedule)}` : `<button type="button" class="due due-unset" data-act="ask" data-app="${a.id}">日時未定・入れる</button>`;
  return `<div class="status-line is-${owner}">
    ${OWNER_BADGE[owner]}
    <button type="button" class="status-text" data-act="pick" data-app="${a.id}">${esc(statusText(a))}</button>
    ${cert ? `<span class="small muted nowrap">${esc(cert.name)}</span>` : ''}
    ${when ? `<span class="status-when small">${when}</span>` : ''}
  </div>`;
}

/** 各社のステータスバー（段階ごとに、細かいステータスの数だけ区切る） */
export function statusBar(a: Application): string {
  const pos = progressIndex(a);
  let k = 0;
  const stopped = a.outcome === 'rejected' || a.outcome === 'declined';
  const stages = a.stages
    .map((s, i) => {
      const segs = stepsOf(a, i)
        .map(() => {
          const state = k < pos ? 'done' : k === pos ? (stopped ? 'stopped' : `now is-${currentStep(a).owner}`) : 'todo';
          k++;
          return `<span class="seg ${state}"></span>`;
        })
        .join('');
      const st = i < a.current ? 'done' : i === a.current ? 'now' : 'todo';
      return `<div class="sbar-stage is-${st}"><div class="sbar-segs">${segs}</div><span class="sbar-name">${esc(s.name)}</span></div>`;
    })
    .join('');
  return `<button type="button" class="sbar" data-act="pick" data-app="${a.id}" aria-label="ステータスを選び直す">${stages}</button>`;
}

/** 次へ進めるボタン */
function nextButton(a: Application, cls = 'btn-primary'): string {
  if (a.outcome !== 'active' && a.outcome !== 'offer') return '';
  const step = currentStep(a);
  if (!nextPosition(a) || !step.action) return '';
  return `<button type="button" class="btn ${cls}" data-act="next" data-app="${a.id}">${esc(step.action)}</button>`;
}

/* ---------- ステータスに入ったときの入力（期限・日時・WEB テストの種類） ---------- */

export async function openAskSheet(env: CareerEnv, appId: string, opts: { justMoved?: boolean } = {}): Promise<void> {
  const a = loadCareer().apps.find((x) => x.id === appId);
  if (!a) return;
  const step = currentStep(a);
  const s = a.stages[a.current];
  const ask = step.ask ?? (step.owner === 'me' ? 'due' : step.owner === 'event' ? 'schedule' : undefined);
  if (!ask) return;
  const lead =
    ask === 'schedule'
      ? '面接の日時が決まっていれば入れてください。まだなら空のままで大丈夫です。'
      : s.type === 'offer'
        ? '内定おめでとうございます。回答には期限があることがほとんどです。期限を入れておきましょう。'
        : 'あなたの番のステータスです。期限を入れておくと、トップの「やること」に期限順で並びます。';
  const body = `<p class="small">${lead}</p>
    ${ask === 'webtest' ? `<label class="fld"><span>テストの種類</span>${certSelect(env, s.certId)}</label>` : ''}
    ${ask === 'schedule' ? `<label class="fld"><span>${esc(s.name)}の日時</span><input type="datetime-local" name="schedule" value="${s.schedule ?? ''}" /></label>` : dueInputs(a.due, false)}`;
  const { form, done } = sheet(`${esc(a.company)}：${esc(s.name)} ${esc(step.label)}`, body);
  wireDue(form);
  withValidate(form, () => (ask !== 'schedule' && dueMissing(form) ? DUE_ERROR : null));
  if (!(await done)) return;
  if (ask === 'schedule') setStatusDetail(a.id, { schedule: val(form, 'schedule') || undefined });
  else setStatusDetail(a.id, { due: val(form, 'due') || undefined, ...(ask === 'webtest' ? { certId: val(form, 'certId') } : {}) });
  env.rerender();
  if (opts.justMoved) toast(env, `${a.company}：${s.name} ${step.label}にしました`);
}

/* ---------- ステータスを選び直す ---------- */

export async function openPickSheet(env: CareerEnv, appId: string): Promise<void> {
  const a = loadCareer().apps.find((x) => x.id === appId);
  if (!a) return;
  const cur = `${a.current}:${a.step ?? 0}`;
  const groups = a.stages
    .map(
      (s, i) => `<fieldset class="pick-group"><legend>${esc(s.name)}</legend>${stepsOf(a, i)
        .map(
          (d, j) =>
            `<label class="pick-row"><input type="radio" name="pos" value="${i}:${j}"${`${i}:${j}` === cur ? ' checked' : ''} /><span>${esc(d.label)}</span>${OWNER_BADGE[d.owner]}</label>`,
        )
        .join('')}</fieldset>`,
    )
    .join('');
  const { form, done } = sheet(`${esc(a.company)}：ステータスを選ぶ`, `<p class="small muted">飛ばしたいときや、押し間違えたときに使います。</p>${groups}`, '決定');
  if (!(await done)) return;
  const v = form.querySelector<HTMLInputElement>('input[name="pos"]:checked')?.value;
  if (!v || v === cur) return;
  const [i, j] = v.split(':').map(Number);
  setPosition(a.id, i, j);
  env.rerender();
  await openAskSheet(env, a.id, { justMoved: true });
  toast(env, `${a.company}：${a.stages[i].name} ${stepsOf(a, i)[j].label}にしました`);
}

/* ---------- 応募の追加・編集 ---------- */

export async function openAppSheet(env: CareerEnv, app?: Application): Promise<void> {
  const stages: Stage[] = app ? (JSON.parse(JSON.stringify(app.stages)) as Stage[]) : DEFAULT_STAGES.map((s) => ({ id: uid(), ...s }));
  const body = `
    <label class="fld"><span>社名 <em class="req">必須</em></span><input name="company" maxlength="60" value="${esc(app?.company ?? '')}" autocomplete="off" /></label>
    <div class="fld-2">
      <label class="fld"><span>部門</span><input name="dept" maxlength="60" value="${esc(app?.dept ?? '')}" autocomplete="off" /></label>
      <label class="fld"><span>役職</span><input name="role" maxlength="60" value="${esc(app?.role ?? '')}" autocomplete="off" /></label>
    </div>
    <div class="fld"><span>選考の段階</span>
      <ol class="stage-editor" data-stages></ol>
      <div class="add-stage-row small"><span class="muted">内定の前に追加：</span>
        <button type="button" class="btn btn-sm" data-add="interview">＋面接</button>
        <button type="button" class="btn btn-sm" data-add="webtest">＋WEBテスト</button>
        <button type="button" class="btn btn-sm" data-add="other">＋その他</button>
      </div>
    </div>
    ${
      app
        ? ''
        : `<div class="fld"><span>いまのステータス</span><select name="start" data-start></select></div>
           <div data-start-detail>
             <label class="fld" data-cert-row hidden><span>テストの種類</span>${certSelect(env)}</label>
             <div data-due-row>${dueInputs()}</div>
           </div>`
    }
    <label class="fld"><span>備考</span><textarea name="note" rows="3" maxlength="2000">${esc(app?.note ?? '')}</textarea></label>
    ${app ? '<button type="button" class="btn btn-danger btn-sm" data-delete>この応募を削除</button>' : ''}`;
  const { form, done, close } = sheet(app ? '応募を編集' : '応募を追加', body);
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
    syncStart();
  };
  const syncStart = () => {
    if (!startSel) return;
    const [i, j] = startSel.value.split(':').map(Number);
    const s = stages[i];
    const d = STEPS[s?.type ?? 'other'][j];
    form.querySelector<HTMLElement>('[data-cert-row]')!.hidden = s?.type !== 'webtest';
    form.querySelector<HTMLElement>('[data-due-row]')!.hidden = d?.owner !== 'me';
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
  startSel?.addEventListener('change', syncStart);
  list.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    const s = stages[Number(t.closest('li')!.dataset.i)];
    if (t.classList.contains('stage-name')) s.name = t.value.trim();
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
    if (!app || !confirm(`「${app.company}」の応募を削除します。よろしいですか？`)) return;
    deleteApp(app.id);
    close();
    env.rerender();
    toast(env, '応募を削除しました');
  });
  wireDue(form);
  withValidate(form, () => {
    if (!val(form, 'company')) return '社名を入れてください';
    if (stages.some((s) => !s.name)) return '段階の名前が空のものがあります';
    if (startSel && !form.querySelector<HTMLElement>('[data-due-row]')!.hidden && dueMissing(form)) return DUE_ERROR;
    return null;
  });

  if (!(await done)) return;
  const fields = { company: val(form, 'company'), dept: val(form, 'dept'), role: val(form, 'role'), note: (form.elements.namedItem('note') as HTMLTextAreaElement).value.trim() };
  if (app) {
    editApp(app.id, fields, stages);
    toast(env, '保存しました');
  } else {
    const [i, j] = (startSel?.value ?? '0:0').split(':').map(Number);
    const created = addApp(fields, stages, { stage: i, step: j });
    const d = STEPS[stages[i].type ?? 'other'][j];
    if (d.owner === 'me') setStatusDetail(created.id, { due: val(form, 'due') || undefined, ...(stages[i].type === 'webtest' ? { certId: val(form, 'certId') } : {}) });
    toast(env, `「${fields.company}」を追加しました`);
  }
  env.rerender();
}

/* ---------- ステータスとは別の対応 ---------- */

export async function openTaskSheet(env: CareerEnv, opts: { task?: CareerTask; appId?: string; focusDue?: boolean } = {}): Promise<void> {
  const t = opts.task;
  const apps = loadCareer().apps.filter((a) => a.outcome === 'active' || a.outcome === 'offer' || a.id === t?.appId || a.id === opts.appId);
  const appId = t?.appId ?? opts.appId ?? '';
  const kind = t?.kind ?? 'other';
  const kinds: TaskKind[] = ['reply', 'docs', 'webtest', 'other'];
  const body = `
    <p class="small muted">選考のステータスとは別に、やることがあれば追加します（例: 推薦状の提出、源泉徴収票の準備）。</p>
    <div class="choice-chips">${kinds.map((k) => `<label><input type="radio" name="kind" value="${k}"${k === kind ? ' checked' : ''} /><span>${KIND_LABEL[k]}</span></label>`).join('')}</div>
    <label class="fld" data-cert-row ${kind === 'webtest' ? '' : 'hidden'}><span>テストの種類</span>${certSelect(env, t?.certId)}</label>
    <label class="fld"><span>内容 <em class="req">必須</em></span><input name="title" maxlength="60" value="${esc(t?.title ?? '')}" /></label>
    <label class="fld"><span>応募先</span><select name="appId"><option value="">（応募に結びつけない）</option>${apps
      .map((a) => `<option value="${a.id}"${a.id === appId ? ' selected' : ''}>${esc(a.company)}${a.role ? `（${esc(a.role)}）` : ''}</option>`)
      .join('')}</select></label>
    ${dueInputs(t?.due, Boolean(t && !t.due))}
    ${t ? '<button type="button" class="btn btn-danger btn-sm" data-delete>この対応を削除</button>' : ''}`;
  const { form, done, close } = sheet(t ? '対応を編集' : 'ほかの対応を追加', body);
  form.querySelectorAll<HTMLInputElement>('input[name="kind"]').forEach((r) =>
    r.addEventListener('change', () => {
      form.querySelector<HTMLElement>('[data-cert-row]')!.hidden = r.value !== 'webtest';
    }),
  );
  wireDue(form);
  if (opts.focusDue) setTimeout(() => (form.elements.namedItem('due') as HTMLInputElement).focus(), 50);
  form.querySelector('[data-delete]')?.addEventListener('click', () => {
    if (!t) return;
    deleteTask(t.id);
    close();
    env.rerender();
    toast(env, '対応を削除しました');
  });
  withValidate(form, () => (!val(form, 'title') ? '内容を入れてください' : dueMissing(form) ? DUE_ERROR : null));
  if (!(await done)) return;
  const k = (form.querySelector<HTMLInputElement>('input[name="kind"]:checked')?.value ?? 'other') as TaskKind;
  saveTask({ id: t?.id, appId: val(form, 'appId') || undefined, kind: k, title: val(form, 'title'), certId: k === 'webtest' ? val(form, 'certId') : undefined, due: val(form, 'due') || undefined, doneAt: t?.doneAt });
  env.rerender();
  toast(env, t ? '保存しました' : '追加しました');
}

/* ---------- やることの一覧 ---------- */

export function agendaHtml(env: CareerEnv, c: CareerData, limit?: number): string {
  const items = agenda(c);
  if (!items.length) return '<p class="muted small agenda-empty">いまのところ、あなたの番のステータスはありません。</p>';
  const shown = limit ? items.slice(0, limit) : items;
  const rows = shown.map((it) => {
    if (it.kind === 'task') {
      const t = it.task!;
      const cert = t.kind === 'webtest' ? env.certs.find((x) => x.id === t.certId) : undefined;
      const when = t.due ? `${fmtWhen(t.due)}まで ${dueBadge(t.due)}` : `<button type="button" class="due due-unset" data-act="task-due" data-task="${t.id}">期限未定・入れる</button>`;
      return `<li class="agenda-item is-me">
        <div class="agenda-main">
          <p class="agenda-title">${OWNER_BADGE.me} ${it.app ? `<span class="nowrap">${esc(it.app.company)}</span>` : ''}</p>
          <p class="agenda-status">${esc(t.title)}${cert ? ` <span class="small muted">${esc(cert.name)}</span>` : ''}</p>
          <p class="small agenda-when">${when}</p>
          <div class="agenda-btns">
            <button type="button" class="btn btn-sm btn-done" data-act="task-done" data-task="${t.id}">${DONE_LABEL[t.kind]}にする</button>
            ${cert ? `<a class="btn btn-sm" href="${env.base}/certs/${cert.id}/">対策する</a>` : ''}
            <button type="button" class="btn btn-sm btn-ghost" data-act="task-edit" data-task="${t.id}">編集</button>
          </div>
        </div>
      </li>`;
    }
    const a = it.app!;
    const cert = certOf(env, a);
    return `<li class="agenda-item is-${it.kind === 'mine' ? 'me' : 'event'}">
      <div class="agenda-main">
        <p class="agenda-title"><a class="plain" href="${env.base}/career/#app-${a.id}">${esc(a.company)}</a></p>
        ${statusLine(env, a)}
        <div class="agenda-btns">
          ${nextButton(a, 'btn-sm btn-done')}
          ${cert ? `<a class="btn btn-sm" href="${env.base}/certs/${cert.id}/">対策する</a>` : ''}
        </div>
      </div>
    </li>`;
  });
  const more = limit && items.length > limit ? `<p class="small more"><a href="${env.base}/career/#agenda">ほか ${items.length - limit} 件を見る</a></p>` : '';
  return `<ul class="agenda">${rows.join('')}</ul>${more}`;
}

/* ---------- 応募カードと、ダッシュボードの行 ---------- */

const OUTCOME_TAG: Record<string, string> = {
  offer: '<span class="tag tag-success">内定</span>',
  rejected: '<span class="tag tag-danger">不合格</span>',
  declined: '<span class="tag">辞退</span>',
};

export function appRowHtml(env: CareerEnv, a: Application): string {
  const sub = [a.dept, a.role].filter(Boolean).map(esc).join(' ・ ');
  return `<li class="app-row${currentStep(a).owner === 'me' ? ' is-me' : ''}">
    <a class="app-row-main plain" href="${env.base}/career/#app-${a.id}">
      <span class="app-row-name">${esc(a.company)} ${OUTCOME_TAG[a.outcome] ?? ''}</span>
      ${sub ? `<span class="small muted">${sub}</span>` : ''}
    </a>
    ${statusBar(a)}
    ${statusLine(env, a)}
    ${nextButton(a, 'btn-sm') ? `<div class="app-row-btns">${nextButton(a, 'btn-sm')}</div>` : ''}
  </li>`;
}

export function appCardHtml(env: CareerEnv, a: Application, tasks: CareerTask[]): string {
  const live = a.outcome === 'active' || a.outcome === 'offer';
  const sub = [a.dept, a.role].filter(Boolean).map(esc).join(' ・ ');
  const cert = certOf(env, a);
  const open = tasks.filter((t) => t.appId === a.id && !t.doneAt);
  const taskList = open.length
    ? `<ul class="app-tasks">${open
        .map(
          (t) => `<li><span class="owner owner-me">あなたの番</span>
            <button type="button" class="link-btn task-link" data-act="task-edit" data-task="${t.id}">${esc(t.title)}</button>
            ${t.due ? `<span class="small nowrap">${fmtWhen(t.due)}まで</span> ${dueBadge(t.due)}` : `<button type="button" class="due due-unset" data-act="task-due" data-task="${t.id}">期限未定・入れる</button>`}
            <button type="button" class="btn btn-sm btn-done" data-act="task-done" data-task="${t.id}">${DONE_LABEL[t.kind]}</button></li>`,
        )
        .join('')}</ul>`
    : '';
  const actions = live
    ? `${nextButton(a, 'btn-primary btn-next')}
       ${a.outcome === 'active' ? `<button type="button" class="btn btn-sm btn-outline-danger" data-act="rejected" data-app="${a.id}">不合格</button>` : ''}
       <button type="button" class="btn btn-sm" data-act="declined" data-app="${a.id}">${a.outcome === 'offer' ? '内定を辞退' : '辞退'}</button>
       ${cert ? `<a class="btn btn-sm" href="${env.base}/certs/${cert.id}/">対策する</a>` : ''}`
    : `<button type="button" class="btn btn-sm btn-ghost" data-act="reopen" data-app="${a.id}">選考中に戻す</button>`;
  return `<article class="card app-card is-${a.outcome}${live && currentStep(a).owner === 'me' ? ' is-me' : ''}" id="app-${a.id}">
    <header class="app-head">
      <div class="app-title">
        <h3>${esc(a.company)} ${OUTCOME_TAG[a.outcome] ?? ''}</h3>
        ${sub ? `<p class="small muted">${sub}</p>` : ''}
      </div>
      <button type="button" class="btn btn-sm btn-ghost" data-act="edit" data-app="${a.id}">編集</button>
    </header>
    ${statusBar(a)}
    ${statusLine(env, a)}
    ${taskList}
    ${a.note ? `<p class="small app-note">${esc(a.note)}</p>` : ''}
    <div class="app-actions">${actions}
      <button type="button" class="btn btn-sm btn-ghost" data-act="add-task" data-app="${a.id}">＋ほかの対応</button>
    </div>
  </article>`;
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
    const c = loadCareer();
    const task = c.tasks.find((t) => t.id === btn.dataset.task);
    const app = c.apps.find((a) => a.id === (btn.dataset.app ?? task?.appId));
    switch (btn.dataset.act) {
      case 'next': {
        if (!app) return;
        advance(app.id);
        env.rerender();
        const moved = loadCareer().apps.find((x) => x.id === app.id)!;
        const step = currentStep(moved);
        toast(env, `${app.company}：${statusText(moved)}`);
        if (step.ask || step.owner === 'me') openAskSheet(env, app.id);
        break;
      }
      case 'rejected':
      case 'declined':
        if (!app) return;
        setOutcome(app.id, btn.dataset.act);
        env.rerender();
        toast(env, `${app.company}：${btn.dataset.act === 'rejected' ? '不合格' : '辞退'}にしました`);
        break;
      case 'reopen':
        if (!app) return;
        setOutcome(app.id, 'active');
        env.rerender();
        toast(env, `${app.company}：選考中に戻しました`);
        break;
      case 'pick':
        if (app) openPickSheet(env, app.id);
        break;
      case 'ask':
        if (app) openAskSheet(env, app.id);
        break;
      case 'edit':
        if (app) openAppSheet(env, app);
        break;
      case 'add-task':
        openTaskSheet(env, { appId: app?.id });
        break;
      case 'task-done':
        if (!task) return;
        toggleTask(task.id);
        env.rerender();
        toast(env, `「${task.title}」を${task.doneAt ? '未対応に戻しました' : `${DONE_LABEL[task.kind]}にしました`}`);
        break;
      case 'task-edit':
        if (task) openTaskSheet(env, { task });
        break;
      case 'task-due':
        if (task) openTaskSheet(env, { task, focusDue: true });
        break;
    }
  });
}
