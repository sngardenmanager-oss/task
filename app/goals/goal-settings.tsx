'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { fyLabel, fyStartYear } from '@/lib/goals-calc';
import { AUTO_METRICS, goalId, PALETTE, type AutoMetric, type Kpi } from '@/lib/goals-types';
import { useGoals, type GoalsApi } from './goals-context';
import { btnCls, Card, ColorDots, dangerCls, Field, inputCls, Modal, primaryCls, TextCell } from './ui';

/** 목표관리 설정 (관리자만): 회계연도 시작 월, 판단 기준, 라벨, KPI */
export default function GoalSettings() {
  const goals = useGoals();
  const [editingKpi, setEditingKpi] = useState<Kpi | null>(null);
  if (!goals?.docs || !goals.ctx) return null;
  const config = goals.docs.config;
  const labels = Object.values(config.labels).sort((a, b) => a.order - b.order);
  const kpis = Object.values(config.kpis).sort((a, b) => a.order - b.order);
  const save = (path: string[], value: unknown, message?: string) => void goals.patch('config', [{ path, value }], message);
  return (
    <div className="space-y-5">
      <Card title="기준">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field
            label="회계연도 시작 월"
            hint={`올해: ${fyLabel(fyStartYear(goals.ctx.today, config.fyStartMonth), config.fyStartMonth)}. FY 이름은 끝나는 해를 따릅니다. 바꾸면 전년도·다음 해·그다음 해도 같이 바뀝니다.`}
          >
            <select className={inputCls} value={config.fyStartMonth} onChange={(event) => save(['fyStartMonth'], Number(event.target.value), '회계연도 시작 월을 바꿨습니다.')}>
              {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
                <option key={month} value={month}>
                  {month}월 시작 → {fyLabel(fyStartYear(goals.ctx!.today, month), month)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="정상 기준 (이상)" hint="달성률이 이 값 이상이면 정상(초록)">
            <select className={inputCls} value={Math.round(config.thresholds.good * 100)} onChange={(event) => save(['thresholds', 'good'], Number(event.target.value) / 100, '판단 기준을 바꿨습니다.')}>
              {[100, 98, 97, 95, 93, 90].map((value) => (
                <option key={value} value={value}>
                  {value}%
                </option>
              ))}
            </select>
          </Field>
          <Field label="위험 기준 (미만)" hint="이 값 미만이면 위험(빨강), 그 사이는 주의(주황)">
            <select className={inputCls} value={Math.round(config.thresholds.warn * 100)} onChange={(event) => save(['thresholds', 'warn'], Number(event.target.value) / 100, '판단 기준을 바꿨습니다.')}>
              {[95, 92, 90, 88, 85, 80].map((value) => (
                <option key={value} value={value}>
                  {value}%
                </option>
              ))}
            </select>
          </Field>
          <Field label="대표 KPI" hint="현황판 첫 화면과 캘린더 진행 막대에 씁니다.">
            <select className={inputCls} value={config.primaryKpiId} onChange={(event) => save(['primaryKpiId'], event.target.value, '대표 KPI를 바꿨습니다.')}>
              {kpis
                .filter((kpi) => kpi.active)
                .map((kpi) => (
                  <option key={kpi.id} value={kpi.id}>
                    {kpi.name}
                  </option>
                ))}
            </select>
          </Field>
        </div>
      </Card>

      <Card
        title="라벨"
        actions={
          <button
            type="button"
            className={btnCls}
            onClick={() =>
              save(['labels', goalId('label')], { name: '새 라벨', color: PALETTE[labels.length % PALETTE.length], order: labels.length }, '라벨을 추가했습니다.')
            }
          >
            <Plus className="size-4" />
            라벨 추가
          </button>
        }
      >
        <p className="mb-3 text-xs text-[#8a948d]">월·날짜에 다는 표시입니다. 그래프와 표에 함께 보입니다.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {labels.map((label) => (
            <div key={label.id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#e5e7e2] p-2">
              <span className="size-3 rounded-full" style={{ background: label.color }} />
              <TextCell label="라벨 이름" value={label.name} className="w-40 flex-1" onCommit={(name) => save(['labels', label.id, 'name'], name.trim() || '라벨')} />
              <ColorDots value={label.color} onChange={(color) => save(['labels', label.id, 'color'], color)} colors={PALETTE} />
              <button
                type="button"
                aria-label="라벨 삭제"
                className="rounded-lg p-1.5 text-[#b42318] hover:bg-[#fbebeb]"
                onClick={() => window.confirm(`'${label.name}' 라벨을 삭제할까요?`) && save(['labels', label.id], null, '라벨을 삭제했습니다.')}
              >
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
        </div>
      </Card>

      <Card
        title="KPI"
        actions={
          <button
            type="button"
            className={btnCls}
            onClick={() =>
              setEditingKpi({ id: goalId('kpi'), name: '새 KPI', unit: '', source: 'manual', aggregate: 'sum', order: kpis.length, active: true })
            }
          >
            <Plus className="size-4" />
            KPI 추가
          </button>
        }
      >
        <p className="mb-3 text-xs text-[#8a948d]">
          자동 수집 KPI는 실적이 저절로 들어오고, 직접 기입 KPI는 현황판 월별 표에서 달마다 입력합니다. 입장 구성 항목(예: 내국인 온라인)도 KPI로 만들 수 있습니다.
        </p>
        <div className="divide-y divide-[#eef0eb]">
          {kpis.map((kpi) => (
            <div key={kpi.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <span className={`font-bold ${kpi.active ? '' : 'text-[#9aa39c] line-through'}`}>{kpi.name}</span>
              <span className="text-xs text-[#8a948d]">
                {kpi.source === 'auto'
                  ? `자동 · ${AUTO_METRICS.find((metric) => metric.id === kpi.metric)?.name ?? ''}`
                  : kpi.source === 'manual'
                    ? '직접 기입'
                    : '입장 구성 항목'}
                {kpi.aggregate === 'avg' ? ' · 평균' : ' · 합계'}
                {kpi.unit ? ` · ${kpi.unit}` : ''}
              </span>
              <div className="ml-auto flex gap-1">
                <button type="button" className={btnCls} onClick={() => setEditingKpi(kpi)}>
                  편집
                </button>
              </div>
            </div>
          ))}
        </div>
      </Card>
      {editingKpi && <KpiEditor goals={goals} kpi={editingKpi} close={() => setEditingKpi(null)} />}
    </div>
  );
}

function KpiEditor({ goals, kpi, close }: { goals: GoalsApi; kpi: Kpi; close: () => void }) {
  const [draft, setDraft] = useState(kpi);
  const config = goals.docs!.config;
  const exists = Boolean(config.kpis[kpi.id]);
  const groups = Object.values(config.breakdowns).sort((a, b) => a.order - b.order);
  const group = draft.breakdownGroupId ? config.breakdowns[draft.breakdownGroupId] : undefined;
  return (
    <Modal title={exists ? 'KPI 편집' : 'KPI 추가'} close={close}>
      <div className="space-y-3">
        <Field label="이름">
          <input className={inputCls} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="실적 원천">
            <select
              className={inputCls}
              value={draft.source}
              onChange={(event) => {
                const source = event.target.value as Kpi['source'];
                setDraft({ ...draft, source, metric: source === 'auto' ? (draft.metric ?? 'visitors') : undefined });
              }}
            >
              <option value="auto">자동 수집</option>
              <option value="manual">직접 기입</option>
              <option value="breakdown">입장 구성 항목</option>
            </select>
          </Field>
          <Field label="단위">
            <input className={inputCls} value={draft.unit} placeholder="명, 원, 점, %" onChange={(event) => setDraft({ ...draft, unit: event.target.value })} />
          </Field>
          {draft.source === 'auto' && (
            <Field label="자동 수집 지표">
              <select className={inputCls} value={draft.metric ?? 'visitors'} onChange={(event) => setDraft({ ...draft, metric: event.target.value as AutoMetric })}>
                {AUTO_METRICS.map((metric) => (
                  <option key={metric.id} value={metric.id}>
                    {metric.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {draft.source === 'breakdown' && (
            <>
              <Field label="입장 구성">
                <select className={inputCls} value={draft.breakdownGroupId ?? ''} onChange={(event) => setDraft({ ...draft, breakdownGroupId: event.target.value, breakdownItemId: '' })}>
                  <option value="">선택</option>
                  {groups.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="항목">
                <select className={inputCls} value={draft.breakdownItemId ?? ''} onChange={(event) => setDraft({ ...draft, breakdownItemId: event.target.value })}>
                  <option value="">선택</option>
                  {(group?.items ?? []).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </Field>
            </>
          )}
          <Field label="여러 달 묶을 때">
            <select className={inputCls} value={draft.aggregate} onChange={(event) => setDraft({ ...draft, aggregate: event.target.value as Kpi['aggregate'] })}>
              <option value="sum">합계 (입장객·매출 등)</option>
              <option value="avg">평균 (만족도 점수 등)</option>
            </select>
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="accent-[#2f6b4f]" checked={draft.active} onChange={(event) => setDraft({ ...draft, active: event.target.checked })} />
          사용 (끄면 목록에서 숨기고 기록은 남깁니다)
        </label>
        <div className="flex flex-wrap justify-between gap-2 pt-2">
          {exists ? (
            <button
              type="button"
              className={dangerCls}
              onClick={() => {
                if (!window.confirm(`'${kpi.name}' KPI를 삭제할까요? 이 KPI의 목표와 직접 기입 값도 지워집니다.`)) return;
                void goals.patch('config', [{ path: ['kpis', kpi.id], value: null }], 'KPI를 삭제했습니다.');
                void goals.patch('data', [
                  { path: ['targets', kpi.id], value: null },
                  { path: ['manual', kpi.id], value: null },
                ]);
                close();
              }}
            >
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
                if (draft.source === 'breakdown' && (!draft.breakdownGroupId || !draft.breakdownItemId)) {
                  window.alert('입장 구성과 항목을 골라 주세요.');
                  return;
                }
                void goals.patch('config', [{ path: ['kpis', draft.id], value: { ...draft, name: draft.name.trim() || 'KPI' } }], 'KPI를 저장했습니다.');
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
