'use client';

import { useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import { AlertTriangle, CalendarPlus, Maximize2, Minus, Plus, Trash2 } from 'lucide-react';
import {
  formatNumber,
  formatRate,
  krProgress,
  STATUS_BG,
  STATUS_COLOR,
  taskStatusOf,
  worst,
  type GoalContext,
  type Status,
} from '@/lib/goals-calc';
import { goalId, type CanvasNote } from '@/lib/goals-types';
import type { Task } from '@/lib/types';
import { NOTE_KINDS } from './goal-okr';
import { useGoals, type GoalsApi } from './goals-context';
import { btnCls, Empty, inputCls, primaryCls, StatusPill } from './ui';

type NodeKind = 'root' | 'objective' | 'kr' | 'member' | 'task' | 'note';
type MindNode = {
  id: string;
  kind: NodeKind;
  title: string;
  sub: string;
  status: Status;
  color: string;
  children: MindNode[];
  refId: string;
  /** KR·담당자·업무 가지가 속한 KR */
  krId?: string;
  /** KR 가지가 속한 목표 */
  objectiveId?: string;
};

const NODE_W = 210;
const NODE_H = 54;
const GAP_X = 70;
const GAP_Y = 14;

function noteNodes(notes: CanvasNote[], parentKind: CanvasNote['parentKind'], parentId: string): MindNode[] {
  return notes
    .filter((note) => note.parentKind === parentKind && note.parentId === parentId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((note) => ({
      id: `note:${note.id}`,
      kind: 'note' as const,
      title: note.text,
      sub: `${NOTE_KINDS[note.kind]}${note.taskId ? ' · 업무로 전환됨' : ''}`,
      status: note.kind === 'cause' ? ('warn' as const) : ('none' as const),
      color: '#d97706',
      children: [],
      refId: note.id,
    }));
}

function taskNode(task: Task, today: string, notes: CanvasNote[]): MindNode {
  const status = taskStatusOf(task, today);
  return {
    id: `task:${task.id}`,
    kind: 'task',
    title: task.title,
    sub: `${task.date.slice(5).replace('-', '.')} · ${task.status === 'completed' ? '완료' : status === 'bad' ? '지연' : task.status === 'completion_requested' ? '완료 요청' : '진행'}`,
    status,
    color: '#4b5563',
    children: noteNodes(notes, 'task', task.id),
    refId: task.id,
    krId: task.goalKrId,
  };
}

/** 목표 → KR → 담당자 → 업무 → 메모 나무를 만듭니다. 상태는 아래에서 위로 모읍니다. */
function buildTree(goals: GoalsApi, ctx: GoalContext): MindNode {
  const { docs } = ctx;
  const notes = Object.values(docs.okr.notes);
  const members = goals.data.members;
  const objectives = Object.values(docs.okr.objectives)
    .filter((objective) => !objective.archived)
    .sort((a, b) => a.order - b.order)
    .map((objective): MindNode => {
      const krs = Object.values(docs.okr.krs)
        .filter((kr) => kr.objectiveId === objective.id)
        .sort((a, b) => a.order - b.order)
        .map((kr): MindNode => {
          const progress = krProgress(ctx, kr, goals.data.tasks);
          const owners = kr.assigneeIds.length ? kr.assigneeIds : [];
          const memberNodes: MindNode[] = owners.map((memberId) => {
            const tasks = progress.linked.filter((task) => task.assigneeId === memberId || task.collaborators.includes(memberId));
            const children = tasks.sort((a, b) => a.date.localeCompare(b.date)).map((task) => taskNode(task, ctx.today, notes));
            return {
              id: `member:${kr.id}:${memberId}`,
              kind: 'member',
              title: members.find((member) => member.id === memberId)?.name ?? '담당자',
              sub: tasks.length ? `업무 ${tasks.length}건` : '계획 없음',
              status: worst([...children.map((child) => child.status), tasks.length ? 'none' : 'warn']),
              color: '#0f766e',
              children,
              refId: memberId,
              krId: kr.id,
            };
          });
          const others = progress.linked.filter((task) => !owners.some((id) => task.assigneeId === id || task.collaborators.includes(id)));
          if (others.length)
            memberNodes.push({
              id: `member:${kr.id}:others`,
              kind: 'member',
              title: '그 밖의 담당',
              sub: `업무 ${others.length}건`,
              status: worst(others.map((task) => taskStatusOf(task, ctx.today))),
              color: '#0f766e',
              children: others.map((task) => taskNode(task, ctx.today, notes)),
              refId: '',
              krId: kr.id,
            });
          return {
            id: `kr:${kr.id}`,
            kind: 'kr',
            title: kr.title,
            sub: `${formatNumber(progress.value, kr.measure === 'tasks' ? '건' : kr.unit)} / ${formatNumber(progress.target, kr.measure === 'tasks' ? '건' : kr.unit)} · ${formatRate(progress.ratio)}`,
            status: progress.status,
            color: objective.color,
            children: [...memberNodes, ...noteNodes(notes, 'kr', kr.id)],
            refId: kr.id,
            krId: kr.id,
            objectiveId: objective.id,
          };
        });
      return {
        id: `objective:${objective.id}`,
        kind: 'objective',
        title: objective.title,
        sub: `KR ${krs.length}개`,
        status: worst(krs.map((kr) => kr.status)),
        color: objective.color,
        children: [...krs, ...noteNodes(notes, 'objective', objective.id)],
        refId: objective.id,
      };
    });
  return {
    id: 'root',
    kind: 'root',
    title: '올해 목표',
    sub: `목표 ${objectives.length}개`,
    status: worst(objectives.map((objective) => objective.status)),
    color: '#26352d',
    children: objectives,
    refId: '',
  };
}

type Placed = { node: MindNode; x: number; y: number; parent: Placed | null; hasChildren: boolean; collapsed: boolean };

const problem = (status: Status) => status === 'warn' || status === 'bad';

function hasProblem(node: MindNode): boolean {
  return problem(node.status) || node.children.some(hasProblem);
}

function layout(root: MindNode, collapsed: Set<string>, problemsOnly: boolean): Placed[] {
  const placed: Placed[] = [];
  let cursor = 0;
  function visit(node: MindNode, depth: number, parent: Placed | null): number {
    const visibleChildren = problemsOnly ? node.children.filter(hasProblem) : node.children;
    const isCollapsed = !problemsOnly && collapsed.has(node.id);
    const item: Placed = { node, x: depth * (NODE_W + GAP_X), y: 0, parent, hasChildren: visibleChildren.length > 0, collapsed: isCollapsed };
    placed.push(item);
    if (!visibleChildren.length || isCollapsed) {
      item.y = cursor;
      cursor += NODE_H + GAP_Y;
      return item.y;
    }
    const ys = visibleChildren.map((child) => visit(child, depth + 1, item));
    item.y = (ys[0] + ys[ys.length - 1]) / 2;
    return item.y;
  }
  visit(root, 0, null);
  return placed;
}

/** 처음에는 목표와 KR까지 펼치고, 담당자 아래는 접어 둡니다. */
function initialCollapsed(root: MindNode) {
  const out = new Set<string>();
  const walk = (node: MindNode) => {
    if (node.kind === 'member' || node.kind === 'task') out.add(node.id);
    node.children.forEach(walk);
  };
  walk(root);
  return out;
}

function nodeIndex(root: MindNode, out = new Map<string, MindNode>()) {
  out.set(root.id, root);
  root.children.forEach((child) => nodeIndex(child, out));
  return out;
}

/** 끌어서 옮길 수 있는 가지: 업무·메모(입력 권한), KR(관리자) */
function canDragNode(goals: GoalsApi, node: MindNode) {
  if (node.kind === 'task' || node.kind === 'note') return goals.canEdit;
  if (node.kind === 'kr') return goals.isAdmin;
  return false;
}

/** 놓을 수 있는 곳: 업무 → 다른 KR(또는 그 KR의 담당자), KR → 다른 목표, 메모 → 다른 목표·KR·업무 */
function canDropOn(goals: GoalsApi, source: MindNode, target: MindNode) {
  if (source.id === target.id) return false;
  if (source.kind === 'task')
    return (target.kind === 'kr' || (target.kind === 'member' && Boolean(target.krId))) && target.krId !== source.krId;
  if (source.kind === 'kr') return target.kind === 'objective' && target.refId !== source.objectiveId;
  if (source.kind === 'note') {
    const note = goals.docs!.okr.notes[source.refId];
    if (!note || (target.kind !== 'objective' && target.kind !== 'kr' && target.kind !== 'task')) return false;
    return !(note.parentKind === target.kind && note.parentId === target.refId);
  }
  return false;
}

/** 옮긴 내용은 목표·KR 탭과 업무에 바로 반영됩니다(같은 저장소를 씀). */
function moveNode(goals: GoalsApi, source: MindNode, target: MindNode) {
  if (source.kind === 'task' && target.krId) {
    goals.setTaskKr(source.refId, target.krId);
    return;
  }
  if (source.kind === 'kr') {
    void goals.patch('okr', [{ path: ['krs', source.refId, 'objectiveId'], value: target.refId }], `‘${source.title}’ KR을 ‘${target.title}’ 목표로 옮겼습니다.`);
    return;
  }
  if (source.kind === 'note')
    void goals.patch(
      'okr',
      [
        { path: ['notes', source.refId, 'parentKind'], value: target.kind },
        { path: ['notes', source.refId, 'parentId'], value: target.refId },
      ],
      `메모를 ‘${target.title}’(으)로 옮겼습니다.`,
    );
}

type NodeDrag = { id: string; pointerId: number; x: number; y: number; active: boolean };
type DragView = { id: string; title: string; x: number; y: number; targetId: string | null };

export default function GoalCanvas() {
  const goals = useGoals();
  const [collapsed, setCollapsed] = useState<Set<string> | null>(null);
  const [problemsOnly, setProblemsOnly] = useState(false);
  const [selectedId, setSelectedId] = useState<string>('root');
  const [view, setView] = useState({ x: 24, y: 24, k: 0.85 });
  const [dragView, setDragView] = useState<DragView | null>(null);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const nodeDrag = useRef<NodeDrag | null>(null);
  const lastDragEnd = useRef(0);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number; k: number } | null>(null);
  if (!goals?.ctx || !goals.docs) return null;
  const tree = buildTree(goals, goals.ctx);
  const nodes = nodeIndex(tree);
  const dragSource = dragView ? nodes.get(dragView.id) : undefined;
  const closed = collapsed ?? initialCollapsed(tree);
  const placed = layout(tree, closed, problemsOnly);
  const selected = placed.find((item) => item.node.id === selectedId)?.node ?? tree;
  const height = Math.max(...placed.map((item) => item.y)) + NODE_H;
  const width = Math.max(...placed.map((item) => item.x)) + NODE_W;

  function toggle(id: string) {
    const next = new Set(closed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setCollapsed(next);
  }

  function zoomAt(factor: number, cx: number, cy: number) {
    setView((current) => {
      const k = Math.min(2, Math.max(0.3, current.k * factor));
      const ratio = k / current.k;
      return { k, x: cx - (cx - current.x) * ratio, y: cy - (cy - current.y) * ratio };
    });
  }

  /** 손가락·마우스 아래의 가지와, 지금 끄는 가지를 거기 놓을 수 있는지 */
  function dropTargetAt(clientX: number, clientY: number, sourceId: string) {
    const hit = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>('[data-node-id]');
    const source = nodes.get(sourceId);
    const target = hit ? nodes.get(hit.dataset.nodeId ?? '') : undefined;
    return source && target && canDropOn(goals!, source, target) ? target : null;
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const element = event.target as HTMLElement;
    const nodeElement = element.closest<HTMLElement>('[data-node-id]');
    if (nodeElement && !element.closest('[data-toggle]') && !pointers.current.size) {
      const source = nodes.get(nodeElement.dataset.nodeId ?? '');
      if (source && canDragNode(goals!, source)) {
        // 조금 움직여야 끌기로 봅니다(그냥 누르면 선택).
        nodeDrag.current = { id: source.id, pointerId: event.pointerId, x: event.clientX, y: event.clientY, active: false };
        return;
      }
    }
    if (element.closest('button,input,select,textarea')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { distance: Math.hypot(a.x - b.x, a.y - b.y), k: view.k };
      drag.current = null;
    } else {
      drag.current = { x: event.clientX, y: event.clientY, vx: view.x, vy: view.y };
    }
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const pending = nodeDrag.current;
    if (pending && pending.pointerId === event.pointerId) {
      if (!pending.active) {
        if (Math.hypot(event.clientX - pending.x, event.clientY - pending.y) < 6) return;
        nodeDrag.current = { ...pending, active: true };
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      const rect = event.currentTarget.getBoundingClientRect();
      setDragView({
        id: pending.id,
        title: nodes.get(pending.id)?.title ?? '',
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
        targetId: dropTargetAt(event.clientX, event.clientY, pending.id)?.id ?? null,
      });
      return;
    }
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const k = Math.min(2, Math.max(0.3, (pinch.current.k * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.current.distance));
      setView((current) => ({ ...current, k }));
      return;
    }
    const start = drag.current;
    if (start) setView((current) => ({ ...current, x: start.vx + event.clientX - start.x, y: start.vy + event.clientY - start.y }));
  }

  function finishNodeDrag(event: ReactPointerEvent<HTMLDivElement>, drop: boolean) {
    const pending = nodeDrag.current;
    if (!pending || pending.pointerId !== event.pointerId) return false;
    nodeDrag.current = null;
    if (pending.active) {
      lastDragEnd.current = event.timeStamp;
      const source = nodes.get(pending.id);
      const target = drop ? dropTargetAt(event.clientX, event.clientY, pending.id) : null;
      if (source && target) moveNode(goals!, source, target);
      setDragView(null);
    }
    return true;
  }

  function onPointerCancel(event: ReactPointerEvent<HTMLDivElement>) {
    if (finishNodeDrag(event, false)) return;
    onPointerUp(event);
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (finishNodeDrag(event, true)) return;
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (!pointers.current.size) drag.current = null;
  }

  function onWheel(event: ReactWheelEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    zoomAt(event.deltaY < 0 ? 1.1 : 1 / 1.1, event.clientX - rect.left, event.clientY - rect.top);
  }

  if (!tree.children.length)
    return <Empty>캔버스는 ‘목표·KR’ 탭에서 등록한 목표·KR·업무로 자동으로 그려집니다. 먼저 목표를 등록해 주세요.</Empty>;

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="overflow-hidden rounded-3xl border border-[#d8ded4] bg-[#fbfbf8]">
        <div className="flex flex-wrap items-center gap-2 border-b border-[#e5e7e2] bg-white px-3 py-2">
          <button
            type="button"
            onClick={() => setProblemsOnly(!problemsOnly)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold ${problemsOnly ? 'border-[#c0392b] bg-[#c0392b] text-white' : 'border-[#d8ded4] bg-white'}`}
          >
            <AlertTriangle className="size-3.5" />
            문제 보기
          </button>
          <button type="button" className={`${btnCls} h-8 text-xs`} onClick={() => setCollapsed(new Set())}>
            모두 펼치기
          </button>
          <button type="button" className={`${btnCls} h-8 text-xs`} onClick={() => setCollapsed(initialCollapsed(tree))}>
            처음처럼
          </button>
          <span className="ml-auto flex items-center gap-1">
            <button type="button" aria-label="축소" className={`${btnCls} h-8 px-2`} onClick={() => zoomAt(1 / 1.2, 200, 150)}>
              <Minus className="size-4" />
            </button>
            <span className="w-12 text-center text-xs tabular-nums">{Math.round(view.k * 100)}%</span>
            <button type="button" aria-label="확대" className={`${btnCls} h-8 px-2`} onClick={() => zoomAt(1.2, 200, 150)}>
              <Plus className="size-4" />
            </button>
            <button type="button" aria-label="화면에 맞추기" className={`${btnCls} h-8 px-2`} onClick={() => setView({ x: 24, y: 24, k: Math.min(1, Math.max(0.3, 900 / Math.max(width, 1), 560 / Math.max(height, 1))) })}>
              <Maximize2 className="size-4" />
            </button>
          </span>
        </div>
        <div
          className="relative h-[560px] cursor-grab touch-none select-none overflow-hidden active:cursor-grabbing"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onWheel={onWheel}
        >
          <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, width, height }}>
            <svg className="absolute left-0 top-0 overflow-visible" width={width} height={height} aria-hidden="true">
              {placed
                .filter((item) => item.parent)
                .map((item) => {
                  const parent = item.parent!;
                  const x1 = parent.x + NODE_W;
                  const y1 = parent.y + NODE_H / 2;
                  const x2 = item.x;
                  const y2 = item.y + NODE_H / 2;
                  const mid = (x1 + x2) / 2;
                  return (
                    <path
                      key={item.node.id}
                      d={`M${x1} ${y1}C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`}
                      fill="none"
                      stroke={problem(item.node.status) ? STATUS_COLOR[item.node.status] : '#c9cfc6'}
                      strokeWidth={problem(item.node.status) ? 2 : 1.5}
                    />
                  );
                })}
            </svg>
            {placed.map((item) => {
              const { node } = item;
              const isSelected = node.id === selected.id;
              const isTarget = dragView?.targetId === node.id;
              const canTarget = Boolean(dragSource && canDropOn(goals, dragSource, node));
              const draggable = canDragNode(goals, node);
              return (
                <div key={node.id} data-node-id={node.id} className="absolute" style={{ left: item.x, top: item.y, width: NODE_W, height: NODE_H }}>
                  <button
                    type="button"
                    onClick={(event) => {
                      // 끌기를 막 끝낸 직후의 클릭은 선택으로 보지 않습니다.
                      if (lastDragEnd.current && event.timeStamp - lastDragEnd.current < 400) return;
                      setSelectedId(node.id);
                    }}
                    title={draggable ? '눌러서 보기 · 끌어서 다른 가지로 옮기기' : undefined}
                    className={`flex h-full w-full flex-col justify-center overflow-hidden rounded-xl border-2 px-2.5 text-left shadow-sm ${draggable ? 'cursor-grab' : ''} ${
                      isTarget
                        ? 'ring-4 ring-[#2f6b4f] ring-offset-2'
                        : canTarget
                          ? 'outline-dashed outline-2 outline-offset-2 outline-[#2f6b4f]/70'
                          : isSelected
                            ? 'ring-2 ring-[#26352d] ring-offset-1'
                            : ''
                    } ${dragView?.id === node.id ? 'opacity-40' : ''}`}
                    style={{
                      borderColor: problem(node.status) ? STATUS_COLOR[node.status] : node.kind === 'note' ? '#ead7b8' : '#d8ded4',
                      background: node.kind === 'root' ? '#26352d' : problem(node.status) ? STATUS_BG[node.status] : node.kind === 'note' ? '#fdf6ea' : '#ffffff',
                      borderLeft: node.kind === 'objective' || node.kind === 'kr' ? `6px solid ${node.color}` : undefined,
                    }}
                  >
                    <span className={`truncate text-[13px] font-black ${node.kind === 'root' ? 'text-white' : 'text-[#26352d]'}`}>{node.title}</span>
                    <span className={`truncate text-[11px] ${node.kind === 'root' ? 'text-white/80' : 'text-[#6b756e]'}`}>{node.sub}</span>
                  </button>
                  {item.hasChildren && node.kind !== 'root' && !problemsOnly && (
                    <button
                      type="button"
                      data-toggle
                      aria-label={item.collapsed ? '펼치기' : '접기'}
                      onClick={() => toggle(node.id)}
                      className="absolute -right-3 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full border border-[#c9cfc6] bg-white text-xs font-black text-[#34433a] shadow-sm"
                    >
                      {item.collapsed ? `+${node.children.length}` : '−'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {dragView && (
            <div
              className="pointer-events-none absolute z-10 max-w-56 truncate rounded-xl border-2 border-[#2f6b4f] bg-white px-3 py-1.5 text-xs font-black shadow-lg"
              style={{ left: dragView.x + 12, top: dragView.y + 12 }}
            >
              {dragView.title}
              <span className="block text-[10px] font-bold text-[#5f6d64]">
                {dragView.targetId ? `‘${nodes.get(dragView.targetId)?.title ?? ''}’에 놓기` : '점선 가지 위에 놓으세요'}
              </span>
            </div>
          )}
        </div>
        <p className="border-t border-[#e5e7e2] bg-white px-3 py-2 text-[11px] text-[#8a948d]">
          빈 곳을 끌어서 이동, 마우스 휠·두 손가락으로 확대. 업무·메모·KR은 끌어서 다른 KR·목표(점선)에 놓으면 옮겨지고, 목표·KR 탭에도 바로 반영됩니다. 빨강은 위험,
          주황은 주의(페이스 미달·지연 업무·계획 없음)입니다.
        </p>
      </div>
      <SidePanel goals={goals} node={selected} />
    </div>
  );
}

function SidePanel({ goals, node }: { goals: GoalsApi; node: MindNode }) {
  const [text, setText] = useState('');
  const [kind, setKind] = useState<CanvasNote['kind']>('cause');
  const docs = goals.docs!;
  const ctx = goals.ctx!;
  const kr = node.kind === 'kr' ? docs.okr.krs[node.refId] : undefined;
  const task = node.kind === 'task' ? goals.data.tasks.find((item) => item.id === node.refId) : undefined;
  const note = node.kind === 'note' ? docs.okr.notes[node.refId] : undefined;
  const parentKind: CanvasNote['parentKind'] | null =
    node.kind === 'objective' ? 'objective' : node.kind === 'kr' ? 'kr' : node.kind === 'task' ? 'task' : null;
  const progress = kr ? krProgress(ctx, kr, goals.data.tasks) : null;

  function krForNote(item: CanvasNote) {
    if (item.parentKind === 'kr') return item.parentId;
    if (item.parentKind === 'task') return goals.data.tasks.find((entry) => entry.id === item.parentId)?.goalKrId ?? '';
    return '';
  }

  function convert(item: CanvasNote) {
    const krId = krForNote(item);
    const owner = krId ? docs.okr.krs[krId]?.assigneeIds[0] : undefined;
    const taskId = goalId('task');
    const now = new Date().toISOString();
    goals.addTask({
      id: taskId,
      title: item.text.slice(0, 120),
      description: `목표 캔버스 ${NOTE_KINDS[item.kind]} 메모에서 만든 업무입니다.\n${item.text}`,
      date: ctx.today,
      categoryId: goals.data.categories.find((category) => category.active)?.id ?? '',
      assigneeId: owner ?? goals.actor.id,
      collaborators: [],
      priority: 'normal',
      status: 'scheduled',
      type: 'task',
      checklist: [],
      comments: [],
      createdBy: goals.actor.id,
      createdAt: now,
      ...(krId ? { goalKrId: krId } : {}),
    });
    void goals.patch('okr', [{ path: ['notes', item.id, 'taskId'], value: taskId }], '메모를 업무로 만들었습니다. 캘린더에서 날짜를 조정하세요.');
  }

  return (
    <aside className="space-y-3 rounded-3xl border border-[#d8ded4] bg-white p-4">
      <div>
        <p className="text-[11px] font-bold text-[#8a948d]">
          {{ root: '전체', objective: '목표', kr: '핵심결과', member: '담당자', task: '업무', note: '메모' }[node.kind]}
        </p>
        <h3 className="text-base font-black">{node.title}</h3>
        <p className="text-xs text-[#6b756e]">{node.sub}</p>
        {node.status !== 'none' && (
          <div className="mt-1">
            <StatusPill status={node.status} />
          </div>
        )}
      </div>
      {progress && progress.reasons.length > 0 && <p className="text-xs font-bold text-[#b7791f]">{progress.reasons.join(' · ')}</p>}
      {kr && goals.canEdit && (goals.isAdmin || kr.assigneeIds.includes(goals.actor.id)) && (
        <button type="button" className={btnCls} onClick={() => goals.planForKr(kr.id)}>
          <CalendarPlus className="size-4" />
          계획 세우기
        </button>
      )}
      {task && (
        <button type="button" className={btnCls} onClick={() => goals.openTask(task.id)}>
          업무 상세 열기
        </button>
      )}
      {note && (
        <div className="space-y-2">
          <p className="whitespace-pre-line rounded-xl bg-[#fdf6ea] p-3 text-sm">{note.text}</p>
          <p className="text-[11px] text-[#8a948d]">
            {note.createdBy} · {note.createdAt.slice(0, 10)}
          </p>
          <div className="flex flex-wrap gap-2">
            {note.taskId ? (
              <button type="button" className={btnCls} onClick={() => goals.openTask(note.taskId)}>
                만든 업무 보기
              </button>
            ) : (
              goals.canEdit && (
                <button type="button" className={primaryCls} onClick={() => convert(note)}>
                  업무로 바꾸기
                </button>
              )
            )}
            {goals.canEdit && (
              <button
                type="button"
                className={btnCls}
                onClick={() => window.confirm('이 메모를 삭제할까요?') && void goals.patch('okr', [{ path: ['notes', note.id], value: null }])}
              >
                <Trash2 className="size-4" />
                삭제
              </button>
            )}
          </div>
        </div>
      )}
      {parentKind && goals.canEdit && (
        <form
          className="space-y-2 border-t border-[#eef0eb] pt-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!text.trim()) return;
            const id = goalId('note');
            void goals.patch(
              'okr',
              [{ path: ['notes', id], value: { parentKind, parentId: node.refId, kind, text: text.trim(), createdBy: goals.actor.name, createdAt: new Date().toISOString(), taskId: '' } }],
              '메모를 붙였습니다.',
            );
            setText('');
          }}
        >
          <p className="text-xs font-bold text-[#5f6d64]">이 가지에 메모 붙이기</p>
          <select aria-label="메모 종류" className={inputCls} value={kind} onChange={(event) => setKind(event.target.value as CanvasNote['kind'])}>
            {(Object.keys(NOTE_KINDS) as CanvasNote['kind'][]).map((item) => (
              <option key={item} value={item}>
                {NOTE_KINDS[item]}
              </option>
            ))}
          </select>
          <textarea aria-label="메모 내용" className="min-h-20 w-full rounded-lg border border-[#d8ded4] p-2 text-sm" placeholder="원인, 아이디어, 대응안" value={text} onChange={(event) => setText(event.target.value)} />
          <button type="submit" className={primaryCls}>
            붙이기
          </button>
        </form>
      )}
      {node.kind === 'root' && <p className="text-sm text-[#5f6d64]">가지를 누르면 여기에 자세한 내용이 나옵니다. 목표·KR·업무에 메모를 붙이고, 메모를 바로 업무로 바꿀 수 있습니다.</p>}
    </aside>
  );
}
