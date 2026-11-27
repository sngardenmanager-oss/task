'use client';

import { useState } from 'react';
import { Plus, Settings2, Trash2 } from 'lucide-react';
import {
  breakdownRow,
  fyMonths,
  fyStartYear,
  formatNumber,
  formatRate,
  monthDays,
  monthLabel,
  monthOf,
  weekdayOf,
  type BreakdownRow,
  type GoalContext,
} from '@/lib/goals-calc';
import { goalId, PALETTE, type BreakdownGroup, type BreakdownItem } from '@/lib/goals-types';
import { useGoals, type GoalsApi } from './goals-context';
import { btnCls, Card, ColorDots, dangerCls, Empty, Field, inputCls, Modal, NumberCell, primaryCls } from './ui';

const BASE_NAMES: Record<BreakdownGroup['base'], string> = {
  visitors: '입장객 전체',
  domestic: '내국인 입장',
  foreigners: '외국인 입장',
  groups: '단체 입장',
  manual: '직접 입력',
};

export default function GoalBreakdown() {
  const goals = useGoals();
  const [editing, setEditing] = useState<BreakdownGroup | null>(null);
  if (!goals?.ctx || !goals.docs) return null;
  const groups = Object.values(goals.docs.config.breakdowns)
    .filter((group) => group.active)
    .sort((a, b) => a.order - b.order);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-[#5f6d64]">
          기준 합계(예: 내국인 전체)는 자동으로 들어옵니다. 항목 몇 개만 입력하면 <b>나머지</b> 칸과 구성비가 자동 계산됩니다.
        </p>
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
        <GroupTable key={group.id} goals={goals} ctx={goals.ctx!} group={group} onEdit={() => setEditing(group)} />
      ))}
      {editing && <GroupEditor goals={goals} group={editing} close={() => setEditing(null)} />}
    </div>
  );
}

