// ⚠️ 자동 복사본 — 직접 고치지 마세요.
// 원본: packages/emm-parser/src/model.ts
// 갱신: cd apps/api && npm run sync:emm  (CI 가 어긋남을 검사한다)
// 왜 복사하는지는 apps/api/scripts/sync-emm-parser.mjs 머리말 참조.

// EMM 데이터 모델 — EasyMindMap Markdown(EMM)의 맵 JSON 모델.
//
// 이 파일이 맵 데이터 타입의 단일 원본이다. 앱(apps/frontend)은
// `@/types/mindmap`·`@/editor/__samples__/types`에서 이 타입들을
// 재수출해 소비한다 (docs/04-extensions/emm-spec.md §데이터 모델).
//
// 주의: 브라우저/앱 의존이 전혀 없어야 한다 — 이 패키지는 Node.js·CLI·
// 서버·제3자 도구에서 그대로 쓰인다.

export type TextAlign = 'left' | 'center' | 'right';

export type LayoutType =
  // MVP canonical layout names
  | 'tree'
  | 'radial'
  | 'both-radial'
  | 'hierarchy'
  | 'progress-tree'
  | 'free'
  // Legacy/demo layout names currently used by existing UI/layout code
  | 'radial-bidirectional'
  | 'radial-right'
  | 'radial-left'
  | 'tree-up'
  | 'tree-down'
  | 'tree-right'
  | 'tree-left'
  | 'hierarchy-right'
  | 'hierarchy-left'
  | 'process-tree-right'
  | 'process-tree-left'
  | 'process-tree-right-a'
  | 'process-tree-right-b'
  | 'freeform'
  | 'kanban'
  | 'table'
  | 'timeline'
  // 시간배치(중앙노드) — 시간축이 중심 주제를 **관통**한다. 주제들이
  // 순서대로 축을 따라 늘어서되 중심 주제 왼쪽/오른쪽으로 나뉜다
  // (2026-08-07 요청). 'timeline' 은 중심이 축의 **왼쪽 끝**이다.
  | 'timeline-center';

export type EdgeType = 'tree-line' | 'curve-line';

export type NodeColorKey =
  | 'root'
  | 'l1A'
  | 'l1B'
  | 'l1C'
  | 'l1D'
  | 'l1E'
  | 'l2';

// --- Node style (spec NODE_STYLE / NS-01..NS-05) ---------------------------
export type ShapeType =
  /**
   * 도형 없음 — 테두리·채움 없이 **글자만** 놓는다 (2026-08-08 사용자 요청:
   * "노드에 도형 없이 텍스트만 입력하는 경우도 있다").
   * 노드는 그대로 있으므로 선택·연결선·＋버튼·접기는 전부 동작한다.
   */
  | 'none'
  | 'rounded'
  | 'rectangle'
  | 'pill'
  | 'ellipse'
  | 'diamond'
  | 'hexagon'
  | 'parallelogram'
  | 'arrow-left'   // ◀ 왼쪽 화살표
  | 'arrow-right'  // ▶ 오른쪽 화살표
  | 'cylinder'     // ⛁ 원통 (데이터베이스)
  | 'offpage'      // ⬟ 페이지 연결자 (아래로 뾰족한 오각형, 2026-10-23)
  | 'document'     // 문서 (아래가 물결)
  | 'pentagon'     // ⬠ 정오각형
  | 'stored-data'  // 저장 데이터 (왼쪽 볼록·오른쪽 오목, 2026-10-23)
  | 'tape'         // 종이 테이프 (위아래 물결)
  | 'drum'         // 가로 원통
  | 'house'        // 집 모양 (위로 뾰족한 오각형)
  | 'card'         // 카드 (왼쪽 위 모서리를 자른 사각형)
  | 'star';        // ★ 별

export type NodeFontWeight = 'normal' | 'bold';
export type NodeFontStyle = 'normal' | 'italic';
export type NodeBorderStyle = 'solid' | 'dashed' | 'dotted' | 'double';
/** Parent → child branch appearance; omitted means the layout's original connector. */
export type BranchShape = 'curve' | 'straight' | 'bent' | 'orthogonal' | 'tapered';

