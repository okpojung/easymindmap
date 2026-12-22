// emmDeclaration — 문서의 `emm` 코드블록 선언을 맵 설정으로 옮긴다.
//
// 파서(`readDeclaration`)는 값을 **해석하지 않는다** — 문자열로 넘길 뿐이다.
// 뜻을 아는 것은 이쪽이므로, 알려진 이름인지 판정하고 맵 설정으로 옮기는
// 일이 여기 있다. 그래서 나중에 속성을 하나 더해도 파서는 건드리지 않는다.
//
// 선언은 양방향이다 (2026-09-15). 불러올 때는 `resolveDeclaration` 이 맵
// 설정으로 옮기고, 내보낼 때는 `declareFromMap` 이 맵 설정을 선언으로 되돌려
// 제목 아래 ```emm 블록으로 쓴다. MD 가 맵에 대해 말하는 것은 **이 블록이
// 전부**다 — 파일 끝 메타데이터 주석은 폐기했다. 노드별 스타일·아이콘 같은
// 충실도는 HTML 내보내기와 서버가 맡는다 (emm-spec.md §2.1).

import type { Connector } from '@/editor/__samples__/types';
import type { EmmConnectorSpec } from '@emm/declaration';
import { findNodeIdByPath, nodePathOf } from '@/utils/nodePath';
import type { LayoutType, MapSettings, SampleMap, ShapeType } from '@/editor/__samples__/types';
import { expandTemplateId, type EmmDeclaration } from '@emm/declaration';
import { SUBTREE_SUPPORTED } from '@/layout/strategies/SubtreeStrategy';
import { normalizeLayoutType } from '@/layout/normalizeLayoutType';
import { tr } from '@/i18n';

const isRatio = (v: number | undefined): v is number => v !== undefined && Number.isFinite(v) && v >= 0 && v <= 1;

// ── 알려진 값 ────────────────────────────────────────────────────────
//
// 런타임에 타입을 검사할 수 없으므로 model.ts 의 유니온을 여기 옮겨 적는다.
// 모르는 값은 **조용히 무시한다** — 선언 하나가 틀렸다고 불러오기 전체가
// 실패하면 안 된다 (emm-spec.md §2.4 관용적 파싱).

const LAYOUTS = new Set<string>([
  'tree', 'radial', 'both-radial', 'hierarchy', 'progress-tree', 'free',
  'radial-bidirectional', 'radial-right', 'radial-left',
  'tree-up', 'tree-down', 'tree-right', 'tree-left',
  'hierarchy-right', 'hierarchy-left',
  'process-tree-right', 'process-tree-left',
  'process-tree-right-a', 'process-tree-right-b',
  'freeform', 'kanban', 'timeline', 'timeline-center', 'table',
]);

const SHAPES = new Set<string>([
  'none', 'rounded', 'rectangle', 'pill', 'ellipse', 'diamond', 'hexagon',
  'parallelogram', 'arrow-left', 'arrow-right', 'cylinder', 'star',
  'offpage', 'document', 'pentagon', 'stored-data', 'tape', 'drum', 'house', 'card',
]);

/**
 * 레벨별 패턴을 가진 템플릿.
 *
 * 나머지 라이브러리 템플릿은 불러오기에서 **레이아웃 하나를 지정하는 것과
 * 같다** — 골격은 이미 문서가 있으므로 쓰이지 않기 때문이다. 그래서 별칭을
 * 만들지 않고 레이아웃 이름을 그대로 쓰게 했다(`radial-bidirectional`,
 * `hierarchy-right`, `kanban`, `timeline`, `radial-right`). 새로 만든 어휘는
 * 아래 둘뿐이며, 어느 레이아웃 이름과도 겹치지 않는다.
 *
 * 짧은 ID(`TP`·`PT`·`TR`…)는 파서의 `declaration.ts` TEMPLATE_IDS 가 긴 이름으로
 * 펼친다(2026-09-06) — 표는 그쪽 한 곳에만 있다(API 도 같은 복사본을 쓴다).
 */
