'use client';

import { useState } from 'react';
import { Plus, Settings2, Trash2 } from 'lucide-react';
import {
  baseKpiOf,
  breakdownMonth,
  breakdownRow,
  breakdownTargetRow,
  fyMonths,
  fyStartYear,
  formatNumber,
  formatRate,
  monthDays,
  monthLabel,
  monthOf,
  statusOf,
  STATUS_COLOR,
  weekdayOf,
  type GoalContext,
} from '@/lib/goals-calc';
import { goalId, PALETTE, type BreakdownGroup, type BreakdownItem, type GoalPatchOp } from '@/lib/goals-types';
import { useGoals, type GoalsApi } from './goals-context';
import { btnCls, Card, ColorDots, dangerCls, Empty, Field, FySelect, inputCls, Modal, NumberCell, primaryCls } from './ui';

const BASE_NAMES: Record<BreakdownGroup['base'], string> = {
  visitors: '입장객 전체',
  domestic: '내국인 입장',
  foreigners: '외국인 입장',
  groups: '단체 입장',
  manual: '직접 입력',
};

type View = 'both' | 'actual' | 'target';
const VIEW_NAMES: Record<View, string> = { both: '목표·실적 같이', actual: '실적만', target: '목표만' };

export default function GoalBreakdown() {
  const goals = useGoals();
  const [editing, setEditing] = useState<BreakdownGroup | null>(null);
  const [yearOffset, setYearOffset] = useState(0);
  const [view, setView] = useState<View>('both');
  if (!goals?.ctx || !goals.docs) return null;
  const config = goals.docs.config;
  const currentStart = fyStartYear(goals.ctx.today, config.fyStartMonth);
  const months = fyMonths(currentStart + yearOffset, config.fyStartMonth);
  const groups = Object.values(config.breakdowns)
    .filter((group) => group.active)
    .sort((a, b) => a.order - b.order);
  return (
    <div className="space-y-5">
      <p className="text-sm text-[#5f6d64]">
        목표와 실적을 <b>같은 항목(라벨)</b>으로 나눕니다. 항목 편집에서 라벨을 바꾸면 목표·실적에 함께 반영됩니다. 합계 목표(현황판 월별 목표와 같은 값)를
        넣으면 <b>나머지</b> 칸 목표가 자동 계산되고, 합계 없이 항목 목표를 모두 넣으면 그 합이 합계 목표가 됩니다. 실적 합계는 자동으로 들어옵니다.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <FySelect currentStartYear={currentStart} startMonth={config.fyStartMonth} offset={yearOffset} onChange={setYearOffset} />
        <select aria-label="보기" className={`${inputCls} w-auto`} value={view} onChange={(event) => setView(event.target.value as View)}>
          {(Object.keys(VIEW_NAMES) as View[]).map((item) => (
            <option key={item} value={item}>
              {VIEW_NAMES[item]}
            </option>
          ))}
        </select>
        {goals.isAdmin && (
          <button
            type="button"
            className={`${btnCls} ml-auto`}
            onClick={() =>
              setEditing({
                id: goalId('mix'),
                name: '새 입장 구성',
                base: 'visitors',
                granularity: 'month',
                order: groups.length,
                active: true,
                items: [
                  { id: goalId('item'), name: '항목 1', color: PALETTE[1], remainder: false },
                  { id: goalId('item'), name: '나머지', color: PALETTE[0], remainder: true },
                ],
              })
            }
          >
            <Plus className="size-4" />
            구성 추가
          </button>
        )}
      </div>
      {groups.length === 0 && <Empty>입장 구성 표가 없습니다. 관리자가 ‘구성 추가’로 만들 수 있습니다.</Empty>}
      {groups.map((group) => (
        <GroupTable key={group.id} goals={goals} ctx={goals.ctx!} group={group} months={months} view={view} onEdit={() => setEditing(group)} />
      ))}
      {editing && <GroupEditor goals={goals} group={editing} close={() => setEditing(null)} />}
    </div>
  );
}

type Side = {
  value: number | null;
  /** 입력 칸으로 보여 줄 때 저장 함수 */
  onCommit?: (value: number | null) => void;
  /** 입력 칸이 비었을 때 흐리게 보여 줄 값 */
  placeholder?: string;
  auto?: boolean;
};

