/**
 * 목표관리 계산: 월·일 실적 합산, 달성률·페이스, 입장 구성 자동 계산, KR 진행률·상태.
 * 화면에서만 계산합니다(저장하지 않음). 같은 입력이면 항상 같은 결과가 나옵니다.
 */
import type { Task } from './types';
import type {
  AutoMetric,
  BreakdownGroup,
  ChartCard,
  GoalDocs,
  GoalStat,
  GoalsConfig,
  KeyResult,
  Kpi,
} from './goals-types';

export type Status = 'good' | 'warn' | 'bad' | 'none';

export type GoalContext = {
  docs: GoalDocs;
  stats: Map<string, GoalStat>;
  /** 실적이 들어온 마지막 날짜 */
  lastStatDate: string;
  today: string;
};

export function makeContext(docs: GoalDocs, statList: GoalStat[], today: string): GoalContext {
  const stats = new Map<string, GoalStat>();
  let lastStatDate = '';
  for (const stat of statList) {
    stats.set(stat.date, stat);
    if (stat.date <= today && stat.date > lastStatDate && stat.visitors !== null) lastStatDate = stat.date;
  }
  return { docs, stats, lastStatDate, today };
}

/* ───────────── 날짜 ───────────── */

export const monthOf = (date: string) => date.slice(0, 7);
export const pad = (n: number) => String(n).padStart(2, '0');

export function daysInMonth(month: string) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function addMonths(month: string, delta: number) {
  const [y, m] = month.split('-').map(Number);
  const index = y * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
}

export function addDaysIso(date: string, delta: number) {
  const time = Date.parse(`${date}T00:00:00Z`) + delta * 86400000;
  return new Date(time).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

export function monthDays(month: string) {
  return Array.from({ length: daysInMonth(month) }, (_, index) => `${month}-${pad(index + 1)}`);
}

/** 오늘이 속한 회계연도의 시작 연도 */
export function fyStartYear(date: string, startMonth: number) {
  const [y, m] = date.split('-').map(Number);
  return m >= startMonth ? y : y - 1;
}

export function fyMonths(startYear: number, startMonth: number) {
  const first = `${startYear}-${pad(startMonth)}`;
  return Array.from({ length: 12 }, (_, index) => addMonths(first, index));
}

/** 회계연도 이름(숫자). 끝나는 해를 붙입니다. 12월 시작이면 2025.12~2026.11 = FY2026 */
export function fyName(startYear: number, startMonth: number) {
  return startMonth === 1 ? startYear : startYear + 1;
}

export function fyLabel(startYear: number, startMonth: number) {
  const end = startMonth === 1 ? `${startYear}.12` : `${startYear + 1}.${pad(startMonth - 1)}`;
  return `FY${fyName(startYear, startMonth)} (${startYear}.${pad(startMonth)}~${end})`;
}

/** 연도 고르기 칸에 쓰는 이름: 전년도·올해·다음 해·그다음 해 */
export const FY_OFFSETS: { offset: number; name: string }[] = [
  { offset: -1, name: '전년도' },
  { offset: 0, name: '올해' },
  { offset: 1, name: '다음 해' },
  { offset: 2, name: '그다음 해' },
];

export function monthLabel(month: string) {
  return `${Number(month.slice(5, 7))}월`;
}

export const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];
export function weekdayOf(date: string) {
  return WEEKDAY[new Date(`${date}T00:00:00Z`).getUTCDay()];
}

/** 월요일 시작 주의 첫날 */
export function weekStartOf(date: string) {
  const dayIndex = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDaysIso(date, -((dayIndex + 6) % 7));
}

/* ───────────── 실적 ───────────── */

export function metricValue(stat: GoalStat | undefined, metric: AutoMetric): number | null {
  if (!stat) return null;
  if (metric === 'domestic')
    return stat.visitors === null ? null : stat.visitors - (stat.foreigners ?? 0);
  return stat[metric];
}

function sumRange(ctx: GoalContext, metric: AutoMetric, from: string, to: string) {
  let total = 0;
  let any = false;
  for (let date = from; date <= to; date = addDaysIso(date, 1)) {
    const value = metricValue(ctx.stats.get(date), metric);
    if (value !== null) {
      total += value;
      any = true;
    }
  }
  return any ? total : null;
}

