/**
 * 転職活動の画面部品（応募カード・入力シート・やることの一覧）。
 * ダッシュボード（トップ）と応募一覧のページで共通に使う。
 */
import type { Application, CareerData, CareerTask, Stage, TaskKind } from './storage';
import {
  addApp,
  advance,
  agenda,
  canUndo,
  DEFAULT_STAGES,
  deleteApp,
  deleteTask,
  editApp,
  isLast,
  loadCareer,
  newStageName,
  saveTask,
  setOutcome,
  setSchedule,
  setStage,
  toggleTask,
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

const KIND_LABEL: Record<TaskKind, string> = { reply: '回答・連絡', webtest: 'WEBテスト', docs: '書類', other: 'その他' };
/** 対応のステータス（未対応 → 対応済み） */
export const PENDING: Record<TaskKind, string> = { webtest: '未受験', reply: '未回答', docs: '未提出', other: '未対応' };
const DONE_LABEL: Record<TaskKind, string> = { webtest: '受験済み', reply: '回答済み', docs: '提出済み', other: '対応済み' };
/** ステータスの表示（例: WEBテスト 未受験） */
export function statusPill(t: CareerTask): string {
  return `<span class="status-pill is-${t.kind}">${t.kind === 'webtest' ? 'WEBテスト ' : ''}${PENDING[t.kind]}</span>`;
}
/** 内容の表示。WEB テストで内容が空なら科目名 */
function taskText(env: CareerEnv, t: CareerTask): string {
  const cert = t.kind === 'webtest' ? env.certs.find((x) => x.id === t.certId) : undefined;
  const title = t.title && t.title !== 'WEBテストの受検' ? t.title : '';
  return esc([cert?.name ?? (t.kind === 'webtest' && !title ? 'SPI など' : ''), title].filter(Boolean).join(' ・ '));
}
const appLabel = (a?: Application) => (a ? esc(a.company) : '');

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

/**
 * 「対応が必要なこと」の入力欄。種類を選んだら期限の入力を求める（未定も選べる）。
 * fixedKind を渡すと種類は固定（内定の回答など）。
 */
function needFields(env: CareerEnv, opts: { defaultTitle: Partial<Record<TaskKind, string>>; fixed?: { kind: TaskKind; title: string } }): string {
  if (opts.fixed) {
    return `<fieldset class="need" data-default-titles='${esc(JSON.stringify(opts.defaultTitle))}'>
      <legend>${esc(opts.fixed.title)}の期限</legend>
      <input type="hidden" name="need" value="${opts.fixed.kind}" />
      <input type="hidden" name="needTitle" value="${esc(opts.fixed.title)}" />
      ${dueInputs()}
    </fieldset>`;
  }
  const kinds: [string, string][] = [
    ['none', 'なし'],
    ['webtest', 'WEBテスト 未受験'],
    ['reply', '未回答（日程など）'],
    ['docs', '書類 未提出'],
    ['other', 'その他'],
  ];
  return `<fieldset class="need" data-default-titles='${esc(JSON.stringify(opts.defaultTitle))}'>
    <legend>いまのステータス（対応が必要なこと）</legend>
    <div class="choice-chips">${kinds.map(([k, l], i) => `<label><input type="radio" name="need" value="${k}"${i === 0 ? ' checked' : ''} /><span>${l}</span></label>`).join('')}</div>
    <div class="need-detail" hidden>
      <label class="fld" data-cert-row hidden><span>テストの種類</span>${certSelect(env)}</label>
      <label class="fld"><span>内容・メモ</span><input name="needTitle" maxlength="60" /></label>
      ${dueInputs()}
    </div>
  </fieldset>`;
}

function dueInputs(due?: string, unknown = false): string {
  return `<div class="fld"><span>期限</span>
    <div class="due-row"><input type="date" name="due" value="${due ?? ''}" /><label class="inline-check"><input type="checkbox" name="dueUnknown"${unknown ? ' checked' : ''} /> 未定</label></div>
    <p class="small muted due-hint">回答や受検には期限があることが多いので、決まっていれば入れておきましょう。まだわからなければ「未定」を選び、決まったらやることの一覧から入れられます。</p>
  </div>`;
}

/** needFields の動き（種類の切り替え・期限の必須チェック）を付ける */
function wireNeed(form: HTMLFormElement): void {
  const fs = form.querySelector<HTMLElement>('.need');
  if (!fs) return;
  const titles = JSON.parse(fs.dataset.defaultTitles ?? '{}') as Record<string, string>;
  const detail = fs.querySelector<HTMLElement>('.need-detail');
  const titleInput = form.elements.namedItem('needTitle') as HTMLInputElement;
  const certRow = fs.querySelector<HTMLElement>('[data-cert-row]');
  let auto = '';
  fs.querySelectorAll<HTMLInputElement>('input[name="need"][type="radio"]').forEach((r) =>
    r.addEventListener('change', () => {
      const k = r.value;
      if (detail) detail.hidden = k === 'none';
      if (certRow) certRow.hidden = k !== 'webtest';
      if (!titleInput.value || titleInput.value === auto) titleInput.value = auto = titles[k] ?? '';
    }),
  );
  const due = form.elements.namedItem('due') as HTMLInputElement;
  const unknown = form.elements.namedItem('dueUnknown') as HTMLInputElement;
  due.addEventListener('input', () => {
    if (due.value) unknown.checked = false;
  });
  unknown.addEventListener('change', () => {
    if (unknown.checked) due.value = '';
  });
}

function needError(form: HTMLFormElement): string | null {
  const kind = val(form, 'need') || (form.querySelector<HTMLInputElement>('input[name="need"]:checked')?.value ?? 'none');
  if (kind === 'none') return null;
  if (kind !== 'webtest' && !val(form, 'needTitle')) return '対応が必要なことの内容を入れてください';
  if (!val(form, 'due') && !checked(form, 'dueUnknown')) return '期限を入れるか、「未定」にチェックを入れてください';
  return null;
}

function needToTask(form: HTMLFormElement, appId?: string): void {
  const kind = (form.querySelector<HTMLInputElement>('input[name="need"]:checked')?.value ?? val(form, 'need')) as TaskKind | 'none';
  if (!kind || kind === 'none') return;
  saveTask({ appId, kind, title: val(form, 'needTitle'), certId: kind === 'webtest' ? val(form, 'certId') : undefined, due: val(form, 'due') || undefined });
}

function withValidate(form: HTMLFormElement, fn: () => string | null): void {
  (form as HTMLFormElement & { validate?: () => string | null }).validate = fn;
}

/* ---------- 応募の追加・編集 ---------- */

export async function openAppSheet(env: CareerEnv, app?: Application): Promise<void> {
  const stages: Stage[] = app ? (JSON.parse(JSON.stringify(app.stages)) as Stage[]) : DEFAULT_STAGES.map((name) => ({ id: uid(), name }));
  const body = `
    <label class="fld"><span>社名 <em class="req">必須</em></span><input name="company" maxlength="60" required value="${esc(app?.company ?? '')}" autocomplete="off" /></label>
    <div class="fld-2">
      <label class="fld"><span>部門</span><input name="dept" maxlength="60" value="${esc(app?.dept ?? '')}" autocomplete="off" /></label>
      <label class="fld"><span>役職</span><input name="role" maxlength="60" value="${esc(app?.role ?? '')}" autocomplete="off" /></label>
    </div>
    <div class="fld"><span>選考の段階</span>
      <ol class="stage-editor" data-stages></ol>
      <button type="button" class="btn btn-sm" data-add-stage>＋ 段階を追加（内定の前に入ります）</button>
    </div>
    <label class="fld"><span>備考</span><textarea name="note" rows="3" maxlength="2000">${esc(app?.note ?? '')}</textarea></label>
    ${app ? '' : needFields(env, { defaultTitle: { reply: '応募後の連絡', webtest: '', docs: '応募書類の提出', other: '' } })}
    ${app ? '<button type="button" class="btn btn-danger btn-sm" data-delete>この応募を削除</button>' : ''}`;
  const { form, done, close } = sheet(app ? '応募を編集' : '応募を追加', body);
  const list = form.querySelector<HTMLOListElement>('[data-stages]')!;

  const draw = () => {
    list.innerHTML = stages
      .map(
        (s, i) => `<li data-i="${i}">
          <input class="stage-name" value="${esc(s.name)}" maxlength="20" aria-label="段階 ${i + 1} の名前" />
          <button type="button" class="icon-btn" data-remove ${stages.length <= 2 ? 'disabled' : ''} aria-label="${esc(s.name)} を削除">×</button>
          ${app && i > 0 && i < stages.length - 1 ? `<label class="stage-when-row"><span class="small muted">日時</span><input class="stage-when" type="datetime-local" value="${s.schedule ?? ''}" /></label>` : ''}
        </li>`,
      )
      .join('');
  };
  draw();
  list.addEventListener('input', (e) => {
    const li = (e.target as HTMLElement).closest('li')!;
    const s = stages[Number(li.dataset.i)];
    const t = e.target as HTMLInputElement;
    if (t.classList.contains('stage-name')) s.name = t.value.trim();
    else if (t.classList.contains('stage-when')) {
      if (t.value) s.schedule = t.value;
      else delete s.schedule;
    }
  });
  list.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('[data-remove]');
    if (!btn) return;
    stages.splice(Number(btn.closest('li')!.dataset.i), 1);
    draw();
  });
  form.querySelector('[data-add-stage]')!.addEventListener('click', () => {
    stages.splice(Math.max(stages.length - 1, 0), 0, { id: uid(), name: newStageName(stages) });
    draw();
  });
  form.querySelector('[data-delete]')?.addEventListener('click', () => {
    if (!app || !confirm(`「${app.company}」の応募を削除します。関連するタスクも消えます。よろしいですか？`)) return;
    deleteApp(app.id);
    close();
    env.rerender();
    toast(env, '応募を削除しました');
  });
  wireNeed(form);
  withValidate(form, () => {
    if (!val(form, 'company')) return '社名を入れてください';
    if (stages.some((s) => !s.name)) return '段階の名前が空のものがあります';
    return needError(form);
  });

  if (!(await done)) return;
  const fields = { company: val(form, 'company'), dept: val(form, 'dept'), role: val(form, 'role'), note: (form.elements.namedItem('note') as HTMLTextAreaElement).value.trim() };
  if (app) {
    editApp(app.id, fields, stages);
    toast(env, '保存しました');
  } else {
    const created = addApp(fields, stages.map((s) => s.name));
    needToTask(form, created.id);
    toast(env, `「${fields.company}」を追加しました`);
  }
  env.rerender();
}

