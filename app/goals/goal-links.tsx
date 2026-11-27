'use client';

/**
 * 기존 화면(캘린더·업무 입력·업무 상세·팀 현황·보고서)에 붙는 목표관리 조각들.
 * 모두 파크사업팀이 아니면(useGoals()가 null) 아무것도 그리지 않습니다.
 */
import { useState } from 'react';
import { Target } from 'lucide-react';
import {
  daysInMonth,
  formatNumber,
  formatRate,
  kpiDayActual,
  kpiMonthActual,
  kpiSummary,
  kpiTarget,
  fyStartYear,
  krProgress,
  monthOf,
  pad,
  statusOf,
  STATUS_COLOR,
  worst,
} from '@/lib/goals-calc';
import type { KeyResult } from '@/lib/goals-types';
import type { Task } from '@/lib/types';
import { ModuleSlot } from './goal-modules';
import { memberNames } from './goal-okr';
import { useGoals } from './goals-context';
import { ProgressBar, StatusPill } from './ui';

export type GoalCalendarMode = { on: boolean; objectiveId: string; krId: string; assigneeId: string };

function sortedKrs(krs: Record<string, KeyResult>) {
  return Object.values(krs).sort((a, b) => a.objectiveId.localeCompare(b.objectiveId) || a.order - b.order);
}

/** 캘린더용: 목표 보기 상태와, 업무 거르기·색·날짜 칸 표시 */
export function useGoalCalendar(mode: GoalCalendarMode) {
  const goals = useGoals();
  if (!goals?.ctx || !goals.docs) return null;
  const { docs, ctx } = goals;
  const primary = docs.config.kpis[docs.config.primaryKpiId];
  const krOf = (task: Task) => (task.goalKrId ? docs.okr.krs[task.goalKrId] : undefined);
  return {
    filter(tasks: Task[]) {
      if (!mode.on) return tasks;
      return tasks.filter((task) => {
        const kr = krOf(task);
        if (mode.krId) return kr?.id === mode.krId;
        if (mode.objectiveId) return kr?.objectiveId === mode.objectiveId;
        if (mode.assigneeId) return Boolean(kr) && (task.assigneeId === mode.assigneeId || task.collaborators.includes(mode.assigneeId));
        return true;
      });
    },
    /** 목표 보기일 때 KR에 연결된 업무는 목표 색, 나머지는 흐리게 */
    barStyle(task: Task): { background?: string; opacity?: number } | null {
      if (!mode.on) return null;
      const kr = krOf(task);
      if (!kr) return { opacity: 0.35 };
      return { background: docs.okr.objectives[kr.objectiveId]?.color ?? '#2f6b4f' };
    },
    dayValue(date: string) {
      if (!primary || date > ctx.today) return null;
      return kpiDayActual(ctx, primary, date);
    },
    hasNote(date: string) {
      return Boolean(docs.data.dayNotes[date]);
    },
  };
}