function GroupTable({ goals, ctx, group, onEdit }: { goals: GoalsApi; ctx: GoalContext; group: BreakdownGroup; onEdit: () => void }) {
  const config = goals.docs!.config;
  const months = fyMonths(fyStartYear(ctx.today, config.fyStartMonth), config.fyStartMonth);
  const [month, setMonth] = useState(months.includes(monthOf(ctx.today)) ? monthOf(ctx.today) : months[0]);
  const periods = group.granularity === 'month' ? months : monthDays(month);
  const rows = periods.map((period) => breakdownRow(ctx, group, period));
  const totals: BreakdownRow = { period: '합계', base: null, baseManual: false, values: {}, over: false };
  for (const row of rows) {
    if (row.base !== null) totals.base = (totals.base ?? 0) + row.base;
    for (const item of group.items) {
      const value = row.values[item.id];
      if (value !== null && value !== undefined) totals.values[item.id] = (totals.values[item.id] ?? 0) + value;
    }
  }
  const save = (period: string, key: string, value: number | null) =>
    void goals.patch('data', [{ path: ['breakdown', group.id, period, key], value }]);
  return (
    <Card
      title={group.name}
      actions={
        <>
          <span className="text-xs text-[#8a948d]">
            기준: {BASE_NAMES[group.base]} · {group.granularity === 'month' ? '월별' : '일별'}
          </span>
          {group.granularity === 'day' && (
            <select aria-label="월 선택" className={`${inputCls} w-auto`} value={month} onChange={(event) => setMonth(event.target.value)}>
              {months.map((item) => (
                <option key={item} value={item}>
                  {item.slice(0, 4)}년 {monthLabel(item)}
                </option>
              ))}
            </select>
          )}
          {goals.isAdmin && (
            <button type="button" className={btnCls} onClick={onEdit}>
              <Settings2 className="size-4" />
              항목 편집
            </button>
          )}
        </>
      }
    >
      <ShareBar row={totals} group={group} />
      <div className="-mx-4 mt-3 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
        <table className="w-full text-sm" style={{ minWidth: 220 + group.items.length * 130 }}>
          <thead>
            <tr className="border-b border-[#e5e7e2] text-left text-xs text-[#5f6d64]">
              <th className="py-2 pr-2">{group.granularity === 'month' ? '월' : '날짜'}</th>
              <th className="w-32 py-2 pr-2 text-right">{BASE_NAMES[group.base]}</th>
              {group.items.map((item) => (
                <th key={item.id} className="w-32 py-2 pr-2 text-right">
                  <span className="inline-flex items-center gap-1">
                    <span className="size-2 rounded-full" style={{ background: item.color }} />
                    {item.name}
                    {item.remainder && <span className="text-[10px] text-[#8a948d]">(자동)</span>}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const label =
                group.granularity === 'month'
                  ? `${row.period.slice(0, 4)}.${row.period.slice(5, 7)}`
                  : `${Number(row.period.slice(8))}일 (${weekdayOf(row.period)})`;
              return (
                <tr key={row.period} className="border-b border-[#f0f1ec]">
                  <td className="py-1 pr-2 font-bold">{label}</td>
                  <td className="py-1 pr-2 text-right tabular-nums">
                    {row.baseManual ? (
                      <NumberCell label={`${label} 합계`} value={row.base} disabled={!goals.canEdit} onCommit={(value) => save(row.period, '__base', value)} />
                    ) : (
                      formatNumber(row.base)
                    )}
                  </td>
                  {group.items.map((item) => {
                    const value = row.values[item.id];
                    const share = value !== null && value !== undefined && row.base ? value / row.base : null;
                    return (
                      <td key={item.id} className="py-1 pr-2 text-right tabular-nums">
                        {item.remainder ? (
                          <span className={value !== null && value !== undefined && value < 0 ? 'font-bold text-[#c0392b]' : ''}>
                            {formatNumber(value)}
                          </span>
                        ) : (
                          <NumberCell label={`${label} ${item.name}`} value={value} disabled={!goals.canEdit} onCommit={(next) => save(row.period, item.id, next)} />
                        )}
                        {share !== null && <span className="block text-[10px] text-[#8a948d]">{formatRate(share)}</span>}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            <tr className="bg-[#f6f6f1] font-black">
              <td className="py-2 pr-2">합계</td>
              <td className="py-2 pr-2 text-right tabular-nums">{formatNumber(totals.base)}</td>
              {group.items.map((item) => (
                <td key={item.id} className="py-2 pr-2 text-right tabular-nums">
                  {formatNumber(totals.values[item.id] ?? null)}
                  {totals.base ? <span className="block text-[10px] font-bold text-[#8a948d]">{formatRate((totals.values[item.id] ?? 0) / totals.base)}</span> : null}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      {rows.some((row) => row.over) && (
        <p className="mt-2 text-xs font-bold text-[#c0392b]">입력한 값의 합이 기준 합계보다 큰 기간이 있습니다. 빨간 숫자를 확인해 주세요.</p>
      )}
    </Card>
  );
}

function ShareBar({ row, group }: { row: BreakdownRow; group: BreakdownGroup }) {
  if (!row.base) return null;
  return (
    <div className="flex h-3 w-full overflow-hidden rounded-full bg-[#eceee8]" aria-label="구성비">
      {group.items.map((item) => {
        const value = Math.max(0, row.values[item.id] ?? 0);
        return <div key={item.id} title={`${item.name} ${formatRate(value / row.base!)}`} style={{ width: `${(value / row.base!) * 100}%`, background: item.color }} />;
      })}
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
          <Field label="입력 단위">
            <select className={inputCls} value={draft.granularity} onChange={(event) => setDraft({ ...draft, granularity: event.target.value as BreakdownGroup['granularity'] })}>
              <option value="month">월별</option>
              <option value="day">일별</option>
            </select>
          </Field>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-bold text-[#5f6d64]">항목 (라벨)</p>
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
                나머지 칸 (기준 합계에서 다른 항목을 뺀 값으로 자동 계산)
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
        <p className="text-[11px] text-[#8a948d]">항목을 지우면 그 항목에 입력한 숫자는 표와 계산에서 빠집니다.</p>
        <div className="flex flex-wrap justify-between gap-2 pt-2">
          {exists ? (
            <button
              type="button"
              className={dangerCls}
              onClick={() => {
                if (!window.confirm(`'${group.name}' 구성을 삭제할까요? 입력한 값도 함께 지워집니다.`)) return;
                void goals.patch('config', [{ path: ['breakdowns', group.id], value: null }], '입장 구성을 삭제했습니다.');
                void goals.patch('data', [{ path: ['breakdown', group.id], value: null }]);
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