/* ---------- 段階を進めたときの案内（日時と期限の入力を促す） ---------- */

export async function openStageSheet(env: CareerEnv, appId: string, opts: { justAdvanced: boolean }): Promise<void> {
  const app = loadCareer().apps.find((a) => a.id === appId);
  if (!app) return;
  const stage = app.stages[app.current];
  const offer = app.outcome === 'offer';
  const title = offer ? `${esc(app.company)}：内定です！` : opts.justAdvanced ? `${esc(app.company)}：${esc(stage.name)}に進みました` : `${esc(app.company)}：${esc(stage.name)}の予定`;
  const body = offer
    ? `<p class="small">おめでとうございます。内定の回答には期限があることがほとんどです。期限を入れておきましょう。</p>
       ${needFields(env, { defaultTitle: {}, fixed: { kind: 'reply', title: '内定の回答' } })}`
    : `<div class="fld"><span>${esc(stage.name)}の日時（面接など）</span>
         <input type="datetime-local" name="schedule" value="${stage.schedule ?? ''}" />
         <p class="small muted">まだ決まっていなければ空のままで大丈夫です。</p>
       </div>
       ${needFields(env, { defaultTitle: { reply: `${stage.name}の日程の回答`, webtest: '', docs: '書類の提出', other: '' } })}`;
  const { form, done } = sheet(title, body);
  wireNeed(form);
  withValidate(form, () => needError(form));
  if (!(await done)) return;
  if (!offer) setSchedule(app.id, app.current, val(form, 'schedule') || undefined);
  needToTask(form, app.id);
  env.rerender();
}

