'use client';

import { useState } from 'react';
import { CalendarPlus, ChevronDown, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  fyMonths,
  fyStartYear,
  formatNumber,
  formatRate,
  krProgress,
  pad,
  daysInMonth,
  worst,
  type GoalContext,
  type KrProgress,
} from '@/lib/goals-calc';
import { chartCard, goalId, PALETTE, type CanvasNote, type GoalPatchOp, type KeyResult, type Objective } from '@/lib/goals-types';
import type { Member } from '@/lib/types';
import { GoalChart } from './goal-chart';
import { ModuleSlot } from './goal-modules';
import { useGoals, type GoalsApi } from './goals-context';
import { autoCls, btnCls, Card, ColorDots, dangerCls, Empty, Field, inputCls, Modal, primaryCls, ProgressBar, StatusPill } from './ui';

export const MEASURE_NAMES: Record<KeyResult['measure'], string> = {
  kpi: 'KPI 실적 합산',
  manual: '진행 값 직접 기록',
  tasks: '연결 업무 완료 수',
};

export const NOTE_KINDS: Record<CanvasNote['kind'], string> = { cause: '원인', idea: '아이디어', action: '대응안', memo: '메모' };

export function memberNames(members: Member[], ids: string[]) {
  return ids.map((id) => members.find((member) => member.id === id)?.name ?? '').filter(Boolean);
}

/** 목표·KR을 지울 때: 연결된 업무는 남기고 연결만 풀며, 그 가지에 붙은 캔버스 메모는 지울 변경 목록으로 돌려줍니다. */
function releaseLinks(goals: GoalsApi, objectiveId: string | null, krIds: string[]): GoalPatchOp[] {
  const ids = new Set(krIds);
  for (const task of goals.data.tasks) if (task.goalKrId && ids.has(task.goalKrId)) goals.setTaskKr(task.id, null);
  return Object.values(goals.docs!.okr.notes)
    .filter((note) => (note.parentKind === 'kr' && ids.has(note.parentId)) || (note.parentKind === 'objective' && note.parentId === objectiveId))
    .map((note) => ({ path: ['notes', note.id], value: null }));
}

function fyRange(ctx: GoalContext) {
  const config = ctx.docs.config;
  const months = fyMonths(fyStartYear(ctx.today, config.fyStartMonth), config.fyStartMonth);
  return { start: `${months[0]}-01`, end: `${months[11]}-${pad(daysInMonth(months[11]))}` };
}

const CLOSED_KEY = 'snoopy:goals:okr-closed';

/** 접어 둔 목표 목록 (이 브라우저에만 기억) */
function readClosed(teamId: string) {
  try {
    const raw = window.localStorage.getItem(`${CLOSED_KEY}:${teamId}`);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : []);
  } catch {
    return new Set<string>();
  }
}

function writeClosed(teamId: string, closed: Set<string>) {
  try {
    window.localStorage.setItem(`${CLOSED_KEY}:${teamId}`, JSON.stringify([...closed]));
  } catch {
    // 저장이 막힌 브라우저에서는 이번 화면에서만 기억합니다.
  }
}

