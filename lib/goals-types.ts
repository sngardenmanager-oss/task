/**
 * 목표관리·모듈 기능(파크사업팀 전용)의 데이터 모양과 기본값, 정리(normalize) 함수.
 * 브라우저와 서버가 같이 씁니다. 데이터는 app_settings 표에 팀별 칸 4개로 저장합니다.
 *   goals:<팀>:config   설정(회계연도 시작 월, 판단 기준, 라벨, KPI, 입장 구성, 그래프 카드)
 *   goals:<팀>:data     숫자 기록(월별 목표, 직접 기입 값, 입장 구성 값, 기간 라벨, 일자별 특이사항, 월 메모)
 *   goals:<팀>:okr      연간 목표·KR·캔버스 메모
 *   goals:<팀>:modules  표 모듈과 템플릿
 * 기존 업무 저장(workspace_state)과 보고서 저장(weekly_report_state)은 건드리지 않습니다.
 */

/** 이 기능을 켜는 팀. 다른 팀에는 메뉴·화면·API 모두 열리지 않습니다. */
export const GOALS_TEAM_IDS = (process.env.NEXT_PUBLIC_GOALS_TEAM_IDS || 'park')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);

export function goalsEnabled(teamId?: string | null) {
  return Boolean(teamId && GOALS_TEAM_IDS.includes(teamId));
}

export type GoalDocKind = 'config' | 'data' | 'okr' | 'modules';
export const GOAL_DOC_KINDS: GoalDocKind[] = ['config', 'data', 'okr', 'modules'];

/* ───────────── 설정 ───────────── */

export type GoalLabel = { id: string; name: string; color: string; order: number };

export type AutoMetric = 'visitors' | 'domestic' | 'foreigners' | 'groups' | 'revenue';
export const AUTO_METRICS: { id: AutoMetric; name: string; unit: string }[] = [
  { id: 'visitors', name: '입장객', unit: '명' },
  { id: 'domestic', name: '내국인 입장', unit: '명' },
  { id: 'foreigners', name: '외국인 입장', unit: '명' },
  { id: 'groups', name: '단체 입장', unit: '명' },
  { id: 'revenue', name: '매출', unit: '원' },
];

export type Kpi = {
  id: string;
  name: string;
  unit: string;
  /** auto: 자동 수집 실적, manual: 달마다 직접 기입, breakdown: 입장 구성 표의 한 항목 */
  source: 'auto' | 'manual' | 'breakdown';
  metric?: AutoMetric;
  breakdownGroupId?: string;
  breakdownItemId?: string;
  /** sum: 달 값을 더함(입장객 등), avg: 달 값의 평균(만족도 점수 등) */
  aggregate: 'sum' | 'avg';
  order: number;
  active: boolean;
};

export type BreakdownItem = {
  id: string;
  name: string;
  color: string;
  /** 나머지 칸: 기준 합계에서 다른 칸을 뺀 값으로 자동 계산 */
  remainder: boolean;
};

export type BreakdownGroup = {
  id: string;
  name: string;
  /** 기준 합계. manual이면 합계도 직접 입력합니다. */
  base: 'visitors' | 'domestic' | 'foreigners' | 'groups' | 'manual';
  granularity: 'month' | 'day';
  items: BreakdownItem[];
  order: number;
  active: boolean;
};

export type ChartType = 'line' | 'bar' | 'stacked' | 'donut' | 'gauge' | 'number';
export type ChartCard = {
  id: string;
  title: string;
  type: ChartType;
  /** 그래프에 그릴 KPI들 (도넛·게이지·숫자는 첫 번째만 씀) */
  kpiIds: string[];
  /** 도넛 구성: nationality(내국인·외국인), groupType(개인·단체), breakdown:<구성 id> */
  donut: string;
  unit: 'day' | 'week' | 'month';
  period: 'fy' | 'prevFy' | 'month' | 'custom';
  from: string;
  to: string;
  compare: 'target' | 'prevYear' | 'cumulative' | 'none';
  showLabels: boolean;
  showValues: boolean;
  color: string;
  order: number;
};

