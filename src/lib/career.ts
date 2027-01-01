/**
 * 転職活動（応募・選考のステータス・対応）のデータ操作。
 * 保存は学習記録と同じ場所（この端末の中だけ）。
 *
 * 応募は「段階」（書類・WEBテスト・一次面接…）の並びを持ち、
 * 段階ごとに細かいステータス（応募待ち → 結果待ち など）を順に進める。
 */
import { loadProgress, todayKey, update, type Application, type CareerData, type CareerTask, type Outcome, type Stage, type StageType } from './storage';

/** ステータスが誰の番か。me = 自分がやること、them = 先方待ち、event = 面接などの予定、done = 完了 */
export type Owner = 'me' | 'them' | 'event' | 'done';

export interface StepDef {
  label: string;
  owner: Owner;
  /** 次のステータスへ進めるボタンの文言 */
  action: string;
  /** このステータスに入ったときに聞くこと */
  ask?: 'due' | 'webtest' | 'schedule';
}

export const STEPS: Record<StageType, StepDef[]> = {
  docs: [
    { label: '応募待ち', owner: 'me', action: '応募した', ask: 'due' },
    { label: '結果待ち', owner: 'them', action: '通過した' },
  ],
  webtest: [
    { label: '受験待ち', owner: 'me', action: '受験した', ask: 'webtest' },
    { label: '結果待ち', owner: 'them', action: '通過した' },
  ],
  interview: [
    { label: '日程調整待ち（先方）', owner: 'them', action: '候補日が届いた' },
    { label: '日程回答待ち（自分）', owner: 'me', action: '日程を回答した', ask: 'due' },
    { label: '面接待ち', owner: 'event', action: '面接を受けた', ask: 'schedule' },
    { label: '結果待ち', owner: 'them', action: '通過した' },
  ],
  other: [
    { label: '対応待ち', owner: 'me', action: '対応した', ask: 'due' },
    { label: '結果待ち', owner: 'them', action: '通過した' },
  ],
  offer: [
    { label: '回答待ち', owner: 'me', action: '回答した', ask: 'due' },
    { label: '回答済み', owner: 'done', action: '' },
  ],
};

export const TYPE_LABEL: Record<StageType, string> = { docs: '書類', webtest: 'WEBテスト', interview: '面接', other: 'その他', offer: '内定' };

export const DEFAULT_STAGES: { name: string; type: StageType }[] = [
  { name: '書類', type: 'docs' },
  { name: 'WEBテスト', type: 'webtest' },
  { name: '一次面接', type: 'interview' },
  { name: '二次面接', type: 'interview' },
  { name: '内定', type: 'offer' },
];
/** 段階を追加するときの名前の候補 */
const INTERVIEW_NAMES = ['一次面接', '二次面接', '三次面接', '四次面接', '最終面接'];

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const now = () => new Date().toISOString();

/** 古い記録（種類のない段階）の種類を名前から決める */
export function stageType(s: Stage, index: number, total: number): StageType {
  if (s.type) return s.type;
  if (index === total - 1 || s.name.includes('内定')) return 'offer';
  if (index === 0 && s.name.includes('書類')) return 'docs';
  if (/WEB|ＷＥＢ|テスト|適性|SPI|玉手箱/i.test(s.name)) return 'webtest';
  return 'interview';
}

function normalizeApp(a: Application): Application {
  a.stages.forEach((s, i) => (s.type = stageType(s, i, a.stages.length)));
  const steps = STEPS[a.stages[a.current]?.type ?? 'other'];
  a.step = Math.min(Math.max(a.step ?? 0, 0), steps.length - 1);
  return a;
}

export function loadCareer(): CareerData {
  const c = loadProgress().career;
  c.apps.forEach(normalizeApp);
  return c;
}

/* ---------- ステータスの読み取り ---------- */

export function stepsOf(a: Application, stageIndex = a.current): StepDef[] {
  const s = a.stages[stageIndex];
  return STEPS[s ? stageType(s, stageIndex, a.stages.length) : 'other'];
}

export function currentStep(a: Application): StepDef {
  return stepsOf(a)[a.step ?? 0] ?? stepsOf(a)[0];
}

/** 「一次面接：日程調整待ち（先方）」のようなステータスの文言 */
export function statusText(a: Application): string {
  if (a.outcome === 'rejected') return `${a.stages[a.current]?.name ?? ''}で不合格`;
  if (a.outcome === 'declined') return `${a.stages[a.current]?.name ?? ''}で辞退`;
  return `${a.stages[a.current]?.name ?? ''}：${currentStep(a).label}`;
}

/** 自分がやらないといけないステータスか */
export function isMyTurn(a: Application): boolean {
  return (a.outcome === 'active' || a.outcome === 'offer') && currentStep(a).owner === 'me';
}

/** 全段階を通した、細かいステータスの一覧（ステータスバーと「状況を選ぶ」で使う） */
export function allSteps(a: Application): { stage: number; step: number; def: StepDef }[] {
  return a.stages.flatMap((_, i) => stepsOf(a, i).map((def, j) => ({ stage: i, step: j, def })));
}

