'use client';

import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  chartPoints,
  chartRange,
  donutSlices,
  formatNumber,
  formatRate,
  periodTotal,
  statusOf,
  STATUS_COLOR,
  type GoalContext,
} from '@/lib/goals-calc';
import { PALETTE, type ChartCard, type ChartType, type Kpi } from '@/lib/goals-types';
import { useGoals } from './goals-context';
import { btnCls, ColorDots, Field, inputCls, Modal, primaryCls, StatusPill } from './ui';

const TYPE_NAMES: Record<ChartType, string> = {
  line: '꺾은선',
  bar: '막대',
  stacked: '누적 막대',
  donut: '도넛',
  gauge: '달성률 게이지',
  number: '숫자 카드',
};

const SERIES_COLORS = ['#2f6b4f', '#2563eb', '#d97706', '#7c3aed', '#0f766e', '#be185d'];

function kpisOf(ctx: GoalContext, card: ChartCard): Kpi[] {
  const list = card.kpiIds.map((id) => ctx.docs.config.kpis[id]).filter((kpi): kpi is Kpi => Boolean(kpi));
  if (list.length) return list;
  const primary = ctx.docs.config.kpis[ctx.docs.config.primaryKpiId];
  return primary ? [primary] : [];
}

export function GoalChart({ card, height = 260 }: { card: ChartCard; height?: number }) {
  const goals = useGoals();
  const ctx = goals?.ctx;
  if (!ctx) return null;
  const kpis = kpisOf(ctx, card);
  if (card.type === 'donut') return <Donut ctx={ctx} card={card} />;
  if (!kpis.length) return <p className="text-sm text-[#6b756e]">그릴 KPI가 없습니다.</p>;
  if (card.type === 'gauge' || card.type === 'number') {
    const kpi = kpis[0];
    const { actual, target } = periodTotal(ctx, card, kpi);
    const rate = actual !== null && target ? actual / target : null;
    const status = statusOf(rate, ctx.docs.config);
    if (card.type === 'number')
      return (
        <div className="py-4">
          <div className="text-3xl font-black tabular-nums" style={{ color: card.color }}>
            {formatNumber(actual, kpi.unit)}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-[#5f6d64]">
            목표 {formatNumber(target, kpi.unit)} · 달성률 {formatRate(rate)} <StatusPill status={status} />
          </div>
        </div>
      );
    return <Gauge rate={rate} color={STATUS_COLOR[status]} caption={`${formatNumber(actual, kpi.unit)} / 목표 ${formatNumber(target, kpi.unit)}`} />;
  }
  const points = chartPoints(ctx, card, kpis);
  const cumulative = card.compare === 'cumulative';
  const rows = points.map((point) => {
    const row: Record<string, string | number | null> = { label: point.label, labels: point.labels.join(', ') };
    for (const kpi of kpis) {
      row[`a:${kpi.id}`] = cumulative ? point.cumActual[kpi.id] : point.actual[kpi.id];
      row[`t:${kpi.id}`] = cumulative ? point.cumTarget[kpi.id] : point.target[kpi.id];
      row[`p:${kpi.id}`] = point.prev[kpi.id];
    }
    return row;
  });
  const labeled = points.filter((point) => point.labels.length);
  const colorOf = (index: number) => (index === 0 ? card.color : SERIES_COLORS[index % SERIES_COLORS.length]);
  const unit = kpis[0].unit;
  const isBar = card.type === 'bar' || card.type === 'stacked';
  return (
    <div>
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 16, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#eceee8" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5f6d64' }} tickLine={false} axisLine={{ stroke: '#d8ded4' }} minTickGap={8} />
            <YAxis
              tick={{ fontSize: 11, fill: '#5f6d64' }}
              tickLine={false}
              axisLine={false}
              width={56}
              tickFormatter={(value: number) => formatNumber(value, unit === '원' ? '원' : '').replace('원', '')}
            />
            <Tooltip
              formatter={(value, name) => [formatNumber(typeof value === 'number' ? value : null, unit), String(name)]}
              labelFormatter={(label, payload) => {
                const tags = payload?.[0]?.payload?.labels as string | undefined;
                return tags ? `${String(label)} · ${tags}` : String(label);
              }}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {kpis.map((kpi, index) => {
              const name = `${kpi.name}${cumulative ? ' 누적' : ''}`;
              return isBar ? (
                <Bar
                  key={`a:${kpi.id}`}
                  dataKey={`a:${kpi.id}`}
                  name={name}
                  fill={colorOf(index)}
                  stackId={card.type === 'stacked' ? 'stack' : undefined}
                  radius={card.type === 'stacked' ? 0 : [4, 4, 0, 0]}
                  maxBarSize={36}
                >
                  {card.showValues && <LabelList dataKey={`a:${kpi.id}`} position="top" fontSize={10} formatter={(value) => formatNumber(typeof value === 'number' ? value : null)} />}
                </Bar>
              ) : (
                <Line key={`a:${kpi.id}`} dataKey={`a:${kpi.id}`} name={name} stroke={colorOf(index)} strokeWidth={2.5} dot={{ r: 2 }} connectNulls>
                  {card.showValues && <LabelList dataKey={`a:${kpi.id}`} position="top" fontSize={10} formatter={(value) => formatNumber(typeof value === 'number' ? value : null)} />}
                </Line>
              );
            })}
            {(card.compare === 'target' || cumulative) &&
              card.type !== 'stacked' &&
              kpis.map((kpi, index) => (
                <Line
                  key={`t:${kpi.id}`}
                  dataKey={`t:${kpi.id}`}
                  name={`${kpi.name} 목표${cumulative ? ' 누적' : ''}`}
                  stroke={index === 0 ? '#b7791f' : SERIES_COLORS[(index + 2) % SERIES_COLORS.length]}
                  strokeDasharray="5 4"
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                />
              ))}
            {card.compare === 'prevYear' &&
              kpis.map((kpi) =>
                isBar && card.type !== 'stacked' ? (
                  <Bar key={`p:${kpi.id}`} dataKey={`p:${kpi.id}`} name={`${kpi.name} 전년`} fill="#c9cfc6" radius={[4, 4, 0, 0]} maxBarSize={36} />
                ) : (
                  <Line key={`p:${kpi.id}`} dataKey={`p:${kpi.id}`} name={`${kpi.name} 전년`} stroke="#9aa39c" strokeDasharray="2 3" strokeWidth={2} dot={false} connectNulls />
                ),
              )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {card.showLabels && labeled.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#5f6d64]">
          {labeled.slice(0, 12).map((point) => (
            <span key={point.key}>
              <b className="text-[#26352d]">{point.label}</b> {point.labels.join(', ')}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

function arcPath(cx: number, cy: number, r: number, start: number, end: number) {
  const x1 = cx + r * Math.cos(start);
  const y1 = cy + r * Math.sin(start);
  const x2 = cx + r * Math.cos(end);
  const y2 = cy + r * Math.sin(end);
  const large = end - start > Math.PI ? 1 : 0;
  return `M${x1} ${y1}A${r} ${r} 0 ${large} 1 ${x2} ${y2}`;
}

function Donut({ ctx, card }: { ctx: GoalContext; card: ChartCard }) {
  const slices = donutSlices(ctx, card);
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  if (!total) return <p className="py-8 text-center text-sm text-[#6b756e]">이 기간에 구성 자료가 없습니다.</p>;
  const arcs = slices.map((slice, index) => {
    const before = slices.slice(0, index).reduce((sum, item) => sum + item.value, 0);
    const start = -Math.PI / 2 + (before / total) * Math.PI * 2;
    return { slice, start, sweep: (slice.value / total) * Math.PI * 2 };
  });
  return (
    <div className="flex flex-wrap items-center justify-center gap-6 py-2">
      <svg viewBox="0 0 200 200" className="size-44" aria-label={card.title}>
        <title>{card.title}</title>
        {arcs.map(({ slice, start, sweep }) => {
          if (sweep <= 0) return null;
          if (sweep >= Math.PI * 2 - 0.0001)
            return <circle key={slice.name} cx="100" cy="100" r="72" fill="none" stroke={slice.color} strokeWidth="32" />;
          return <path key={slice.name} d={arcPath(100, 100, 72, start, start + sweep)} fill="none" stroke={slice.color} strokeWidth="32" />;
        })}
        <text x="100" y="96" textAnchor="middle" fontSize="12" fill="#5f6d64">
          합계
        </text>
        <text x="100" y="116" textAnchor="middle" fontSize="16" fontWeight="800" fill="#26352d">
          {formatNumber(total)}
        </text>
      </svg>
      <ul className="space-y-1.5 text-sm">
        {slices.map((slice) => (
          <li key={slice.name} className="flex items-center gap-2">
            <span className="size-3 rounded-sm" style={{ background: slice.color }} />
            <span className="min-w-16 font-bold">{slice.name}</span>
            <span className="tabular-nums text-[#5f6d64]">
              {formatNumber(slice.value)} · {formatRate(slice.value / total)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Gauge({ rate, color, caption }: { rate: number | null; color: string; caption: string }) {
  const shown = rate === null ? 0 : Math.max(0, Math.min(1, rate));
  return (
    <div className="flex flex-col items-center py-2">
      <svg viewBox="0 0 200 120" className="w-56" aria-label={`달성률 ${formatRate(rate)}`}>
        <title>{`달성률 ${formatRate(rate)}`}</title>
        <path d={arcPath(100, 100, 76, Math.PI, Math.PI * 2)} fill="none" stroke="#eceee8" strokeWidth="22" strokeLinecap="round" />
        {shown > 0 && (
          <path d={arcPath(100, 100, 76, Math.PI, Math.PI + Math.PI * Math.max(shown, 0.001))} fill="none" stroke={color} strokeWidth="22" strokeLinecap="round" />
        )}
        <text x="100" y="94" textAnchor="middle" fontSize="24" fontWeight="800" fill="#26352d">
          {formatRate(rate)}
        </text>
      </svg>
      <p className="text-sm text-[#5f6d64]">{caption}</p>
    </div>
  );
}

export function ChartCardView({ card, onEdit, onDelete }: { card: ChartCard; onEdit?: () => void; onDelete?: () => void }) {
  const goals = useGoals();
  if (!goals?.ctx) return null;
  const range = chartRange(goals.ctx, card);
  return (
    <section className="min-w-0 rounded-3xl border border-[#d8ded4] bg-white p-4">
      <div className="mb-2 flex items-start gap-2">
        <div className="min-w-0">
          <h4 className="truncate font-black">{card.title}</h4>
          <p className="text-[11px] text-[#8a948d]">
            {TYPE_NAMES[card.type]} · {range.from.replace(/-/g, '.')} ~ {range.to.replace(/-/g, '.')}
          </p>
        </div>
        {(onEdit || onDelete) && (
          <div className="ml-auto flex shrink-0 gap-1">
            {onEdit && (
              <button type="button" aria-label="그래프 설정" onClick={onEdit} className="rounded-lg p-1.5 text-[#5f6d64] hover:bg-[#f2f4ef]">
                <Pencil className="size-4" />
              </button>
            )}
            {onDelete && (
              <button type="button" aria-label="그래프 삭제" onClick={onDelete} className="rounded-lg p-1.5 text-[#b42318] hover:bg-[#fbebeb]">
                <Trash2 className="size-4" />
              </button>
            )}
          </div>
        )}
      </div>
      <GoalChart card={card} />
    </section>
  );
}

/** 그래프 카드 설정 창 */
export function ChartEditor({ card, close, save }: { card: ChartCard; close: () => void; save: (card: ChartCard) => void }) {
  const goals = useGoals();
  const [draft, setDraft] = useState(card);
  if (!goals?.docs) return null;
  const kpis = Object.values(goals.docs.config.kpis)
    .filter((kpi) => kpi.active)
    .sort((a, b) => a.order - b.order);
  const groups = Object.values(goals.docs.config.breakdowns).sort((a, b) => a.order - b.order);
  const set = (patch: Partial<ChartCard>) => setDraft((current) => ({ ...current, ...patch }));
  const multi = draft.type === 'line' || draft.type === 'bar' || draft.type === 'stacked';
  return (
    <Modal title="그래프 설정" close={close}>
      <div className="space-y-3">
        <Field label="제목">
          <input className={inputCls} value={draft.title} onChange={(event) => set({ title: event.target.value })} />
        </Field>
        <Field label="그래프 종류">
          <div className="grid grid-cols-3 gap-1.5">
            {(Object.keys(TYPE_NAMES) as ChartType[]).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => set({ type })}
                className={`rounded-lg border px-2 py-2 text-xs font-bold ${draft.type === type ? 'border-[#2f6b4f] bg-[#e3eee7] text-[#245b43]' : 'border-[#d8ded4] bg-white'}`}
              >
                {TYPE_NAMES[type]}
              </button>
            ))}
          </div>
        </Field>
        {draft.type === 'donut' ? (
          <Field label="구성">
            <select className={inputCls} value={draft.donut} onChange={(event) => set({ donut: event.target.value })}>
              <option value="nationality">내국인 · 외국인</option>
              <option value="groupType">개인 · 단체</option>
              {groups.map((group) => (
                <option key={group.id} value={`breakdown:${group.id}`}>
                  {group.name}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <Field label={multi ? '지표 (여러 개 고를 수 있음)' : '지표'}>
            <div className="flex flex-wrap gap-1.5">
              {kpis.map((kpi) => {
                const on = draft.kpiIds.includes(kpi.id);
                return (
                  <button
                    key={kpi.id}
                    type="button"
                    onClick={() =>
                      set({
                        kpiIds: multi
                          ? on
                            ? draft.kpiIds.filter((id) => id !== kpi.id)
                            : [...draft.kpiIds, kpi.id].slice(0, 6)
                          : [kpi.id],
                      })
                    }
                    className={`rounded-full border px-2.5 py-1 text-xs font-bold ${on ? 'border-[#2f6b4f] bg-[#e3eee7] text-[#245b43]' : 'border-[#d8ded4] bg-white'}`}
                  >
                    {kpi.name}
                  </button>
                );
              })}
            </div>
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          {multi && (
            <Field label="단위">
              <select className={inputCls} value={draft.unit} onChange={(event) => set({ unit: event.target.value as ChartCard['unit'] })}>
                <option value="month">월</option>
                <option value="week">주</option>
                <option value="day">일</option>
              </select>
            </Field>
          )}
          <Field label="기간">
            <select className={inputCls} value={draft.period} onChange={(event) => set({ period: event.target.value as ChartCard['period'] })}>
              <option value="fy">올해 (회계연도)</option>
              <option value="prevFy">지난해</option>
              <option value="month">이번 달</option>
              <option value="custom">직접 지정</option>
            </select>
          </Field>
          {draft.period === 'custom' && (
            <>
              <Field label="시작일">
                <input type="date" className={inputCls} value={draft.from} onChange={(event) => set({ from: event.target.value })} />
              </Field>
              <Field label="종료일">
                <input type="date" className={inputCls} value={draft.to} onChange={(event) => set({ to: event.target.value })} />
              </Field>
            </>
          )}
          {multi && (
            <Field label="비교 대상">
              <select className={inputCls} value={draft.compare} onChange={(event) => set({ compare: event.target.value as ChartCard['compare'] })}>
                <option value="target">목표</option>
                <option value="prevYear">전년 같은 기간</option>
                <option value="cumulative">누적 (실적·목표)</option>
                <option value="none">없음</option>
              </select>
            </Field>
          )}
        </div>
        {multi && (
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={draft.showLabels} onChange={(event) => set({ showLabels: event.target.checked })} className="accent-[#2f6b4f]" />
              라벨 보기
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={draft.showValues} onChange={(event) => set({ showValues: event.target.checked })} className="accent-[#2f6b4f]" />
              값 표시
            </label>
          </div>
        )}
        {draft.type !== 'donut' && (
          <Field label="색">
            <ColorDots value={draft.color} onChange={(color) => set({ color })} colors={PALETTE} />
          </Field>
        )}
        {draft.unit === 'day' && multi && (
          <p className="text-[11px] text-[#8a948d]">일 단위는 자동 수집 지표와 일 단위 입장 구성만 그려집니다. 직접 기입 KPI는 월 단위로 보세요.</p>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className={btnCls} onClick={close}>
            취소
          </button>
          <button
            type="button"
            className={primaryCls}
            onClick={() => {
              save({ ...draft, title: draft.title.trim() || '그래프' });
              close();
            }}
          >
            저장
          </button>
        </div>
      </div>
    </Modal>
  );
}