const LEVEL_PATTERNS: Record<string, LayoutType[]> = {
  // 1레벨 트리 → 2레벨 진행트리 → 3레벨 트리 → 4레벨+ 진행트리 (기본 템플릿)
  'tree-progtree': ['tree-right', 'process-tree-right', 'tree-right', 'process-tree-right'],
  // 1레벨 진행트리 → 2레벨+ 트리
  'progtree-tree': ['process-tree-right', 'tree-right'],
};

export interface ResolvedDeclaration {
  /** 맵 전체 레이아웃 — 1레벨(중심) 몫 */
  editor?: { layoutType: LayoutType };
  /** 레벨별 정책 */
  settings?: MapSettings;
  /**
   * 알아는 들었지만 **쓸 수 없어 건너뛴 것**. 불러오기 안내에 그대로 붙는다.
   *
   * 모르는 이름을 조용히 버리는 것(§2.4 관용적 파싱)과는 다르다 — 이쪽은
   * **아는 값인데 그 자리에서만 못 쓰는** 경우라, 아무 말도 안 하면 문서를
   * 쓴 사람이 왜 안 되는지 알 길이 없다. 실제로 `levels: 2: {layout: kanban}`
   * 이 그렇게 조용히 사라졌다 (2026-09-03).
   */
  skipped?: string[];
  /** 연결선 선언 (2026-09-22) — 노드 경로 그대로. 불러오기가 id 로 푼다 (`applyDeclaredConnectors`) */
  connectors?: EmmConnectorSpec[];
}

/**
 * 2레벨 이상에 걸 수 있는 레이아웃인가.
 *
 * 1레벨은 맵 전체 레이아웃이라 무엇이든 된다(칸반·프리폼 포함). 2레벨부터는
 * **노드 오버라이드**로 들어가므로 엔진이 서브트리로 그릴 줄 아는 것만
 * 된다 — 판정은 엔진의 집합을 그대로 쓴다. 정규화 뒤에 본다(`tree` 처럼
 * 정식 이름으로 적어도 통과해야 한다).
 */
function usableAtLevel(layout: string): boolean {
  return SUBTREE_SUPPORTED.has(normalizeLayoutType(layout as LayoutType));
}

/** 배열의 마지막 칸이 "그 레벨 이상"을 뜻한다 — 맵 설정이 쓰는 규칙. */
const CAP = 4;

function put<T>(arr: (T | null | undefined)[], index: number, value: T): void {
  const i = Math.min(index, CAP);
  while (arr.length <= i) arr.push(null);
  arr[i] = value;
}

/**
 * 선언하지 않은 더 깊은 레벨은 **가장 깊게 선언된 레벨을 상속**한다.
 * 배열의 마지막 칸까지 그 값으로 채워 두면 맵 설정이 알아서 그렇게 읽는다.
 *
 * **이미 값이 있는 칸은 건드리지 않는다.** `template` 이 정해 둔 더 깊은
 * 레벨을, 얕은 레벨 하나를 덮어썼다는 이유로 함께 바꿔서는 안 되기
 * 때문이다 — "progtree-tree 를 쓰되 2레벨만 kanban" 이라고 쓴 사람은
 * 3레벨 이하까지 kanban 이 되기를 바라지 않았다.
 */
function cascade<T>(arr: (T | null | undefined)[], from: number, value: T): void {
  for (let i = Math.min(from, CAP); i <= CAP; i++) {
    while (arr.length <= i) arr.push(null);
    if (arr[i] == null) arr[i] = value;
  }
}