/** 캘린더 위: 이번 달 목표 진행 막대 + 목표 보기 켜기·거르기 */
export function GoalCalendarStrip({ month, mode, setMode }: { month: string; mode: GoalCalendarMode; setMode: (mode: GoalCalendarMode) => void }) {
  const goals = useGoals();
  if (!goals?.ctx || !goals.docs) return null;
  const { docs, ctx } = goals;
  const kpi = docs.config.kpis[docs.config.primaryKpiId];
  const target = kpi ? kpiTarget(ctx, kpi, month) : null;
  const actual = kpi ? kpiMonthActual(ctx, kpi, month) : null;
  const rate = actual !== null && target ? actual / target : null;
  const current = month === monthOf(ctx.today);
  const elapsed = current && ctx.lastStatDate.startsWith(month) ? Number(ctx.lastStatDate.slice(8)) / daysInMonth(month) : month < monthOf(ctx.today) ? 1 : 0;
  const pace = rate !== null && elapsed > 0 ? rate / elapsed : null;
  const status = month > monthOf(ctx.today) ? 'none' : statusOf(pace ?? rate, docs.config);
  const objectives = Object.values(docs.okr.objectives).filter((objective) => !objective.archived).sort((a, b) => a.order - b.order);
  const krs = sortedKrs(docs.okr.krs).filter((kr) => !mode.objectiveId || kr.objectiveId === mode.objectiveId);
  const members = goals.data.members.filter((member) => member.active);
  const select = 'h-8 rounded-lg border border-[#d8ded4] bg-white px-2 text-xs';
  return (
    <div className="space-y-2 border-b border-[#e0e4de] bg-white px-3 py-3 sm:px-6">
      {kpi && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="font-black">{Number(month.slice(5))}월 {kpi.name} 목표</span>
          {target === null ? (
            <span className="text-xs text-[#8a948d]">목표 미입력 · 실적 {formatNumber(actual, kpi.unit)}</span>
          ) : (
            <>
              <span className="tabular-nums">
                {formatNumber(target, kpi.unit)} 중 <b>{formatNumber(actual, kpi.unit)}</b>
              </span>
              <span className="font-black" style={{ color: STATUS_COLOR[status] }}>
                {formatRate(rate)}
              </span>
              {current && pace !== null && <span className="text-xs text-[#6b756e]">페이스 {formatRate(pace)}</span>}
              <StatusPill status={status} />
            </>
          )}
        </div>
      )}
      {kpi && target !== null && <ProgressBar ratio={rate} status={status} />}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setMode({ ...mode, on: !mode.on })}
          className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold ${mode.on ? 'border-[#2f6b4f] bg-[#2f6b4f] text-white' : 'border-[#d8ded4] bg-white text-[#34433a]'}`}
        >
          <Target className="size-3.5" />
          목표 보기 {mode.on ? '켜짐' : ''}
        </button>
        {mode.on && (
          <>
            <select aria-label="목표로 거르기" className={select} value={mode.objectiveId} onChange={(event) => setMode({ ...mode, objectiveId: event.target.value, krId: '' })}>
              <option value="">모든 목표</option>
              {objectives.map((objective) => (
                <option key={objective.id} value={objective.id}>
                  {objective.title}
                </option>
              ))}
            </select>
            <select aria-label="KR로 거르기" className={select} value={mode.krId} onChange={(event) => setMode({ ...mode, krId: event.target.value })}>
              <option value="">모든 KR</option>
              {krs.map((kr) => (
                <option key={kr.id} value={kr.id}>
                  {kr.title}
                </option>
              ))}
            </select>
            <select aria-label="담당자로 거르기" className={select} value={mode.assigneeId} onChange={(event) => setMode({ ...mode, assigneeId: event.target.value })}>
              <option value="">모든 담당자</option>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
            </select>
            <span className="flex flex-wrap gap-2 text-[11px] text-[#5f6d64]">
              {objectives.map((objective) => (
                <span key={objective.id} className="inline-flex items-center gap-1">
                  <span className="size-2.5 rounded-sm" style={{ background: objective.color }} />
                  {objective.title}
                </span>
              ))}
              <span>· KR에 연결 안 된 업무는 흐리게</span>
            </span>
          </>
        )}
      </div>
    </div>
  );
}

/** 업무 입력창: 연결할 KR 고르기 (form 이름 goalKrId) */
export function GoalKrSelect({ defaultValue }: { defaultValue?: string }) {
  const goals = useGoals();
  if (!goals?.docs) return null;
  const { docs } = goals;
  const objectives = Object.values(docs.okr.objectives).filter((objective) => !objective.archived).sort((a, b) => a.order - b.order);
  if (!objectives.length) return null;
  return (
    <label className="block space-y-1">
      <span className="text-sm font-bold text-[#34433a]">연결할 목표 KR (선택)</span>
      <select name="goalKrId" defaultValue={defaultValue ?? ''} className="h-11 w-full rounded-xl border border-[#d8ded4] bg-white px-3 text-sm">
        <option value="">연결 안 함</option>
        {objectives.map((objective) => (
          <optgroup key={objective.id} label={objective.title}>
            {sortedKrs(docs.okr.krs)
              .filter((kr) => kr.objectiveId === objective.id)
              .map((kr) => (
                <option key={kr.id} value={kr.id}>
                  {kr.title}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

/** 업무 상세: 연결된 KR 보기·바꾸기 + 이 업무에 붙인 모듈 */
export function TaskGoalPanel({ task, canEdit }: { task: Task; canEdit: boolean }) {
  const goals = useGoals();
  const [changing, setChanging] = useState(false);
  if (!goals?.docs) return null;
  const { docs } = goals;
  const kr = task.goalKrId ? docs.okr.krs[task.goalKrId] : undefined;
  const objective = kr ? docs.okr.objectives[kr.objectiveId] : undefined;
  const hasOkr = Object.keys(docs.okr.krs).length > 0;
  return (
    <div className="space-y-3">
      {(kr || (hasOkr && canEdit)) && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[#f3f6f1] px-3 py-2 text-sm">
          <Target className="size-4 text-[#2f6b4f]" />
          {kr ? (
            <span>
              <b style={{ color: objective?.color }}>{objective?.title}</b> · {kr.title}
            </span>
          ) : (
            <span className="text-[#6b756e]">목표 KR에 연결되지 않은 업무</span>
          )}
          {canEdit && !changing && (
            <button type="button" className="ml-auto text-xs font-bold text-[#2f6b4f] underline" onClick={() => setChanging(true)}>
              {kr ? 'KR 바꾸기' : 'KR 연결'}
            </button>
          )}
          {changing && (
            <select
              aria-label="연결할 KR"
              className="ml-auto h-8 rounded-lg border border-[#d8ded4] bg-white px-2 text-xs"
              defaultValue={task.goalKrId ?? ''}
              onChange={(event) => {
                goals.setTaskKr(task.id, event.target.value || null);
                setChanging(false);
              }}
            >
              <option value="">연결 안 함</option>
              {sortedKrs(docs.okr.krs).map((item) => (
                <option key={item.id} value={item.id}>
                  {docs.okr.objectives[item.objectiveId]?.title} · {item.title}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
      <ModuleSlot slot={`task:${task.id}`} compact />
    </div>
  );
}

/** 팀 현황: 담당자별 KR 목록과 상태 */
export function GoalTeamPanel() {
  const goals = useGoals();
  if (!goals?.ctx || !goals.docs) return null;
  const { docs, ctx } = goals;
  const krs = sortedKrs(docs.okr.krs).filter((kr) => !docs.okr.objectives[kr.objectiveId]?.archived);
  if (!krs.length) return null;
  const members = goals.data.members.filter((member) => member.active && krs.some((kr) => kr.assigneeIds.includes(member.id)));
  const unassigned = krs.filter((kr) => !kr.assigneeIds.length);
  return (
    <section className="mt-5 rounded-3xl border border-[#d8ded4] bg-white p-4 sm:p-5">
      <h3 className="mb-3 flex items-center gap-2 text-base font-black">
        <Target className="size-4 text-[#2f6b4f]" />
        담당자별 목표 KR
      </h3>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {members.map((member) => {
          const mine = krs.filter((kr) => kr.assigneeIds.includes(member.id)).map((kr) => ({ kr, progress: krProgress(ctx, kr, goals.data.tasks) }));
          return (
            <div key={member.id} className="rounded-2xl border border-[#e5e7e2] p-3">
              <div className="mb-2 flex items-center gap-2">
                <b>{member.name}</b>
                <span className="text-xs text-[#6b756e]">KR {mine.length}개</span>
                <span className="ml-auto">
                  <StatusPill status={worst(mine.map((item) => item.progress.status))} />
                </span>
              </div>
              <ul className="space-y-2">
                {mine.map(({ kr, progress }) => (
                  <li key={kr.id} className="text-sm">
                    <div className="flex items-center gap-2">
                      <span className="size-2 shrink-0 rounded-full" style={{ background: docs.okr.objectives[kr.objectiveId]?.color }} />
                      <span className="min-w-0 flex-1 truncate">{kr.title}</span>
                      <span className="text-xs font-bold" style={{ color: STATUS_COLOR[progress.status] }}>
                        {formatRate(progress.ratio)}
                      </span>
                    </div>
                    {progress.reasons.length > 0 && <p className="pl-4 text-[11px] text-[#b7791f]">{progress.reasons.join(' · ')}</p>}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      {unassigned.length > 0 && <p className="mt-3 text-xs text-[#b7791f]">담당자 미정 KR: {unassigned.map((kr) => kr.title).join(', ')}</p>}
    </section>
  );
}

/** 주간보고서 경영지표 아래: 목표 현황 블록 */
export function GoalReportBlock() {
  const goals = useGoals();
  if (!goals?.ctx || !goals.docs) return null;
  const { docs, ctx } = goals;
  const kpi = docs.config.kpis[docs.config.primaryKpiId];
  const summary = kpi ? kpiSummary(ctx, kpi, fyStartYear(ctx.today, docs.config.fyStartMonth)) : null;
  const krs = sortedKrs(docs.okr.krs)
    .filter((kr) => !docs.okr.objectives[kr.objectiveId]?.archived)
    .map((kr) => ({ kr, progress: krProgress(ctx, kr, goals.data.tasks) }));
  if (!summary && !krs.length) return null;
  return (
    <section className="rounded-3xl border border-[#d8ded4] bg-white p-5">
      <h3 className="mb-3 flex items-center gap-2 text-base font-black">
        <Target className="size-4 text-[#2f6b4f]" />
        목표 현황 (목표관리)
      </h3>
      {kpi && summary && (
        <div className="mb-3 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl bg-[#f7f6f0] p-3">
            <div className="text-xs text-[#657269]">{kpi.name} 누적 달성률</div>
            <div className="text-xl font-black" style={{ color: STATUS_COLOR[summary.ytdStatus] }}>
              {formatRate(summary.ytdRate)}
            </div>
            <div className="text-xs text-[#657269]">
              {formatNumber(summary.ytdActual, kpi.unit)} / {formatNumber(summary.ytdTarget, kpi.unit)}
            </div>
          </div>
          <div className="rounded-2xl bg-[#f7f6f0] p-3">
            <div className="text-xs text-[#657269]">이번 달 페이스</div>
            <div className="text-xl font-black" style={{ color: STATUS_COLOR[summary.month?.status ?? 'none'] }}>
              {formatRate(summary.month?.pace ?? null)}
            </div>
            <div className="text-xs text-[#657269]">
              {formatNumber(summary.month?.actual ?? null, kpi.unit)} / 월 목표 {formatNumber(summary.month?.target ?? null, kpi.unit)}
            </div>
          </div>
          <div className="rounded-2xl bg-[#f7f6f0] p-3">
            <div className="text-xs text-[#657269]">연간 착지 전망</div>
            <div className="text-xl font-black">{formatNumber(summary.landing, kpi.unit)}</div>
            <div className="text-xs text-[#657269]">연간 목표 {formatNumber(summary.annualTarget, kpi.unit)}</div>
          </div>
        </div>
      )}
      {krs.length > 0 && (
        <ul className="divide-y divide-[#eef0eb] text-sm">
          {krs.map(({ kr, progress }) => (
            <li key={kr.id} className="flex flex-wrap items-center gap-2 py-1.5">
              <span className="size-2 rounded-full" style={{ background: docs.okr.objectives[kr.objectiveId]?.color }} />
              <span className="min-w-0 flex-1">
                {kr.title} <span className="text-xs text-[#8a948d]">{memberNames(goals.data.members, kr.assigneeIds).join(', ')}</span>
              </span>
              <span className="tabular-nums text-xs">{formatRate(progress.ratio)}</span>
              <StatusPill status={progress.status} />
              {progress.reasons.length > 0 && <span className="w-full pl-4 text-[11px] text-[#b7791f]">{progress.reasons.join(' · ')}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** 캘린더 날짜 칸의 작은 입장 수 표시 */
export function DayGoalBadge({ value, hasNote }: { value: number | null; hasNote: boolean }) {
  if (value === null && !hasNote) return null;
  return (
    <span className="ml-1 inline-flex items-center gap-0.5 align-middle text-[9px] font-bold text-[#5f6d64] sm:text-[10px]">
      {value !== null && formatNumber(value)}
      {hasNote && <span className="size-1.5 rounded-full bg-[#d97706]" title="특이사항 있음" />}
    </span>
  );
}

export const monthKeyOf = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