function baseMetric(group: BreakdownGroup): AutoMetric | null {
  return group.base === 'manual' ? null : group.base;
}

export type BreakdownRow = {
  period: string;
  base: number | null;
  baseManual: boolean;
  values: Record<string, number | null>;
  /** 입력한 칸 합이 기준 합계를 넘으면 true */
  over: boolean;
};

/** 입장 구성 한 기간의 값. 나머지 칸 = 기준 합계 − 입력한 다른 칸 합 */
export function breakdownRow(ctx: GoalContext, group: BreakdownGroup, period: string): BreakdownRow {
  const entered = ctx.docs.data.breakdown[group.id]?.[period] ?? {};
  const metric = baseMetric(group);
  const isDay = period.length === 10;
  const base =
    metric === null
      ? (entered.__base ?? null)
      : isDay
        ? metricValue(ctx.stats.get(period), metric)
        : sumRange(ctx, metric, `${period}-01`, `${period}-${pad(daysInMonth(period))}`);
  const values: Record<string, number | null> = {};
  let enteredSum = 0;
  let anyEntered = false;
  for (const item of group.items) {
    if (item.remainder) continue;
    const value = entered[item.id];
    values[item.id] = value ?? null;
    if (value !== undefined) {
      enteredSum += value;
      anyEntered = true;
    }
  }
  const remainder = group.items.find((item) => item.remainder);
  if (remainder) values[remainder.id] = base !== null && anyEntered ? base - enteredSum : null;
  return {
    period,
    base,
    baseManual: metric === null,
    values,
    over: base !== null && enteredSum > base,
  };
}

/** 입장 구성의 기준 합계와 같은 자동 수집 KPI (예: 내국인 구성 → 내국인 입장 KPI) */
export function baseKpiOf(ctx: GoalContext, group: BreakdownGroup): Kpi | null {
  if (group.base === 'manual') return null;
  const kpis = Object.values(ctx.docs.config.kpis).filter((kpi) => kpi.source === 'auto' && kpi.metric === group.base);
  return kpis.find((kpi) => kpi.id === group.base) ?? kpis.find((kpi) => kpi.active) ?? kpis[0] ?? null;
}

export type BreakdownTargetRow = {
  month: string;
  /** 기준 합계 목표 */
  base: number | null;
  /** true: 합계 목표를 따로 넣지 않아 항목 목표를 더한 값 */
  baseFromItems: boolean;
  values: Record<string, number | null>;
  over: boolean;
};

/**
 * 입장 구성 한 달의 목표.
 * - 합계 목표(현황판 월별 목표와 같은 값)가 있으면: 나머지 칸 목표 = 합계 − 입력한 항목 목표
 * - 합계 목표가 없으면: 모든 항목 목표를 직접 넣고, 합계 = 항목 목표의 합
 */
export function breakdownTargetRow(ctx: GoalContext, group: BreakdownGroup, month: string): BreakdownTargetRow {
  const entered = ctx.docs.data.breakdownTargets[group.id]?.[month] ?? {};
  const baseKpi = baseKpiOf(ctx, group);
  const direct = group.base === 'manual' ? (entered.__base ?? null) : baseKpi ? (ctx.docs.data.targets[baseKpi.id]?.[month] ?? null) : null;
  const values: Record<string, number | null> = {};
  let enteredSum = 0;
  let anyEntered = false;
  for (const item of group.items) {
    if (item.remainder) continue;
    const value = entered[item.id];
    values[item.id] = value ?? null;
    if (value !== undefined) {
      enteredSum += value;
      anyEntered = true;
    }
  }
  const remainder = group.items.find((item) => item.remainder);
  if (direct !== null) {
    if (remainder) values[remainder.id] = anyEntered ? direct - enteredSum : null;
    return { month, base: direct, baseFromItems: false, values, over: enteredSum > direct };
  }
  if (remainder) {
    const value = entered[remainder.id];
    values[remainder.id] = value ?? null;
    if (value !== undefined) {
      enteredSum += value;
      anyEntered = true;
    }
  }
  return { month, base: anyEntered ? enteredSum : null, baseFromItems: true, values, over: false };
}

