import {
  ApiError,
  apiErrorResponse,
  authenticateRequest,
  requestedTeam,
  requireTeamAccess,
  type TeamContext,
} from '@/lib/auth-server';
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-server';
import { reportOwnerFor } from '@/lib/team-access';
import { mergeFromPlanner, plannerTeamId, readPlannerSummary } from '@/lib/planner-sync';
import { patchGoalDoc, readGoalDoc } from '@/lib/goals-store';
import {
  GOAL_DOC_KINDS,
  PATH_SEGMENT,
  goalsEnabled,
  type GoalDocKind,
  type GoalPatchOp,
  type GoalStat,
  type GoalsOkr,
} from '@/lib/goals-types';
import type { ReportStore } from '@/lib/report-types';

/**
 * 목표관리 API (파크사업팀 전용).
 * GET  /api/goals?team=  설정·기록·OKR·모듈과 일별 실적(읽기 전용)을 한 번에 돌려줍니다.
 * PATCH /api/goals?team= { kind, ops:[{path, value}] }  부분 변경. 칸마다 권한을 다시 확인합니다.
 */

export const dynamic = 'force-dynamic';
const headers = { 'cache-control': 'private, no-store, max-age=0' };
const STAT_DAYS = 800;

async function context(request: Request) {
  const user = await authenticateRequest(request);
  const ctx = await requireTeamAccess(user.email!, requestedTeam(request));
  if (!goalsEnabled(ctx.team.id))
    throw new ApiError('이 팀에서는 목표관리 기능을 쓰지 않습니다.', 403, 'goals_disabled');
  return ctx;
}

/** 일별 실적. 보고서 저장소를 읽기만 하고(새로 만들지 않음), 파크사업팀은 경영플래너 공용 실적으로 맞춥니다. */
async function readStats(teamId: string, includeRevenue: boolean): Promise<GoalStat[]> {
  if (!isSupabaseConfigured()) return [];
  const { data, error } = await getSupabaseAdmin()
    .from('weekly_report_state')
    .select('payload')
    .eq('owner_id', reportOwnerFor(teamId))
    .maybeSingle<{ payload: ReportStore }>();
  if (error) throw new Error(`Goals stats read failed: ${error.message}`);
  const base = (data?.payload ?? { statistics: [], jejuArrivals: [] }) as ReportStore;
  const store = teamId === plannerTeamId() ? await mergeFromPlanner(base) : base;
  const from = new Date(Date.now() - STAT_DAYS * 86400000).toISOString().slice(0, 10);
  return (store.statistics ?? [])
    .filter((row) => row.date >= from)
    .map((row) => ({
      date: row.date,
      visitors: row.visitors,
      foreigners: row.foreigners,
      groups: row.groups,
      revenue: includeRevenue ? row.revenue : null,
    }));
}

export async function GET(request: Request) {
  try {
    const ctx = await context(request);
    const teamId = ctx.team.id;
    const [config, data, okr, modules, stats, plannerSummary] = await Promise.all([
      readGoalDoc(teamId, 'config'),
      readGoalDoc(teamId, 'data'),
      readGoalDoc(teamId, 'okr'),
      readGoalDoc(teamId, 'modules'),
      readStats(teamId, ctx.actor.role !== 'commenter'),
      teamId === plannerTeamId() ? readPlannerSummary().catch(() => null) : Promise.resolve(null),
    ]);
    return Response.json(
      {
        docs: { config: config.value, data: data.value, okr: okr.value, modules: modules.value },
        stats,
        plannerSummary,
      },
      { headers },
    );
  } catch (error) {
    return apiErrorResponse(error, '목표관리 자료를 불러오지 못했습니다.');
  }
}

const KR_MEMBER_FIELDS = new Set(['manualValue', 'log']);
const MODULE_ADMIN_FIELDS = new Set(['title', 'kind', 'slot', 'columns', 'hidden', 'archived', 'order', 'chartColumnIds', 'createdAt', 'createdBy']);