export type GoalsConfig = {
  /** 회계연도 시작 월 (1~12). 경영플래너와 같게 맞춥니다. */
  fyStartMonth: number;
  /** 달성률 판단 기준: good 이상 정상, warn 이상 주의, 그 아래 위험 */
  thresholds: { good: number; warn: number };
  primaryKpiId: string;
  labels: Record<string, GoalLabel>;
  kpis: Record<string, Kpi>;
  breakdowns: Record<string, BreakdownGroup>;
  charts: Record<string, ChartCard>;
};

/* ───────────── 숫자 기록 ───────────── */

export type GoalsData = {
  /** targets[kpiId]['YYYY-MM'] = 그 달 목표 */
  targets: Record<string, Record<string, number>>;
  /** manual[kpiId]['YYYY-MM'] = 직접 기입 실적 */
  manual: Record<string, Record<string, number>>;
  /** breakdown[구성 id][기간]['__base' | 항목 id] = 입력 값. 기간은 'YYYY-MM' 또는 'YYYY-MM-DD' */
  breakdown: Record<string, Record<string, Record<string, number>>>;
  /** breakdownTargets[구성 id]['YYYY-MM']['__base' | 항목 id] = 그 달 항목별 목표 (실적과 같은 항목으로 나눔) */
  breakdownTargets: Record<string, Record<string, Record<string, number>>>;
  /** periodLabels['YYYY-MM' | 'YYYY-MM-DD'] = 라벨 id 목록 */
  periodLabels: Record<string, string[]>;
  dayNotes: Record<string, string>;
  monthMemos: Record<string, string>;
};

/* ───────────── 연간 목표·KR ───────────── */

export type Objective = {
  id: string;
  title: string;
  description: string;
  color: string;
  startDate: string;
  endDate: string;
  order: number;
  archived: boolean;
};

export type KrLogEntry = { id: string; date: string; value: number | null; note: string; by: string; at: string };

export type KeyResult = {
  id: string;
  objectiveId: string;
  title: string;
  assigneeIds: string[];
  /** kpi: KPI 실적 합산(자동·직접 기입), manual: 진행 값을 직접 기록, tasks: 연결 업무 완료 수 */
  measure: 'kpi' | 'manual' | 'tasks';
  kpiId: string;
  target: number;
  unit: string;
  startDate: string;
  dueDate: string;
  manualValue: number | null;
  order: number;
  log: Record<string, KrLogEntry>;
};

export type CanvasNote = {
  id: string;
  parentKind: 'objective' | 'kr' | 'task';
  parentId: string;
  kind: 'cause' | 'idea' | 'action' | 'memo';
  text: string;
  createdBy: string;
  createdAt: string;
  taskId: string;
};

export type GoalsOkr = {
  objectives: Record<string, Objective>;
  krs: Record<string, KeyResult>;
  notes: Record<string, CanvasNote>;
};

/* ───────────── 표 모듈 ───────────── */

export type ModuleColumnType =
  | 'text'
  | 'number'
  | 'money'
  | 'date'
  | 'month'
  | 'select'
  | 'member'
  | 'link'
  | 'check';

export const MODULE_COLUMN_TYPES: { id: ModuleColumnType; name: string }[] = [
  { id: 'text', name: '글자' },
  { id: 'number', name: '숫자' },
  { id: 'money', name: '금액' },
  { id: 'date', name: '날짜' },
  { id: 'month', name: '월' },
  { id: 'select', name: '선택(라벨)' },
  { id: 'member', name: '팀원' },
  { id: 'link', name: '링크' },
  { id: 'check', name: '체크' },
];

export type SelectOption = { id: string; name: string; color: string };
export type ModuleColumn = { id: string; name: string; type: ModuleColumnType; options: SelectOption[] };
export type CellValue = string | number | boolean | null;
export type ModuleRow = { id: string; order: number; cells: Record<string, CellValue> };

export type ModuleKind = 'table' | 'metrics' | 'checklist' | 'links' | 'memo';
export const MODULE_KINDS: { id: ModuleKind; name: string; hint: string }[] = [
  { id: 'table', name: '자유 표', hint: '열을 직접 정해서 무엇이든 정리' },
  { id: 'metrics', name: '수치 기록표', hint: '날짜·월별로 숫자를 쌓고 그래프로 보기' },
  { id: 'checklist', name: '체크리스트', hint: '해야 할 일과 완료 표시' },
  { id: 'links', name: '링크 모음', hint: '자주 쓰는 문서·시트·사이트 주소' },
  { id: 'memo', name: '메모', hint: '자유 글 기록' },
];