export function progressIndex(a: Application): number {
  return allSteps(a).findIndex((x) => x.stage === a.current && x.step === (a.step ?? 0));
}

/** 次に進めたときのステータス（なければ null） */
export function nextPosition(a: Application): { stage: number; step: number } | null {
  const list = allSteps(a);
  const i = progressIndex(a);
  return list[i + 1] ? { stage: list[i + 1].stage, step: list[i + 1].step } : null;
}

/** 1 つ前のステータス。不合格・辞退のときは「選考中に戻す」なので今の位置 */
export function prevPosition(a: Application): { stage: number; step: number } | null {
  if (a.outcome === 'rejected' || a.outcome === 'declined') return { stage: a.current, step: a.step ?? 0 };
  const list = allSteps(a);
  const i = progressIndex(a);
  return i > 0 ? { stage: list[i - 1].stage, step: list[i - 1].step } : null;
}

/* ---------- 元に戻す（直前の 1 操作） ---------- */
let snapshot: CareerData | null = null;

function mutate(fn: (c: CareerData) => void): void {
  update((d) => {
    snapshot = JSON.parse(JSON.stringify(d.career)) as CareerData;
    d.career.apps.forEach(normalizeApp);
    fn(d.career);
  });
}

export function canUndo(): boolean {
  return snapshot !== null;
}

export function undo(): void {
  if (!snapshot) return;
  const prev = snapshot;
  snapshot = null;
  update((d) => {
    d.career = prev;
  });
}

function withApp(id: string, fn: (a: Application) => void): void {
  mutate((c) => {
    const a = c.apps.find((x) => x.id === id);
    if (!a) return;
    fn(a);
    a.updatedAt = now();
  });
}

/* ---------- 応募 ---------- */

export function newStage(stages: Stage[], type: StageType): Stage {
  const used = new Set(stages.map((s) => s.name));
  const name =
    type === 'interview'
      ? (INTERVIEW_NAMES.find((n) => !used.has(n)) ?? '面接')
      : type === 'webtest'
        ? used.has('WEBテスト')
          ? 'WEBテスト（2回目）'
          : 'WEBテスト'
        : TYPE_LABEL[type];
  return { id: uid(), name, type };
}

type AppFields = Pick<Application, 'company' | 'dept' | 'role' | 'note'>;

/** いまのステータスに移す（段階の日付・面接日時も整える） */
function moveTo(a: Application, stage: number, step: number): void {
  if (stage !== a.current) {
    a.stages[stage].at ??= now();
    for (let i = stage + 1; i < a.stages.length; i++) delete a.stages[i].at;
  }
  a.current = stage;
  a.step = step;
  delete a.due;
  if (stepsOf(a)[step]?.owner === 'done' || stageType(a.stages[stage], stage, a.stages.length) === 'offer') {
    a.outcome = 'offer';
    a.outcomeAt ??= now();
  } else {
    a.outcome = 'active';
    delete a.outcomeAt;
  }
}

export function addApp(fields: AppFields, stages: Stage[], start: { stage: number; step: number } = { stage: 0, step: 0 }): Application {
  const app: Application = {
    id: uid(),
    ...fields,
    stages: stages.map((s) => ({ ...s })),
    current: 0,
    step: 0,
    outcome: 'active',
    createdAt: now(),
    updatedAt: now(),
  };
  app.stages[0].at = now();
  moveTo(app, start.stage, start.step);
  mutate((c) => {
    c.apps.unshift(app);
  });
  return app;
}

export function editApp(id: string, fields: AppFields, stages: Stage[], pos?: { stage: number; step: number }): void {
  withApp(id, (a) => {
    Object.assign(a, fields);
    const curId = a.stages[a.current]?.id;
    a.stages = stages.length ? stages : a.stages;
    const idx = a.stages.findIndex((s) => s.id === curId);
    if (pos) moveTo(a, pos.stage, pos.step);
    else if (idx >= 0) a.current = idx;
    else moveTo(a, Math.min(a.current, a.stages.length - 1), 0);
    normalizeApp(a);
  });
}

export function deleteApp(id: string): void {
  mutate((c) => {
    c.apps = c.apps.filter((a) => a.id !== id);
    c.tasks = c.tasks.filter((t) => t.appId !== id);
  });
}

/** 次のステータスへ進める */
export function advance(id: string): void {
  withApp(id, (a) => {
    if (a.outcome !== 'active' && a.outcome !== 'offer') return;
    const next = nextPosition(a);
    if (next) moveTo(a, next.stage, next.step);
  });
}

/** ステータスを直接選ぶ（飛ばす・押し間違いの修正） */
/** ステータスを 1 つ戻す（不合格・辞退なら選考中に戻す） */
export function goBack(id: string): void {
  withApp(id, (a) => {
    const p = prevPosition(a);
    if (p) moveTo(a, p.stage, p.step);
  });
}

