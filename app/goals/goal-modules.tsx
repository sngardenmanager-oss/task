'use client';

import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Columns3,
  Download,
  ExternalLink,
  EyeOff,
  Eye,
  Plus,
  Save,
  Tags,
  Trash2,
  X,
} from 'lucide-react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { downloadReportBlob } from '@/lib/report-export';
import { formatNumber } from '@/lib/goals-calc';
import {
  goalId,
  MODULE_COLUMN_TYPES,
  MODULE_KINDS,
  PALETTE,
  PARTNER_TEMPLATE,
  slotName,
  SLOT_NAMES,
  type CellValue,
  type GoalModule,
  type ModuleColumn,
  type ModuleColumnType,
  type ModuleKind,
  type ModuleRow,
  type SelectOption,
} from '@/lib/goals-types';
import { useGoals, type GoalsApi } from './goals-context';
import { btnCls, Card, ColorDots, dangerCls, Empty, Field, inputCls, Modal, NumberCell, primaryCls, TextCell } from './ui';

const col = (name: string, type: ModuleColumnType): ModuleColumn => ({ id: goalId('col'), name, type, options: [] });

function starterColumns(kind: ModuleKind): ModuleColumn[] {
  if (kind === 'metrics') return [col('월', 'month'), col('값', 'number'), col('메모', 'text')];
  if (kind === 'checklist') return [col('할 일', 'text'), col('담당', 'member'), col('기한', 'date'), col('완료', 'check')];
  if (kind === 'links') return [col('제목', 'text'), col('주소', 'link'), col('설명', 'text')];
  if (kind === 'memo') return [];
  return [col('항목', 'text'), col('내용', 'text')];
}

/** 이 자리에 붙인 모듈들 + (관리자) 모듈 추가 버튼 */
export function ModuleSlot({ slot, compact = false }: { slot: string; compact?: boolean }) {
  const goals = useGoals();
  const [adding, setAdding] = useState(false);
  if (!goals?.docs) return null;
  const modules = Object.values(goals.docs.modules.modules)
    .filter((module) => module.slot === slot && !module.archived && (!module.hidden || goals.isAdmin))
    .sort((a, b) => a.order - b.order);
  if (!modules.length && !goals.isAdmin) return null;
  return (
    <div className="space-y-3">
      {modules.map((module) => (
        <ModuleView key={module.id} goals={goals} module={module} />
      ))}
      {goals.isAdmin && (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className={
            compact
              ? 'inline-flex items-center gap-1 text-xs font-bold text-[#2f6b4f] hover:underline'
              : 'flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[#c5ccc3] py-2.5 text-sm font-bold text-[#5f6d64] hover:bg-[#f6f6f1]'
          }
        >
          <Plus className="size-4" />
          {compact ? '이 업무에 표 모듈 붙이기' : `모듈 추가 (${slotName(slot)})`}
        </button>
      )}
      {adding && <AddModule goals={goals} slot={slot} close={() => setAdding(false)} />}
    </div>
  );
}

function AddModule({ goals, slot, close }: { goals: GoalsApi; slot: string; close: () => void }) {
  const templates = Object.values(goals.docs!.modules.templates);
  const [kind, setKind] = useState<ModuleKind>('table');
  const [templateId, setTemplateId] = useState<string>(templates.some((item) => item.id === PARTNER_TEMPLATE.id) ? PARTNER_TEMPLATE.id : '');
  const [title, setTitle] = useState('');
  const [target, setTarget] = useState(slot);
  const template = templates.find((item) => item.id === templateId && item.kind === kind);
  const slotChoices = [...new Set([slot, ...Object.keys(SLOT_NAMES)])];
  return (
    <Modal title="모듈 추가" close={close}>
      <div className="space-y-3">
        <Field label="종류">
          <div className="grid gap-1.5 sm:grid-cols-2">
            {MODULE_KINDS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setKind(item.id)}
                className={`rounded-xl border p-2 text-left ${kind === item.id ? 'border-[#2f6b4f] bg-[#e3eee7]' : 'border-[#d8ded4] bg-white'}`}
              >
                <b className="block text-sm">{item.name}</b>
                <span className="text-[11px] text-[#6b756e]">{item.hint}</span>
              </button>
            ))}
          </div>
        </Field>
        {kind !== 'memo' && templates.some((item) => item.kind === kind) && (
          <Field label="시작할 열 구성" hint="템플릿으로 시작해도 열은 나중에 모두 지우거나 추가할 수 있습니다.">
            <select className={inputCls} value={template ? templateId : ''} onChange={(event) => setTemplateId(event.target.value)}>
              <option value="">기본 열</option>
              {templates
                .filter((item) => item.kind === kind)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
            </select>
          </Field>
        )}
        <Field label="이름">
          <input className={inputCls} value={title} placeholder={template?.name ?? MODULE_KINDS.find((item) => item.id === kind)?.name} onChange={(event) => setTitle(event.target.value)} />
        </Field>
        <Field label="붙일 자리">
          <select className={inputCls} value={target} onChange={(event) => setTarget(event.target.value)}>
            {slotChoices.map((item) => (
              <option key={item} value={item}>
                {slotName(item)}
              </option>
            ))}
          </select>
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className={btnCls} onClick={close}>
            취소
          </button>
          <button
            type="button"
            className={primaryCls}
            onClick={() => {
              const id = goalId('mod');
              const columns = template ? template.columns.map((column) => ({ ...column, options: column.options.map((option) => ({ ...option })) })) : starterColumns(kind);
              const created: GoalModule = {
                id,
                title: title.trim() || template?.name || MODULE_KINDS.find((item) => item.id === kind)!.name,
                kind,
                slot: target,
                columns,
                rows: {},
                memo: '',
                chartColumnIds: kind === 'metrics' ? columns.filter((column) => column.type === 'number').map((column) => column.id) : [],
                hidden: false,
                archived: false,
                order: Date.now(),
                createdAt: new Date().toISOString(),
                createdBy: goals.actor.name,
              };
              void goals.patch('modules', [{ path: ['modules', id], value: created }], '모듈을 추가했습니다.');
              close();
            }}
          >
            추가
          </button>
        </div>
      </div>
    </Modal>
  );
}