export type GoalModule = {
  id: string;
  title: string;
  kind: ModuleKind;
  /** 붙은 자리: goals-dashboard, goals-library, notes, reports, kr:<id>, task:<id> */
  slot: string;
  columns: ModuleColumn[];
  rows: Record<string, ModuleRow>;
  memo: string;
  /** 수치 기록표에서 그래프로 그릴 숫자 열 */
  chartColumnIds: string[];
  hidden: boolean;
  archived: boolean;
  order: number;
  createdAt: string;
  createdBy: string;
};

export type ModuleTemplate = { id: string; name: string; kind: ModuleKind; columns: ModuleColumn[] };

export type GoalsModules = {
  modules: Record<string, GoalModule>;
  templates: Record<string, ModuleTemplate>;
};

export type GoalDocs = {
  config: GoalsConfig;
  data: GoalsData;
  okr: GoalsOkr;
  modules: GoalsModules;
};

/** 서버가 보내 주는 일별 실적 (매출은 조회·댓글 권한에는 빠짐) */
export type GoalStat = {
  date: string;
  visitors: number | null;
  foreigners: number | null;
  groups: number | null;
  revenue: number | null;
};

export type GoalPatchOp = { path: string[]; value: unknown };

/* ───────────── 기본값 ───────────── */

export const SLOT_NAMES: Record<string, string> = {
  'goals-dashboard': '목표 현황판',
  'goals-library': '자료실',
  notes: '특이사항',
  reports: '보고서',
};

export function slotName(slot: string) {
  if (SLOT_NAMES[slot]) return SLOT_NAMES[slot];
  if (slot.startsWith('kr:')) return 'KR 상세';
  if (slot.startsWith('task:')) return '업무 상세';
  return slot;
}

export const PALETTE = ['#2f6b4f', '#2563eb', '#d97706', '#b91c1c', '#7c3aed', '#0f766e', '#be185d', '#4b5563'];

const label = (id: string, name: string, color: string, order: number): GoalLabel => ({ id, name, color, order });

export function defaultConfig(): GoalsConfig {
  const kpi = (
    id: string,
    name: string,
    unit: string,
    order: number,
    extra: Partial<Kpi>,
  ): Kpi => ({ id, name, unit, source: 'auto', aggregate: 'sum', order, active: true, ...extra });
  return {
    // 기본: 12월 시작 (2025.12~2026.11 = FY2026). 설정에서 바꾸면 모든 연도가 같이 바뀝니다.
    fyStartMonth: 12,
    thresholds: { good: 0.95, warn: 0.9 },
    primaryKpiId: 'visitors',
    labels: Object.fromEntries(
      [
        label('peak', '성수기', '#2f6b4f', 0),
        label('promo', '프로모션', '#2563eb', 1),
        label('rain', '우천 휴장', '#4b5563', 2),
        label('group', '단체 유치', '#d97706', 3),
        label('content', '신규 콘텐츠 오픈', '#7c3aed', 4),
      ].map((item) => [item.id, item]),
    ),
    kpis: Object.fromEntries(
      [
        kpi('visitors', '입장객', '명', 0, { metric: 'visitors' }),
        kpi('domestic', '내국인 입장', '명', 1, { metric: 'domestic' }),
        kpi('foreigners', '외국인 입장', '명', 2, { metric: 'foreigners' }),
        kpi('groups', '단체 입장', '명', 3, { metric: 'groups' }),
        kpi('revenue', '매출', '원', 4, { metric: 'revenue' }),
        kpi('satisfaction', '만족도', '점', 5, { source: 'manual', aggregate: 'avg' }),
      ].map((item) => [item.id, item]),
    ),
    breakdowns: {
      domestic: {
        id: 'domestic',
        name: '내국인 입장 구성',
        base: 'domestic',
        granularity: 'month',
        order: 0,
        active: true,
        items: [
          { id: 'online', name: '온라인', color: '#2563eb', remainder: false },
          { id: 'offline', name: '오프라인', color: '#2f6b4f', remainder: true },
        ],
      },
      foreign: {
        id: 'foreign',
        name: '외국인 입장 구성',
        base: 'foreigners',
        granularity: 'month',
        order: 1,
        active: true,
        items: [
          { id: 'online', name: '온라인', color: '#2563eb', remainder: false },
          { id: 'partner', name: '제휴', color: '#d97706', remainder: false },
          { id: 'offline', name: '오프라인', color: '#2f6b4f', remainder: true },
        ],
      },
    },
    charts: {
      monthly: chartCard('monthly', '월별 목표 대비 실적', 'bar', 0, { compare: 'target' }),
      cumulative: chartCard('cumulative', '누적 실적과 목표', 'line', 1, { compare: 'cumulative' }),
      nationality: chartCard('nationality', '내국인·외국인 구성', 'donut', 2, { compare: 'none' }),
    },
  };
}