export default function GoalOkr() {
  const goals = useGoals();
  const [editingObjective, setEditingObjective] = useState<Objective | null>(null);
  const [editingKr, setEditingKr] = useState<KeyResult | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [onlyId, setOnlyId] = useState('');
  const [closed, setClosed] = useState<Set<string>>(() => (goals ? readClosed(goals.team.id) : new Set()));
  if (!goals?.docs || !goals.ctx) return null;
  const { docs, ctx, isAdmin } = goals;
  const allObjectives = Object.values(docs.okr.objectives)
    .filter((objective) => showArchived || !objective.archived)
    .sort((a, b) => a.order - b.order);
  const objectives = allObjectives.filter((objective) => !onlyId || objective.id === onlyId);
  const range = fyRange(ctx);
  const teamId = goals.team.id;
  const saveClosed = (next: Set<string>) => {
    setClosed(next);
    writeClosed(teamId, next);
  };
  const toggle = (id: string) => {
    const next = new Set(closed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    saveClosed(next);
  };
  return (
    <div className="space-y-5">
      <p className="text-sm text-[#5f6d64]">큰 꼭지(목표) → 핵심결과(KR) → 담당자 순서로 나누고, 담당자는 ‘계획 세우기’로 KR에 연결된 일정을 캘린더에 올립니다.</p>
      <div className="flex flex-wrap items-center gap-2">
        {allObjectives.length > 0 && (
          <>
            <select aria-label="목표 고르기" className={`${autoCls} max-w-64`} value={onlyId} onChange={(event) => setOnlyId(event.target.value)}>
              <option value="">목표 전체 ({allObjectives.length}개)</option>
              {allObjectives.map((objective) => (
                <option key={objective.id} value={objective.id}>
                  {objective.title}
                </option>
              ))}
            </select>
            <button type="button" className={btnCls} onClick={() => saveClosed(new Set(allObjectives.map((objective) => objective.id)))}>
              모두 접기
            </button>
            <button type="button" className={btnCls} onClick={() => saveClosed(new Set())}>
              모두 펼치기
            </button>
          </>
        )}
        <label className="ml-auto flex items-center gap-1.5 text-xs text-[#5f6d64]">
          <input type="checkbox" className="accent-[#2f6b4f]" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />
          보관한 목표 보기
        </label>
        {isAdmin && (
          <button
            type="button"
            className={primaryCls}
            onClick={() =>
              setEditingObjective({
                id: goalId('obj'),
                title: '',
                description: '',
                color: PALETTE[objectives.length % PALETTE.length],
                startDate: range.start,
                endDate: range.end,
                order: objectives.length,
                archived: false,
              })
            }
          >
            <Plus className="size-4" />
            목표 추가
          </button>
        )}
      </div>
      {objectives.length === 0 && (
        <Empty>{isAdmin ? '아직 등록한 목표가 없습니다. ‘목표 추가’로 올해의 큰 꼭지(예: 모객, 즐거움)를 만드세요.' : '아직 등록된 목표가 없습니다.'}</Empty>
      )}
      {objectives.map((objective) => (
        <ObjectiveCard
          key={objective.id}
          goals={goals}
          ctx={ctx}
          objective={objective}
          open={!closed.has(objective.id)}
          onToggle={() => toggle(objective.id)}
          onEdit={() => setEditingObjective(objective)}
          onAddKr={() =>
            setEditingKr({
              id: goalId('kr'),
              objectiveId: objective.id,
              title: '',
              assigneeIds: [],
              measure: 'kpi',
              kpiId: docs.config.primaryKpiId,
              target: 0,
              unit: docs.config.kpis[docs.config.primaryKpiId]?.unit ?? '',
              startDate: objective.startDate || range.start,
              dueDate: objective.endDate || range.end,
              manualValue: null,
              order: Object.values(docs.okr.krs).filter((kr) => kr.objectiveId === objective.id).length,
              log: {},
            })
          }
          onEditKr={setEditingKr}
        />
      ))}
      {editingObjective && <ObjectiveEditor goals={goals} objective={editingObjective} close={() => setEditingObjective(null)} />}
      {editingKr && <KrEditor goals={goals} kr={editingKr} close={() => setEditingKr(null)} />}
    </div>
  );
}

function ObjectiveCard({
  goals,
  ctx,
  objective,
  open,
  onToggle,
  onEdit,
  onAddKr,
  onEditKr,
}: {
  goals: GoalsApi;
  ctx: GoalContext;
  objective: Objective;
  open: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onAddKr: () => void;
  onEditKr: (kr: KeyResult) => void;
}) {
  const krs = Object.values(goals.docs!.okr.krs)
    .filter((kr) => kr.objectiveId === objective.id)
    .sort((a, b) => a.order - b.order);
  // 접었을 때도 한눈에 보이도록 KR 상태를 모읍니다.
  const progresses = krs.map((kr) => krProgress(ctx, kr, goals.data.tasks));
  const ratios = progresses.map((item) => item.ratio).filter((value): value is number => value !== null);
  const average = ratios.length ? ratios.reduce((sum, value) => sum + Math.min(value, 1), 0) / ratios.length : null;
  const overall = worst(progresses.map((item) => item.status));
  const risky = progresses.filter((item) => item.status === 'bad' || item.status === 'warn').length;
  return (
    <section className="overflow-hidden rounded-3xl border border-[#d8ded4] bg-white">
      <div className={`flex flex-wrap items-center gap-2 p-4 ${open ? 'border-b border-[#eef0eb]' : ''}`} style={{ borderLeft: `6px solid ${objective.color}` }}>
        <button type="button" aria-expanded={open} className="flex min-w-0 flex-1 items-start gap-2 text-left" onClick={onToggle}>
          {open ? <ChevronDown className="mt-1 size-5 shrink-0" /> : <ChevronRight className="mt-1 size-5 shrink-0" />}
          <span className="min-w-0">
            <span className="block text-lg font-black">
              {objective.title}
              {objective.archived && <span className="ml-2 text-xs text-[#8a948d]">(보관)</span>}
            </span>
            <span className="block text-xs text-[#6b756e]">
              {objective.startDate.replace(/-/g, '.')} ~ {objective.endDate.replace(/-/g, '.')}
              {objective.description ? ` · ${objective.description}` : ''}
            </span>
          </span>
        </button>
        <span className="flex flex-wrap items-center gap-1.5 text-xs text-[#6b756e]">
          KR {krs.length}개{average !== null ? ` · 평균 진행 ${formatRate(average)}` : ''}
          {overall !== 'none' && <StatusPill status={overall} />}
          {risky > 0 && <span className="font-bold text-[#b7791f]">확인 필요 {risky}</span>}
        </span>
        {goals.isAdmin && (
          <div className="ml-auto flex gap-1.5">
            <button type="button" className={btnCls} onClick={onAddKr}>
              <Plus className="size-4" />
              KR 추가
            </button>
            <button type="button" aria-label="목표 편집" className={btnCls} onClick={onEdit}>
              <Pencil className="size-4" />
            </button>
          </div>
        )}
      </div>
      {open && (
        <div className="divide-y divide-[#eef0eb]">
          {krs.length === 0 && <p className="p-4 text-sm text-[#6b756e]">핵심결과(KR)가 아직 없습니다.</p>}
          {krs.map((kr) => (
            <KrRow key={kr.id} goals={goals} ctx={ctx} kr={kr} objective={objective} onEdit={() => onEditKr(kr)} />
          ))}
        </div>
      )}
    </section>
  );
}

function KrRow({ goals, ctx, kr, objective, onEdit }: { goals: GoalsApi; ctx: GoalContext; kr: KeyResult; objective: Objective; onEdit: () => void }) {
  const [open, setOpen] = useState(false);
  const progress = krProgress(ctx, kr, goals.data.tasks);
  const names = memberNames(goals.data.members, kr.assigneeIds);
  const mine = kr.assigneeIds.includes(goals.actor.id);
  const unit = kr.measure === 'tasks' ? '건' : kr.unit;
  return (
    <div>
      <div className="grid gap-3 p-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] lg:items-center">
        <button type="button" className="flex min-w-0 items-start gap-2 text-left" onClick={() => setOpen(!open)}>
          {open ? <ChevronDown className="mt-0.5 size-4 shrink-0" /> : <ChevronRight className="mt-0.5 size-4 shrink-0" />}
          <span className="min-w-0">
            <span className="block font-bold">{kr.title}</span>
            <span className="block text-xs text-[#6b756e]">
              {names.join(', ') || '담당자 미정'} · {MEASURE_NAMES[kr.measure]} · ~{kr.dueDate.replace(/-/g, '.')}
            </span>
          </span>
        </button>
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm">
            <span className="font-black tabular-nums">{formatNumber(progress.value, unit)}</span>
            <span className="text-xs text-[#6b756e]">/ {formatNumber(progress.target, unit)}</span>
            <span className="ml-auto text-xs font-bold">{formatRate(progress.ratio)}</span>
          </div>
          <ProgressBar ratio={progress.ratio} status={progress.status} />
          {progress.elapsed !== null && <p className="text-[11px] text-[#8a948d]">기간 경과 {formatRate(progress.elapsed)}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 lg:justify-end">
          <StatusPill status={progress.status} />
          {progress.noPlan ? (
            <span className="rounded-full bg-[#f9eeda] px-2 py-0.5 text-xs font-black text-[#b7791f]">계획 없음</span>
          ) : (
            <span className="text-xs text-[#6b756e]">30일 업무 {progress.upcoming30}건</span>
          )}
          {progress.overdue > 0 && <span className="rounded-full bg-[#fbebeb] px-2 py-0.5 text-xs font-black text-[#c0392b]">지연 {progress.overdue}</span>}
          {goals.canEdit && (goals.isAdmin || mine) && (
            <button type="button" className={btnCls} onClick={() => goals.planForKr(kr.id)}>
              <CalendarPlus className="size-4" />
              계획 세우기
            </button>
          )}
          {goals.isAdmin && (
            <button type="button" aria-label="KR 편집" className={btnCls} onClick={onEdit}>
              <Pencil className="size-4" />
            </button>
          )}
        </div>
      </div>
      {open && <KrDetail goals={goals} kr={kr} objective={objective} progress={progress} canRecord={goals.canEdit && (goals.isAdmin || mine)} />}
    </div>
  );
}

function KrDetail({ goals, kr, objective, progress, canRecord }: { goals: GoalsApi; kr: KeyResult; objective: Objective; progress: KrProgress; canRecord: boolean }) {
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const [memo, setMemo] = useState('');
  const [memoKind, setMemoKind] = useState<CanvasNote['kind']>('memo');
  const logs = Object.values(kr.log).sort((a, b) => b.at.localeCompare(a.at));
  const notes = Object.values(goals.docs!.okr.notes)
    .filter((item) => item.parentKind === 'kr' && item.parentId === kr.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const tasks = [...progress.linked].sort((a, b) => a.date.localeCompare(b.date));
  const kpi = goals.docs!.config.kpis[kr.kpiId];
  return (
    <div className="space-y-4 bg-[#fafaf6] p-4">
      {progress.reasons.length > 0 && <p className="text-xs font-bold text-[#b7791f]">확인 필요: {progress.reasons.join(' · ')}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={`연결된 업무 ${tasks.length}건 (완료 ${progress.done})`}>
          {tasks.length === 0 ? (
            <p className="text-sm text-[#6b756e]">‘계획 세우기’로 이 KR에 연결된 일정을 만들거나, 업무 상세에서 KR을 연결하세요.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {tasks.map((task) => (
                <li key={task.id}>
                  <button type="button" className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-[#f2f4ef]" onClick={() => goals.openTask(task.id)}>
                    <span className="w-20 shrink-0 text-xs text-[#6b756e]">{task.date.slice(5).replace('-', '.')}</span>
                    <span className={`min-w-0 flex-1 truncate ${task.status === 'completed' ? 'text-[#8a948d] line-through' : ''}`}>{task.title}</span>
                    {task.status !== 'completed' && (task.endDate ?? task.date) < goals.ctx!.today && task.status !== 'completion_requested' && (
                      <span className="text-[11px] font-bold text-[#c0392b]">지연</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {kr.measure === 'kpi' && kpi ? (
          <Card title={`${kpi.name} 월별 추이`}>
            <GoalChart
              height={200}
              card={chartCard(`kr-${kr.id}`, kr.title, 'bar', 0, {
                kpiIds: [kpi.id],
                period: 'custom',
                from: kr.startDate,
                to: kr.dueDate,
                color: objective.color,
                showLabels: false,
              })}
            />
          </Card>
        ) : (
          <Card title="진행 기록">
            {kr.measure === 'manual' && canRecord && (
              <form
                className="mb-3 flex flex-wrap gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const parsed = Number(value.replace(/[,\s]/g, ''));
                  if (!value.trim() || !Number.isFinite(parsed)) return;
                  const id = goalId('log');
                  const now = new Date().toISOString();
                  void goals.patch(
                    'okr',
                    [
                      { path: ['krs', kr.id, 'log', id], value: { date: goals.ctx!.today, value: parsed, note: note.trim(), by: goals.actor.name, at: now } },
                      { path: ['krs', kr.id, 'manualValue'], value: parsed },
                    ],
                    '진행 값을 기록했습니다.',
                  );
                  setValue('');
                  setNote('');
                }}
              >
                <input aria-label="현재 진행 값" className={`${inputCls} w-28`} inputMode="decimal" placeholder="현재 값" value={value} onChange={(event) => setValue(event.target.value)} />
                <input aria-label="메모" className={`${inputCls} min-w-40 flex-1`} placeholder="메모 (선택)" value={note} onChange={(event) => setNote(event.target.value)} />
                <button type="submit" className={primaryCls}>
                  기록
                </button>
              </form>
            )}
            {kr.measure === 'tasks' && <p className="mb-2 text-sm text-[#5f6d64]">연결된 업무가 최종 완료되면 자동으로 올라갑니다.</p>}
            {logs.length === 0 ? (
              <p className="text-sm text-[#6b756e]">기록이 없습니다.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {logs.slice(0, 20).map((log) => (
                  <li key={log.id} className="flex gap-2">
                    <span className="w-20 shrink-0 text-xs text-[#6b756e]">{log.date.slice(5).replace('-', '.')}</span>
                    <b className="tabular-nums">{formatNumber(log.value, kr.unit)}</b>
                    <span className="min-w-0 flex-1 truncate text-[#5f6d64]">{log.note}</span>
                    <span className="text-xs text-[#8a948d]">{log.by}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>
      <Card title="문제·아이디어 메모">
        {goals.canEdit && (
          <form
            className="mb-3 flex flex-wrap gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!memo.trim()) return;
              const id = goalId('note');
              void goals.patch('okr', [
                {
                  path: ['notes', id],
                  value: { parentKind: 'kr', parentId: kr.id, kind: memoKind, text: memo.trim(), createdBy: goals.actor.name, createdAt: new Date().toISOString(), taskId: '' },
                },
              ]);
              setMemo('');
            }}
          >
            <select aria-label="메모 종류" className={`${inputCls} w-28`} value={memoKind} onChange={(event) => setMemoKind(event.target.value as CanvasNote['kind'])}>
              {(Object.keys(NOTE_KINDS) as CanvasNote['kind'][]).map((kind) => (
                <option key={kind} value={kind}>
                  {NOTE_KINDS[kind]}
                </option>
              ))}
            </select>
            <input aria-label="메모 내용" className={`${inputCls} min-w-48 flex-1`} placeholder="원인·아이디어·대응안을 적어 두세요" value={memo} onChange={(event) => setMemo(event.target.value)} />
            <button type="submit" className={btnCls}>
              추가
            </button>
          </form>
        )}
        {notes.length === 0 ? (
          <p className="text-sm text-[#6b756e]">메모가 없습니다. 캔버스에서도 볼 수 있습니다.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {notes.map((item) => (
              <li key={item.id} className="flex items-start gap-2">
                <span className="rounded-full bg-[#eef3ee] px-2 py-0.5 text-[11px] font-bold text-[#2f6b4f]">{NOTE_KINDS[item.kind]}</span>
                <span className="min-w-0 flex-1">{item.text}</span>
                <span className="text-xs text-[#8a948d]">{item.createdBy}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <ModuleSlot slot={`kr:${kr.id}`} />
    </div>
  );
}

function ObjectiveEditor({ goals, objective, close }: { goals: GoalsApi; objective: Objective; close: () => void }) {
  const [draft, setDraft] = useState(objective);
  const exists = Boolean(goals.docs!.okr.objectives[objective.id]);
  const krIds = Object.values(goals.docs!.okr.krs)
    .filter((kr) => kr.objectiveId === objective.id)
    .map((kr) => kr.id);
  return (
    <Modal title={exists ? '목표 편집' : '목표 추가'} close={close}>
      <div className="space-y-3">
        <Field label="목표 (큰 꼭지)">
          <input className={inputCls} value={draft.title} placeholder="예: 모객" onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
        </Field>
        <Field label="설명">
          <input className={inputCls} value={draft.description} placeholder="한 줄 설명 (선택)" onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="시작일">
            <input type="date" className={inputCls} value={draft.startDate} onChange={(event) => setDraft({ ...draft, startDate: event.target.value })} />
          </Field>
          <Field label="종료일">
            <input type="date" className={inputCls} value={draft.endDate} onChange={(event) => setDraft({ ...draft, endDate: event.target.value })} />
          </Field>
        </div>
        <Field label="색 (캘린더 목표 보기에 쓰임)">
          <ColorDots value={draft.color} onChange={(color) => setDraft({ ...draft, color })} colors={PALETTE} />
        </Field>
        {exists && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="accent-[#2f6b4f]" checked={draft.archived} onChange={(event) => setDraft({ ...draft, archived: event.target.checked })} />
            보관 (지난 목표를 목록에서 숨김)
          </label>
        )}
        <div className="flex flex-wrap justify-between gap-2 pt-2">
          {exists ? (
            <button
              type="button"
              className={dangerCls}
              onClick={() => {
                if (!window.confirm(`'${objective.title}' 목표와 KR ${krIds.length}개를 삭제할까요? 연결된 업무는 남고 연결만 풀립니다.`)) return;
                void goals.patch(
                  'okr',
                  [
                    { path: ['objectives', objective.id], value: null },
                    ...krIds.map((id) => ({ path: ['krs', id], value: null })),
                    ...releaseLinks(goals, objective.id, krIds),
                  ],
                  '목표를 삭제했습니다.',
                );
                close();
              }}
            >
              <Trash2 className="size-4" />
              삭제
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" className={btnCls} onClick={close}>
              취소
            </button>
            <button
              type="button"
              className={primaryCls}
              onClick={() => {
                if (!draft.title.trim()) return window.alert('목표 이름을 입력해 주세요.');
                if (draft.startDate && draft.endDate && draft.endDate < draft.startDate) return window.alert('종료일은 시작일보다 빠를 수 없습니다.');
                void goals.patch('okr', [{ path: ['objectives', draft.id], value: { ...draft, title: draft.title.trim() } }], '목표를 저장했습니다.');
                close();
              }}
            >
              저장
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function KrEditor({ goals, kr, close }: { goals: GoalsApi; kr: KeyResult; close: () => void }) {
  const [draft, setDraft] = useState(kr);
  const docs = goals.docs!;
  const exists = Boolean(docs.okr.krs[kr.id]);
  const members = goals.data.members.filter((member) => member.active);
  const kpis = Object.values(docs.config.kpis)
    .filter((kpi) => kpi.active)
    .sort((a, b) => a.order - b.order);
  const objectives = Object.values(docs.okr.objectives).sort((a, b) => a.order - b.order);
  return (
    <Modal title={exists ? 'KR 편집' : 'KR 추가'} close={close}>
      <div className="space-y-3">
        <Field label="목표">
          <select className={inputCls} value={draft.objectiveId} onChange={(event) => setDraft({ ...draft, objectiveId: event.target.value })}>
            {objectives.map((objective) => (
              <option key={objective.id} value={objective.id}>
                {objective.title}
              </option>
            ))}
          </select>
        </Field>
        <Field label="핵심결과 (KR)">
          <input className={inputCls} value={draft.title} placeholder="예: 단체 입장 연 3만 명" onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
        </Field>
        <Field label="담당자 (여러 명 가능)">
          <div className="flex flex-wrap gap-1.5">
            {members.map((member) => {
              const on = draft.assigneeIds.includes(member.id);
              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() =>
                    setDraft({ ...draft, assigneeIds: on ? draft.assigneeIds.filter((id) => id !== member.id) : [...draft.assigneeIds, member.id] })
                  }
                  className={`rounded-full border px-2.5 py-1 text-xs font-bold ${on ? 'border-[#2f6b4f] bg-[#e3eee7] text-[#245b43]' : 'border-[#d8ded4] bg-white'}`}
                >
                  {member.name}
                </button>
              );
            })}
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="측정 방식">
            <select className={inputCls} value={draft.measure} onChange={(event) => setDraft({ ...draft, measure: event.target.value as KeyResult['measure'] })}>
              {(Object.keys(MEASURE_NAMES) as KeyResult['measure'][]).map((measure) => (
                <option key={measure} value={measure}>
                  {MEASURE_NAMES[measure]}
                </option>
              ))}
            </select>
          </Field>
          {draft.measure === 'kpi' && (
            <Field label="KPI">
              <select
                className={inputCls}
                value={draft.kpiId}
                onChange={(event) => setDraft({ ...draft, kpiId: event.target.value, unit: docs.config.kpis[event.target.value]?.unit ?? draft.unit })}
              >
                {kpis.map((kpi) => (
                  <option key={kpi.id} value={kpi.id}>
                    {kpi.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label={draft.measure === 'tasks' ? '목표 완료 수 (0이면 연결 업무 전체)' : '목표 수치'}>
            <input
              className={inputCls}
              inputMode="decimal"
              value={draft.target ? String(draft.target) : ''}
              onChange={(event) => {
                const parsed = Number(event.target.value.replace(/[,\s]/g, ''));
                setDraft({ ...draft, target: Number.isFinite(parsed) ? parsed : 0 });
              }}
            />
          </Field>
          {draft.measure !== 'tasks' && (
            <Field label="단위">
              <input className={inputCls} value={draft.unit} placeholder="명, 곳, %, 점" onChange={(event) => setDraft({ ...draft, unit: event.target.value })} />
            </Field>
          )}
          <Field label="시작일">
            <input type="date" className={inputCls} value={draft.startDate} onChange={(event) => setDraft({ ...draft, startDate: event.target.value })} />
          </Field>
          <Field label="기한">
            <input type="date" className={inputCls} value={draft.dueDate} onChange={(event) => setDraft({ ...draft, dueDate: event.target.value })} />
          </Field>
        </div>
        <div className="flex flex-wrap justify-between gap-2 pt-2">
          {exists ? (
            <button
              type="button"
              className={dangerCls}
              onClick={() => {
                if (!window.confirm(`'${kr.title}' KR을 삭제할까요? 연결된 업무는 남고 연결만 풀립니다.`)) return;
                void goals.patch('okr', [{ path: ['krs', kr.id], value: null }, ...releaseLinks(goals, null, [kr.id])], 'KR을 삭제했습니다.');
                close();
              }}
            >
              <Trash2 className="size-4" />
              삭제
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" className={btnCls} onClick={close}>
              취소
            </button>
            <button
              type="button"
              className={primaryCls}
              onClick={() => {
                if (!draft.title.trim()) return window.alert('KR 이름을 입력해 주세요.');
                if (!draft.startDate || !draft.dueDate || draft.dueDate < draft.startDate) return window.alert('시작일과 기한을 확인해 주세요.');
                void goals.patch('okr', [{ path: ['krs', draft.id], value: { ...draft, title: draft.title.trim() } }], 'KR을 저장했습니다.');
                close();
              }}
            >
              저장
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