/** 이 변경을 할 수 있는지. 문제가 있으면 안내 문구, 없으면 null */
function opProblem(kind: GoalDocKind, op: GoalPatchOp, ctx: TeamContext, okr: GoalsOkr | null): string | null {
  const role = ctx.actor.role;
  const isAdmin = role === 'admin';
  if (role === 'commenter') return '조회·댓글 권한은 목표관리 내용을 바꿀 수 없습니다.';
  const [root, id, field] = op.path;
  if (kind === 'config') return isAdmin ? null : '목표관리 설정은 관리자만 바꿀 수 있습니다.';
  if (kind === 'data') {
    if (root === 'targets' || root === 'breakdownTargets') return isAdmin ? null : '목표 수치는 관리자만 입력할 수 있습니다.';
    return ['manual', 'breakdown', 'periodLabels', 'dayNotes', 'monthMemos'].includes(root)
      ? null
      : '바꿀 수 없는 항목입니다.';
  }
  if (kind === 'okr') {
    if (root === 'notes') return null;
    if (root === 'objectives') return isAdmin ? null : '연간 목표는 관리자만 등록·수정할 수 있습니다.';
    if (root === 'krs') {
      if (isAdmin) return null;
      if (!id || !field || !KR_MEMBER_FIELDS.has(field)) return 'KR 등록·배분은 관리자만 할 수 있습니다.';
      const kr = okr?.krs[id];
      if (!kr || !kr.assigneeIds.includes(ctx.actor.id)) return '자기 KR의 진행만 기록할 수 있습니다.';
      return null;
    }
    return '바꿀 수 없는 항목입니다.';
  }
  if (root === 'templates') return isAdmin ? null : '템플릿은 관리자만 관리할 수 있습니다.';
  if (root === 'modules') {
    if (isAdmin) return null;
    if (!id || !field || MODULE_ADMIN_FIELDS.has(field)) return '모듈 추가·구성 변경은 관리자만 할 수 있습니다.';
    return field === 'rows' || field === 'memo' ? null : '바꿀 수 없는 항목입니다.';
  }
  return '바꿀 수 없는 항목입니다.';
}

export async function PATCH(request: Request) {
  try {
    const ctx = await context(request);
    const body = await request.text();
    if (Buffer.byteLength(body, 'utf8') > 1_000_000) throw new ApiError('한 번에 저장하는 양이 너무 많습니다.', 413);
    const input = JSON.parse(body) as { kind?: unknown; ops?: unknown };
    const kind = input.kind as GoalDocKind;
    if (!GOAL_DOC_KINDS.includes(kind)) throw new ApiError('저장할 항목을 확인해 주세요.', 400);
    if (!Array.isArray(input.ops) || !input.ops.length || input.ops.length > 300)
      throw new ApiError('변경 내용을 확인해 주세요.', 400);
    const ops: GoalPatchOp[] = input.ops.map((raw) => {
      const op = raw as { path?: unknown; value?: unknown };
      if (
        !Array.isArray(op.path) ||
        !op.path.length ||
        op.path.length > 7 ||
        !op.path.every((segment) => typeof segment === 'string' && PATH_SEGMENT.test(segment))
      )
        throw new ApiError('변경 위치를 확인해 주세요.', 400);
      return { path: op.path as string[], value: op.value ?? null };
    });
    const isAdmin = ctx.actor.role === 'admin';
    const okr = kind === 'okr' && !isAdmin ? (await readGoalDoc(ctx.team.id, 'okr')).value : null;
    const modules = kind === 'modules' && !isAdmin ? (await readGoalDoc(ctx.team.id, 'modules')).value : null;
    for (const op of ops) {
      const problem = opProblem(kind, op, ctx, okr);
      if (problem) throw new ApiError(problem, 403);
      // 팀원은 이미 있는 모듈의 내용만 입력합니다(없는 모듈을 새로 만들 수 없음).
      if (modules && !modules.modules[op.path[1]]) throw new ApiError('모듈을 찾을 수 없습니다.', 404);
    }
    const saved = await patchGoalDoc(ctx.team.id, kind, ops);
    return Response.json({ kind, value: saved.value, updatedAt: saved.updatedAt }, { headers });
  } catch (error) {
    if (error instanceof SyntaxError) return Response.json({ error: '요청 형식을 확인해 주세요.' }, { status: 400 });
    return apiErrorResponse(error, '목표관리 내용을 저장하지 못했습니다.');
  }
}