export function chartCard(
  id: string,
  title: string,
  type: ChartType,
  order: number,
  extra: Partial<ChartCard> = {},
): ChartCard {
  return {
    id,
    title,
    type,
    kpiIds: ['visitors'],
    donut: 'nationality',
    unit: 'month',
    period: 'fy',
    from: '',
    to: '',
    compare: 'target',
    showLabels: true,
    showValues: false,
    color: '#2f6b4f',
    order,
    ...extra,
  };
}

export function defaultData(): GoalsData {
  return { targets: {}, manual: {}, breakdown: {}, breakdownTargets: {}, periodLabels: {}, dayNotes: {}, monthMemos: {} };
}

export function defaultOkr(): GoalsOkr {
  return { objectives: {}, krs: {}, notes: {} };
}

export const PARTNER_TEMPLATE: ModuleTemplate = {
  id: 'partner',
  name: '제휴처 정리',
  kind: 'table',
  columns: [
    { id: 'name', name: '제휴처명', type: 'text', options: [] },
    {
      id: 'category',
      name: '분류',
      type: 'select',
      options: [
        { id: 'agency', name: '여행사', color: '#2563eb' },
        { id: 'hotel', name: '호텔', color: '#7c3aed' },
        { id: 'rentcar', name: '렌터카', color: '#d97706' },
        { id: 'public', name: '기관', color: '#0f766e' },
      ],
    },
    { id: 'owner', name: '우리 담당자', type: 'member', options: [] },
    { id: 'contractEnd', name: '계약 종료일', type: 'date', options: [] },
    { id: 'terms', name: '할인·제휴 조건', type: 'text', options: [] },
    {
      id: 'status',
      name: '상태',
      type: 'select',
      options: [
        { id: 'talk', name: '협의', color: '#d97706' },
        { id: 'signed', name: '체결', color: '#2f6b4f' },
        { id: 'ended', name: '종료', color: '#4b5563' },
      ],
    },
    { id: 'sent', name: '송객 실적 (명)', type: 'number', options: [] },
    { id: 'memo', name: '메모', type: 'text', options: [] },
  ],
};

export function defaultModules(): GoalsModules {
  return { modules: {}, templates: { partner: PARTNER_TEMPLATE } };
}

export function defaultDoc<K extends GoalDocKind>(kind: K): GoalDocs[K] {
  const made: GoalDocs = {
    config: defaultConfig(),
    data: defaultData(),
    okr: defaultOkr(),
    modules: defaultModules(),
  };
  return made[kind];
}

/* ───────────── 정리(normalize): 저장 전·불러온 뒤 모양을 바로잡습니다 ───────────── */

const ID = /^[A-Za-z0-9_\-:.]{1,80}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;

type Raw = Record<string, unknown>;
const obj = (value: unknown): Raw =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Raw) : {};
const arr = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const str = (value: unknown, max = 200, fallback = '') =>
  typeof value === 'string' ? value.slice(0, max) : fallback;
const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
const int = (value: unknown, fallback: number, min: number, max: number) => {
  const n = num(value);
  return n === null ? fallback : Math.min(max, Math.max(min, Math.round(n)));
};
const bool = (value: unknown, fallback = false) => (typeof value === 'boolean' ? value : fallback);
const color = (value: unknown, fallback = '#2f6b4f') =>
  typeof value === 'string' && COLOR.test(value) ? value : fallback;
const oneOf = <T extends string>(value: unknown, list: readonly T[], fallback: T): T =>
  typeof value === 'string' && (list as readonly string[]).includes(value) ? (value as T) : fallback;
const day = (value: unknown) => (typeof value === 'string' && DAY.test(value) ? value : '');
const ids = (value: unknown, max = 50) =>
  [...new Set(arr(value).filter((item): item is string => typeof item === 'string' && ID.test(item)))].slice(0, max);