function ModuleView({ goals, module }: { goals: GoalsApi; module: GoalModule }) {
  const [open, setOpen] = useState(!module.hidden);
  const [editingColumns, setEditingColumns] = useState(false);
  const [pasting, setPasting] = useState(false);
  const patch = (path: string[], value: unknown, message?: string) => void goals.patch('modules', [{ path: ['modules', module.id, ...path], value }], message);
  return (
    <section className={`rounded-3xl border bg-white ${module.hidden ? 'border-dashed border-[#c5ccc3]' : 'border-[#d8ded4]'}`}>
      <div className="flex flex-wrap items-center gap-2 px-4 py-3">
        <button type="button" className="flex min-w-0 items-center gap-1.5 text-left" onClick={() => setOpen(!open)}>
          {open ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}
          <span className="font-black">{module.title}</span>
          <span className="text-[11px] text-[#8a948d]">
            {MODULE_KINDS.find((item) => item.id === module.kind)?.name}
            {module.hidden ? ' · 숨김(관리자만 보임)' : ''}
          </span>
        </button>
        {open && (
          <div className="ml-auto flex flex-wrap gap-1">
            {module.kind !== 'memo' && (
              <>
                <button type="button" className={btnCls} onClick={() => void exportExcel(goals, module)}>
                  <Download className="size-4" />
                  엑셀
                </button>
                {goals.canEdit && (
                  <button type="button" className={btnCls} onClick={() => setPasting(true)}>
                    <ClipboardPaste className="size-4" />
                    붙여넣기
                  </button>
                )}
              </>
            )}
            {goals.isAdmin && (
              <>
                {module.kind !== 'memo' && (
                  <button type="button" className={btnCls} onClick={() => setEditingColumns(true)}>
                    <Columns3 className="size-4" />
                    열 편집
                  </button>
                )}
                <button type="button" aria-label={module.hidden ? '보이기' : '숨기기'} className={btnCls} onClick={() => patch(['hidden'], !module.hidden, module.hidden ? '모듈을 다시 보이게 했습니다.' : '모듈을 숨겼습니다.')}>
                  {module.hidden ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                </button>
              </>
            )}
          </div>
        )}
      </div>
      {open && (
        <div className="border-t border-[#eef0eb] p-4">
          {module.kind === 'memo' ? (
            <TextCell label={`${module.title} 내용`} multiline value={module.memo} disabled={!goals.canEdit} placeholder="자유롭게 기록하세요" onCommit={(value) => patch(['memo'], value || null)} />
          ) : (
            <ModuleTable goals={goals} module={module} />
          )}
        </div>
      )}
      {editingColumns && <ColumnEditor goals={goals} module={module} close={() => setEditingColumns(false)} />}
      {pasting && <PasteRows goals={goals} module={module} close={() => setPasting(false)} />}
    </section>
  );
}

function cellText(goals: GoalsApi, column: ModuleColumn, value: CellValue | undefined) {
  if (value === undefined || value === null || value === '') return '';
  if (column.type === 'select') return column.options.find((option) => option.id === value)?.name ?? '';
  if (column.type === 'member') return goals.data.members.find((member) => member.id === value)?.name ?? '';
  if (column.type === 'check') return value ? '완료' : '';
  return String(value);
}

function sortRows(goals: GoalsApi, rows: ModuleRow[], column: ModuleColumn | undefined, dir: 1 | -1) {
  if (!column) return [...rows].sort((a, b) => a.order - b.order);
  return [...rows].sort((a, b) => {
    const av = a.cells[column.id];
    const bv = b.cells[column.id];
    if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
    const at = cellText(goals, column, av);
    const bt = cellText(goals, column, bv);
    if (!at && bt) return 1;
    if (at && !bt) return -1;
    return at.localeCompare(bt, 'ko') * dir;
  });
}

/** 선택 열(분류·상태 등)의 항목을 고칩니다. 지운 항목을 고른 칸은 비웁니다. */
function OptionsEditor({ goals, module, column, close }: { goals: GoalsApi; module: GoalModule; column: ModuleColumn; close: () => void }) {
  const [options, setOptions] = useState<SelectOption[]>(column.options.map((option) => ({ ...option })));
  const update = (id: string, patch: Partial<SelectOption>) => setOptions((current) => current.map((option) => (option.id === id ? { ...option, ...patch } : option)));
  const move = (index: number, delta: number) =>
    setOptions((current) => {
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(Math.max(0, Math.min(next.length, index + delta)), 0, item);
      return next;
    });
  return (
    <Modal title={`${column.name} 항목 편집`} close={close}>
      <div className="space-y-2">
        <p className="text-xs text-[#6b756e]">이 표의 ‘{column.name}’ 열에서 고르는 항목입니다. 이름·색·순서를 바꾸거나 새로 추가할 수 있습니다.</p>
        {options.length === 0 && <Empty>항목이 없습니다. 아래에서 추가하세요.</Empty>}
        {options.map((option, index) => (
          <div key={option.id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#e5e7e2] bg-white p-2">
            <input aria-label="항목 이름" className={`${inputCls} w-40 flex-1`} value={option.name} onChange={(event) => update(option.id, { name: event.target.value })} />
            <ColorDots value={option.color} colors={PALETTE} onChange={(color) => update(option.id, { color })} />
            <button type="button" aria-label="위로" className="rounded-lg p-1.5 hover:bg-[#f2f4ef]" onClick={() => move(index, -1)}>
              <ArrowUp className="size-4" />
            </button>
            <button type="button" aria-label="아래로" className="rounded-lg p-1.5 hover:bg-[#f2f4ef]" onClick={() => move(index, 1)}>
              <ArrowDown className="size-4" />
            </button>
            <button type="button" aria-label="항목 삭제" className="rounded-lg p-1.5 text-[#b42318] hover:bg-[#fbebeb]" onClick={() => setOptions(options.filter((item) => item.id !== option.id))}>
              <Trash2 className="size-4" />
            </button>
          </div>
        ))}
        <button
          type="button"
          className={btnCls}
          onClick={() => setOptions([...options, { id: goalId('opt'), name: `항목 ${options.length + 1}`, color: PALETTE[options.length % PALETTE.length] }])}
        >
          <Plus className="size-4" />
          항목 추가
        </button>
        <div className="flex justify-end gap-2 border-t border-[#e5e7e2] pt-3">
          <button type="button" className={btnCls} onClick={close}>
            취소
          </button>
          <button
            type="button"
            className={primaryCls}
            onClick={() => {
              const kept = new Set(options.map((option) => option.id));
              const removed = Object.values(module.rows).filter((row) => {
                const value = row.cells[column.id];
                return typeof value === 'string' && !kept.has(value);
              });
              const columns = module.columns.map((item) =>
                item.id === column.id ? { ...item, options: options.map((option) => ({ ...option, name: option.name.trim() || '항목' })) } : item,
              );
              void goals.patch(
                'modules',
                [
                  { path: ['modules', module.id, 'columns'], value: columns },
                  ...removed.slice(0, 250).map((row) => ({ path: ['modules', module.id, 'rows', row.id, 'cells', column.id], value: null })),
                ],
                `${column.name} 항목을 저장했습니다.`,
              );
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

const NEW_OPTION = '__new__';

function ModuleTable({ goals, module }: { goals: GoalsApi; module: GoalModule }) {
  const [editingOptions, setEditingOptions] = useState<string | null>(null);
  const [sort, setSort] = useState<{ id: string; dir: 1 | -1 } | null>(null);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<Record<string, string>>({});
  const columns = module.columns;
  const members = goals.data.members.filter((member) => member.active);
  const query = search.trim().toLowerCase();
  const rows = sortRows(
    goals,
    Object.values(module.rows),
    columns.find((column) => column.id === sort?.id),
    sort?.dir ?? 1,
  ).filter(
    (row) =>
      (!query || columns.some((column) => cellText(goals, column, row.cells[column.id]).toLowerCase().includes(query))) &&
      Object.entries(filters).every(([columnId, value]) => !value || row.cells[columnId] === value),
  );
  const setCell = (rowId: string, columnId: string, value: CellValue) => {
    if (value === NEW_OPTION) {
      // 관리자: 칸에서 바로 새 항목을 만들고 그 항목으로 고릅니다.
      const column = columns.find((item) => item.id === columnId);
      const name = column ? window.prompt(`${column.name}에 추가할 항목 이름`)?.trim() : '';
      if (!column || !name) return;
      const existing = column.options.find((option) => option.name === name);
      const option = existing ?? { id: goalId('opt'), name: name.slice(0, 40), color: PALETTE[column.options.length % PALETTE.length] };
      void goals.patch(
        'modules',
        [
          ...(existing
            ? []
            : [{ path: ['modules', module.id, 'columns'], value: columns.map((item) => (item.id === columnId ? { ...item, options: [...item.options, option] } : item)) }]),
          { path: ['modules', module.id, 'rows', rowId, 'cells', columnId], value: option.id },
        ],
        existing ? undefined : `‘${option.name}’ 항목을 추가했습니다.`,
      );
      return;
    }
    void goals.patch('modules', [{ path: ['modules', module.id, 'rows', rowId, 'cells', columnId], value: value === '' ? null : value }]);
  };
  const optionsColumn = columns.find((column) => column.id === editingOptions);
  const addRow = () => {
    const id = goalId('row');
    void goals.patch('modules', [{ path: ['modules', module.id, 'rows', id], value: { order: Date.now(), cells: {} } }]);
  };
  const numeric = columns.filter((column) => column.type === 'number' || column.type === 'money');
  const selectColumns = columns.filter((column) => column.type === 'select' && column.options.length);
  if (!columns.length) return <Empty>열이 없습니다. 관리자가 ‘열 편집’에서 열을 추가할 수 있습니다.</Empty>;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <input aria-label="표 검색" className={`${inputCls} w-48`} placeholder="검색" value={search} onChange={(event) => setSearch(event.target.value)} />
        {selectColumns.map((column) => (
          <select
            key={column.id}
            aria-label={`${column.name} 거르기`}
            className={`${inputCls} w-auto`}
            value={filters[column.id] ?? ''}
            onChange={(event) => setFilters({ ...filters, [column.id]: event.target.value })}
          >
            <option value="">{column.name}: 전체</option>
            {column.options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        ))}
        <span className="ml-auto text-xs text-[#8a948d]">{rows.length}행</span>
      </div>
      {module.kind === 'metrics' && <MetricsChart module={module} rows={rows} />}
      <div className="-mx-4 overflow-x-auto px-4">
        <table className="w-full text-sm" style={{ minWidth: Math.max(480, columns.length * 140 + 40) }}>
          <thead>
            <tr className="border-b border-[#e5e7e2] text-left text-xs text-[#5f6d64]">
              {columns.map((column) => (
                <th key={column.id} className="py-2 pr-2">
                  <span className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 font-bold hover:text-[#26352d]"
                      onClick={() => setSort(sort?.id === column.id ? (sort.dir === 1 ? { id: column.id, dir: -1 } : null) : { id: column.id, dir: 1 })}
                    >
                      {column.name}
                      {sort?.id === column.id && (sort.dir === 1 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                    </button>
                    {column.type === 'select' && goals.isAdmin && (
                      <button
                        type="button"
                        aria-label={`${column.name} 항목 편집`}
                        title="항목 추가·변경"
                        className="rounded p-0.5 text-[#8a948d] hover:bg-[#eef3ee] hover:text-[#2f6b4f]"
                        onClick={() => setEditingOptions(column.id)}
                      >
                        <Tags className="size-3.5" />
                      </button>
                    )}
                  </span>
                </th>
              ))}
              <th className="w-8">
                <span className="sr-only">행 삭제</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-[#f0f1ec] align-middle">
                {columns.map((column) => (
                  <td key={column.id} className="py-1 pr-2">
                    <CellInput goals={goals} column={column} value={row.cells[column.id]} members={members} onCommit={(value) => setCell(row.id, column.id, value)} />
                  </td>
                ))}
                <td>
                  {goals.canEdit && (
                    <button
                      type="button"
                      aria-label="행 삭제"
                      className="rounded-lg p-1 text-[#9aa39c] hover:bg-[#fbebeb] hover:text-[#b42318]"
                      onClick={() => window.confirm('이 행을 삭제할까요?') && void goals.patch('modules', [{ path: ['modules', module.id, 'rows', row.id], value: null }])}
                    >
                      <X className="size-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {numeric.length > 0 && rows.length > 0 && (
              <tr className="bg-[#f6f6f1] text-xs font-black">
                {columns.map((column, index) => {
                  if (column.type !== 'number' && column.type !== 'money') return <td key={column.id} className="py-2 pr-2">{index === 0 ? '합계' : ''}</td>;
                  const total = rows.reduce((sum, row) => sum + (typeof row.cells[column.id] === 'number' ? (row.cells[column.id] as number) : 0), 0);
                  return (
                    <td key={column.id} className="py-2 pr-2 text-right tabular-nums">
                      {formatNumber(total, column.type === 'money' ? '원' : '')}
                    </td>
                  );
                })}
                <td>
                  <span className="sr-only">-</span>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {goals.canEdit && (
        <button type="button" className={btnCls} onClick={addRow}>
          <Plus className="size-4" />행 추가
        </button>
      )}
      {optionsColumn && <OptionsEditor goals={goals} module={module} column={optionsColumn} close={() => setEditingOptions(null)} />}
    </div>
  );
}

function CellInput({
  goals,
  column,
  value,
  members,
  onCommit,
}: {
  goals: GoalsApi;
  column: ModuleColumn;
  value: CellValue | undefined;
  members: { id: string; name: string }[];
  onCommit: (value: CellValue) => void;
}) {
  const disabled = !goals.canEdit;
  const label = column.name;
  if (column.type === 'number' || column.type === 'money')
    return <NumberCell label={label} value={typeof value === 'number' ? value : null} disabled={disabled} onCommit={onCommit} />;
  if (column.type === 'check')
    return <input aria-label={label} type="checkbox" className="size-5 accent-[#2f6b4f]" checked={value === true} disabled={disabled} onChange={(event) => onCommit(event.target.checked || null)} />;
  if (column.type === 'date' || column.type === 'month')
    return (
      <input
        aria-label={label}
        type={column.type}
        className={inputCls}
        disabled={disabled}
        value={typeof value === 'string' ? value : ''}
        onChange={(event) => onCommit(event.target.value || null)}
      />
    );
  if (column.type === 'select') {
    const option = column.options.find((item) => item.id === value);
    return (
      <select
        aria-label={label}
        className={inputCls}
        disabled={disabled}
        value={typeof value === 'string' ? value : ''}
        onChange={(event) => onCommit(event.target.value || null)}
        style={option ? { color: option.color, fontWeight: 700 } : undefined}
      >
        <option value="">-</option>
        {column.options.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
        {goals.isAdmin && <option value={NEW_OPTION}>+ 새 항목 추가…</option>}
      </select>
    );
  }
  if (column.type === 'member')
    return (
      <select aria-label={label} className={inputCls} disabled={disabled} value={typeof value === 'string' ? value : ''} onChange={(event) => onCommit(event.target.value || null)}>
        <option value="">-</option>
        {members.map((member) => (
          <option key={member.id} value={member.id}>
            {member.name}
          </option>
        ))}
      </select>
    );
  if (column.type === 'link') {
    const url = typeof value === 'string' ? value : '';
    return (
      <div className="flex items-center gap-1">
        <TextCell label={label} value={url} disabled={disabled} placeholder="https://" onCommit={(next) => onCommit(next.trim() || null)} />
        {/^https?:\/\//i.test(url) && (
          <a href={url} target="_blank" rel="noreferrer" aria-label="링크 열기" className="shrink-0 rounded-lg p-1.5 text-[#2f6b4f] hover:bg-[#eef3ee]">
            <ExternalLink className="size-4" />
          </a>
        )}
      </div>
    );
  }
  return <TextCell label={label} value={typeof value === 'string' ? value : value === undefined || value === null ? '' : String(value)} disabled={disabled} onCommit={(next) => onCommit(next)} />;
}

function MetricsChart({ module, rows }: { module: GoalModule; rows: ModuleRow[] }) {
  const xColumn = module.columns.find((column) => column.type === 'month' || column.type === 'date');
  const series = module.columns.filter((column) => module.chartColumnIds.includes(column.id) && (column.type === 'number' || column.type === 'money'));
  if (!xColumn || !series.length) return null;
  const data = rows
    .filter((row) => typeof row.cells[xColumn.id] === 'string')
    .sort((a, b) => String(a.cells[xColumn.id]).localeCompare(String(b.cells[xColumn.id])))
    .map((row) => {
      const point: Record<string, string | number | null> = { x: String(row.cells[xColumn.id]) };
      for (const column of series) point[column.id] = typeof row.cells[column.id] === 'number' ? (row.cells[column.id] as number) : null;
      return point;
    });
  if (data.length < 2) return <p className="text-[11px] text-[#8a948d]">{xColumn.name}이 있는 행이 2개 이상이면 그래프가 그려집니다.</p>;
  return (
    <div className="h-52">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="#eceee8" vertical={false} />
          <XAxis dataKey="x" tick={{ fontSize: 11 }} />
          <YAxis tick={{ fontSize: 11 }} width={52} />
          <Tooltip />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          {series.map((column, index) => (
            <Line key={column.id} dataKey={column.id} name={column.name} stroke={PALETTE[index % PALETTE.length]} strokeWidth={2.5} connectNulls />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function ColumnEditor({ goals, module, close }: { goals: GoalsApi; module: GoalModule; close: () => void }) {
  const [columns, setColumns] = useState<ModuleColumn[]>(module.columns.map((column) => ({ ...column, options: column.options.map((option) => ({ ...option })) })));
  const [title, setTitle] = useState(module.title);
  const [chartIds, setChartIds] = useState(module.chartColumnIds);
  const update = (id: string, patch: Partial<ModuleColumn>) => setColumns((current) => current.map((column) => (column.id === id ? { ...column, ...patch } : column)));
  const move = (index: number, delta: number) =>
    setColumns((current) => {
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(Math.max(0, Math.min(next.length, index + delta)), 0, item);
      return next;
    });
  return (
    <Modal title="모듈 편집" close={close} wide>
      <div className="space-y-3">
        <Field label="모듈 이름">
          <input className={inputCls} value={title} onChange={(event) => setTitle(event.target.value)} />
        </Field>
        <p className="text-xs font-bold text-[#5f6d64]">열 (모두 지우거나 바꿀 수 있습니다)</p>
        {columns.map((column, index) => (
          <div key={column.id} className="space-y-2 rounded-2xl border border-[#e5e7e2] bg-white p-3">
            <div className="flex flex-wrap items-center gap-2">
              <input aria-label="열 이름" className={`${inputCls} min-w-40 flex-1`} value={column.name} onChange={(event) => update(column.id, { name: event.target.value })} />
              <select aria-label="열 종류" className={`${inputCls} w-36`} value={column.type} onChange={(event) => update(column.id, { type: event.target.value as ModuleColumnType })}>
                {MODULE_COLUMN_TYPES.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.name}
                  </option>
                ))}
              </select>
              {module.kind === 'metrics' && (column.type === 'number' || column.type === 'money') && (
                <label className="flex items-center gap-1 text-xs">
                  <input
                    type="checkbox"
                    className="accent-[#2f6b4f]"
                    checked={chartIds.includes(column.id)}
                    onChange={(event) => setChartIds(event.target.checked ? [...chartIds, column.id] : chartIds.filter((id) => id !== column.id))}
                  />
                  그래프
                </label>
              )}
              <button type="button" aria-label="위로" className="rounded-lg p-1.5 hover:bg-[#f2f4ef]" onClick={() => move(index, -1)}>
                <ArrowUp className="size-4" />
              </button>
              <button type="button" aria-label="아래로" className="rounded-lg p-1.5 hover:bg-[#f2f4ef]" onClick={() => move(index, 1)}>
                <ArrowDown className="size-4" />
              </button>
              <button type="button" aria-label="열 삭제" className="rounded-lg p-1.5 text-[#b42318] hover:bg-[#fbebeb]" onClick={() => setColumns(columns.filter((item) => item.id !== column.id))}>
                <Trash2 className="size-4" />
              </button>
            </div>
            {column.type === 'select' && (
              <div className="space-y-1.5 pl-1">
                {column.options.map((option) => (
                  <div key={option.id} className="flex flex-wrap items-center gap-2">
                    <input
                      aria-label="선택지 이름"
                      className={`${inputCls} w-40`}
                      value={option.name}
                      onChange={(event) => update(column.id, { options: column.options.map((item) => (item.id === option.id ? { ...item, name: event.target.value } : item)) })}
                    />
                    <ColorDots
                      value={option.color}
                      colors={PALETTE}
                      onChange={(color) => update(column.id, { options: column.options.map((item) => (item.id === option.id ? { ...item, color } : item)) })}
                    />
                    <button
                      type="button"
                      aria-label="선택지 삭제"
                      className="rounded-lg p-1 text-[#b42318] hover:bg-[#fbebeb]"
                      onClick={() => update(column.id, { options: column.options.filter((item) => item.id !== option.id) })}
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="text-xs font-bold text-[#2f6b4f] hover:underline"
                  onClick={() => update(column.id, { options: [...column.options, { id: goalId('opt'), name: `선택 ${column.options.length + 1}`, color: PALETTE[column.options.length % PALETTE.length] }] })}
                >
                  + 선택지 추가
                </button>
              </div>
            )}
          </div>
        ))}
        <button type="button" className={btnCls} onClick={() => setColumns([...columns, col(`열 ${columns.length + 1}`, 'text')])}>
          <Plus className="size-4" />열 추가
        </button>
        <p className="text-[11px] text-[#8a948d]">열을 지우면 그 열의 값도 저장할 때 함께 지워집니다.</p>
        <div className="flex flex-wrap justify-between gap-2 border-t border-[#e5e7e2] pt-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={dangerCls}
              onClick={() => {
                if (!window.confirm(`'${module.title}' 모듈을 삭제할까요? 표의 모든 내용이 지워집니다.`)) return;
                void goals.patch('modules', [{ path: ['modules', module.id], value: null }], '모듈을 삭제했습니다.');
                close();
              }}
            >
              <Trash2 className="size-4" />
              모듈 삭제
            </button>
            <button
              type="button"
              className={btnCls}
              onClick={() => {
                const name = window.prompt('템플릿 이름', title);
                if (!name?.trim()) return;
                const id = goalId('tpl');
                void goals.patch('modules', [{ path: ['templates', id], value: { name: name.trim(), kind: module.kind, columns } }], '열 구성을 템플릿으로 저장했습니다.');
              }}
            >
              <Save className="size-4" />
              템플릿으로 저장
            </button>
          </div>
          <div className="flex gap-2">
            <button type="button" className={btnCls} onClick={close}>
              취소
            </button>
            <button
              type="button"
              className={primaryCls}
              onClick={() => {
                void goals.patch(
                  'modules',
                  [
                    { path: ['modules', module.id, 'title'], value: title.trim() || module.title },
                    { path: ['modules', module.id, 'columns'], value: columns.map((column) => ({ ...column, name: column.name.trim() || '열' })) },
                    { path: ['modules', module.id, 'chartColumnIds'], value: chartIds.filter((id) => columns.some((column) => column.id === id)) },
                  ],
                  '모듈을 저장했습니다.',
                );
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

/** 엑셀에서 복사한 칸(탭으로 구분)을 열 순서대로 새 행으로 넣습니다. */
function PasteRows({ goals, module, close }: { goals: GoalsApi; module: GoalModule; close: () => void }) {
  const [text, setText] = useState('');
  const [skipHeader, setSkipHeader] = useState(false);
  const lines = text
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .slice(skipHeader ? 1 : 0);
  function parse(column: ModuleColumn, raw: string): CellValue {
    const value = raw.trim();
    if (!value) return null;
    if (column.type === 'number' || column.type === 'money') {
      const n = Number(value.replace(/[,원\s]/g, ''));
      return Number.isFinite(n) ? n : null;
    }
    if (column.type === 'check') return ['o', 'y', 'yes', 'true', '1', '완료', 'v', '✓'].includes(value.toLowerCase()) || null;
    if (column.type === 'select') {
      const found = column.options.find((option) => option.name === value);
      return found ? found.id : null;
    }
    if (column.type === 'member') return goals.data.members.find((member) => member.name === value)?.id ?? null;
    if (column.type === 'date') {
      const match = value.match(/^(\d{4})[.\-/ ]\s*(\d{1,2})[.\-/ ]\s*(\d{1,2})/);
      return match ? `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}` : null;
    }
    if (column.type === 'month') {
      const match = value.match(/^(\d{4})[.\-/ ]\s*(\d{1,2})/);
      return match ? `${match[1]}-${match[2].padStart(2, '0')}` : null;
    }
    return value.slice(0, 2000);
  }
  return (
    <Modal title="엑셀에서 붙여넣기" close={close}>
      <div className="space-y-3">
        <p className="text-sm text-[#5f6d64]">
          엑셀에서 칸을 복사해 아래에 붙여 넣으세요. 왼쪽부터 열 순서({module.columns.map((column) => column.name).join(' · ')})대로 들어갑니다.
        </p>
        <textarea aria-label="붙여 넣을 내용" className="min-h-40 w-full rounded-lg border border-[#d8ded4] bg-white p-2 font-mono text-xs" value={text} onChange={(event) => setText(event.target.value)} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="accent-[#2f6b4f]" checked={skipHeader} onChange={(event) => setSkipHeader(event.target.checked)} />
          첫 줄은 제목 줄이라 건너뛰기
        </label>
        <div className="flex items-center justify-end gap-2">
          <span className="mr-auto text-xs text-[#8a948d]">{lines.length}행 추가 예정</span>
          <button type="button" className={btnCls} onClick={close}>
            취소
          </button>
          <button
            type="button"
            className={primaryCls}
            disabled={!lines.length}
            onClick={() => {
              const base = Date.now();
              const ops = lines.slice(0, 1000).map((line, index) => {
                const parts = line.split('\t');
                const cells: Record<string, CellValue> = {};
                module.columns.forEach((column, columnIndex) => {
                  const value = parse(column, parts[columnIndex] ?? '');
                  if (value !== null) cells[column.id] = value;
                });
                return { path: ['modules', module.id, 'rows', goalId('row')], value: { order: base + index, cells } };
              });
              void goals.patch('modules', ops, `${ops.length}행을 추가했습니다.`);
              close();
            }}
          >
            추가
          </button>
        </div>
      </div>
    </Modal>
  );
}

async function exportExcel(goals: GoalsApi, module: GoalModule) {
  const excelModule = await import('exceljs');
  const ExcelJS = excelModule.default ?? excelModule;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(module.title.slice(0, 30).replace(/[\\/?*[\]:]/g, '_') || '표');
  sheet.addRow(module.columns.map((column) => column.name));
  sheet.getRow(1).font = { bold: true };
  for (const row of Object.values(module.rows).sort((a, b) => a.order - b.order))
    sheet.addRow(
      module.columns.map((column) => {
        const value = row.cells[column.id];
        if (column.type === 'number' || column.type === 'money') return typeof value === 'number' ? value : null;
        return cellText(goals, column, value);
      }),
    );
  sheet.columns.forEach((column) => {
    column.width = 16;
  });
  const buffer = await workbook.xlsx.writeBuffer();
  downloadReportBlob(
    new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `${module.title.replace(/[\\/:*?"<>|]/g, '_')}.xlsx`,
  );
}

/** 자료실: 모든 모듈을 자리별로 모아 보고, 템플릿을 관리합니다. */
export default function GoalLibrary() {
  const goals = useGoals();
  if (!goals?.docs) return null;
  const all = Object.values(goals.docs.modules.modules).filter((module) => !module.archived);
  const elsewhere = all.filter((module) => module.slot !== 'goals-library');
  const templates = Object.values(goals.docs.modules.templates);
  return (
    <div className="space-y-5">
      <p className="text-sm text-[#5f6d64]">
        자료실에 붙인 표·기록입니다. 다른 화면에 붙인 모듈도 아래에 모아 보여 줍니다.
        {goals.isAdmin && ' 분류·상태 같은 선택 항목은 열 이름 옆 태그 아이콘이나, 칸에서 ‘+ 새 항목 추가’로 바로 추가·변경할 수 있습니다.'}
      </p>
      <ModuleSlot slot="goals-library" />
      {elsewhere.length > 0 && (
        <Card title="다른 화면에 붙인 모듈">
          <ul className="divide-y divide-[#eef0eb] text-sm">
            {elsewhere.map((module) => (
              <li key={module.id} className="flex flex-wrap items-center gap-2 py-2">
                <b>{module.title}</b>
                <span className="text-xs text-[#8a948d]">
                  {slotName(module.slot)} · {MODULE_KINDS.find((item) => item.id === module.kind)?.name} · {Object.keys(module.rows).length}행
                </span>
                {goals.isAdmin && (
                  <button
                    type="button"
                    className="ml-auto text-xs font-bold text-[#2f6b4f] hover:underline"
                    onClick={() => void goals.patch('modules', [{ path: ['modules', module.id, 'slot'], value: 'goals-library' }], '자료실로 옮겼습니다.')}
                  >
                    자료실로 옮기기
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {goals.isAdmin && (
        <Card title="열 구성 템플릿">
          {templates.length === 0 ? (
            <p className="text-sm text-[#6b756e]">저장한 템플릿이 없습니다. 모듈의 ‘열 편집’에서 템플릿으로 저장할 수 있습니다.</p>
          ) : (
            <ul className="divide-y divide-[#eef0eb] text-sm">
              {templates.map((template) => (
                <li key={template.id} className="flex flex-wrap items-center gap-2 py-2">
                  <b>{template.name}</b>
                  <span className="text-xs text-[#8a948d]">{template.columns.map((column) => column.name).join(' · ')}</span>
                  <button
                    type="button"
                    aria-label="템플릿 삭제"
                    className="ml-auto rounded-lg p-1.5 text-[#b42318] hover:bg-[#fbebeb]"
                    onClick={() => window.confirm(`'${template.name}' 템플릿을 삭제할까요?`) && void goals.patch('modules', [{ path: ['templates', template.id], value: null }], '템플릿을 삭제했습니다.')}
                  >
                    <Trash2 className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
