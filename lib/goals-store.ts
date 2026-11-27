import { ApiError } from '@/lib/auth-server';
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-server';
import {
  applyPatch,
  defaultDoc,
  normalizeDoc,
  type GoalDocKind,
  type GoalDocs,
  type GoalPatchOp,
} from '@/lib/goals-types';

/**
 * 목표관리 데이터 저장소. 기존 app_settings 표(0006)에 팀별 칸으로 저장합니다(표 구조 변경 없음).
 * 동시에 두 사람이 저장해도 한쪽 변경이 사라지지 않도록, 읽은 시각(updated_at)이 그대로일 때만 덮어씁니다.
 */

const local = new Map<string, { value: unknown; updatedAt: string }>();
const isMissing = (code?: string) => code === '42P01' || code === 'PGRST205';
const MAX_BYTES = 900_000;

export const goalKey = (teamId: string, kind: GoalDocKind) => `goals:${teamId}:${kind}`;

type Row = { value: unknown; updatedAt: string | null };

async function readRow(key: string): Promise<Row> {
  if (!isSupabaseConfigured()) {
    const hit = local.get(key);
    return { value: hit?.value ?? null, updatedAt: hit?.updatedAt ?? null };
  }
  const { data, error } = await getSupabaseAdmin()
    .from('app_settings')
    .select('value,updated_at')
    .eq('key', key)
    .maybeSingle<{ value: unknown; updated_at: string }>();
  if (error) {
    if (isMissing(error.code))
      throw new ApiError('목표관리 저장소(app_settings)가 아직 준비되지 않았습니다.', 503);
    throw new Error(`Goals read failed: ${error.message}`);
  }
  return { value: data?.value ?? null, updatedAt: data?.updated_at ?? null };
}

export async function readGoalDoc<K extends GoalDocKind>(
  teamId: string,
  kind: K,
): Promise<{ value: GoalDocs[K]; updatedAt: string | null }> {
  const row = await readRow(goalKey(teamId, kind));
  return {
    value: row.value === null ? defaultDoc(kind) : normalizeDoc(kind, row.value),
    updatedAt: row.updatedAt,
  };
}

/** 최신 값에 변경을 적용해 저장합니다. 그 사이 다른 저장이 있었으면 다시 읽어 적용합니다. */
export async function patchGoalDoc<K extends GoalDocKind>(
  teamId: string,
  kind: K,
  ops: GoalPatchOp[],
): Promise<{ value: GoalDocs[K]; updatedAt: string }> {
  const key = goalKey(teamId, kind);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const row = await readRow(key);
    const current = row.value === null ? defaultDoc(kind) : normalizeDoc(kind, row.value);
    const next = normalizeDoc(kind, applyPatch(current, ops));
    if (Buffer.byteLength(JSON.stringify(next), 'utf8') > MAX_BYTES)
      throw new ApiError('목표관리 저장 공간이 가득 찼습니다. 오래된 표나 기록을 정리해 주세요.', 413);
    const updatedAt = new Date().toISOString();
    if (!isSupabaseConfigured()) {
      const hit = local.get(key);
      if ((hit?.updatedAt ?? null) !== row.updatedAt) continue;
      local.set(key, { value: next, updatedAt });
      return { value: next, updatedAt };
    }
    const db = getSupabaseAdmin();
    if (row.updatedAt === null) {
      const { error } = await db.from('app_settings').insert({ key, value: next, updated_at: updatedAt });
      if (error?.code === '23505') continue;
      if (error) throw new Error(`Goals insert failed: ${error.message}`);
      return { value: next, updatedAt };
    }
    const { data, error } = await db
      .from('app_settings')
      .update({ value: next, updated_at: updatedAt })
      .eq('key', key)
      .eq('updated_at', row.updatedAt)
      .select('key');
    if (error) throw new Error(`Goals write failed: ${error.message}`);
    if (data && data.length) return { value: next, updatedAt };
  }
  throw new ApiError('동시에 저장한 사람이 많아 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.', 409);
}
