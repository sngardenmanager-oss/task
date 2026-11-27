'use client';

import { useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import {
  addMonths,
  fyLabel,
  fyStartYear,
  formatNumber,
  formatRate,
  kpiDayActual,
  kpiHasDaily,
  kpiMonthActual,
  kpiSummary,
  kpiTarget,
  monthDays,
  monthLabel,
  monthOf,
  statusOf,
  STATUS_COLOR,
  weekdayOf,
  type GoalContext,
} from '@/lib/goals-calc';
import { chartCard, goalId, type ChartCard, type GoalLabel, type Kpi } from '@/lib/goals-types';
import { ChartCardView, ChartEditor } from './goal-chart';
import { ModuleSlot } from './goal-modules';
import { useGoals, type GoalsApi } from './goals-context';
import { btnCls, Card, Chip, inputCls, NumberCell, StatusPill, TextCell } from './ui';

export default function GoalDashboard() {
  const goals = useGoals();
  const [kpiId, setKpiId] = useState<string | null>(null);
  const [yearOffset, setYearOffset] = useState(0);
  const [editing, setEditing] = useState<ChartCard | null>(null);
  const [dayMonth, setDayMonth] = useState<string | null>(null);
  if (!goals?.ctx || !goals.docs) return null;
  const { ctx, docs, isAdmin } = goals;
  const config = docs.config;
  const kpis = Object.values(config.kpis)
    .filter((kpi) => kpi.active)
    .sort((a, b) => a.order - b.order);
  const kpi = config.kpis[kpiId ?? config.primaryKpiId] ?? kpis[0];
  const startYear = fyStartYear(ctx.today, config.fyStartMonth) + yearOffset;
  const charts = Object.values(config.charts).sort((a, b) => a.order - b.order);
  const months = kpi ? kpiSummary(ctx, kpi, startYear).months : [];
  const shownMonth = dayMonth && months.includes(dayMonth) ? dayMonth : months.includes(monthOf(ctx.today)) ? monthOf(ctx.today) : months[0];

  const patch = goals.patch;
  function saveChart(card: ChartCard) {
    void patch('config', [{ path: ['charts', card.id], value: card }], '그래프를 저장했습니다.');
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="KPI 선택" className={`${inputCls} w-auto font-bold`} value={kpi?.id ?? ''} onChange={(event) => setKpiId(event.target.value)}>
          {kpis.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <select aria-label="연도 선택" className={`${inputCls} w-auto`} value={yearOffset} onChange={(event) => setYearOffset(Number(event.target.value))}>
          <option value={-1}>{fyLabel(startYear - yearOffset - 1, config.fyStartMonth)}</option>
          <option value={0}>{fyLabel(startYear - yearOffset, config.fyStartMonth)} (올해)</option>
          <option value={1}>{fyLabel(startYear - yearOffset + 1, config.fyStartMonth)}</option>
        </select>
        <button type="button" className={btnCls} onClick={() => void goals.reload()} disabled={goals.loading}>
          <RefreshCw className={`size-4 ${goals.loading ? 'animate-spin' : ''}`} />
          새로고침
        </button>
        {ctx.lastStatDate && <span className="text-xs text-[#8a948d]">실적 기준일 {ctx.lastStatDate.replace(/-/g, '.')}</span>}
      </div>

      {kpi ? <SummaryCards goals={goals} ctx={ctx} kpi={kpi} startYear={startYear} /> : <p className="text-sm">KPI를 먼저 설정해 주세요.</p>}

      {goals.plannerSummary && (
        <p className="rounded-2xl bg-[#f6f6f1] px-4 py-2 text-xs text-[#5f6d64]">
          참고: 경영플래너 FY{goals.plannerSummary.fy} 누적 달성률 {formatRate(goals.plannerSummary.ytd?.rate ?? null)}
          {goals.plannerSummary.asOf ? ` (기준일 ${goals.plannerSummary.asOf})` : ''}. 회계연도 시작 월이 다르면 설정에서 맞춰 주세요.
        </p>
      )}

      <div>
        <div className="mb-2 flex items-center gap-2">
          <h3 className="text-base font-black">그래프</h3>
          {isAdmin && (
            <button
              type="button"
              className={`${btnCls} ml-auto`}
              onClick={() => setEditing(chartCard(goalId('chart'), '새 그래프', 'bar', charts.length, { kpiIds: kpi ? [kpi.id] : [] }))}
            >
              <Plus className="size-4" />
              그래프 추가
            </button>
          )}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {charts.map((card) => (
            <ChartCardView
              key={card.id}
              card={card}
              onEdit={isAdmin ? () => setEditing(card) : undefined}
              onDelete={
                isAdmin
                  ? () => {
                      if (window.confirm(`'${card.title}' 그래프를 삭제할까요?`))
                        void goals.patch('config', [{ path: ['charts', card.id], value: null }], '그래프를 삭제했습니다.');
                    }
                  : undefined
              }
            />
          ))}
        </div>
      </div>

      {kpi && <MonthlyTable goals={goals} ctx={ctx} kpi={kpi} months={months} />}
      {kpi && shownMonth && <DailyTable goals={goals} ctx={ctx} kpi={kpi} months={months} month={shownMonth} setMonth={setDayMonth} />}

      <ModuleSlot slot="goals-dashboard" />

      {editing && <ChartEditor card={editing} close={() => setEditing(null)} save={saveChart} />}
    </div>
  );
}

function SummaryCards({ goals, ctx, kpi, startYear }: { goals: GoalsApi; ctx: GoalContext; kpi: Kpi; startYear: number }) {
  const summary = kpiSummary(ctx, kpi, startYear);
  const avg = kpi.aggregate === 'avg';
  const cards = [
    {
      title: avg ? '올해 평균 달성률' : '올해 누적 달성률',
      value: formatRate(summary.ytdRate),
      status: summary.ytdStatus,
      sub: `실적 ${formatNumber(summary.ytdActual, kpi.unit)} / 목표 ${formatNumber(summary.ytdTarget, kpi.unit)}${avg ? '' : ' (기준일까지)'}`,
    },
    {
      title: summary.currentMonth ? `이번 달 (${monthLabel(summary.currentMonth)})` : '이번 달',
      value: formatRate(summary.month?.rate ?? null),
      status: summary.month?.status ?? 'none',
      sub: summary.month
        ? `${formatNumber(summary.month.actual, kpi.unit)} / 월 목표 ${formatNumber(summary.month.target, kpi.unit)}${avg ? '' : ` · 페이스 ${formatRate(summary.month.pace)}`}`
        : '이 연도에 포함되지 않은 달',
    },
    {
      title: '연간 착지 전망',
      value: avg ? '—' : formatNumber(summary.landing, kpi.unit),
      status: statusOf(summary.landing !== null && summary.annualTarget ? summary.landing / summary.annualTarget : null, ctx.docs.config),
      sub: `연간 목표 ${formatNumber(summary.annualTarget, kpi.unit)}`,
    },
    {
      title: '남은 달 필요 월평균',
      value: avg ? '—' : formatNumber(summary.needPerMonth, kpi.unit),
      status: 'none' as const,
      sub: avg ? '평균형 KPI는 계산하지 않음' : '목표를 채우려면 한 달에 필요한 양',
    },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => (
        <div key={card.title} className="rounded-3xl border border-[#d8ded4] bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[#5f6d64]">
            {card.title}
            {card.status !== 'none' && <StatusPill status={card.status} />}
          </div>
          <div className="mt-1 text-2xl font-black tabular-nums" style={{ color: card.status === 'none' ? '#26352d' : STATUS_COLOR[card.status] }}>
            {card.value}
          </div>
          <div className="mt-1 text-xs text-[#6b756e]">{card.sub}</div>
        </div>
      ))}
      {!summary.annualTarget && goals.isAdmin && (
        <p className="text-xs text-[#b7791f] sm:col-span-2 xl:col-span-4">아래 월별 표에서 달마다 목표를 입력하면 달성률이 계산됩니다.</p>
      )}
    </div>
  );
}