function record<T>(value: unknown, make: (raw: Raw, id: string) => T | null, max = 2000) {
  const out: Record<string, T> = {};
  let count = 0;
  for (const [key, raw] of Object.entries(obj(value))) {
    if (!ID.test(key) || count >= max) continue;
    const made = make(obj(raw), key);
    if (made) {
      out[key] = made;
      count += 1;
    }
  }
  return out;
}

function numberMap(value: unknown, keyPattern: RegExp) {
  const out: Record<string, number> = {};
  for (const [key, raw] of Object.entries(obj(value))) {
    const n = num(raw);
    if (keyPattern.test(key) && n !== null) out[key] = n;
  }
  return out;
}

export function normalizeConfig(value: unknown): GoalsConfig {
  const raw = obj(value);
  const base = defaultConfig();
  const thresholds = obj(raw.thresholds);
  const good = num(thresholds.good);
  const warn = num(thresholds.warn);
  const config: GoalsConfig = {
    fyStartMonth: int(raw.fyStartMonth, base.fyStartMonth, 1, 12),
    thresholds: {
      good: good !== null && good > 0 && good <= 2 ? good : base.thresholds.good,
      warn: warn !== null && warn > 0 && warn <= 2 ? warn : base.thresholds.warn,
    },
    primaryKpiId: str(raw.primaryKpiId, 80, base.primaryKpiId),
    labels:
      raw.labels === undefined
        ? base.labels
        : record(raw.labels, (item, id) => ({
            id,
            name: str(item.name, 40) || '라벨',
            color: color(item.color),
            order: int(item.order, 0, 0, 9999),
          })),
    kpis:
      raw.kpis === undefined
        ? base.kpis
        : record(raw.kpis, (item, id) => {
            const source = oneOf(item.source, ['auto', 'manual', 'breakdown'] as const, 'manual');
            return {
              id,
              name: str(item.name, 60) || 'KPI',
              unit: str(item.unit, 10),
              source,
              metric:
                source === 'auto'
                  ? oneOf(item.metric, ['visitors', 'domestic', 'foreigners', 'groups', 'revenue'] as const, 'visitors')
                  : undefined,
              breakdownGroupId: source === 'breakdown' ? str(item.breakdownGroupId, 80) : undefined,
              breakdownItemId: source === 'breakdown' ? str(item.breakdownItemId, 80) : undefined,
              aggregate: oneOf(item.aggregate, ['sum', 'avg'] as const, 'sum'),
              order: int(item.order, 0, 0, 9999),
              active: bool(item.active, true),
            };
          }),
    breakdowns:
      raw.breakdowns === undefined
        ? base.breakdowns
        : record(raw.breakdowns, (item, id) => {
            const items = arr(item.items)
              .map((entry) => obj(entry))
              .filter((entry) => typeof entry.id === 'string' && ID.test(entry.id as string))
              .slice(0, 30)
              .map((entry) => ({
                id: entry.id as string,
                name: str(entry.name, 40) || '항목',
                color: color(entry.color),
                remainder: bool(entry.remainder),
              }));
            // 나머지 칸은 하나만 둡니다.
            let seen = false;
            for (const entry of items) {
              if (entry.remainder && seen) entry.remainder = false;
              if (entry.remainder) seen = true;
            }
            return {
              id,
              name: str(item.name, 60) || '입장 구성',
              base: oneOf(item.base, ['visitors', 'domestic', 'foreigners', 'groups', 'manual'] as const, 'visitors'),
              granularity: oneOf(item.granularity, ['month', 'day'] as const, 'month'),
              items,
              order: int(item.order, 0, 0, 9999),
              active: bool(item.active, true),
            };
          }),
    charts:
      raw.charts === undefined
        ? base.charts
        : record(raw.charts, (item, id) => ({
            id,
            title: str(item.title, 80) || '그래프',
            type: oneOf(item.type, ['line', 'bar', 'stacked', 'donut', 'gauge', 'number'] as const, 'bar'),
            kpiIds: ids(item.kpiIds, 6),
            donut: str(item.donut, 100, 'nationality') || 'nationality',
            unit: oneOf(item.unit, ['day', 'week', 'month'] as const, 'month'),
            period: oneOf(item.period, ['fy', 'prevFy', 'month', 'custom'] as const, 'fy'),
            from: day(item.from),
            to: day(item.to),
            compare: oneOf(item.compare, ['target', 'prevYear', 'cumulative', 'none'] as const, 'target'),
            showLabels: bool(item.showLabels, true),
            showValues: bool(item.showValues),
            color: color(item.color),
            order: int(item.order, 0, 0, 9999),
          })),
  };
  if (!config.kpis[config.primaryKpiId]) config.primaryKpiId = Object.keys(config.kpis)[0] ?? '';
  return config;
}