/** 입장 구성 항목의 월 합계. 일 단위 구성이면 그 달의 날짜 값을 더합니다. */
export function breakdownMonth(ctx: GoalContext, group: BreakdownGroup, itemId: string, month: string) {
  if (group.granularity === 'month') return breakdownRow(ctx, group, month).values[itemId] ?? null;
  let total = 0;
  let any = false;
  for (const date of monthDays(month)) {
    const value = breakdownRow(ctx, group, date).values[itemId];
    if (value !== null && value !== undefined) {
      total += value;
      any = true;
    }
  }
  return any ? total : null;
}

/** KPI의 월 실적 */
export function kpiMonthActual(ctx: GoalContext, kpi: Kpi, month: string): number | null {
  if (kpi.source === 'auto' && kpi.metric)
    return sumRange(ctx, kpi.metric, `${month}-01`, `${month}-${pad(daysInMonth(month))}`);
  if (kpi.source === 'manual') return ctx.docs.data.manual[kpi.id]?.[month] ?? null;
  const group = kpi.breakdownGroupId ? ctx.docs.config.breakdowns[kpi.breakdownGroupId] : undefined;
  if (!group || !kpi.breakdownItemId) return null;
  return breakdownMonth(ctx, group, kpi.breakdownItemId, month);
}

/** KPI의 하루 실적 (자동 수집이나 일 단위 입장 구성만) */
export function kpiDayActual(ctx: GoalContext, kpi: Kpi, date: string): number | null {
  if (kpi.source === 'auto' && kpi.metric) return metricValue(ctx.stats.get(date), kpi.metric);
  if (kpi.source === 'breakdown') {
    const group = kpi.breakdownGroupId ? ctx.docs.config.breakdowns[kpi.breakdownGroupId] : undefined;
    if (group?.granularity === 'day' && kpi.breakdownItemId)
      return breakdownRow(ctx, group, date).values[kpi.breakdownItemId] ?? null;
  }
  return null;
}

export function kpiHasDaily(ctx: GoalContext, kpi: Kpi) {
  if (kpi.source === 'auto') return true;
  if (kpi.source !== 'breakdown' || !kpi.breakdownGroupId) return false;
  return ctx.docs.config.breakdowns[kpi.breakdownGroupId]?.granularity === 'day';
}

/**
 * KPI의 월 목표. 직접 넣은 목표가 먼저이고, 없으면 입장 구성 목표에서 가져옵니다.
 * - 입장 구성 항목 KPI(예: 내국인 온라인): 그 항목의 목표
 * - 자동 수집 KPI(예: 내국인 입장): 같은 기준의 입장 구성에서 항목 목표를 모두 넣었을 때 그 합
 */
export function kpiTarget(ctx: GoalContext, kpi: Kpi, month: string): number | null {
  const direct = ctx.docs.data.targets[kpi.id]?.[month];
  if (direct !== undefined) return direct;
  const groups = Object.values(ctx.docs.config.breakdowns).filter((group) => group.active);
  if (kpi.source === 'breakdown') {
    const group = kpi.breakdownGroupId ? ctx.docs.config.breakdowns[kpi.breakdownGroupId] : undefined;
    return group && kpi.breakdownItemId ? (breakdownTargetRow(ctx, group, month).values[kpi.breakdownItemId] ?? null) : null;
  }
  if (kpi.source === 'auto') {
    for (const group of groups.sort((a, b) => a.order - b.order)) {
      if (group.base !== kpi.metric || baseKpiOf(ctx, group)?.id !== kpi.id) continue;
      const row = breakdownTargetRow(ctx, group, month);
      if (row.baseFromItems && row.base !== null) return row.base;
    }
  }
  return null;
}

/** 현황판 월별 표에서 목표 칸에 '구성 합계'로 보여 줄지 */
export function kpiTargetFromBreakdown(ctx: GoalContext, kpi: Kpi, month: string) {
  return ctx.docs.data.targets[kpi.id]?.[month] === undefined && kpiTarget(ctx, kpi, month) !== null;
}

/** 하루 목표 = 그 달 목표를 날짜 수로 나눈 값 */
export function kpiDayTarget(ctx: GoalContext, kpi: Kpi, date: string) {
  const month = monthOf(date);
  const target = kpiTarget(ctx, kpi, month);
  if (target === null) return null;
  return kpi.aggregate === 'avg' ? target : target / daysInMonth(month);
}

/* ───────────── 판단 ───────────── */

