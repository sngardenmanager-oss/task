export type Role = 'admin' | 'member' | 'commenter';
export type TaskStatus =
  | 'scheduled'
  | 'in_progress'
  | 'completion_requested'
  | 'completed';

export type Member = {
  id: string;
  name: string;
  email: string;
  role: Role;
  team: string;
  active: boolean;
};

/** 팀마다 작업공간(WorkspaceState)이 하나씩 있습니다. */
export type Team = {
  id: string;
  name: string;
  color: string;
  active: boolean;
  sortOrder: number;
};

/** 누가 어느 팀에 들어갈 수 있는지의 기준입니다. 역할의 기준은 팀 작업공간의 members입니다. */
export type TeamMembership = {
  teamId: string;
  email: string;
  memberId: string;
  role: Role;
  active: boolean;
};

/** 전사 공통 일정. 마스터가 등록하고, 대상 팀 캘린더에 읽기 전용으로 보입니다. */
export type CompanyEvent = {
  id: string;
  title: string;
  description: string;
  date: string;
  endDate?: string;
  /** HH:mm. 비어 있으면 종일 일정입니다. */
  time?: string;
  endTime?: string;
  /** 보여 줄 팀. 비어 있으면 모든 팀입니다. */
  teamIds: string[];
  /** 경영플래너 이벤트 캘린더에 연결 (휴장·행사 등) */
  affectsBusiness?: boolean;
  createdAt: string;
  updatedAt: string;
};

/** 마스터 '전체 팀' 통합 관제에 쓰는 팀 하나의 요약입니다. 업무에는 댓글 본문 대신 댓글 수만 있습니다. */
export type OverviewTeam = {
  team: Team;
  members: Member[];
  categories: Category[];
  tasks: (Task & { commentCount: number })[];
  openNotes: number;
};

/** 마스터에게만 보이는 알림(예: 어느 팀에서 보고서 저장이 막힘). */
export type MasterAlert = {
  id: string;
  kind: 'report_full';
  teamId: string;
  bytes?: number;
  at: string;
  count: number;
  dismissedAt?: string;
};

/** 마스터 팀 관리 화면에 보이는 소속 한 줄입니다. */
export type TeamDirectoryEntry = TeamMembership & { name: string };

export type RegistrationRequest = {
  id: string;
  name: string;
  email: string;
  requestedAt: string;
  emailConfirmed: boolean;
};

export type Category = {
  id: string;
  name: string;
  color: string;
  active: boolean;
};

export type Comment = {
  id: string;
  authorId: string;
  body: string;
  createdAt: string;
};

export type ReferenceLink = {
  id: string;
  title: string;
  url: string;
  /** 0이면 첫 체크 항목 앞, 1이면 첫 항목 뒤에 표시합니다. */
  afterChecklistIndex: number;
};

export type TaskLink = {
  id: string;
  /** 연결 대상 업무 id */
  taskId: string;
  /** prerequisite: 대상 업무가 먼저 끝나야 이 업무를 할 수 있음, related: 참고할 관련 업무 */
  kind: 'prerequisite' | 'related';
  createdBy: string;
  createdAt: string;
  /** 연결을 해제한 시각. 서버 병합 때 해제한 연결이 되살아나지 않도록 기록만 남깁니다. */
  removedAt?: string;
};

export type Task = {
  changeNote?: string;
  id: string;
  title: string;
  description: string;
  date: string;
  endDate?: string;
  /** HH:mm, 24시간제. 비어 있으면 종일 업무입니다. */
  time?: string;
  /** HH:mm, 24시간제. time이 있을 때만 의미가 있습니다. */
  endTime?: string;
  categoryId: string;
  assigneeId: string;
  collaborators: string[];
  priority: 'urgent' | 'normal' | 'low';
  status: TaskStatus;
  type: 'task' | 'issue' | 'event' | 'routine';
  checklist: { id: string; text: string; done: boolean }[];
  comments: Comment[];
  sourceNoteId?: string;
  sourceRoutineId?: string;
  completedAt?: string;
  statusHistory?: { at: string; actorId: string; from: TaskStatus; to: TaskStatus }[];
  /** 메인 일정 id. 있으면 이 업무는 하위 일정입니다. 하위의 하위는 두지 않습니다. */
  parentId?: string;
  /** 메인 일정 시작일(D-day) 기준 일수(-40 = 40일 전). 없으면 날짜를 직접 지정한 것입니다. */
  offsetDays?: number;
  /** 이 업무에서 건 연결. 한쪽에만 저장하고 반대쪽은 계산해 보여줍니다. */
  links?: TaskLink[];
  /** 경영플래너 액션 카드에서 만든 업무면 그 액션 번호 */
  planActionId?: string;
  /** 목표관리(파크사업팀 전용)의 연결된 핵심결과(KR) id. 다른 팀 업무에는 비어 있습니다. */
  goalKrId?: string;
  createdBy: string;
  createdAt: string;
};

export type ProjectTemplateItem = {
  title: string;
  offsetDays: number;
  categoryId: string;
  checklist: string[];
};

export type ProjectTemplate = {
  id: string;
  name: string;
  items: ProjectTemplateItem[];
  createdBy: string;
  createdAt: string;
};

export type Routine = {
  id: string;
  title: string;
  categoryId: string;
  assigneeId: string;
  cadence: string;
  checklist: string[];
  checklistDone?: boolean[];
  referenceLinks?: ReferenceLink[];
  /** 예전 데이터 호환용입니다. 새 데이터는 referenceLinks를 사용합니다. */
  referenceUrl?: string;
  active: boolean;
  nextDate: string;
};

export type SpecialNote = {
  id: string;
  label: string;
  date: string;
  categoryId: string;
  location: string;
  body: string;
  urgent: boolean;
  createdBy: string;
  createdAt: string;
  convertedTaskId?: string;
  completed?: boolean;
  completedAt?: string;
  comments?: Comment[];
  /** 경영플래너 이벤트 캘린더에 연결할 특이사항 (휴장·행사·외부 충격 등) */
  affectsBusiness?: boolean;
};

export type NewsItem = {
  id: string;
  title: string;
  category: string;
  source: string;
  collectedAt: string;
  url?: string;
};

export type WorkspaceState = {
  members: Member[];
  categories: Category[];
  tasks: Task[];
  routines: Routine[];
  notes: SpecialNote[];
  projectTemplates?: ProjectTemplate[];
  deletedIds?: string[];
};

declare global {
  interface Window {
    snoopyDesktop?: {
      collectRecentNews: () => Promise<{
        items: {
          id: string;
          title: string;
          category: string;
          source: string;
          url?: string;
          pubDate: string;
        }[];
        snapshotId: string;
        skipped: boolean;
        error?: string;
      }>;
      markNewsSynced: (snapshotId: string) => Promise<boolean>;
      /** 0.1.1 이상 데스크톱 앱에만 있음. 없으면(옛 앱·웹) 뉴스 관리 PC가 아닌 것으로 봅니다. */
      isNewsManager?: () => Promise<boolean>;
      getAppVersion?: () => Promise<string>;
    };
  }

  interface Document {
    modelContext?: {
      registerTool: (
        tool: {
          name: string;
          title?: string;
          description: string;
          inputSchema: Record<string, unknown>;
          annotations?: {
            readOnlyHint?: boolean;
            untrustedContentHint?: boolean;
          };
          execute: (
            input: unknown,
          ) =>
            | Promise<unknown>
            | Record<string, unknown>
            | unknown[]
            | string
            | number
            | boolean
            | null;
        },
        options?: { signal?: AbortSignal },
      ) => void | Promise<void>;
    };
  }
}