/**
 * front matter 의 EMM 선언을 맵 설정으로 옮긴다.
 *
 * **`template` 과 `levels` 는 둘 중 하나다.** 템플릿 하나로 간단히 말하거나,
 * 레벨별로 상세히 말하거나. 섞지 않는다.
 *
 * 둘 다 적혀 있으면 `levels` 만 읽고 `template` 은 **무시한다** — 오류로
 * 만들지는 않는다(§2.4 관용적 파싱). 더 상세한 쪽이 글쓴이의 뜻일 가능성이
 * 높고, 무엇보다 **어느 쪽이 이기는지가 한 줄로 정해져 있어야** 한다.
 *
 * 섞을 수 있게 두었을 때의 대가를 실제로 치른 적이 있다. 템플릿이 채워 둔
 * 깊은 레벨을 얕은 레벨 선언 하나가 함께 덮어써서, "progtree-tree 를 쓰되
 * 2레벨만 kanban" 이 3레벨 이하까지 kanban 으로 만들었다. 규칙이 하나면
 * 그런 상호작용이 생길 자리가 없다.
 */
export function resolveDeclaration(emm: EmmDeclaration): ResolvedDeclaration {
  const out: ResolvedDeclaration = {};
  const skipped: string[] = [];
  if (emm.connectors?.length) out.connectors = emm.connectors;

  // ── template — levels 가 없을 때만 ────────────────────────────────
  // 짧은 ID(TP·PT·TR…)는 긴 이름으로 펼친 뒤 본다 (declaration.ts TEMPLATE_IDS)
  const tpl = emm.levels ? undefined : expandTemplateId(emm.template?.trim());
  if (tpl) {
    const pattern = LEVEL_PATTERNS[tpl];
    if (pattern) {
      // 1레벨은 맵 전체 레이아웃이 맡고, 2레벨부터 levelLayouts 가 맡는다.
      // 색인은 **branches 기준 depth** 라 레벨 번호에서 1을 뺀다
      // (`utils/levelLayouts` 의 표 참조 — levelLayouts[1] 이 "2레벨"이다).
      out.editor = { layoutType: pattern[0] };
      const levelLayouts: (LayoutType | null | undefined)[] = [];
      // 2레벨 이상은 서브트리로 그릴 수 있는 것만 (지금 패턴은 전부 그렇다 —
      // 나중에 패턴을 더할 때 조용히 새는 것을 막는 자리다)
      let deepest = 0;
      for (let lv = 2; lv <= pattern.length; lv++) {
        if (!usableAtLevel(pattern[lv - 1])) {
          skipped.push(tr('editor.decl.skippedLevel', { lv, name: String(pattern[lv - 1]) }));
          continue;
        }
        put(levelLayouts, lv - 1, pattern[lv - 1]);
        deepest = lv;
      }
      if (deepest) cascade(levelLayouts, deepest - 1, pattern[deepest - 1]);
      if (levelLayouts.length) out.settings = { levelLayouts };
    } else if (LAYOUTS.has(tpl)) {
      // 레이아웃 이름 그대로 — 맵 전체에 그 레이아웃 하나
      out.editor = { layoutType: tpl as LayoutType };
    }
    // 알려지지 않은 이름은 무시한다
  }

  // ── levels — 있으면 이쪽만 읽는다 ─────────────────────────────────
  if (emm.levels) {
    const declared = Object.keys(emm.levels)
      .map(Number)
      .filter((n) => Number.isInteger(n))
      .sort((a, b) => a - b);
    if (declared.length) {
      const s: MapSettings = { ...(out.settings ?? {}) };
      const layouts = [...(s.levelLayouts ?? [])];
      const shapes = [...(s.levelShapes ?? [])];
      const fonts = [...(s.levelFonts ?? [])];

      // 상속은 **속성마다 따로** 흐른다. 2레벨에서 도형을 정하고 3레벨에서
      // 레이아웃만 정했다면, 3레벨의 도형은 2레벨 것을 물려받아야 한다 —
      // "가장 깊게 선언된 레벨"이 아니라 "그 속성을 가장 깊게 선언한 레벨"이
      // 기준이다. 한 기준으로 묶으면 3레벨만 도형이 비고 4레벨부터 다시
      // 채워지는, 설명할 수 없는 결과가 나온다.
      let lastLayout: { at: number; value: LayoutType } | undefined;
      let lastShape: { at: number; value: ShapeType } | undefined;
      let lastFont: { at: number; value: number } | undefined;

      for (const lv of declared) {
        const spec = emm.levels[lv];

        const layout = expandTemplateId(spec.layout);
        if (layout && LAYOUTS.has(layout)) {
          // 1레벨 레이아웃은 맵 전체 몫이다 (levelLayouts[0] 은 쓰이지 않는다).
          // 1레벨은 맵 전체라 무엇이든 되지만, 2레벨부터는 노드 오버라이드라
          // 엔진이 서브트리로 그릴 줄 아는 것만 된다.
          if (lv === 1) {
            out.editor = { layoutType: layout as LayoutType };
            // 상속은 **더 깊은 레벨로 흐르는 것**이라, 1레벨 값이라도 서브트리로
            // 못 그리면 물려주지 않는다. `levels: 1: {layout: kanban}` 이 그렇다 —
            // 맵 전체는 칸반으로 잘 그려지지만, 그 값을 2레벨 이하 노드에까지
            // 박아 두면 엔진이 무시하는 쓰레기 값만 남는다.
            if (usableAtLevel(layout)) lastLayout = { at: lv, value: layout as LayoutType };
          } else if (usableAtLevel(layout)) {
            put(layouts, lv - 1, layout as LayoutType);
            lastLayout = { at: lv, value: layout as LayoutType };
          } else {
            // **상속도 시키지 않는다** — 못 쓰는 값을 더 깊은 레벨로 퍼뜨리면
            // 건너뛴 이유가 여러 줄로 불어난다
            skipped.push(tr('editor.decl.skippedLevel', { lv, name: String(layout) }));
          }
        }

        const shape = spec.shape;
        if (shape && SHAPES.has(shape)) {
          // levelShapes 는 색인 0 이 1레벨이다 — 여기서 흡수한다
          put(shapes, lv - 1, shape as ShapeType);
          lastShape = { at: lv, value: shape as ShapeType };
        }

        const size = Number(spec.font);
        if (Number.isFinite(size) && size > 0) {
          // levelFonts 는 색인 0 이 루트, 1 이 1레벨이다
          while (fonts.length <= Math.min(lv, CAP)) fonts.push({});
          fonts[Math.min(lv, CAP)] = { ...fonts[Math.min(lv, CAP)], size };
          lastFont = { at: lv, value: size };
        }
      }

      // 색인 기준이 배열마다 다르므로(levelLayouts·levelShapes: lv-1,
      // levelFonts: lv) 시작 칸도 따로 센다. 어느 쪽이든 뜻은 하나다 —
      // **선언한 레벨보다 깊은 레벨을 채운다.** levelLayouts 는 lv-1 색인이라
      // "lv 보다 깊은 레벨"의 첫 칸이 곧 `lastLayout.at` 이다.
      if (lastLayout) cascade(layouts, lastLayout.at, lastLayout.value);
      if (lastShape) cascade(shapes, lastShape.at, lastShape.value);
      if (lastFont) {
        for (let i = Math.min(lastFont.at + 1, CAP); i <= CAP; i++) {
          while (fonts.length <= i) fonts.push({});
          if (fonts[i]?.size == null) fonts[i] = { ...fonts[i], size: lastFont.value };
        }
      }

      if (layouts.length) s.levelLayouts = layouts;
      if (shapes.length) s.levelShapes = shapes;
      if (fonts.length) s.levelFonts = fonts;
      if (Object.keys(s).length) out.settings = s;
    }
  }

  if (skipped.length) out.skipped = skipped;
  return out;
}