export function normalizeData(value: unknown): GoalsData {
  const raw = obj(value);
  const nested = (source: unknown) => {
    const out: Record<string, Record<string, number>> = {};
    for (const [key, inner] of Object.entries(obj(source)))
      if (ID.test(key)) out[key] = numberMap(inner, MONTH);
    return out;
  };
  const groupValues = (source: unknown, allowDays: boolean) => {
    const result: GoalsData['breakdown'] = {};
    for (const [groupId, periods] of Object.entries(obj(source))) {
      if (!ID.test(groupId)) continue;
      const out: Record<string, Record<string, number>> = {};
      for (const [period, cells] of Object.entries(obj(periods)))
        if (MONTH.test(period) || (allowDays && DAY.test(period))) {
          const values = numberMap(cells, ID);
          if (Object.keys(values).length) out[period] = values;
        }
      if (Object.keys(out).length) result[groupId] = out;
    }
    return result;
  };
  const breakdown = groupValues(raw.breakdown, true);
  const breakdownTargets = groupValues(raw.breakdownTargets, false);
  const periodLabels: GoalsData['periodLabels'] = {};
  for (const [period, list] of Object.entries(obj(raw.periodLabels)))
    if (MONTH.test(period) || DAY.test(period)) {
      const clean = ids(list, 10);
      if (clean.length) periodLabels[period] = clean;
    }
  const texts = (source: unknown, pattern: RegExp) => {
    const out: Record<string, string> = {};
    for (const [key, text] of Object.entries(obj(source)))
      if (pattern.test(key) && typeof text === 'string' && text.trim()) out[key] = text.slice(0, 2000);
    return out;
  };
  return {
    targets: nested(raw.targets),
    manual: nested(raw.manual),
    breakdown,
    breakdownTargets,
    periodLabels,
    dayNotes: texts(raw.dayNotes, DAY),
    monthMemos: texts(raw.monthMemos, MONTH),
  };
}

export function normalizeOkr(value: unknown): GoalsOkr {
  const raw = obj(value);
  const objectives = record(raw.objectives, (item, id) => ({
    id,
    title: str(item.title, 120) || '목표',
    description: str(item.description, 2000),
    color: color(item.color),
    startDate: day(item.startDate),
    endDate: day(item.endDate),
    order: int(item.order, 0, 0, 9999),
    archived: bool(item.archived),
  }));
  const krs = record(raw.krs, (item, id) => {
    const objectiveId = str(item.objectiveId, 80);
    if (!objectives[objectiveId]) return null;
    return {
      id,
      objectiveId,
      title: str(item.title, 160) || '핵심결과',
      assigneeIds: ids(item.assigneeIds, 20),
      measure: oneOf(item.measure, ['kpi', 'manual', 'tasks'] as const, 'manual'),
      kpiId: str(item.kpiId, 80),
      target: num(item.target) ?? 0,
      unit: str(item.unit, 10),
      startDate: day(item.startDate),
      dueDate: day(item.dueDate),
      manualValue: num(item.manualValue),
      order: int(item.order, 0, 0, 9999),
      log: record(
        item.log,
        (entry, logId) => ({
          id: logId,
          date: day(entry.date),
          value: num(entry.value),
          note: str(entry.note, 1000),
          by: str(entry.by, 80),
          at: str(entry.at, 40),
        }),
        500,
      ),
    };
  });
  const notes = record(raw.notes, (item, id) => ({
    id,
    parentKind: oneOf(item.parentKind, ['objective', 'kr', 'task'] as const, 'kr'),
    parentId: str(item.parentId, 80),
    kind: oneOf(item.kind, ['cause', 'idea', 'action', 'memo'] as const, 'memo'),
    text: str(item.text, 2000),
    createdBy: str(item.createdBy, 80),
    createdAt: str(item.createdAt, 40),
    taskId: str(item.taskId, 80),
  }));
  return { objectives, krs, notes };
}

