import {
  ApiError,
  apiErrorResponse,
  authenticateRequest,
  requireMaster,
} from '@/lib/auth-server';
import {
  readSetting,
  readStorageSizes,
  SettingsUnavailable,
  writeSetting,
} from '@/lib/app-settings-store';
import { listCompanyEvents } from '@/lib/company-events-store';
import { dismissMasterAlert, listMasterAlerts } from '@/lib/master-alerts';
import type { ReportStore } from '@/lib/report-types';
import {
  archivableTaskIds,
  isBackupDue,
  prunableReportIds,
  removeArchivedTasks,
  removeReports,
} from '@/lib/retention';
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-server';
import { reportOwnerFor } from '@/lib/team-access';
import { archiveTasks } from '@/lib/task-archive-store';
import { listTeams } from '@/lib/team-store';
import { readGoalDoc } from '@/lib/goals-store';
import { GOAL_DOC_KINDS, goalsEnabled } from '@/lib/goals-types';
import {
  readWorkspaceRow,
  readWorkspaceState,
  updateWorkspaceState,
} from '@/lib/workspace-store';

export const dynamic = 'force-dynamic';
const headers = { 'cache-control': 'private, no-store, max-age=0' };
const LAST_BACKUP_KEY = 'last_backup';
type LastBackup = { at: string; by: string; completedAt: string };
type ReportRow = { version: number; payload: ReportStore };

async function readReportRow(teamId: string): Promise<ReportRow | null> {
  if (!isSupabaseConfigured()) return null;
  const { data, error } = await getSupabaseAdmin()
    .from('weekly_report_state')
    .select('version,payload')
    .eq('owner_id', reportOwnerFor(teamId))
    .maybeSingle<ReportRow>();
  if (error) throw new Error(`Supabase report read failed: ${error.message}`);
  return data;
}

/** 마스터 전용.
 * - ?team=<id> : 그 팀의 백업 자료(업무 전체 + 주간보고서 저장소). 한 번에 4.5MB를 넘지 않게 팀별로 나눠 받습니다.
 * - 없으면 : 마지막 백업 시각, 이번 달 알림 여부, 저장소 크기(용량 경고용) */
export async function GET(request: Request) {
  try {
    const user = await authenticateRequest(request);
    requireMaster(user.email!);
    const teamId = new URL(request.url).searchParams.get('team');
    const params = new URL(request.url).searchParams;
    const recordTable = params.get('recordTable');
    if (recordTable) {
      if (!['work_records','report_archive','work_decisions','meeting_records','task_archive'].includes(recordTable)) throw new ApiError('지원하지 않는 백업 자료입니다.', 400);
      if (recordTable !== 'meeting_records' && (!teamId || !(await listTeams()).some(team => team.id === teamId))) throw new ApiError('백업할 팀을 확인해 주세요.', 400);
      const key = recordTable === 'report_archive' ? 'report_id' : recordTable === 'task_archive' ? 'task_id' : 'id';
      let query = getSupabaseAdmin().from(recordTable).select('*');
      if (recordTable === 'report_archive') query = query.eq('owner_id', reportOwnerFor(teamId!));
      else if (recordTable !== 'meeting_records') query = query.eq('team_id', teamId!);
      if (params.get('after')) query = query.gt(key, params.get('after')!);
      const { data, error } = await query.order(key).limit(20);
      if (error) throw error;
      const items: Record<string, unknown>[] = []; let bytes = 0;
      for (const row of data ?? []) {
        const size = Buffer.byteLength(JSON.stringify(row),'utf8');
        if (items.length && bytes + size > 1_000_000) break;
        items.push(row); bytes += size;
      }
      return Response.json({ items, next: items.length && (items.length < (data?.length ?? 0) || data?.length === 20) ? items[items.length-1][key] : null }, { headers });
    }
    if (teamId) {
      const team = (await listTeams()).find((item) => item.id === teamId);
      if (!team) throw new ApiError('팀을 찾을 수 없습니다.', 404);
      const [workspace, report, goals] = await Promise.all([
        readWorkspaceState(team.id),
        readReportRow(team.id),
        // 목표관리(파크사업팀 전용) 자료도 같은 백업 파일에 담습니다.
        goalsEnabled(team.id)
          ? Promise.all(GOAL_DOC_KINDS.map(async (kind) => [kind, (await readGoalDoc(team.id, kind)).value] as const)).then(
              (entries) => Object.fromEntries(entries),
            )
          : Promise.resolve(null),
      ]);
      return Response.json(
        { team, workspace, reportStore: report?.payload ?? null, ...(goals ? { goals } : {}) },
        { headers },
      );
    }
    const [lastBackup, sizes, teams, companyEvents, alerts] = await Promise.all([
      readSetting<LastBackup>(LAST_BACKUP_KEY),
      readStorageSizes().catch(() => []),
      listTeams(),
      listCompanyEvents().catch(() => []),
      listMasterAlerts().catch(() => []),
    ]);
    return Response.json(
      {
        lastBackupAt: lastBackup?.at ?? null,
        due: isBackupDue(new Date(), lastBackup?.at),
        teams,
        companyEvents,
        alerts,
        sizes: sizes.map((size) => ({
          ...size,
          teamId:
            size.kind === 'workspace'
              ? size.key
              : (teams.find((team) => reportOwnerFor(team.id) === size.key)?.id ?? null),
        })),
      },
      { headers },
    );
  } catch (error) {
    return apiErrorResponse(error, '백업 정보를 불러오지 못했습니다.');
  }
}