export interface NodeStyle {
  /** Styles this node's outgoing child branches, not its incoming line or free connectors. */
  branchShape?: BranchShape;
  /** Branch width in SVG pixels (0.5–20); omitted retains the original depth-based width. */
  branchWidth?: number;
  /** Optional CSS hex colour; omitted follows the theme's branch colour. */
  branchColor?: string;
  fillColor?: string;
  borderColor?: string;
  textColor?: string;
  fontSize?: number;
  fontWeight?: NodeFontWeight;
  fontStyle?: NodeFontStyle;
  strike?: boolean; // 취소선 (텍스트 강조)
  underline?: boolean; // 밑줄 (텍스트 강조, 2026-07)
  highlight?: boolean; // 형광펜 하이라이트 (텍스트 강조)
  borderWidth?: number;
  borderStyle?: NodeBorderStyle;
  shapeType?: ShapeType;
  /** 안쪽 여백 — 테두리와 글·사진·코드 사이 (2026-10-28). 없으면 보통 */
  padding?: NodePadding;
}

export type NodePadding = 'tight' | 'wide';

// --- Node content (links / notes / attachments) ----------------------------
export interface NodeLink {
  id: string;
  url: string;
  label?: string;
}

// 문단 / 코드 / 표 / 체크리스트. ('warning'·'tip'은 v1.1에서 폐기 —
// 기존 데이터는 뷰어·에디터에서 문단으로 렌더링해 하위호환 유지)
export type NoteBlockType =
  | 'paragraph'
  | 'code_block'
  | 'table'
  | 'checklist';

export interface NoteBlock {
  id: string;
  type: NoteBlockType;
  text: string;
  checked?: boolean; // checklist items only
  lang?: string; // code_block only — 표시용 언어 라벨 (Shell, PHP, Node …)
  // paragraph only — 웹 기사 등을 서식·이미지째 붙여넣은 리치 콘텐츠.
  // sanitize를 통과한 안전한 HTML만 저장되며, text에는 같은 내용의
  // 일반 텍스트를 함께 보관한다 (검색·하위호환용).
  html?: string;
}

export type AttachmentKind = 'file' | 'audio' | 'video';

// 노드에 붙여넣은 사진 (클립보드 이미지 = data URL, 웹 이미지 = http URL).
// w/h는 원본 픽셀 크기 — 노드 안에서 노드 폭에 맞춰 축소 표시된다.
export interface NodeImage {
  src: string;
  w: number;
  h: number;
}

// 노드 텍스트 "중간"에 끼워 넣는 사진 (기사 붙여넣기 등) — afterLine은
// 노드 텍스트의 논리 줄(\n 기준) 몇 개 뒤에 놓이는지. 0 = 텍스트 맨 앞,
// 줄 수 이상 = 텍스트 맨 뒤. images가 있으면 image(레거시 단일, 항상
// 마지막)보다 우선 표시된다.
export interface NodeInlineImage extends NodeImage {
  afterLine: number;
}

export interface NodeAttachment {
  id: string;
  name: string;
  url?: string;
  kind: AttachmentKind;
  /**
   * 원본 바이트 크기 (2026-08-07).
   *
   * **서버 저장소에 올린 첨부는 URL 만으로 크기를 알 수 없다.** 그래서
   * 붙일 때 파일 크기를 함께 적어 둔다 — 하단 상태바가 "이 맵의 첨부
   * 용량"을 셀 수 있게 하려는 것이다(내장 첨부는 data URL 길이로
   * 환산되므로 이 값이 없어도 된다).
   *
   * 이 필드가 생기기 전에 붙은 첨부에는 없다(`undefined`) — 세는 쪽이
   * "일부는 셀 수 없다"고 정직하게 말해야 한다.
   */
  size?: number;
  /**
   * 노드 글에서 자동으로 만든 MD 문서의 제목 (2027-01-01). 있으면 제목 줄과
   * 파일 이름이 노드 글을 따라간다. 사용자가 올린 문서에는 없다.
   */
  autoTitle?: string;
}

/**
 * 프로젝트 태그 — 일정·담당자·진척율 (2026-10-23). 노드 아래 태그 줄 맨 앞에 📅 @ % 로 보인다.
 * `*On` 은 노드에 태그로 보일지(체크), 값은 체크를 꺼도 남는다. Redmine 연계 맵에서는
 * 일감의 시작일·마감일·담당자·진척도와 맞춰진다.
 */