function normalizeColumns(value: unknown): ModuleColumn[] {
  const seen = new Set<string>();
  return arr(value)
    .map((entry) => obj(entry))
    .filter((entry) => {
      const id = entry.id;
      if (typeof id !== 'string' || !ID.test(id) || seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .slice(0, 40)
    .map((entry) => ({
      id: entry.id as string,
      name: str(entry.name, 60) || '열',
      type: oneOf(
        entry.type,
        ['text', 'number', 'money', 'date', 'month', 'select', 'member', 'link', 'check'] as const,
        'text',
      ),
      options: arr(entry.options)
        .map((option) => obj(option))
        .filter((option) => typeof option.id === 'string' && ID.test(option.id as string))
        .slice(0, 40)
        .map((option) => ({
          id: option.id as string,
          name: str(option.name, 40) || '선택',
          color: color(option.color),
        })),
    }));
}

function cell(value: unknown): CellValue {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') return value.slice(0, 2000);
  return null;
}

export function normalizeModules(value: unknown): GoalsModules {
  const raw = obj(value);
  const modules = record(
    raw.modules,
    (item, id) => {
      const columns = normalizeColumns(item.columns);
      const columnIds = new Set(columns.map((column) => column.id));
      return {
        id,
        title: str(item.title, 80) || '표',
        kind: oneOf(item.kind, ['table', 'metrics', 'checklist', 'links', 'memo'] as const, 'table'),
        slot: str(item.slot, 120, 'goals-library') || 'goals-library',
        columns,
        rows: record(
          item.rows,
          (row, rowId) => {
            const cells: Record<string, CellValue> = {};
            for (const [key, cellValue] of Object.entries(obj(row.cells)))
              if (columnIds.has(key)) {
                const made = cell(cellValue);
                if (made !== null && made !== '') cells[key] = made;
              }
            return { id: rowId, order: num(row.order) ?? 0, cells };
          },
          3000,
        ),
        memo: str(item.memo, 20000),
        chartColumnIds: ids(item.chartColumnIds, 10).filter((columnId) => columnIds.has(columnId)),
        hidden: bool(item.hidden),
        archived: bool(item.archived),
        order: num(item.order) ?? 0,
        createdAt: str(item.createdAt, 40),
        createdBy: str(item.createdBy, 80),
      };
    },
    300,
  );
  const templates =
    raw.templates === undefined
      ? defaultModules().templates
      : record(
          raw.templates,
          (item, id) => ({
            id,
            name: str(item.name, 60) || '템플릿',
            kind: oneOf(item.kind, ['table', 'metrics', 'checklist', 'links', 'memo'] as const, 'table'),
            columns: normalizeColumns(item.columns),
          }),
          100,
        );
  return { modules, templates };
}

export function normalizeDoc<K extends GoalDocKind>(kind: K, value: unknown): GoalDocs[K] {
  const made = {
    config: () => normalizeConfig(value),
    data: () => normalizeData(value),
    okr: () => normalizeOkr(value),
    modules: () => normalizeModules(value),
  }[kind]();
  return made as GoalDocs[K];
}

/* ───────────── 부분 변경(patch) ───────────── */

export const PATH_SEGMENT = /^[A-Za-z0-9_\-:.]{1,80}$/;

/** path 위치의 값을 바꿉니다. value가 null이거나 undefined면 그 칸을 지웁니다. 원본은 바꾸지 않습니다. */
export function applyPatch<T>(doc: T, ops: GoalPatchOp[]): T {
  let next: unknown = doc;
  for (const op of ops) next = setPath(next, op.path, op.value);
  return next as T;
}

function setPath(target: unknown, path: string[], value: unknown): unknown {
  if (!path.length) return value;
  const [head, ...rest] = path;
  const current = obj(target);
  const copy: Raw = { ...current };
  if (!rest.length) {
    if (value === null || value === undefined) delete copy[head];
    else copy[head] = value;
    return copy;
  }
  copy[head] = setPath(current[head], rest, value);
  return copy;
}

/** 새 id. 브라우저·서버 모두에서 씁니다. */
export function goalId(prefix: string) {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}-${random}`;
}
