'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { withTeam } from '@/app/team-context';
import type { PlannerSummary } from '@/app/report-planner';
import { makeContext, type GoalContext } from '@/lib/goals-calc';
import {
  applyPatch,
  goalsEnabled,
  normalizeDoc,
  type GoalDocKind,
  type GoalDocs,
  type GoalPatchOp,
  type GoalStat,
} from '@/lib/goals-types';
import type { Member, Task, Team, WorkspaceState } from '@/lib/types';

export type GoalsApi = {
  team: Team;
  actor: Member;
  isAdmin: boolean;
  canEdit: boolean;
  data: WorkspaceState;
  docs: GoalDocs | null;
  stats: GoalStat[];
  plannerSummary: PlannerSummary | null;
  ctx: GoalContext | null;
  loading: boolean;
  error: string;
  saving: boolean;
  reload: () => Promise<void>;
  /** 부분 변경. 화면에는 바로 반영하고, 서버 저장이 실패하면 다시 불러옵니다. */
  patch: (kind: GoalDocKind, ops: GoalPatchOp[], message?: string) => Promise<boolean>;
  openTask: (taskId: string) => void;
  /** KR에 연결된 새 업무 입력창을 엽니다. */
  planForKr: (krId: string, date?: string) => void;
  /** 업무를 바로 등록합니다(캔버스 메모 → 업무 전환). */
  addTask: (task: Task) => void;
  setTaskKr: (taskId: string, krId: string | null) => void;
  notify: (message: string) => void;
};

const GoalsContext = createContext<GoalsApi | null>(null);

/** 파크사업팀이 아니면 null입니다. */
export function useGoals() {
  return useContext(GoalsContext);
}

export function seoulToday() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
}

type Loaded = { docs: GoalDocs; stats: GoalStat[]; plannerSummary: PlannerSummary | null };

/** 서버에서 목표관리 자료를 읽습니다(화면 상태는 바꾸지 않음). */
async function requestGoals(teamId: string, accessToken: string, signal?: AbortSignal): Promise<Loaded> {
  const response = await fetch(withTeam('/api/goals', teamId), {
    headers: { authorization: 'Bearer ' + accessToken },
    cache: 'no-store',
    signal,
  });
  const body = (await response.json().catch(() => ({}))) as Partial<Loaded> & { error?: string };
  if (!response.ok || !body.docs) throw new Error(body.error || '목표관리 자료를 불러오지 못했습니다.');
  return {
    docs: {
      config: normalizeDoc('config', body.docs.config),
      data: normalizeDoc('data', body.docs.data),
      okr: normalizeDoc('okr', body.docs.okr),
      modules: normalizeDoc('modules', body.docs.modules),
    },
    stats: body.stats ?? [],
    plannerSummary: body.plannerSummary ?? null,
  };
}

export function GoalsProvider({
  team,
  actor,
  data,
  accessToken,
  openTask,
  planForKr,
  addTask,
  setTaskKr,
  notify,
  children,
}: {
  team: Team;
  actor: Member;
  data: WorkspaceState;
  accessToken: string;
  openTask: (taskId: string) => void;
  planForKr: (krId: string, date?: string) => void;
  addTask: (task: Task) => void;
  setTaskKr: (taskId: string, krId: string | null) => void;
  notify: (message: string) => void;
  children: ReactNode;
}) {
  const enabled = goalsEnabled(team.id);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [today, setToday] = useState(seoulToday);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const lastLoad = useRef(0);

  function applyLoaded(next: Loaded) {
    lastLoad.current = Date.now();
    setLoaded(next);
    setToday(seoulToday());
    setError('');
  }

  async function fetchAll() {
    applyLoaded(await requestGoals(team.id, accessToken));
  }

  async function reload() {
    setLoading(true);
    try {
      await fetchAll();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '목표관리 자료를 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const load = (signal?: AbortSignal) =>
      requestGoals(team.id, accessToken, signal).then((next) => {
        if (signal?.aborted) return;
        lastLoad.current = Date.now();
        setLoaded(next);
        setToday(seoulToday());
        setError('');
      });
    load(controller.signal)
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : '목표관리 자료를 불러오지 못했습니다.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    // 다른 사람이 바꾼 내용을 보도록, 창으로 돌아오면 1분이 지났을 때 다시 읽습니다.
    const onFocus = () => {
      if (Date.now() - lastLoad.current > 60_000) void load().catch(() => undefined);
    };
    window.addEventListener('focus', onFocus);
    return () => {
      controller.abort();
      window.removeEventListener('focus', onFocus);
    };
  }, [enabled, team.id, accessToken]);

  function patch(kind: GoalDocKind, ops: GoalPatchOp[], message?: string) {
    if (!ops.length) return Promise.resolve(true);
    setLoaded((current) =>
      current
        ? { ...current, docs: { ...current.docs, [kind]: normalizeDoc(kind, applyPatch(current.docs[kind], ops)) } }
        : current,
    );
    setSaving(true);
    const run = queue.current.then(async () => {
      try {
        const response = await fetch(withTeam('/api/goals', team.id), {
          method: 'PATCH',
          headers: { authorization: 'Bearer ' + accessToken, 'content-type': 'application/json' },
          body: JSON.stringify({ kind, ops }),
        });
        const body = (await response.json().catch(() => ({}))) as { value?: unknown; error?: string };
        if (!response.ok) throw new Error(body.error || '저장하지 못했습니다.');
        setLoaded((current) =>
          current ? { ...current, docs: { ...current.docs, [kind]: normalizeDoc(kind, body.value) } } : current,
        );
        if (message) notify(message);
        return true;
      } catch (cause) {
        notify(cause instanceof Error ? cause.message : '저장하지 못했습니다.');
        await fetchAll().catch(() => undefined);
        return false;
      }
    });
    queue.current = run.catch(() => undefined);
    return run.finally(() => setSaving(false));
  }

  const docs = loaded?.docs ?? null;
  const stats = loaded?.stats;
  const ctx = useMemo(() => (docs && stats ? makeContext(docs, stats, today) : null), [docs, stats, today]);

  const value: GoalsApi | null = enabled
    ? {
        team,
        actor,
        isAdmin: actor.role === 'admin',
        canEdit: actor.role !== 'commenter',
        data,
        docs,
        stats: stats ?? [],
        plannerSummary: loaded?.plannerSummary ?? null,
        ctx,
        loading,
        error,
        saving,
        reload,
        patch,
        openTask,
        planForKr,
        addTask,
        setTaskKr,
        notify,
      }
    : null;

  return <GoalsContext.Provider value={value}>{children}</GoalsContext.Provider>;
}