export interface ProjectAssignee { name: string; email?: string; redmineUserId?: number }

/** 담당자는 최대 3명 (2026-11-07 사용자 요청) */
export const MAX_ASSIGNEES = 3;

/** 담당자 목록 — assignees 가 있으면 그것, 없으면 assignee 하나. 이름 겹침은 뺀다, 최대 3명 */
export function assigneeList(p: ProjectTags | undefined): ProjectAssignee[] {
  if (!p) return [];
  const src = Array.isArray(p.assignees) && p.assignees.length ? p.assignees : p.assignee ? [p.assignee] : [];
  const out: ProjectAssignee[] = [];
  for (const a of src) {
    const name = typeof a?.name === 'string' ? a.name.trim() : '';
    if (!name || out.some((x) => x.name === name)) continue;
    out.push({ ...a, name });
    if (out.length >= MAX_ASSIGNEES) break;
  }
  return out;
}

export interface ProjectTags {
  dateOn?: boolean;
  start?: string; // YYYY-MM-DD
  end?: string;   // YYYY-MM-DD
  /**
   * 시간까지 쓴다 (2026-11-26 사용자 요청). 날짜 칸은 그대로 YYYY-MM-DD — 간트·Redmine·예전 문서가
   * 날짜만 보므로 시간은 따로 둔다. 시간은 그 날짜가 있을 때만 뜻이 있다.
   */
  timeOn?: boolean;
  startTime?: string; // HH:mm (24시간)
  endTime?: string;   // HH:mm
  assigneeOn?: boolean;
  /** 첫 담당자 — 예전 문서·Redmine(담당자 1명) 호환을 위해 늘 목록의 첫 사람과 같다 */
  assignee?: ProjectAssignee;
  /** 담당자 목록 (최대 3명, 2026-11-07) — 2명 이상일 때만 둔다. 첫 사람 = assignee */
  assignees?: ProjectAssignee[];
  progressOn?: boolean;
  progress?: number; // 0~100 정수
}

export interface MindNode {
  id: string;
  text: string;

  textAlign?: TextAlign;
  layoutType?: LayoutType;
  // layoutType과 함께 기록되는 연결선 종류 (resolveEdgeType 결과)
  edgeType?: EdgeType;

  colorKey?: NodeColorKey;
  side?: 'left' | 'right' | 'center';

  icon?: string;
  iconSide?: 'left' | 'right';

  tag?: string;
  tags?: string[];
  /** 프로젝트 태그 — 일정·담당자·진척율 (ProjectTags) */
  project?: ProjectTags;

  note?: boolean;
  locked?: boolean;

  /**
   * MD 에서 **리스트 항목**(`- 항목`)으로 읽은 노드 (2026-09-15). 내보낼 때
   * 견출(`###`)이 아니라 다시 `-` 리스트로 쓴다 — 왕복에서 문서의 꼴이
   * 바뀌지 않게. 이 노드의 하위는 표시가 없어도 전부 리스트로 나간다
   * (리스트 항목 아래에 견출을 둘 수 없다). 없으면 견출.
   */
  mdForm?: 'list';

  // Editor-core node metadata
  collapsed?: boolean;
  /** 그림만 담은 노드(사진·Mermaid·HTML)의 내용을 접어 둔다 — 종류 이름만 보인다 (2026-10-28) */
  contentFolded?: boolean;
  style?: NodeStyle;
  links?: NodeLink[];
  notes?: NoteBlock[];
  attachments?: NodeAttachment[];
  // 노드 안에 표시되는 붙여넣은 사진 (텍스트 아래)
  image?: NodeImage;
  // 노드 텍스트 중간에 원문 위치대로 끼워 넣은 사진들 (기사 붙여넣기)
  images?: NodeInlineImage[];
  // 노드 우하단 핸들로 수동 조절한 박스 크기 (없으면 자동 크기)
  sizeW?: number;
  sizeH?: number;

  // Layout-internal: original child count, kept on the pruned node so the
  // canvas can show a collapse/expand toggle even when children are hidden.
  _childCount?: number;