export function statusOf(rate: number | null, config: GoalsConfig): Status {
  if (rate === null || !Number.isFinite(rate)) return 'none';
  if (rate >= config.thresholds.good) return 'good';
  if (rate >= config.thresholds.warn) return 'warn';
  return 'bad';
}

export const STATUS_COLOR: Record<Status, string> = {
  good: '#2e7d4f',
  warn: '#b7791f',
  bad: '#c0392b',
  none: '#8a948d',
};
export const STATUS_BG: Record<Status, string> = {
  good: '#e5f4e4',
  warn: '#f9eeda',
  bad: '#fbebeb',
  none: '#f0efec',
};
export const STATUS_WORD: Record<Status, string> = { good: '정상', warn: '주의', bad: '위험', none: '—' };

export function worst(list: Status[]): Status {
  if (list.includes('bad')) return 'bad';
  if (list.includes('warn')) return 'warn';
  if (list.includes('good')) return 'good';
  return 'none';
}

/** 이번 달에서 실적이 들어온 비율 (기준일까지) */
function elapsedInMonth(ctx: GoalContext, month: string) {
  const asOf = ctx.lastStatDate && monthOf(ctx.lastStatDate) === month ? ctx.lastStatDate : ctx.today;
  if (monthOf(asOf) !== month) return monthOf(asOf) > month ? 1 : 0;
  return Number(asOf.slice(8, 10)) / daysInMonth(month);
}

export type KpiSummary = {
  months: string[];
  annualTarget: number | null;
  ytdActual: number | null;
  ytdTarget: number | null;
  ytdRate: number | null;
  ytdStatus: Status;
  currentMonth: string | null;
  month: { actual: number | null; target: number | null; rate: number | null; pace: number | null; status: Status } | null;
  landing: number | null;
  needPerMonth: number | null;
  asOf: string;
};

/** 회계연도 한 해의 KPI 요약 (누적 달성률, 이번 달, 착지 전망, 남은 달 필요 월평균) */
export function kpiSummary(ctx: GoalContext, kpi: Kpi, startYear: number): KpiSummary {
  const config = ctx.docs.config;
  const months = fyMonths(startYear, config.fyStartMonth);
  const current = monthOf(ctx.today);
  const currentIndex = months.indexOf(current);
  const isPast = months[11] < current;
  const avg = kpi.aggregate === 'avg';
  const targets = months.map((month) => kpiTarget(ctx, kpi, month));
  const actuals = months.map((month) => kpiMonthActual(ctx, kpi, month));
  const anyTarget = targets.some((value) => value !== null);
  const annualTarget = anyTarget
    ? avg
      ? average(targets.filter((value): value is number => value !== null))
      : targets.reduce<number>((sum, value) => sum + (value ?? 0), 0)
    : null;
  const lastIndex = isPast ? 11 : currentIndex;
  let ytdActual: number | null = null;
  let ytdTarget: number | null = null;
  if (lastIndex >= 0) {
    if (avg) {
      const pairs = months
        .slice(0, lastIndex + 1)
        .map((_, index) => [actuals[index], targets[index]] as const)
        .filter(([actual]) => actual !== null);
      ytdActual = pairs.length ? average(pairs.map(([actual]) => actual as number)) : null;
      const withTarget = pairs.filter(([, target]) => target !== null);
      ytdTarget = withTarget.length ? average(withTarget.map(([, target]) => target as number)) : null;
    } else {
      let actualSum = 0;
      let targetSum = 0;
      let anyActual = false;
      let anyTargetSoFar = false;
      for (let index = 0; index <= lastIndex; index += 1) {
        const share = index === currentIndex && !isPast ? elapsedInMonth(ctx, months[index]) : 1;
        if (actuals[index] !== null) {
          actualSum += actuals[index] as number;
          anyActual = true;
        }
        if (targets[index] !== null) {
          targetSum += (targets[index] as number) * share;
          anyTargetSoFar = true;
        }
      }
      ytdActual = anyActual ? actualSum : null;
      ytdTarget = anyTargetSoFar ? targetSum : null;
    }
  }
  const ytdRate = ytdActual !== null && ytdTarget ? ytdActual / ytdTarget : null;
  let month: KpiSummary['month'] = null;
  if (currentIndex >= 0) {
    const actual = actuals[currentIndex];
    const target = targets[currentIndex];
    const elapsed = elapsedInMonth(ctx, current);
    const rate = actual !== null && target ? actual / target : null;
    const pace =
      actual !== null && target ? (avg ? actual / target : elapsed > 0 ? actual / (target * elapsed) : null) : null;
    month = { actual, target, rate, pace, status: statusOf(pace, config) };
  }
  let landing: number | null = null;
  let needPerMonth: number | null = null;
  if (!avg && annualTarget !== null && ytdActual !== null && ytdTarget !== null && ytdRate !== null) {
    landing = ytdActual + (annualTarget - ytdTarget) * Math.min(ytdRate, 3);
    const remainingMonths =
      isPast || currentIndex < 0 ? 0 : 11 - currentIndex + (1 - elapsedInMonth(ctx, current));
    needPerMonth = remainingMonths > 0 ? Math.max(0, (annualTarget - ytdActual) / remainingMonths) : null;
  }
  return {
    months,
    annualTarget,
    ytdActual,
    ytdTarget,
    ytdRate,
    ytdStatus: statusOf(ytdRate, config),
    currentMonth: currentIndex >= 0 ? current : null,
    month,
    landing,
    needPerMonth,
    asOf: ctx.lastStatDate,
  };
}

