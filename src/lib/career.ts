/**
 * 転職活動（応募・選考の段階・タスク）のデータ操作。
 * 保存は学習記録と同じ場所（この端末の中だけ）。
 */
import { loadProgress, todayKey, update, type Application, type CareerData, type CareerTask, type Outcome, type Stage } from './storage';

export const DEFAULT_STAGES = ['書類', '一次', '二次', '内定'];
/** 段階を追加するときの名前の候補 */
const STAGE_NAMES = ['一次', '二次', '三次', '四次', '最終', '適性検査', 'カジュアル面談'];

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const now = () => new Date().toISOString();

export function loadCareer(): CareerData {
  return loadProgress().career;
}

/* ---------- 元に戻す（直前の 1 操作） ---------- */
let snapshot: CareerData | null = null;

function mutate(fn: (c: CareerData) => void): void {
  update((d) => {
    snapshot = JSON.parse(JSON.stringify(d.career)) as CareerData;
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

export function newStageName(stages: Stage[]): string {
  const used = new Set(stages.map((s) => s.name));
  return STAGE_NAMES.find((n) => !used.has(n)) ?? `${stages.length}次`;
}

export function addApp(fields: Pick<Application, 'company' | 'dept' | 'role' | 'note'>, stageNames = DEFAULT_STAGES): Application {
  const app: Application = {
    id: uid(),
    ...fields,
    stages: stageNames.map((name) => ({ id: uid(), name })),
    current: 0,
    outcome: 'active',
    createdAt: now(),
    updatedAt: now(),
  };
  app.stages[0].at = now();
  mutate((c) => {
    c.apps.unshift(app);
  });
  return app;
}

export function editApp(id: string, fields: Pick<Application, 'company' | 'dept' | 'role' | 'note'>, stages: Stage[]): void {
  withApp(id, (a) => {
    Object.assign(a, fields);
    const curId = a.stages[a.current]?.id;
    a.stages = stages.length ? stages : a.stages;
    const idx = a.stages.findIndex((s) => s.id === curId);
    a.current = idx >= 0 ? idx : Math.min(a.current, a.stages.length - 1);
    if (a.outcome === 'offer' && a.current !== a.stages.length - 1) a.outcome = 'active';
  });
}

export function deleteApp(id: string): void {
  mutate((c) => {
    c.apps = c.apps.filter((a) => a.id !== id);
    c.tasks = c.tasks.filter((t) => t.appId !== id);
  });
}

export const isLast = (a: Application) => a.current >= a.stages.length - 1;

/** 次の段階へ進める。最後の段階（内定）に着いたら内定にする */
export function advance(id: string): void {
  withApp(id, (a) => {
    if (a.outcome !== 'active' || isLast(a)) return;
    a.current += 1;
    a.stages[a.current].at = now();
    if (isLast(a)) {
      a.outcome = 'offer';
      a.outcomeAt = now();
    }
  });
}

/** 段階を直接選ぶ（押し間違いの修正用） */
export function setStage(id: string, index: number): void {
  withApp(id, (a) => {
    if (index < 0 || index >= a.stages.length) return;
    a.current = index;
    a.stages[index].at ??= now();
    for (let i = index + 1; i < a.stages.length; i++) delete a.stages[i].at;
    // 不合格・辞退の応募でも、段階を選んだら選考中（最後の段階なら内定）に戻す
    if (isLast(a)) {
      a.outcome = 'offer';
      a.outcomeAt = now();
    } else if (a.outcome !== 'active') {
      a.outcome = 'active';
      delete a.outcomeAt;
    }
  });
}

export function setOutcome(id: string, outcome: Outcome): void {
  withApp(id, (a) => {
    a.outcome = outcome;
    if (outcome === 'active') delete a.outcomeAt;
    else a.outcomeAt = now();
    if (outcome === 'active' && isLast(a) && a.current > 0) {
      // 内定を取り消して選考に戻すときは、1 つ前の段階に戻す
      delete a.stages[a.current].at;
      a.current -= 1;
    }
  });
  // 終わった応募の未完了タスクは、そのまま残す（本人が消すか完了にする）
}

export function setSchedule(id: string, stageIndex: number, schedule: string | undefined): void {
  withApp(id, (a) => {
    const s = a.stages[stageIndex];
    if (!s) return;
    if (schedule) s.schedule = schedule;
    else delete s.schedule;
  });
}

/* ---------- タスク ---------- */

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
    }
    else c.tasks.push(next);
  });
  // WEB テストの期限は、学習サイトの「受検予定日」にも入れる（未設定か、より遅い日のときだけ）
  if (task.kind === 'webtest' && task.certId && task.due && !task.doneAt) {
    update((d) => {
      const plan = (d.plans[task.certId!] ??= {});
      if (!plan.passedDate && (!plan.targetDate || plan.targetDate > task.due!)) plan.targetDate = task.due;
    });
  }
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
  kind: 'task' | 'schedule';
  task?: CareerTask;
  app?: Application;
  stageIndex?: number;
}

/** やること（未完了のタスクと、今日以降の面接などの予定）。期限の近い順、未定は最後 */
export function agenda(c: CareerData): AgendaItem[] {
  const today = todayKey();
  const appOf = (id?: string) => c.apps.find((a) => a.id === id);
  const items: AgendaItem[] = [];
  for (const t of c.tasks) {
    if (t.doneAt) continue;
    items.push({ key: `t-${t.id}`, when: t.due ?? '', kind: 'task', task: t, app: appOf(t.appId) });
  }
  for (const a of c.apps) {
    if (a.outcome !== 'active') continue;
    const s = a.stages[a.current];
    if (s?.schedule && s.schedule.slice(0, 10) >= today) items.push({ key: `s-${s.id}`, when: s.schedule, kind: 'schedule', app: a, stageIndex: a.current });
  }
  return items.sort((x, y) => (!x.when ? 1 : !y.when ? -1 : x.when.localeCompare(y.when)));
}

export function counts(c: CareerData) {
  const by = (o: Outcome) => c.apps.filter((a) => a.outcome === o).length;
  // 選考中の応募が、いまどの段階にいるか（段階の順に並べる）
  const map = new Map<string, { name: string; count: number; order: number }>();
  for (const a of c.apps) {
    if (a.outcome !== 'active') continue;
    const name = a.stages[a.current]?.name ?? '';
    const e = map.get(name) ?? { name, count: 0, order: a.current };
    e.count += 1;
    e.order = Math.min(e.order, a.current);
    map.set(name, e);
  }
  const stageCounts = [...map.values()].sort((x, y) => x.order - y.order);
  return { total: c.apps.length, active: by('active'), offer: by('offer'), rejected: by('rejected'), declined: by('declined'), stageCounts };
}