  /**
   * **연결 맵** (2026-10-14) — 이 노드가 가리키는 다른 단독맵의 id. 저장된 문서에서
   * 연결 노드는 이름만 가지고 하위가 없다. 앱이 열 때 그 맵의 내용(중심주제 =
   * 이 노드의 내용, 가지 = 이 노드의 하위)을 붙여 보이고, 저장할 때 다시 떼어
   * 그 맵에 저장한다. md 에는 담지 않는다 — 내보내기는 붙인 내용을 그대로 쓴다.
   */
  linkMapId?: string;

  /** 노드를 누르면 바로 연다 (2027-01-02) — 없으면 지금처럼 선택. 표식(Site/Login)은 저장하지 않고 이 두 칸으로 그린다 */
  clickAction?: 'open';
  /** 로그인 보관함 사이트의 연결 번호(UUID). 저장본에만 두고 밖으로 내보내지 않는다 — login-link.ts */
  loginSiteId?: string;

  children?: MindNode[];
}

export interface SampleLeaf extends MindNode {}

export interface SampleBranch extends MindNode {
  colorKey: NodeColorKey;
  side: 'left' | 'right';
  icon?: string;
  children?: MindNode[];
}

export interface SampleRoot {
  /**
   * 첫 중심주제는 언제나 `'root'` 다. **두 번째 이후의 중심주제**
   * (`SampleMap.centers`)는 다른 노드처럼 고유 id 를 가진다 — 한 맵 안에서
   * 노드 id 는 중심을 가리지 않고 유일하다 (2026-09-15).
   */
  id: string;
  text: string;
  colorKey: 'root';
  side?: 'center';

  textAlign?: TextAlign;
  layoutType?: LayoutType;

  /** Freeform centers may hide their branches. Ordinary-map centers ignore it.
   * Stored as the same optional view-state flag used by other nodes. */
  collapsed?: boolean;

  // Root may carry the same content metadata as any node (it can't be deleted,
  // but it can have style / tags / notes / links).
  icon?: string;
  iconSide?: 'left' | 'right';
  tag?: string;
  tags?: string[];
  /** 프로젝트 태그 — 일정·담당자·진척율 (ProjectTags) */
  project?: ProjectTags;
  note?: boolean;
  style?: NodeStyle;
  links?: NodeLink[];
  notes?: NoteBlock[];
  attachments?: NodeAttachment[];
  image?: NodeImage;
  images?: NodeInlineImage[];
  sizeW?: number;
  sizeH?: number;
  _childCount?: number;
  /** 연결 맵 — 둘째 이후 중심주제만 (첫 중심은 맵 자신이라 연결이 될 수 없다). MindNode.linkMapId 참조 */
  linkMapId?: string;

  /** 노드를 누르면 바로 연다 (2027-01-02) — 없으면 지금처럼 선택. 표식(Site/Login)은 저장하지 않고 이 두 칸으로 그린다 */
  clickAction?: 'open';
  /** 로그인 보관함 사이트의 연결 번호(UUID). 저장본에만 두고 밖으로 내보내지 않는다 — login-link.ts */
  loginSiteId?: string;
}

// --- 맵 전체 설정 (좌측 상단 '맵 설정' 메뉴) --------------------------------
// 레벨(깊이)별 기본 폰트 — index 0=Root, 1=Level1 … 4=Level4+.
// size를 비우면 기본값(18/14/13…), family를 비우면 시스템 기본 글꼴.
export interface LevelFontSetting {
  size?: number;
  family?: string; // CSS font-family 문자열
  align?: TextAlign; // 레벨 기본 텍스트 맞춤 (노드별 설정이 우선)
}

export interface MapSettings {
  levelFonts?: LevelFontSetting[];
  // 레벨별 레이아웃 — index 1=Level1 … 4=Level4+ (0=Root는 맵 전체
  // 레이아웃이므로 레이아웃 탭에서 관리). 값을 지정하면 해당 레벨의
  // 모든 노드에 서브트리 레이아웃을 일괄 적용하고, null/미지정이면
  // 상위 레이아웃을 따른다.
  levelLayouts?: (LayoutType | null | undefined)[];
  // 레벨별 기본 도형 — index 0=1레벨(중심) … 4=5레벨+ (노드별 설정이 우선)
  levelShapes?: (ShapeType | null | undefined)[];
  // 노트(문단·코드·표·체크) 글꼴·크기 — 노트 뷰어 팝업·노트 편집창에
  // 적용 (기본 크기 13pt)
  noteFont?: { size?: number; family?: string };
  /** 맵 변수 — 노드 글자의 [&이름] 이 쓰는 값 (2026-10-29, 왼쪽 레일 '변수') */
  variables?: MapVariable[];
  /**
   * 맵 바탕 (2026-12-13, 노드를 고르지 않은 상태의 스타일 패널) — 바탕색과 무늬.
   * 비우면 테마 기본(밝은 테마 흰색 · 점 무늬). color 는 #RRGGBB.
   */
  canvas?: CanvasStyle;
}