/* ---------- タスクの追加・編集 ---------- */

export async function openTaskSheet(env: CareerEnv, opts: { task?: CareerTask; appId?: string; focusDue?: boolean; kind?: TaskKind } = {}): Promise<void> {
  const t = opts.task;
  const career = loadCareer();
  const apps = career.apps.filter((a) => a.outcome === 'active' || a.outcome === 'offer' || a.id === t?.appId || a.id === opts.appId);
  const appId = t?.appId ?? opts.appId ?? '';
  const kind = t?.kind ?? opts.kind ?? 'webtest';
  const kinds: TaskKind[] = ['webtest', 'reply', 'docs', 'other'];
  const body = `
    <div class="choice-chips">${kinds.map((k) => `<label><input type="radio" name="kind" value="${k}"${k === kind ? ' checked' : ''} /><span>${KIND_LABEL[k]}</span></label>`).join('')}</div>
    <label class="fld" data-cert-row ${kind === 'webtest' ? '' : 'hidden'}><span>テストの種類</span>${certSelect(env, t?.certId)}</label>
    <label class="fld"><span>内容・メモ</span><input name="title" maxlength="60" value="${esc(t?.title === 'WEBテストの受検' ? '' : (t?.title ?? ''))}" placeholder="例: 日程の回答、推薦状の提出" /></label>
    <label class="fld"><span>応募先</span><select name="appId"><option value="">（応募に結びつけない）</option>${apps
      .map((a) => `<option value="${a.id}"${a.id === appId ? ' selected' : ''}>${esc(a.company)}${a.role ? `（${esc(a.role)}）` : ''}</option>`)
      .join('')}</select></label>
    ${dueInputs(t?.due, Boolean(t && !t.due))}
    ${t ? '<button type="button" class="btn btn-danger btn-sm" data-delete>この対応を削除</button>' : ''}`;
  const { form, done, close } = sheet(t ? '対応を編集' : opts.kind === 'webtest' ? 'WEBテストを追加' : '対応が必要なことを追加', body);
  form.querySelectorAll<HTMLInputElement>('input[name="kind"]').forEach((r) =>
    r.addEventListener('change', () => {
      form.querySelector<HTMLElement>('[data-cert-row]')!.hidden = r.value !== 'webtest';
    }),
  );
  const due = form.elements.namedItem('due') as HTMLInputElement;
  const unknown = form.elements.namedItem('dueUnknown') as HTMLInputElement;
  due.addEventListener('input', () => {
    if (due.value) unknown.checked = false;
  });
  unknown.addEventListener('change', () => {
    if (unknown.checked) due.value = '';
  });
  if (opts.focusDue) setTimeout(() => due.focus(), 50);
  form.querySelector('[data-delete]')?.addEventListener('click', () => {
    if (!t) return;
    deleteTask(t.id);
    close();
    env.rerender();
    toast(env, '対応を削除しました');
  });
  withValidate(form, () => {
    const k = form.querySelector<HTMLInputElement>('input[name="kind"]:checked')?.value;
    if (k !== 'webtest' && !val(form, 'title')) return '内容を入れてください';
    if (!val(form, 'due') && !checked(form, 'dueUnknown')) return '期限を入れるか、「未定」にチェックを入れてください';
    return null;
  });
  if (!(await done)) return;
  const k = (form.querySelector<HTMLInputElement>('input[name="kind"]:checked')?.value ?? 'other') as TaskKind;
  saveTask({ id: t?.id, appId: val(form, 'appId') || undefined, kind: k, title: val(form, 'title'), certId: k === 'webtest' ? val(form, 'certId') : undefined, due: val(form, 'due') || undefined, doneAt: t?.doneAt });
  env.rerender();
  toast(env, t ? '保存しました' : '追加しました');
}