function average(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

/* ───────────── 그래프 자료 ───────────── */

export type ChartPoint = {
  key: string;
  label: string;
  /** kpi id별 값 */
  actual: Record<string, number | null>;
  target: Record<string, number | null>;
  prev: Record<string, number | null>;
  cumActual: Record<string, number | null>;
  cumTarget: Record<string, number | null>;
  labels: string[];
};

export function chartRange(ctx: GoalContext, card: ChartCard): { from: string; to: string } {
  const startMonth = ctx.docs.config.fyStartMonth;
  const year = fyStartYear(ctx.today, startMonth);
  if (card.period === 'custom' && card.from && card.to && card.from <= card.to) return { from: card.from, to: card.to };
  if (card.period === 'month') {
    const month = monthOf(ctx.today);
    return { from: `${month}-01`, to: `${month}-${pad(daysInMonth(month))}` };
  }
  const months = fyMonths(card.period === 'prevFy' ? year - 1 : year, startMonth);
  return { from: `${months[0]}-01`, to: `${months[11]}-${pad(daysInMonth(months[11]))}` };
}

const shiftYear = (date: string, years: number) => `${Number(date.slice(0, 4)) + years}${date.slice(4)}`;

/** 그래프 카드 한 장의 점 목록 */
export function chartPoints(ctx: GoalContext, card: ChartCard, kpis: Kpi[]): ChartPoint[] {
  const { from, to } = chartRange(ctx, card);
  const buckets: { key: string; label: string; days: string[]; months: string[] }[] = [];
  if (card.unit === 'month') {
    for (let month = monthOf(from); month <= monthOf(to); month = addMonths(month, 1))
      buckets.push({ key: month, label: `${month.slice(2, 4)}.${month.slice(5, 7)}`, days: [], months: [month] });
  } else if (card.unit === 'week') {
    for (let start = weekStartOf(from); start <= to; start = addDaysIso(start, 7)) {
      const days = Array.from({ length: 7 }, (_, index) => addDaysIso(start, index)).filter(
        (date) => date >= from && date <= to,
      );
      buckets.push({ key: start, label: `${Number(start.slice(5, 7))}/${Number(start.slice(8, 10))}~`, days, months: [] });
    }
  } else {
    for (let date = from; date <= to; date = addDaysIso(date, 1))
      buckets.push({ key: date, label: `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`, days: [date], months: [] });
  }
  const valueFor = (kpi: Kpi, bucket: (typeof buckets)[number], years = 0) => {
    if (bucket.months.length) return kpiMonthActual(ctx, kpi, shiftYear(bucket.months[0], years));
    let total = 0;
    let any = false;
    for (const date of bucket.days) {
      const value = kpiDayActual(ctx, kpi, shiftYear(date, years));
      if (value !== null) {
        total += value;
        any = true;
      }
    }
    if (!any) return null;
    return kpi.aggregate === 'avg' ? total / bucket.days.length : total;
  };
  const targetFor = (kpi: Kpi, bucket: (typeof buckets)[number]) => {
    if (bucket.months.length) return kpiTarget(ctx, kpi, bucket.months[0]);
    let total = 0;
    let any = false;
    for (const date of bucket.days) {
      const value = kpiDayTarget(ctx, kpi, date);
      if (value !== null) {
        total += value;
        any = true;
      }
    }
    if (!any) return null;
    return kpi.aggregate === 'avg' ? total / bucket.days.length : total;
  };
  const running: Record<string, { actual: number; target: number; anyActual: boolean; anyTarget: boolean }> = {};
  const labelNames = ctx.docs.config.labels;
  return buckets.map((bucket) => {
    const point: ChartPoint = {
      key: bucket.key,
      label: bucket.label,
      actual: {},
      target: {},
      prev: {},
      cumActual: {},
      cumTarget: {},
      labels: [],
    };
    for (const kpi of kpis) {
      const actual = bucket.days.length && bucket.days.every((date) => date > ctx.today) ? null : valueFor(kpi, bucket);
      const target = targetFor(kpi, bucket);
      point.actual[kpi.id] = actual;
      point.target[kpi.id] = target;
      point.prev[kpi.id] = valueFor(kpi, bucket, -1);
      const run = (running[kpi.id] ??= { actual: 0, target: 0, anyActual: false, anyTarget: false });
      if (actual !== null) {
        run.actual += actual;
        run.anyActual = true;
      }
      if (target !== null) {
        run.target += target;
        run.anyTarget = true;
      }
      const future = (bucket.months[0] ?? bucket.days[0]) > ctx.today;
      point.cumActual[kpi.id] = run.anyActual && !future ? run.actual : null;
      point.cumTarget[kpi.id] = run.anyTarget ? run.target : null;
    }
    const keys = bucket.months.length ? bucket.months : [...bucket.days, ...new Set(bucket.days.map(monthOf))];
    const found = new Set<string>();
    for (const key of keys)
      for (const labelId of ctx.docs.data.periodLabels[key] ?? [])
        if (labelNames[labelId]) found.add(labelNames[labelId].name);
    point.labels = [...found];
    return point;
  });
}

export type DonutSlice = { name: string; value: number; color: string };

export function donutSlices(ctx: GoalContext, card: ChartCard): DonutSlice[] {
  const { from, to } = chartRange(ctx, card);
  const end = to < ctx.today ? to : ctx.today;
  if (card.donut === 'nationality' || card.donut === 'groupType') {
    const total = sumRange(ctx, 'visitors', from, end) ?? 0;
    const part = sumRange(ctx, card.donut === 'nationality' ? 'foreigners' : 'groups', from, end) ?? 0;
    return card.donut === 'nationality'
      ? [
          { name: '내국인', value: Math.max(0, total - part), color: '#2f6b4f' },
          { name: '외국인', value: part, color: '#2563eb' },
        ]
      : [
          { name: '개인', value: Math.max(0, total - part), color: '#2f6b4f' },
          { name: '단체', value: part, color: '#d97706' },
        ];
  }
  const group = ctx.docs.config.breakdowns[card.donut.replace(/^breakdown:/, '')];
  if (!group) return [];
  const slices = group.items.map((item) => ({ name: item.name, value: 0, color: item.color }));
  for (let month = monthOf(from); month <= monthOf(end); month = addMonths(month, 1))
    group.items.forEach((item, index) => {
      const value = breakdownMonth(ctx, group, item.id, month);
      if (value !== null) slices[index].value += Math.max(0, value);
    });
  return slices;
}

/** 기간 합계와 목표 (게이지·숫자 카드용) */
export function periodTotal(ctx: GoalContext, card: ChartCard, kpi: Kpi) {
  const points = chartPoints(ctx, { ...card, unit: 'month' }, [kpi]);
  let actual = 0;
  let target = 0;
  let anyActual = false;
  let anyTarget = false;
  const avg = kpi.aggregate === 'avg';
  const actuals: number[] = [];
  const targets: number[] = [];
  for (const point of points) {
    const a = point.actual[kpi.id];
    const t = point.target[kpi.id];
    if (a !== null) {
      actual += a;
      anyActual = true;
      actuals.push(a);
      if (t !== null) {
        target += t;
        anyTarget = true;
        targets.push(t);
      }
    }
  }
  if (avg)
    return {
      actual: actuals.length ? average(actuals) : null,
      target: targets.length ? average(targets) : null,
    };
  return { actual: anyActual ? actual : null, target: anyTarget ? target : null };
}

/* ───────────── KR ───────────── */

export type KrProgress = {
  value: number | null;
  target: number;
  ratio: number | null;
  /** 기간 경과율 0~1 */
  elapsed: number | null;
  status: Status;
  linked: Task[];
  done: number;
  overdue: number;
  upcoming30: number;
  noPlan: boolean;
  reasons: string[];
};

export function krProgress(ctx: GoalContext, kr: KeyResult, tasks: Task[]): KrProgress {
  const linked = tasks.filter((task) => task.goalKrId === kr.id);
  const done = linked.filter((task) => task.status === 'completed').length;
  const overdue = linked.filter(
    (task) => task.status !== 'completed' && task.status !== 'completion_requested' && (task.endDate ?? task.date) < ctx.today,
  ).length;
  const horizon = addDaysIso(ctx.today, 30);
  const upcoming30 = linked.filter(
    (task) => task.status !== 'completed' && (task.endDate ?? task.date) >= ctx.today && task.date <= horizon,
  ).length;
  let value: number | null = null;
  if (kr.measure === 'tasks') value = done;
  else if (kr.measure === 'manual') value = kr.manualValue;
  else {
    const kpi = ctx.docs.config.kpis[kr.kpiId];
    if (kpi && kr.startDate && kr.dueDate) {
      const values: number[] = [];
      for (let month = monthOf(kr.startDate); month <= monthOf(kr.dueDate) && month <= monthOf(ctx.today); month = addMonths(month, 1)) {
        const monthValue = kpiMonthActual(ctx, kpi, month);
        if (monthValue !== null) values.push(monthValue);
      }
      value = values.length ? (kpi.aggregate === 'avg' ? average(values) : values.reduce((s, v) => s + v, 0)) : null;
    }
  }
  const target = kr.measure === 'tasks' && !kr.target ? linked.length : kr.target;
  const ratio = value !== null && target > 0 ? value / target : null;
  let elapsed: number | null = null;
  if (kr.startDate && kr.dueDate && kr.dueDate > kr.startDate) {
    const total = daysBetween(kr.startDate, kr.dueDate);
    elapsed = Math.min(1, Math.max(0, daysBetween(kr.startDate, ctx.today) / total));
  }
  const reasons: string[] = [];
  let status: Status = 'none';
  const isAvgKpi = kr.measure === 'kpi' && ctx.docs.config.kpis[kr.kpiId]?.aggregate === 'avg';
  if (ratio !== null) {
    if (ratio >= 1) status = 'good';
    else if (isAvgKpi) status = statusOf(ratio, ctx.docs.config);
    else if (elapsed !== null && elapsed > 0) status = statusOf(ratio / elapsed, ctx.docs.config);
    else status = 'good';
    if (status !== 'good') reasons.push('페이스 미달');
  }
  const finished = ratio !== null && ratio >= 1;
  const ended = Boolean(kr.dueDate && kr.dueDate < ctx.today);
  const noPlan = !finished && !ended && upcoming30 === 0;
  if (overdue > 0) {
    reasons.push(`지연 업무 ${overdue}건`);
    status = status === 'bad' ? 'bad' : overdue >= 2 ? 'bad' : 'warn';
  }
  if (noPlan) {
    reasons.push('앞으로 30일 계획 없음');
    if (status === 'good' || status === 'none') status = 'warn';
  }
  return { value, target, ratio, elapsed, status, linked, done, overdue, upcoming30, noPlan, reasons };
}

export function taskStatusOf(task: Task, today: string): Status {
  if (task.status === 'completed') return 'good';
  if (task.status !== 'completion_requested' && (task.endDate ?? task.date) < today) return 'bad';
  return 'none';
}

/* ───────────── 표시 ───────────── */

export function formatNumber(value: number | null | undefined, unit = '') {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const text =
    unit === '원' && abs >= 100000000
      ? `${(value / 100000000).toFixed(1)}억`
      : unit === '원' && abs >= 10000
        ? `${Math.round(value / 10000).toLocaleString('ko-KR')}만`
        : Number.isInteger(value)
          ? value.toLocaleString('ko-KR')
          : value.toLocaleString('ko-KR', { maximumFractionDigits: 1 });
  return unit && unit !== '원' ? `${text}${unit}` : unit === '원' ? `${text}원` : text;
}

export function formatRate(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${(value * 100).toFixed(1)}%`;
}