/** 맵 바탕 — 색 + 무늬(없음 · 격자 · 점) */
export interface CanvasStyle {
  color?: string;
  pattern?: 'none' | 'grid' | 'dots';
}

/** 변수 타입 — 숫자·통화·날짜·시간·백분율·텍스트·전화번호·숫자한글·이메일·수식 */
export type VariableType =
  | 'number' | 'currency' | 'date' | 'time' | 'percent'
  | 'text' | 'phone' | 'koreanNumber' | 'email' | 'formula'
  /** 서버에만 보관한 소스 설정에서 DB 값을 가져오는 타입. 설정은 문서에 넣지 않는다. */
  | 'api' | 'sql'
  /** 노드 참조 (2026-11-04) — value = 노드 id, format = 'first'(첫 줄, 기본) | 'all'(전체) */
  | 'node'
  /**
   * 노드 수 (2026-11-11) — 앱이 세는 값. value = '대상|조건|조건값'
   *   대상: '' = 맵 전체, 노드 id = 그 노드의 하위(그 노드는 빼고)
   *   조건: '' = 모든 노드, 'shape' = 도형이 조건값인 노드, 'fill' = 배경색이 조건값인 노드
   * format = 숫자 서식(기본 #,##0)
   */
  | 'count';

/** 맵 변수 하나 — value 는 넣은 글자 그대로(수식은 수식), format 은 엑셀 셀 서식 */
export interface MapVariable {
  name: string;
  type: VariableType;
  format?: string;
  value?: string;
}

/**
 * **중심주제 하나** — 표준 트리의 뿌리(이름도 글자도 없는 보이지 않는
 * 노드, emm-spec §3.1 L-4)의 **자식 하나**와 그 아래 가지들 (2026-09-15,
 * mmd 표준 세션 결정 "여러 중심주제").
 *
 * 문서에 `# 제목` 이 둘이면 뿌리 아래 형제가 둘인 트리다. 뿌리는 그리지
 * 않고 뿌리의 자식을 **각각 중심주제**로 그린다 — 화면은 ThinkWise 의
 * 플로팅 노드처럼 중심이 여럿인 한 장의 맵이다.
 *
 * `SampleMap.root`/`branches` 가 **첫 번째** 중심이고 (예전 데이터와
 * 그대로 호환), 두 번째 이후가 `SampleMap.centers` 에 온다.
 */
export interface SampleCenter {
  root: SampleRoot;
  branches: SampleBranch[];
  /**
   * 레이아웃의 고정 기준점(CX, CY)에서 잰 **상대 위치** (px). 첫 중심을
   * 움직여도 다른 중심의 좌표 원점은 바뀌지 않는다. 앱이 사용자가 끌어
   * 옮긴 자리를 저장한다 — md 에는 좌표가 없으므로(순서만 있다) 이 값은
   * 앱 저장본·HTML 내보내기에만 남는다. 없으면 자동 배치(앞 중심의 오른쪽).
   */
  pos?: { dx: number; dy: number };
}