/** 한 칸에 목표·실적·달성률·구성비를 같이 보여 줍니다. */
function PairCell({
  label,
  view,
  target,
  actual,
  share,
  future,
  goals,
}: {
  label: string;
  view: View;
  target: Side;
  actual: Side;
  share: number | null;
  future: boolean;
  goals: GoalsApi;
}) {
  const rate = actual.value !== null && target.value ? actual.value / target.value : null;
  const line = (tag: string, side: Side) => (
    <div className="flex items-center gap-1">
      <span className="w-6 shrink-0 text-left text-[10px] text-[#8a948d]">{tag}</span>
      {side.onCommit ? (
        <NumberCell compact label={`${label} ${tag}`} value={side.value} placeholder={side.placeholder} onCommit={side.onCommit} />
      ) : (
        <span className={`flex-1 text-right text-xs tabular-nums ${side.value !== null && side.value < 0 ? 'font-bold text-[#c0392b]' : ''}`}>
          {formatNumber(side.value)}
          {side.auto && side.value !== null && <span className="ml-0.5 text-[9px] text-[#8a948d]">자동</span>}
        </span>
      )}
    </div>
  );
  return (
    <div className="space-y-0.5">
      {view !== 'actual' && line('목표', target)}
      {view !== 'target' && line('실적', actual)}
      <div className="flex justify-end gap-1.5 text-[10px]">
        {view === 'both' && rate !== null && (
          <b style={{ color: STATUS_COLOR[future ? 'none' : statusOf(rate, goals.docs!.config)] }}>달성 {formatRate(rate)}</b>
        )}
        {share !== null && <span className="text-[#8a948d]">구성 {formatRate(share)}</span>}
      </div>
    </div>
  );
}

/** 한 달의 실적 (일별 구성이면 날짜 값을 더한 값) */
function actualMonth(ctx: GoalContext, group: BreakdownGroup, month: string) {
  if (group.granularity === 'month') {
    const row = breakdownRow(ctx, group, month);
    return { base: row.base, values: row.values };
  }
  const values: Record<string, number | null> = {};
  for (const item of group.items) values[item.id] = breakdownMonth(ctx, group, item.id, month);
  let base: number | null = null;
  if (group.base === 'manual') {
    for (const date of monthDays(month)) {
      const value = breakdownRow(ctx, group, date).base;
      if (value !== null) base = (base ?? 0) + value;
    }
  } else base = breakdownRow(ctx, group, month).base;
  return { base, values };
}