/* ---------- やることの一覧 ---------- */

export function agendaHtml(env: CareerEnv, c: CareerData, limit?: number): string {
  const items = agenda(c);
  if (!items.length) return '<p class="muted small agenda-empty">いまのところ、やることはありません。応募に「WEBテスト 未受験」などのステータスを付けると、ここに出ます。</p>';
  const shown = limit ? items.slice(0, limit) : items;
  const rows = shown.map((it) => {
    if (it.kind === 'schedule') {
      const s = it.app!.stages[it.stageIndex!];
      return `<li class="agenda-item is-schedule">
        <span class="agenda-icon" aria-hidden="true">📅</span>
        <div class="agenda-main">
          <p class="agenda-title"><span class="nowrap">${appLabel(it.app)}</span> <span class="nowrap">${esc(s.name)}</span></p>
          <p class="small agenda-when">${fmtWhen(it.when)} ${dueBadge(it.when)}</p>
        </div>
        <button type="button" class="btn btn-sm btn-ghost" data-act="schedule" data-app="${it.app!.id}">変更</button>
      </li>`;
    }
    const t = it.task!;
    const cert = t.kind === 'webtest' ? env.certs.find((x) => x.id === t.certId) : undefined;
    const when = t.due ? `${fmtWhen(t.due)}まで ${dueBadge(t.due)}` : '<button type="button" class="due due-unset" data-act="task-due" data-task="' + t.id + '">期限未定・入れる</button>';
    const text = taskText(env, t);
    return `<li class="agenda-item">
      <span class="agenda-icon" aria-hidden="true">${t.kind === 'webtest' ? '📝' : '✉️'}</span>
      <div class="agenda-main">
        <p class="agenda-title">${it.app ? `<span class="nowrap">${appLabel(it.app)}</span> ` : ''}${statusPill(t)}</p>
        ${text ? `<p class="small agenda-text">${text}</p>` : ''}
        <p class="small agenda-when">${when}</p>
        <div class="agenda-btns">
          <button type="button" class="btn btn-sm btn-done" data-act="task-done" data-task="${t.id}">${DONE_LABEL[t.kind]}にする</button>
          ${cert ? `<a class="btn btn-sm" href="${env.base}/certs/${cert.id}/">対策する</a>` : ''}
          <button type="button" class="btn btn-sm btn-ghost" data-act="task-edit" data-task="${t.id}">編集</button>
        </div>
      </div>
    </li>`;
  });
  const more = limit && items.length > limit ? `<p class="small more"><a href="${env.base}/career/#agenda">ほか ${items.length - limit} 件を見る</a></p>` : '';
  return `<ul class="agenda">${rows.join('')}</ul>${more}`;
}