// --- 연결선 (2026-09-22) — 트리 밖에서 노드와 노드를 잇는 선 ------------------
// 부모·자식 연결선(엣지)과 다르다. 아무 두 노드나 잇고, 모양·굵기·색·점선·
// 화살표를 따로 가지며, 선 가운데에 글(도형 있음/없음)이나 곁가지 상자를 단다.
export type ConnectorShape = 'elbow' | 'rounded'; // 각진 선 · 모서리 둥근 선
export type ConnectorDash = 'solid' | 'dashed' | 'dotted';
export type ConnectorArrows = 'none' | 'end' | 'start' | 'both';
/** 라벨 자리 — 선 가운데 / 선 위 / 선 아래 / 곁가지(짧은 줄기로 매단 상자) */
export type ConnectorLabelPlace = 'center' | 'above' | 'below' | 'branch';
export type ConnectorLabelShape = 'none' | 'rounded' | 'rectangle' | 'pill' | 'ellipse';
/** 선이 노드에 닿는 면 (2026-09-23) — auto 는 상대 노드 쪽을 보고 고른다 */
export type ConnectorSide = 'auto' | 'top' | 'bottom' | 'left' | 'right';

export interface ConnectorLabel {
  text: string;
  place?: ConnectorLabelPlace; // 기본 center
  shape?: ConnectorLabelShape; // 기본 rounded
}

export interface Connector {
  id: string;
  from: string; // 노드 id
  to: string; // 노드 id
  /**
   * `from` 노드로 **들어오는 트리 가지** 위의 시작점 — 호 길이 비율 0..1 (0 = 부모 쪽, 1 = 노드 쪽).
   * 없으면 예전처럼 노드(또는 연결선) 자체에서 나간다. 부모 없는 루트에는 쓸 수 없다.
   */
  fromBranch?: number;
  /** `to` 노드로 들어오는 트리 가지 위의 끝점 — 뜻은 `fromBranch` 와 같다. */
  toBranch?: number;
  shape?: ConnectorShape; // 기본 rounded
  width?: number; // 기본 1.6
  color?: string; // 기본 = 테마 강조색
  dash?: ConnectorDash; // 기본 solid
  arrows?: ConnectorArrows; // 기본 end
  fromSide?: ConnectorSide; // 시작 노드의 어느 면에서 나가나 (기본 auto)
  toSide?: ConnectorSide; // 끝 노드의 어느 면에 닿나 (기본 auto)
  /** 가운데 줄기를 옆으로 민 거리(px, 2026-09-29) — 세로 줄기면 x, 가로 줄기면 y. 트리 연결선과 겹칠 때 끌어서 옮긴다 */
  offset?: number;
  label?: ConnectorLabel;
}

export interface SampleMap {
  canvasMode?: 'mindmap' | 'freeform';
  /** First center position relative to the stable canvas origin. */
  rootPos?: { dx: number; dy: number };
  title: string;
  root: SampleRoot;
  branches: SampleBranch[];
  settings?: MapSettings;
  /** 노드와 노드를 잇는 연결선들 (2026-09-22). 없으면 없다. */
  connectors?: Connector[];
  /**
   * **두 번째 이후의 중심주제** (없거나 빈 배열이면 예전과 같은 중심 하나).
   * 순서는 문서의 `#` 순서다 — 화면에서 옮겨도 이 순서는 바뀌지 않는다
   * (표준은 형제 순서를 지키라 한다). 전체 순회는 `mapCenters()` 로.
   */
  centers?: SampleCenter[];
}

/** 첫 중심(root/branches)을 포함한 **모든 중심주제**를 문서 순서대로. */
export function mapCenters(map: SampleMap): SampleCenter[] {
  return [
    { root: map.root, branches: map.branches, pos: map.rootPos },
    ...(map.centers ?? []),
  ];
}

// --- EMM 별칭 (패키지 공개 API 이름) ---------------------------------------
export type EmmMap = SampleMap;
export type EmmNode = MindNode;

// 에디터 간격 배율 (메타데이터의 editor.spacing — 앱의 LayoutSpacing과
// 구조 동일)
export interface EditorSpacing {
  x: number; // 가로 간격 배율 (1 = 기본)
  y: number; // 세로 간격 배율
}

/** 문서 변수는 공개 필드만 보관한다. 연결 설정은 서버 전용이며 확장 필드를 왕복시키지 않는다. */
export function publicMapVariables<T extends SampleMap>(map: T): T {
  const defs = map.settings?.variables;
  if (!Array.isArray(defs)) return map;
  const variables = defs.map((v) => ({
    name: v.name, type: v.type,
    ...(typeof v.format === 'string' ? { format: v.format } : {}),
    ...(typeof v.value === 'string' ? { value: v.value } : {}),
  }));
  return { ...map, settings: { ...map.settings, variables } };
}