/**
 * 맵 설정 → ```emm 선언 (`resolveDeclaration` 의 역).
 *
 * `levels:` 로만 쓴다 — 템플릿 이름은 불러올 때 편의일 뿐이고, 맵이 지금
 * 실제로 갖는 값은 레벨별 레이아웃·도형·글자 크기다. 1레벨 레이아웃은 맵
 * 전체 레이아웃(`layoutType`). 색인 기준이 배열마다 다른 것은 여기서 흡수한다
 * (levelLayouts[lv-1] · levelShapes[lv-1] · levelFonts[lv]).
 * 뒤 레벨이 앞 레벨과 같은 값이면 적지 않는다 — 읽는 쪽이 "가장 깊게 선언된
 * 레벨을 상속"하므로 같은 뜻이고, 블록이 짧아진다.
 */
/**
 * **노드에 적힌 레이아웃에서 레벨별 레이아웃을 읽어 낸다** (2026-09-30 사용자 보고:
 * MD 로 내보냈다 되읽으면 레이아웃이 다르다). `import_github_docs`·서브트리 레이아웃
 * 패널처럼 `settings.levelLayouts` 없이 **노드의 `layoutType`** 만 바꾸는 길이 있어,
 * 설정만 보고 쓰면 선언에 `levels: 1` 뿐이라 되읽은 맵은 전부 맵 레이아웃이 됐다
 * (진행트리 안의 트리 열이 사라짐). 깊이 d 의 **자식 있는 노드**가 전부 같은
 * layoutType 이면 그 깊이의 레이아웃으로 본다(하나라도 다르거나 없으면 말하지
 * 않는다 — 노드마다 다른 것은 `levels:` 로 적을 수 없다). 마지막 칸(CAP)은 그
 * 깊이 이상 전부를 모아 본다. 색인은 `levelLayouts` 와 같다(d = 노드 깊이).
 */