function LabelPicker({
  goals,
  period,
}: {
  goals: GoalsApi;
  period: string;
}) {
  const labels = goals.docs!.config.labels;
  const current = goals.docs!.data.periodLabels[period] ?? [];
  const options = Object.values(labels)
    .filter((label) => !current.includes(label.id))
    .sort((a, b) => a.order - b.order);
  const save = (next: string[]) =>
    void goals.patch('data', [{ path: ['periodLabels', period], value: next.length ? next : null }]);
  return (
    <div className="flex flex-wrap items-center gap-1">
      {current
        .map((id) => labels[id])
        .filter((label): label is GoalLabel => Boolean(label))
        .map((label) => (
          <Chip key={label.id} color={label.color} onRemove={goals.canEdit ? () => save(current.filter((id) => id !== label.id)) : undefined}>
            {label.name}
          </Chip>
        ))}
      {goals.canEdit && options.length > 0 && (
        <select
          aria-label="라벨 추가"
          className="h-6 rounded-full border border-dashed border-[#c5ccc3] bg-transparent px-1 text-[11px] text-[#6b756e]"
          value=""
          onChange={(event) => event.target.value && save([...current, event.target.value])}
        >
          <option value="">+ 라벨</option>
          {options.map((label) => (
            <option key={label.id} value={label.id}>
              {label.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

function MonthlyTable({ goals, ctx, kpi, months }: { goals: GoalsApi; ctx: GoalContext; kpi: Kpi; months: string[] }) {
  const docs = goals.docs!;
  const manual = kpi.source === 'manual';
  return (
    <Card
      title={`월별 ${kpi.name} 목표와 실적`}
      actions={<span className="text-xs text-[#8a948d]">{manual ? '실적은 직접 기입합니다.' : kpi.source === 'auto' ? '실적은 자동 수집 값입니다.' : '실적은 입장 구성 표에서 계산됩니다.'}</span>}
    >
      <div className="-mx-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="border-b border-[#e5e7e2] text-left text-xs text-[#5f6d64]">
              <th className="py-2 pr-2">월</th>
              <th className="w-32 py-2 pr-2 text-right">목표</th>
              <th className="w-32 py-2 pr-2 text-right">실적</th>
              <th className="w-24 py-2 pr-2 text-right">달성률</th>
              <th className="w-28 py-2 pr-2 text-right">전년 같은 달</th>
              <th className="py-2 pr-2">라벨</th>
              <th className="w-56 py-2">메모</th>
            </tr>
          </thead>
          <tbody>
            {months.map((month) => {
              const target = kpiTarget(ctx, kpi, month);
              const actual = kpiMonthActual(ctx, kpi, month);
              const rate = actual !== null && target ? actual / target : null;
              const status = month > monthOf(ctx.today) ? 'none' : statusOf(rate, docs.config);
              return (
                <tr key={month} className="border-b border-[#f0f1ec] align-middle">
                  <td className="py-1.5 pr-2 font-bold">
                    {month.slice(0, 4)}.{month.slice(5, 7)}
                  </td>
                  <td className="py-1.5 pr-2">
                    <NumberCell
                      label={`${month} 목표`}
                      value={target}
                      disabled={!goals.isAdmin}
                      onCommit={(value) => void goals.patch('data', [{ path: ['targets', kpi.id, month], value }])}
                    />
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">
                    {manual ? (
                      <NumberCell
                        label={`${month} 실적`}
                        value={actual}
                        disabled={!goals.canEdit}
                        onCommit={(value) => void goals.patch('data', [{ path: ['manual', kpi.id, month], value }])}
                      />
                    ) : (
                      formatNumber(actual, kpi.unit)
                    )}
                  </td>
                  <td className="py-1.5 pr-2 text-right font-bold tabular-nums" style={{ color: STATUS_COLOR[status] }}>
                    {formatRate(rate)}
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums text-[#6b756e]">{formatNumber(kpiMonthActual(ctx, kpi, addMonths(month, -12)), kpi.unit)}</td>
                  <td className="py-1.5 pr-2">
                    <LabelPicker goals={goals} period={month} />
                  </td>
                  <td className="py-1.5">
                    <TextCell
                      label={`${month} 메모`}
                      value={docs.data.monthMemos[month] ?? ''}
                      disabled={!goals.canEdit}
                      placeholder="메모"
                      onCommit={(value) => void goals.patch('data', [{ path: ['monthMemos', month], value: value.trim() ? value : null }])}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function DailyTable({
  goals,
  ctx,
  kpi,
  months,
  month,
  setMonth,
}: {
  goals: GoalsApi;
  ctx: GoalContext;
  kpi: Kpi;
  months: string[];
  month: string;
  setMonth: (month: string) => void;
}) {
  const docs = goals.docs!;
  const daily = kpiHasDaily(ctx, kpi);
  const businessNotes = goals.data.notes.filter((note) => note.affectsBusiness && note.date.startsWith(month));
  return (
    <Card
      title="일자별 기록 · 특이사항"
      actions={
        <select aria-label="월 선택" className={`${inputCls} w-auto`} value={month} onChange={(event) => setMonth(event.target.value)}>
          {months.map((item) => (
            <option key={item} value={item}>
              {item.slice(0, 4)}년 {monthLabel(item)}
            </option>
          ))}
        </select>
      }
    >
      <p className="mb-2 text-xs text-[#8a948d]">특이사항이 있는 날만 적으면 됩니다. 라벨은 그래프에도 함께 표시됩니다.</p>
      <div className="-mx-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-[#e5e7e2] text-left text-xs text-[#5f6d64]">
              <th className="w-24 py-2 pr-2">날짜</th>
              <th className="w-28 py-2 pr-2 text-right">{daily ? kpi.name : '입장객'}</th>
              <th className="w-56 py-2 pr-2">라벨</th>
              <th className="py-2">특이사항</th>
            </tr>
          </thead>
          <tbody>
            {monthDays(month).map((date) => {
              const value = daily ? kpiDayActual(ctx, kpi, date) : (ctx.stats.get(date)?.visitors ?? null);
              const weekday = weekdayOf(date);
              const notes = businessNotes.filter((note) => note.date === date);
              const future = date > ctx.today;
              return (
                <tr key={date} className={`border-b border-[#f0f1ec] ${future ? 'opacity-60' : ''}`}>
                  <td className={`py-1 pr-2 font-bold ${weekday === '일' ? 'text-[#b44a42]' : weekday === '토' ? 'text-[#416b8f]' : ''}`}>
                    {Number(date.slice(8))}일 ({weekday})
                  </td>
                  <td className="py-1 pr-2 text-right tabular-nums">{formatNumber(value, daily ? kpi.unit : '명')}</td>
                  <td className="py-1 pr-2">
                    <LabelPicker goals={goals} period={date} />
                  </td>
                  <td className="py-1">
                    <div className="flex flex-col gap-1">
                      <TextCell
                        label={`${date} 특이사항`}
                        value={docs.data.dayNotes[date] ?? ''}
                        disabled={!goals.canEdit}
                        placeholder="특이사항 없음"
                        className="h-8"
                        onCommit={(text) => void goals.patch('data', [{ path: ['dayNotes', date], value: text.trim() ? text : null }])}
                      />
                      {notes.map((note) => (
                        <span key={note.id} className="text-[11px] text-[#b7791f]">
                          현장 특이사항(경영 영향): {note.label || note.body.slice(0, 40)}
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {goals.isAdmin && (
        <p className="mt-2 text-[11px] text-[#8a948d]">라벨 종류는 ‘설정’ 탭에서 추가·수정합니다.</p>
      )}
    </Card>
  );
}