/* ---------- 応募カード ---------- */

const OUTCOME_TAG: Record<string, string> = {
  offer: '<span class="tag tag-success">内定</span>',
  rejected: '<span class="tag tag-danger">不合格</span>',
  declined: '<span class="tag">辞退</span>',
};

export function appCardHtml(env: CareerEnv, a: Application, tasks: CareerTask[]): string {
  const stage = a.stages[a.current];
  const active = a.outcome === 'active';
  const chips = a.stages
    .map((s, i) => {
      const state = i < a.current ? 'done' : i === a.current ? (a.outcome === 'rejected' || a.outcome === 'declined' ? 'stopped' : 'current') : 'todo';
      return `<li><button type="button" class="stage-chip is-${state}" data-act="stage" data-app="${a.id}" data-i="${i}" aria-label="${esc(s.name)}${state === 'current' ? '（いまの段階）' : ''}に移す">${state === 'done' ? '✓ ' : ''}${esc(s.name)}</button></li>`;
    })
    .join('');
  const sub = [a.dept, a.role].filter(Boolean).map(esc).join(' ・ ');
  const schedule = active
    ? stage.schedule
      ? `<p class="small app-line">📅 ${esc(stage.name)}：${fmtWhen(stage.schedule)} <button type="button" class="link-btn" data-act="schedule" data-app="${a.id}">変更</button></p>`
      : isLast(a) || a.current === 0
        ? ''
        : `<p class="small app-line muted">📅 ${esc(stage.name)}の日時：未定 <button type="button" class="link-btn" data-act="schedule" data-app="${a.id}">入れる</button></p>`
    : '';
  const open = tasks.filter((t) => t.appId === a.id && !t.doneAt);
  const taskList = open.length
    ? `<ul class="app-tasks">${open
        .map(
          (t) => {
            const text = taskText(env, t);
            return `<li>
            <button type="button" class="status-edit" data-act="task-edit" data-task="${t.id}" aria-label="編集">${statusPill(t)}${text ? ` <span class="small">${text}</span>` : ''}</button>
            ${t.due ? `<span class="small nowrap">${fmtWhen(t.due)}まで</span> ${dueBadge(t.due)}` : `<button type="button" class="due due-unset" data-act="task-due" data-task="${t.id}">期限未定・入れる</button>`}
            <button type="button" class="btn btn-sm btn-done" data-act="task-done" data-task="${t.id}">${DONE_LABEL[t.kind]}</button></li>`;
          },
        )
        .join('')}</ul>`
    : '';
  const next = a.stages[a.current + 1];
  const actions = active
    ? `<button type="button" class="btn btn-primary btn-next" data-act="next" data-app="${a.id}">${esc(next.name)}へ進む</button>
       <button type="button" class="btn btn-sm btn-outline-danger" data-act="rejected" data-app="${a.id}">不合格</button>
       <button type="button" class="btn btn-sm" data-act="declined" data-app="${a.id}">辞退</button>`
    : a.outcome === 'offer'
      ? `<button type="button" class="btn btn-sm" data-act="declined" data-app="${a.id}">内定を辞退</button>
         <button type="button" class="btn btn-sm btn-ghost" data-act="reopen" data-app="${a.id}">選考中に戻す</button>`
      : `<button type="button" class="btn btn-sm btn-ghost" data-act="reopen" data-app="${a.id}">選考中に戻す</button>`;
  return `<article class="card app-card is-${a.outcome}" id="app-${a.id}">
    <header class="app-head">
      <div class="app-title">
        <h3>${esc(a.company)} ${OUTCOME_TAG[a.outcome] ?? ''}</h3>
        ${sub ? `<p class="small muted">${sub}</p>` : ''}
      </div>
      <button type="button" class="btn btn-sm btn-ghost" data-act="edit" data-app="${a.id}">編集</button>
    </header>
    <ol class="stage-bar">${chips}</ol>
    ${schedule}
    ${taskList}
    ${a.note ? `<p class="small app-note">${esc(a.note)}</p>` : ''}
    <div class="app-actions">${actions}
      <button type="button" class="btn btn-sm btn-ghost" data-act="add-webtest" data-app="${a.id}">＋WEBテスト</button>
      <button type="button" class="btn btn-sm btn-ghost" data-act="add-task" data-app="${a.id}">＋対応</button>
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
    if (!btn || btn.dataset.act === 'task-toggle') return;
    const c = loadCareer();
    const task = c.tasks.find((t) => t.id === btn.dataset.task);
    const app = c.apps.find((a) => a.id === (btn.dataset.app ?? task?.appId));
    switch (btn.dataset.act) {
      case 'next':
        if (!app) return;
        advance(app.id);
        env.rerender();
        toast(env, `${app.company}：${app.stages[app.current + 1]?.name ?? ''}に進めました`);
        openStageSheet(env, app.id, { justAdvanced: true });
        break;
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
      case 'stage': {
        if (!app) return;
        const i = Number(btn.dataset.i);
        if (i === app.current && app.outcome !== 'rejected' && app.outcome !== 'declined') {
          openStageSheet(env, app.id, { justAdvanced: false });
          return;
        }
        setStage(app.id, i);
        env.rerender();
        toast(env, `${app.company}：${app.stages[i].name}にしました`);
        break;
      }
      case 'schedule':
        if (app) openStageSheet(env, app.id, { justAdvanced: false });
        break;
      case 'edit':
        if (app) openAppSheet(env, app);
        break;
      case 'add-task':
        openTaskSheet(env, { appId: app?.id, kind: 'reply' });
        break;
      case 'add-webtest':
        openTaskSheet(env, { appId: app?.id, kind: 'webtest' });
        break;
      case 'task-done':
        if (!task) return;
        toggleTask(task.id);
        env.rerender();
        toast(env, `${app ? `${app.company}：` : ''}${task.kind === 'webtest' ? 'WEBテストを' : ''}${DONE_LABEL[task.kind]}にしました`);
        break;
      case 'task-edit':
        if (task) openTaskSheet(env, { task });
        break;
      case 'task-due':
        if (task) openTaskSheet(env, { task, focusDue: true });
        break;
    }
  });
  root.addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    if (input.dataset.act !== 'task-toggle') return;
    const t = loadCareer().tasks.find((x) => x.id === input.dataset.task);
    if (!t) return;
    toggleTask(t.id);
    // 完了の印を少し見せてから消す
    input.closest('li')?.classList.add('is-done');
    setTimeout(() => {
      env.rerender();
      toast(env, `「${t.title}」を完了にしました`);
    }, 350);
  });
}
