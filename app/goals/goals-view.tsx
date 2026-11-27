'use client';

import { useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import GoalBreakdown from './goal-breakdown';
import GoalCanvas from './goal-canvas';
import GoalDashboard from './goal-dashboard';
import GoalLibrary from './goal-modules';
import GoalOkr from './goal-okr';
import GoalSettings from './goal-settings';
import { useGoals } from './goals-context';
import { btnCls } from './ui';

type Tab = 'dashboard' | 'breakdown' | 'okr' | 'canvas' | 'library' | 'settings';
const TABS: { id: Tab; name: string; adminOnly?: boolean }[] = [
  { id: 'dashboard', name: '현황판' },
  { id: 'breakdown', name: '입장 구성' },
  { id: 'okr', name: '목표·KR' },
  { id: 'canvas', name: '캔버스' },
  { id: 'library', name: '자료실' },
  { id: 'settings', name: '설정', adminOnly: true },
];

/** 파크사업팀 전용 '목표' 탭 */
export default function GoalsView() {
  const goals = useGoals();
  const [tab, setTab] = useState<Tab>('dashboard');
  if (!goals) return null;
  if (!goals.docs) {
    return goals.error ? (
      <div className="rounded-3xl border border-[#e7b9b2] bg-[#fbeeeb] p-5 text-sm text-[#8d342e]">
        <p className="font-bold">{goals.error}</p>
        <button type="button" className={`${btnCls} mt-3`} onClick={() => void goals.reload()}>
          다시 불러오기
        </button>
      </div>
    ) : (
      <div className="flex items-center gap-2 p-6 text-sm text-[#5f6d64]">
        <LoaderCircle className="size-4 animate-spin" />
        목표관리 자료를 불러오는 중입니다.
      </div>
    );
  }
  const tabs = TABS.filter((item) => !item.adminOnly || goals.isAdmin);
  return (
    <div className="space-y-5">
      <div className="flex gap-1 overflow-x-auto rounded-2xl border border-[#d8ded4] bg-white p-1" role="tablist" aria-label="목표관리 메뉴">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={`shrink-0 rounded-xl px-4 py-2 text-sm font-bold ${tab === item.id ? 'bg-[#2f6b4f] text-white' : 'text-[#5f6d64] hover:bg-[#f2f4ef]'}`}
          >
            {item.name}
          </button>
        ))}
        {goals.saving && <span className="ml-auto self-center px-2 text-xs text-[#8a948d]">저장 중…</span>}
      </div>
      {tab === 'dashboard' && <GoalDashboard />}
      {tab === 'breakdown' && <GoalBreakdown />}
      {tab === 'okr' && <GoalOkr />}
      {tab === 'canvas' && <GoalCanvas />}
      {tab === 'library' && <GoalLibrary />}
      {tab === 'settings' && goals.isAdmin && <GoalSettings />}
    </div>
  );
}