export function deriveLevelLayouts(
  branches: { children?: unknown[]; layoutType?: LayoutType }[] | undefined,
): (LayoutType | undefined)[] {
  const seen: (Set<string> | undefined)[] = [];
  const walk = (list: { children?: unknown[]; layoutType?: LayoutType }[], depth: number) => {
    for (const n of list) {
      const kids = (n.children ?? []) as typeof list;
      if (kids.length) {
        const slot = Math.min(depth, CAP);
        const set = (seen[slot] = seen[slot] ?? new Set<string>());
        set.add(n.layoutType ? String(normalizeLayoutType(n.layoutType)) : '');
      }
      walk(kids, depth + 1);
    }
  };
  walk(branches ?? [], 1);
  const out: (LayoutType | undefined)[] = [];
  for (let d = 1; d <= CAP; d++) {
    const set = seen[d];
    if (!set || set.size !== 1) continue;
    const only = [...set][0];
    if (only) out[d] = only as LayoutType;
  }
  return out;
}

export function declareFromMap(
  map: Pick<SampleMap, 'settings'> & Partial<Pick<SampleMap, 'root' | 'branches' | 'centers' | 'connectors'>>,
  layoutType?: LayoutType,
  mapId?: string | null,
): EmmDeclaration {
  const levels: Record<number, Record<string, string>> = {};
  const set = (lv: number, key: string, value: string | undefined) => {
    if (!value) return;
    levels[lv] = levels[lv] ?? {};
    levels[lv][key] = value;
  };
  if (layoutType) set(1, 'layout', layoutType);
  const s = map.settings ?? {};
  // 설정이 말하지 않는 레벨은 노드에 적힌 것으로 (deriveLevelLayouts)
  const derived = deriveLevelLayouts(map.branches);
  let prevLayout: string | undefined = layoutType;
  let prevShape: string | undefined;
  let prevFont: number | undefined;
  for (let lv = 1; lv <= CAP + 1; lv++) {
    const layout = lv === 1 ? undefined : (s.levelLayouts?.[lv - 1] ?? derived[lv - 1] ?? undefined);
    const shape = s.levelShapes?.[lv - 1] ?? undefined;
    const font = s.levelFonts?.[lv]?.size;
    if (layout && layout !== prevLayout) { set(lv, 'layout', layout); prevLayout = layout; }
    if (shape && shape !== prevShape) { set(lv, 'shape', shape); prevShape = shape; }
    if (font && font !== prevFont) { set(lv, 'font', String(font)); prevFont = font; }
  }
  const out: EmmDeclaration = {};
  if (mapId) out.map = mapId;
  // 우리 내보내기는 노트를 블록(인용문·펜스·표)으로 쓴다 — 되읽을 때 노트로 복원하라는 표시
  out.blocks = 'note';
  if (Object.keys(levels).length) out.levels = levels;
  // 연결선 — 끝 노드를 경로로 적는다. 끝이 다른 연결선(라벨 합류, 2026-10-23)이면
  // `@line:N`(이 목록의 N 번째 선, 1부터)로 적는다. 끝을 못 찾는 것은 뺀다(사슬째).
  if (map.connectors?.length && map.root && map.branches) {
    const full = map as SampleMap;
    const specs: EmmConnectorSpec[] = [];
    const paths = new Map<string, string>();
    for (const c of map.connectors) for (const e of [c.from, c.to]) {
      if (!paths.has(e)) { const p = nodePathOf(full, e); if (p) paths.set(e, p); }
    }
    let keep = map.connectors.filter((c) => c.from !== c.to || c.fromBranch !== c.toBranch);
    for (;;) {
      const ids = new Set(keep.map((c) => c.id));
      const next = keep.filter((c) => (paths.has(c.from) || ids.has(c.from)) && (paths.has(c.to) || ids.has(c.to)));
      if (next.length === keep.length) break;
      keep = next;
    }
    const order = new Map(keep.map((c, i) => [c.id, i + 1] as const));
    const ref = (e: string) => paths.get(e) ?? `@line:${order.get(e)}`;
    for (const c of keep) {
      const from = ref(c.from), to = ref(c.to);
      const spec: EmmConnectorSpec = { from, to };
      // 노드 끝의 가지 값은 지금 가지가 안 보여도(중심 루트로 올라간 노드 등) 그대로 적는다 —
      // 버리면 다시 읽을 때 숨어 있던 가지 연결이 노드 연결로 바뀐다
      if (isRatio(c.fromBranch) && paths.has(c.from)) spec.fromBranch = String(c.fromBranch);
      if (isRatio(c.toBranch) && paths.has(c.to)) spec.toBranch = String(c.toBranch);
      if (c.shape) spec.shape = c.shape;
      if (c.width != null) spec.width = String(c.width);
      if (c.color) spec.color = c.color;
      if (c.dash) spec.dash = c.dash;
      if (c.arrows) spec.arrows = c.arrows;
      if (c.fromSide && c.fromSide !== 'auto') spec.fromSide = c.fromSide;
      if (c.toSide && c.toSide !== 'auto') spec.toSide = c.toSide;
      if (c.offset) spec.offset = String(c.offset);
      if (c.label?.text) {
        spec.label = c.label.text.replace(/\s*\n\s*/g, ' / ');
        if (c.label.place) spec.labelPlace = c.label.place;
        if (c.label.shape) spec.labelShape = c.label.shape;
      }
      specs.push(spec);
    }
    if (specs.length) out.connectors = specs;
  }
  return out;
}