/** 백업 완료 기록. prune=true이면 이번 백업에 포함된 확정 1개월 지난 주간보고서를 정리하고,
 * 완료한 지 6개월 지난 업무를 업무 보관함으로 옮깁니다.
 * 백업을 하지 않으면 이 요청이 오지 않으므로 아무것도 지워지지 않습니다. */
export async function POST(request: Request) {
  try {
    const user = await authenticateRequest(request);
    requireMaster(user.email!);
    const body = (await request.json()) as {
      action?: 'dismissAlert';
      id?: string;
      startedAt?: string;
      prune?: boolean;
    };
    if (body.action === 'dismissAlert') {
      if (!body.id) throw new ApiError('알림을 확인해 주세요.', 400);
      await dismissMasterAlert(body.id);
      return Response.json({ alerts: await listMasterAlerts() }, { headers });
    }
    const startedAt = body.startedAt ?? '';
    const started = Date.parse(startedAt);
    const now = new Date();
    if (
      !Number.isFinite(started) ||
      started > now.getTime() + 60_000 ||
      now.getTime() - started > 6 * 60 * 60 * 1000
    )
      throw new ApiError('백업 시작 시각을 확인해 주세요. 백업을 다시 해 주세요.', 400);

    try {
      await writeSetting(LAST_BACKUP_KEY, {
        at: new Date(started).toISOString(),
        by: user.email!.toLowerCase(),
        completedAt: now.toISOString(),
      } satisfies LastBackup);
    } catch (error) {
      if (error instanceof SettingsUnavailable) throw new ApiError(error.message, 503);
      throw error;
    }

    const removed: Record<string, number> = {};
    const archivedTasks: Record<string, number> = {};
    if (body.prune && isSupabaseConfigured()) {
      const db = getSupabaseAdmin();
      for (const team of (await listTeams()).filter((item) => item.active)) {
        // 다른 사람이 동시에 보고서를 저장해도 덮어쓰지 않도록 버전을 확인하며 최대 4번 시도합니다.
        for (let attempt = 0; attempt < 4; attempt += 1) {
          const row = await readReportRow(team.id);
          if (!row) break;
          const ids = prunableReportIds(row.payload, now, new Date(started).toISOString());
          if (!ids.length) break;
          const { data, error } = await db
            .from('weekly_report_state')
            .update({
              version: row.version + 1,
              payload: removeReports(row.payload, ids),
              audit_context: { id: user.id, name: user.email, requestId: crypto.randomUUID(), action: '백업 후 장기 보관' },
              updated_at: now.toISOString(),
            })
            .eq('owner_id', reportOwnerFor(team.id))
            .eq('version', row.version)
            .select('version')
            .maybeSingle();
          if (error) throw new Error(`Supabase report prune failed: ${error.message}`);
          if (data) {
            removed[team.id] = ids.length;
            break;
          }
        }
        // 완료 업무: 먼저 보관함에 넣고, 보관함에 들어간 것만 작업공간에서 뺍니다(중간에 실패해도 업무가 사라지지 않음).
        const startedIso = new Date(started).toISOString();
        const row = await readWorkspaceRow(team.id);
        const ids = new Set(archivableTaskIds(row.state, now, startedIso));
        if (!ids.size) continue;
        const archived = row.state.tasks.filter((task) => ids.has(task.id));
        const stored = await archiveTasks(team.id, archived);
        const snapshot = new Map(archived.map((task) => [task.id, JSON.stringify(task)]));
        const result = await updateWorkspaceState(
          team.id,
          (state) => {
            const still = new Set(archivableTaskIds(state, now, startedIso));
            // 보관함에 넣은 뒤 누가 고친 업무(댓글 추가 등)는 이번에는 남겨 두고 다음 백업 때 다시 옮깁니다.
            const removable = state.tasks
              .filter((task) => still.has(task.id) && stored.has(task.id) && snapshot.get(task.id) === JSON.stringify(task))
              .map((task) => task.id);
            return removeArchivedTasks(state, removable);
          },
          { ...row, audit: { id: user.id, name: user.email!, role: 'admin', note: '완료 업무 장기 보관' } },
        );
        const count = result.before.tasks.length - result.after.tasks.length;
        if (count) archivedTasks[team.id] = count;
      }
    }
    return Response.json({ ok: true, removed, archivedTasks }, { headers });
  } catch (error) {
    return apiErrorResponse(error, '백업 기록을 저장하지 못했습니다.');
  }
}