function GroupTable({
  goals,
  ctx,
  group,
  months,
  view,
  onEdit,
}: {
  goals: GoalsApi;
  ctx: GoalContext;
  group: BreakdownGroup;
  months: string[];
  view: View;
  onEdit: () => void;
}) {
  const [dayMonth, setDayMonth] = useState(monthOf(ctx.today));
  const shownMonth = months.includes(dayMonth) ? dayMonth : months[0];
  const baseKpi = baseKpiOf(ctx, group);
  const isMonthly = group.granularity === 'month';
  const thisMonth = monthOf(ctx.today);
  const rows = months.map((month) => ({ month, target: breakdownTargetRow(ctx, group, month), actual: actualMonth(ctx, group, month) }));

  const totals = { targetBase: null as number | null, actualBase: null as number | null, target: {} as Record<string, number>, actual: {} as Record<string, number> };
  const add = (bag: Record<string, number>, key: string, value: number | null | undefined) => {
    if (value !== null && value !== undefined) bag[key] = (bag[key] ?? 0) + value;
  };
  for (const row of rows) {
    if (row.target.base !== null) totals.targetBase = (totals.targetBase ?? 0) + row.target.base;
    if (row.actual.base !== null) totals.actualBase = (totals.actualBase ?? 0) + row.actual.base;
    for (const item of group.items) {
      add(totals.target, item.id, row.target.values[item.id]);
      add(totals.actual, item.id, row.actual.values[item.id]);
    }
  }

  const patch = (ops: GoalPatchOp[]) => void goals.patch('data', ops);
  const remainder = group.items.find((item) => item.remainder);
  /** 합계 목표 저장. 합계를 넣으면 나머지 칸에 직접 넣었던 목표는 지웁니다(자동 계산으로 바뀜). */
  const saveBaseTarget = (month: string, value: number | null) => {
    const ops: GoalPatchOp[] =
      group.base === 'manual' || !baseKpi
        ? [{ path: ['breakdownTargets', group.id, month, '__base'], value }]
        : [{ path: ['targets', baseKpi.id, month], value }];
    if (value !== null && remainder) ops.push({ path: ['breakdownTargets', group.id, month, remainder.id], value: null });
    patch(ops);
  };
  const saveItemTarget = (month: string, itemId: string, value: number | null) =>
    patch([{ path: ['breakdownTargets', group.id, month, itemId], value }]);
  const saveActual = (period: string, key: string, value: number | null) => patch([{ path: ['breakdown', group.id, period, key], value }]);
  const baseTargetEditable = goals.isAdmin && (group.base === 'manual' || Boolean(baseKpi));

  return (
    <Card
      title={group.name}
      actions={
        <>
          <span className="text-xs text-[#8a948d]">
            기준: {BASE_NAMES[group.base]} · 실적 {isMonthly ? '월별' : '일별'} 입력
          </span>
          {goals.isAdmin && (
            <button type="button" className={btnCls} onClick={onEdit}>
              <Settings2 className="size-4" />
              항목(라벨) 편집
            </button>
          )}
        </>
      }
    >
      <div className="space-y-1.5">
        {view !== 'target' && <ShareBar title="실적 구성" base={totals.actualBase} values={totals.actual} group={group} />}
        {view !== 'actual' && <ShareBar title="목표 구성" base={totals.targetBase} values={totals.target} group={group} />}
      </div>
      <div className="-mx-4 mt-3 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
        <table className="w-full text-sm" style={{ minWidth: 220 + (group.items.length + 1) * 150 }}>
          <thead>
            <tr className="border-b border-[#e5e7e2] text-left text-xs text-[#5f6d64]">
              <th className="py-2 pr-2">월</th>
              <th className="w-40 py-2 pr-2 text-right">합계 ({BASE_NAMES[group.base]})</th>
              {group.items.map((item) => (
                <th key={item.id} className="w-40 py-2 pr-2 text-right">
                  <span className="inline-flex items-center gap-1">
                    <span className="size-2 rounded-full" style={{ background: item.color }} />
                    {item.name}
                    {item.remainder && <span className="text-[10px] text-[#8a948d]">(나머지)</span>}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ month, target, actual }) => {
              const label = `${month.slice(0, 4)}.${month.slice(5, 7)}`;
              const future = month > thisMonth;
              return (
                <tr key={month} className="border-b border-[#f0f1ec] align-top">
                  <td className="py-1.5 pr-2 font-bold">{label}</td>
                  <td className="py-1.5 pr-2">
                    <PairCell
                      goals={goals}
                      label={`${label} 합계`}
                      view={view}
                      future={future}
                      share={null}
                      target={{
                        value: target.baseFromItems ? null : target.base,
                        onCommit: baseTargetEditable ? (value) => saveBaseTarget(month, value) : undefined,
                        placeholder: target.baseFromItems && target.base !== null ? `항목 합 ${formatNumber(target.base)}` : undefined,
                      }}
                      actual={{
                        value: actual.base,
                        onCommit: isMonthly && group.base === 'manual' && goals.canEdit ? (value) => saveActual(month, '__base', value) : undefined,
                        auto: group.base !== 'manual',
                      }}
                    />
                    {target.baseFromItems && target.base !== null && view !== 'actual' && !baseTargetEditable && (
                      <span className="block text-right text-[10px] text-[#8a948d]">목표 {formatNumber(target.base)} (항목 합)</span>
                    )}
                  </td>
                  {group.items.map((item) => {
                    const targetEditable = goals.isAdmin && (!item.remainder || target.baseFromItems);
                    const actualValue = actual.values[item.id] ?? null;
                    return (
                      <td key={item.id} className="py-1.5 pr-2">
                        <PairCell
                          goals={goals}
                          label={`${label} ${item.name}`}
                          view={view}
                          future={future}
                          share={actualValue !== null && actual.base ? actualValue / actual.base : null}
                          target={{
                            value: target.values[item.id] ?? null,
                            onCommit: targetEditable ? (value) => saveItemTarget(month, item.id, value) : undefined,
                            auto: item.remainder && !target.baseFromItems,
                          }}
                          actual={{
                            value: actualValue,
                            onCommit: isMonthly && !item.remainder && goals.canEdit ? (value) => saveActual(month, item.id, value) : undefined,
                            auto: item.remainder || !isMonthly,
                          }}
                        />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            <tr className="bg-[#f6f6f1] align-top font-black">
              <td className="py-2 pr-2">합계</td>
              <td className="py-2 pr-2">
                <PairCell goals={goals} label="합계" view={view} future={false} share={null} target={{ value: totals.targetBase }} actual={{ value: totals.actualBase }} />
              </td>
              {group.items.map((item) => (
                <td key={item.id} className="py-2 pr-2">
                  <PairCell
                    goals={goals}
                    label={`합계 ${item.name}`}
                    view={view}
                    future={false}
                    share={totals.actualBase ? (totals.actual[item.id] ?? 0) / totals.actualBase : null}
                    target={{ value: totals.target[item.id] ?? null }}
                    actual={{ value: totals.actual[item.id] ?? null }}
                  />
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      {rows.some((row) => row.target.over) && (
        <p className="mt-2 text-xs font-bold text-[#c0392b]">항목 목표의 합이 합계 목표보다 큰 달이 있습니다. 나머지 칸의 빨간 숫자를 확인해 주세요.</p>
      )}
      {!baseKpi && group.base !== 'manual' && goals.isAdmin && (
        <p className="mt-2 text-xs text-[#b7791f]">이 기준({BASE_NAMES[group.base]})과 같은 자동 수집 KPI가 없어 합계 목표를 넣을 수 없습니다. 설정에서 KPI를 추가해 주세요.</p>
      )}
      {!isMonthly && view !== 'target' && (
        <DayTable goals={goals} ctx={ctx} group={group} months={months} month={shownMonth} setMonth={setDayMonth} save={saveActual} />
      )}
    </Card>
  );
}

/** 일별 구성: 날짜마다 실적을 입력합니다(목표는 위 월별 표에서). */
function DayTable({
  goals,
  ctx,
  group,
  months,
  month,
  setMonth,
  save,
}: {
  goals: GoalsApi;
  ctx: GoalContext;
  group: BreakdownGroup;
  months: string[];
  month: string;
  setMonth: (month: string) => void;
  save: (period: string, key: string, value: number | null) => void;
}) {
  const rows = monthDays(month).map((date) => breakdownRow(ctx, group, date));
  return (
    <div className="mt-4 border-t border-[#eef0eb] pt-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h4 className="text-sm font-black">날짜별 실적 입력</h4>
        <select aria-label="월 선택" className={`${inputCls} ml-auto w-auto`} value={month} onChange={(event) => setMonth(event.target.value)}>
          {months.map((item) => (
            <option key={item} value={item}>
              {item.slice(0, 4)}년 {monthLabel(item)}
            </option>
          ))}
        </select>
      </div>
      <div className="-mx-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
        <table className="w-full text-sm" style={{ minWidth: 220 + group.items.length * 130 }}>
          <thead>
            <tr className="border-b border-[#e5e7e2] text-left text-xs text-[#5f6d64]">
              <th className="py-2 pr-2">날짜</th>
              <th className="w-32 py-2 pr-2 text-right">{BASE_NAMES[group.base]}</th>
              {group.items.map((item) => (
                <th key={item.id} className="w-32 py-2 pr-2 text-right">
                  {item.name}
                  {item.remainder && <span className="text-[10px] text-[#8a948d]"> (자동)</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const label = `${Number(row.period.slice(8))}일 (${weekdayOf(row.period)})`;
              return (
                <tr key={row.period} className="border-b border-[#f0f1ec]">
                  <td className="py-1 pr-2 font-bold">{label}</td>
                  <td className="py-1 pr-2 text-right tabular-nums">
                    {row.baseManual ? (
                      <NumberCell compact label={`${label} 합계`} value={row.base} disabled={!goals.canEdit} onCommit={(value) => save(row.period, '__base', value)} />
                    ) : (
                      formatNumber(row.base)
                    )}
                  </td>
                  {group.items.map((item) => {
                    const value = row.values[item.id];
                    return (
                      <td key={item.id} className="py-1 pr-2 text-right tabular-nums">
                        {item.remainder ? (
                          <span className={value !== null && value !== undefined && value < 0 ? 'font-bold text-[#c0392b]' : ''}>{formatNumber(value)}</span>
                        ) : (
                          <NumberCell compact label={`${label} ${item.name}`} value={value} disabled={!goals.canEdit} onCommit={(next) => save(row.period, item.id, next)} />
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ShareBar({ title, base, values, group }: { title: string; base: number | null; values: Record<string, number>; group: BreakdownGroup }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-14 shrink-0 text-[11px] font-bold text-[#5f6d64]">{title}</span>
      {base ? (
        <div className="flex h-3 w-full overflow-hidden rounded-full bg-[#eceee8]" aria-label={title}>
          {group.items.map((item) => {
            const value = Math.max(0, values[item.id] ?? 0);
            return <div key={item.id} title={`${item.name} ${formatRate(value / base)}`} style={{ width: `${(value / base) * 100}%`, background: item.color }} />;
          })}
        </div>
      ) : (
        <span className="text-[11px] text-[#8a948d]">아직 값이 없습니다</span>
      )}
    </div>
  );
}

function GroupEditor({ goals, group, close }: { goals: GoalsApi; group: BreakdownGroup; close: () => void }) {
  const [draft, setDraft] = useState(group);
  const exists = Boolean(goals.docs!.config.breakdowns[group.id]);
  const setItem = (id: string, patch: Partial<BreakdownItem>) =>
    setDraft((current) => ({
      ...current,
      items: current.items.map((item) =>
        item.id === id ? { ...item, ...patch } : patch.remainder ? { ...item, remainder: false } : item,
      ),
    }));
  return (
    <Modal title={exists ? '입장 구성 편집' : '입장 구성 추가'} close={close}>
      <div className="space-y-3">
        <Field label="이름">
          <input className={inputCls} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="기준 합계">
            <select className={inputCls} value={draft.base} onChange={(event) => setDraft({ ...draft, base: event.target.value as BreakdownGroup['base'] })}>
              {(Object.keys(BASE_NAMES) as BreakdownGroup['base'][]).map((base) => (
                <option key={base} value={base}>
                  {BASE_NAMES[base]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="실적 입력 단위" hint="목표는 항상 월별로 넣습니다.">
            <select className={inputCls} value={draft.granularity} onChange={(event) => setDraft({ ...draft, granularity: event.target.value as BreakdownGroup['granularity'] })}>
              <option value="month">월별</option>
              <option value="day">일별</option>
            </select>
          </Field>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-bold text-[#5f6d64]">항목 (라벨) · 목표와 실적에 같이 쓰입니다</p>
          {draft.items.map((item) => (
            <div key={item.id} className="space-y-2 rounded-2xl border border-[#e5e7e2] bg-white p-3">
              <div className="flex items-center gap-2">
                <input aria-label="항목 이름" className={inputCls} value={item.name} onChange={(event) => setItem(item.id, { name: event.target.value })} />
                <button
                  type="button"
                  aria-label="항목 삭제"
                  className="rounded-lg p-2 text-[#b42318] hover:bg-[#fbebeb]"
                  onClick={() => setDraft({ ...draft, items: draft.items.filter((entry) => entry.id !== item.id) })}
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
              <ColorDots value={item.color} onChange={(color) => setItem(item.id, { color })} colors={PALETTE} />
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" className="accent-[#2f6b4f]" checked={item.remainder} onChange={(event) => setItem(item.id, { remainder: event.target.checked })} />
                나머지 칸 (합계에서 다른 항목을 뺀 값으로 목표·실적 자동 계산)
              </label>
            </div>
          ))}
          <button
            type="button"
            className={btnCls}
            onClick={() =>
              setDraft({
                ...draft,
                items: [...draft.items, { id: goalId('item'), name: `항목 ${draft.items.length + 1}`, color: PALETTE[draft.items.length % PALETTE.length], remainder: false }],
              })
            }
          >
            <Plus className="size-4" />
            항목 추가
          </button>
        </div>
        <p className="text-[11px] text-[#8a948d]">항목을 지우면 그 항목에 입력한 목표·실적은 표와 계산에서 빠집니다.</p>
        <div className="flex flex-wrap justify-between gap-2 pt-2">
          {exists ? (
            <button
              type="button"
              className={dangerCls}
              onClick={() => {
                if (!window.confirm(`'${group.name}' 구성을 삭제할까요? 입력한 목표·실적도 함께 지워집니다.`)) return;
                void goals.patch('config', [{ path: ['breakdowns', group.id], value: null }], '입장 구성을 삭제했습니다.');
                void goals.patch('data', [
                  { path: ['breakdown', group.id], value: null },
                  { path: ['breakdownTargets', group.id], value: null },
                ]);
                close();
              }}
            >
              구성 삭제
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
                void goals.patch('config', [{ path: ['breakdowns', draft.id], value: { ...draft, name: draft.name.trim() || '입장 구성' } }], '입장 구성을 저장했습니다.');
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