export function setPosition(id: string, stage: number, step = 0): void {
  withApp(id, (a) => {
    if (stage < 0 || stage >= a.stages.length) return;
    moveTo(a, stage, step);
  });
}

export function setOutcome(id: string, outcome: Outcome): void {
  withApp(id, (a) => {
    if (outcome === 'active') {
      moveTo(a, a.current, a.step ?? 0);
      if (a.outcome === 'offer' && a.current > 0) moveTo(a, a.current - 1, stepsOf(a, a.current - 1).length - 1);
      return;
    }
    a.outcome = outcome;
    a.outcomeAt = now();
  });
}

/** いまのステータスの期限・面接日時・WEB テストの科目を入れる */
export function setStatusDetail(id: string, detail: { due?: string; schedule?: string; certId?: string }): void {
  withApp(id, (a) => {
    const s = a.stages[a.current];
    if ('due' in detail) {
      if (detail.due) a.due = detail.due;
      else delete a.due;
    }
    if ('schedule' in detail) {
      if (detail.schedule) s.schedule = detail.schedule;
      else delete s.schedule;
    }
    if ('certId' in detail) {
      if (detail.certId) s.certId = detail.certId;
      else delete s.certId;
    }
  });
  // WEB テストの期限は、学習サイトの「受検予定日」にも入れる（未設定か、より遅い日のときだけ）
  const a = loadCareer().apps.find((x) => x.id === id);
  const s = a?.stages[a.current];
  if (a?.due && s?.type === 'webtest' && s.certId) {
    update((d) => {
      const plan = (d.plans[s.certId!] ??= {});
      if (!plan.passedDate && (!plan.targetDate || plan.targetDate > a.due!)) plan.targetDate = a.due;
    });
  }
}

/* ---------- ステータスとは別の対応（メモ的なやること） ---------- */

export function saveTask(task: Omit<CareerTask, 'id' | 'createdAt'> & { id?: string }): void {
  mutate((c) => {
    const { id, ...fields } = task;
    const existing = id ? c.tasks.find((t) => t.id === id) : undefined;
    const next = { ...(existing ?? { id: uid(), createdAt: now() }), ...fields } as CareerTask;
    if (!next.due) delete next.due;
    if (next.kind !== 'webtest') delete next.certId;
    if (!next.appId) delete next.appId;
    if (existing) {
      for (const k of ['due', 'certId', 'appId'] as const) if (!(k in next)) delete existing[k];
      Object.assign(existing, next);
    } else c.tasks.push(next);
  });
}

export function toggleTask(id: string): void {
  mutate((c) => {
    const t = c.tasks.find((x) => x.id === id);
    if (!t) return;
    if (t.doneAt) delete t.doneAt;
    else t.doneAt = now();
  });
}

export function deleteTask(id: string): void {
  mutate((c) => {
    c.tasks = c.tasks.filter((t) => t.id !== id);
  });
}

/* ---------- 集計 ---------- */

export interface AgendaItem {
  key: string;
  /** 並べ替え用（YYYY-MM-DD または YYYY-MM-DDTHH:mm。未定は空） */
  when: string;
  kind: 'mine' | 'schedule' | 'task';
  app?: Application;
  task?: CareerTask;
}

/**
 * やること: 自分の番のステータス・面接の予定・別の対応。
 * 自分の番を先に、それぞれ期限の近い順（未定は最後）。
 */
export function agenda(c: CareerData): AgendaItem[] {
  const today = todayKey();
  const items: AgendaItem[] = [];
  for (const a of c.apps) {
    if (a.outcome !== 'active' && a.outcome !== 'offer') continue;
    const step = currentStep(a);
    if (step.owner === 'me') items.push({ key: `m-${a.id}`, when: a.due ?? '', kind: 'mine', app: a });
    const s = a.stages[a.current];
    if (step.owner === 'event' && (!s.schedule || s.schedule.slice(0, 10) >= today)) items.push({ key: `s-${a.id}`, when: s.schedule ?? '', kind: 'schedule', app: a });
  }
  for (const t of c.tasks) {
    if (t.doneAt) continue;
    items.push({ key: `t-${t.id}`, when: t.due ?? '', kind: 'task', task: t, app: c.apps.find((a) => a.id === t.appId) });
  }
  const rank = (x: AgendaItem) => (x.kind === 'schedule' ? 1 : 0);
  return items.sort((x, y) => rank(x) - rank(y) || (!x.when ? 1 : !y.when ? -1 : x.when.localeCompare(y.when)));
}

export function counts(c: CareerData) {
  const by = (o: Outcome) => c.apps.filter((a) => a.outcome === o).length;
  const live = c.apps.filter((a) => a.outcome === 'active' || a.outcome === 'offer');
  return {
    total: c.apps.length,
    active: by('active'),
    offer: by('offer'),
    rejected: by('rejected'),
    declined: by('declined'),
    mine: live.filter((a) => currentStep(a).owner === 'me').length,
    waiting: live.filter((a) => currentStep(a).owner === 'them').length,
    events: live.filter((a) => currentStep(a).owner === 'event').length,
  };
}