/**
 * 선언의 연결선을 맵에 넣는다 (불러오기, 2026-09-22) — 경로를 id 로 풀고, 못 찾는
 * 것은 조용히 버린다(관용적 파싱). 값이 이상하면 기본값으로 둔다.
 */
export function applyDeclaredConnectors(map: SampleMap, specs: EmmConnectorSpec[] | undefined): SampleMap {
  if (!specs?.length) return map;
  const out: Connector[] = [];
  let seq = 0;
  // `@line:N` = 이 목록 N 번째 선의 라벨에 닿는 끝 (2026-10-23) — 선마다 id 를 먼저 정해 둔다
  const stamp = Date.now();
  const lineIds = specs.map((_, i) => `conn-${stamp}-l${(i + 1).toString(36)}`);
  const endOf = (v: string) => {
    const m = /^@line:(\d+)$/.exec(String(v ?? '').trim());
    if (m) { const k = Number(m[1]) - 1; return k >= 0 && k < lineIds.length ? lineIds[k] : null; }
    return findNodeIdByPath(map, v);
  };
  for (const [i, spec] of specs.entries()) {
    const from = endOf(spec.from), to = endOf(spec.to);
    if (!from || !to) continue;
    // 가지 위의 점 — 값이 이상하거나 연결선 끝이면 버린다. 루트 노드의 올바른 값은 지킨다
    // (만들 때는 addConnector 가 막고, 가지가 없으면 화면이 숨긴다 — 끝점을 몰래 바꾸지 않는다)
    const branchOf = (id: string, v: string | undefined) => {
      const n = v?.trim() ? Number(v) : undefined;
      return isRatio(n) && !lineIds.includes(id) ? n : undefined;
    };
    const fromBranch = branchOf(from, spec.fromBranch), toBranch = branchOf(to, spec.toBranch);
    if (from === to && fromBranch === toBranch) continue;
    const c: Connector = { id: /^@line:/.test(String(spec.from)) || /^@line:/.test(String(spec.to)) || specs.some((o) => /^@line:/.test(String(o.from)) || /^@line:/.test(String(o.to))) ? lineIds[i] : `conn-${stamp}-${(++seq).toString(36)}`, from, to };
    if (fromBranch !== undefined) c.fromBranch = fromBranch;
    if (toBranch !== undefined) c.toBranch = toBranch;
    if (spec.shape === 'elbow' || spec.shape === 'rounded') c.shape = spec.shape;
    const w = Number(spec.width);
    if (Number.isFinite(w) && w > 0) c.width = Math.min(8, w);
    if (spec.color && /^#[0-9a-f]{3,8}$/i.test(spec.color)) c.color = spec.color;
    if (spec.dash === 'solid' || spec.dash === 'dashed' || spec.dash === 'dotted') c.dash = spec.dash;
    if (spec.arrows === 'none' || spec.arrows === 'end' || spec.arrows === 'start' || spec.arrows === 'both') c.arrows = spec.arrows;
    const side = (v: string | undefined) => (v === 'top' || v === 'bottom' || v === 'left' || v === 'right' ? v : undefined);
    if (side(spec.fromSide)) c.fromSide = side(spec.fromSide);
    if (side(spec.toSide)) c.toSide = side(spec.toSide);
    const off = Number(spec.offset);
    if (Number.isFinite(off) && off !== 0) c.offset = Math.max(-2000, Math.min(2000, Math.round(off)));
    if (spec.label) {
      c.label = { text: spec.label.replace(/ \/ /g, '\n') };
      if (spec.labelPlace === 'center' || spec.labelPlace === 'above' || spec.labelPlace === 'below' || spec.labelPlace === 'branch') c.label.place = spec.labelPlace;
      if (spec.labelShape === 'none' || spec.labelShape === 'rounded' || spec.labelShape === 'rectangle' || spec.labelShape === 'pill' || spec.labelShape === 'ellipse') c.label.shape = spec.labelShape;
    }
    out.push(c);
  }
  // 가리킨 선이 버려졌으면 그 선에 닿은 선도 버린다 (사슬째)
  let kept = out;
  for (;;) {
    const ids = new Set(kept.map((c) => c.id));
    const next = kept.filter((c) => (!c.from.startsWith(`conn-${stamp}-l`) || ids.has(c.from)) && (!c.to.startsWith(`conn-${stamp}-l`) || ids.has(c.to)));
    if (next.length === kept.length) break;
    kept = next;
  }
  return kept.length ? { ...map, connectors: kept } : map;
}
