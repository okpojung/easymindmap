# 10. Canvas
## CANVAS

* 문서 버전: v1.1
* 작성일: 2026-04-14
* 최종 갱신: 2026-05-28 (§ 21~27 추가 — UI 디자인 시안 v1.1 반영)

> **최종 업데이트:** 2026-08-04 — 코드 대조 감사 반영: 실제 단축키(`+`/`-`/`0`, 휠 줌 Ctrl 불필요), 팬 방식(H 모드/휠클릭/우클릭), Minimap·줌 스냅·Breadcrumb 등 미구현 배지, §27 엣지 경로를 실구현(EdgeRenderer) 기준으로 교정
* 참조: `docs/01-product/functional-spec.md § 5. CANVAS`, `docs/03-editor-core/state-architecture.md § 5.3`

---

### 1. 기능 목적

* 마인드맵 노드가 배치되는 **무한 캔버스(Infinite Canvas)** 를 제공하는 핵심 기능
* Pan / Zoom / Fit / Focus 등 캔버스 뷰포트(Viewport) 조작 기능 일체를 담당
* World 좌표계 ↔ Screen 좌표계 변환을 통해 줌/팬 상태를 일관되게 관리
* Viewport Store를 별도 분리하여 줌/팬 변경 시 Document 전체 재렌더링 방지

---

### 2. 기능 범위

* 포함:

  * 무한 캔버스 (SVG 기반 렌더링)
  * Zoom In / Zoom Out / 100% View
  * Fit Screen (전체 맵을 화면에 맞춤)
  * Pan Canvas (캔버스 이동)
  * Center Node (선택 노드를 화면 중앙으로)
  * Focus Node View (선택 노드+하위만 표시)
  * Fullscreen Mode
  * Minimap (탐색 보조) — 2026-09-21 구현, §6.8
  * World ↔ Screen 좌표 변환
  * Bottom Status Bar (zoom % / autosave 상태 / layout type 표시)

* 제외:

  * 노드 렌더링 (→ NODE_RENDERING)
  * 노드 선택 (→ SELECTION, `11-selection.md`)
  * 레이아웃 계산 (→ LAYOUT, `08-layout.md`)
  * 히스토리/Undo (→ HISTORY)
  * 저장 (→ SAVE)

---

### 3. 세부 기능 목록

| 기능ID     | 기능명           | 설명                        | 키보드 단축키                    | 마우스/터치               |
| --------- | -------------- | ------------------------- | -------------------------- | --------------------- |
| CANVAS-01 | Zoom In        | 캔버스 확대                   | `+` 키 (수정자 없음)             | 휠 위 (Ctrl 불필요 — Ctrl은 가속)          |
| CANVAS-02 | Zoom Out       | 캔버스 축소                   | `-` 키 (수정자 없음)             | 휠 아래 (Ctrl 불필요 — Ctrl은 가속)         |
| CANVAS-03 | Fit Screen     | 전체 맵을 화면에 맞춤             | — (툴바 ⊙ 버튼)         | —                     |
| CANVAS-04 | Pan Canvas     | 캔버스 이동           | `H` (Pan 모드 토글 — Space는 자식 추가)       | `우클릭+드래그` / `휠클릭(미들버튼)+드래그` |
| CANVAS-05 | Center Node    | 선택 노드를 화면 중앙으로 이동 (줌 유지) | 검색/아웃라인 클릭 시 자동 — 전용 단축키·메뉴 없음 | —     |
| CANVAS-06 | 100% View      | 100% + 화면 원위치 (resetView)          | `0` 키                 | —                     |
| CANVAS-07 | Fullscreen Mode | 브라우저 전체화면 전환             | `F11` / `ESC`로 종료          | —                     |
| CANVAS-08 | Focus Node View | 선택 노드+하위만 표시, 상위 숨김      | `Alt + F`                  | 툴바 🎯 버튼     |
| CANVAS-09 | Minimap (2026-09-21 구현) | 전체 맵 축소 탐색 뷰 — 상태바 버튼 · `Alt+M` / `Alt+H` | `Alt+M` · `Alt+H` | minimap 클릭/drag       |
| CANVAS-10 | Status Bar     | zoom % / autosave / layout type 표시 | —                | —                     |

---

### 4. 기능 정의 (What)

#### 4.1 좌표계 정의

캔버스는 두 가지 좌표계를 사용한다:

| 좌표계            | 설명                           | 저장 여부     |
| -------------- | ---------------------------- | --------- |
| World 좌표 (worldX/Y) | 레이아웃 엔진 기준 좌표. 루트 노드 중심이 (0,0) | Layout Engine 저장 |
| Screen 좌표 (screenX/Y) | 브라우저 뷰포트 기준 픽셀 좌표 (렌더링용) | ❌ 매 프레임 계산 |

```text
World 원점 (0, 0):
  - 루트 노드의 중심
  - Y축: 아래 방향이 양수 (+Y)

Screen 원점 (0, 0):
  - 브라우저 뷰포트 좌상단
  - Y축: 아래 방향이 양수 (+Y)
```

#### 4.2 좌표 변환 공식

```text
World → Screen (렌더링):
  screenX = worldX × zoom + panX
  screenY = worldY × zoom + panY

Screen → World (마우스 클릭 위치 변환):
  worldX = (screenX - panX) / zoom
  worldY = (screenY - panY) / zoom
```

```typescript
interface ViewportState {
  zoom: number;   // 기본값: 1.0, 범위: 0.02 ~ 4.0
  panX: number;   // 뷰포트 X 이동량 (픽셀)
  panY: number;   // 뷰포트 Y 이동량 (픽셀)
  width: number;  // 캔버스 요소의 실제 픽셀 너비
  height: number; // 캔버스 요소의 실제 픽셀 높이
}

function worldToScreen(worldX: number, worldY: number, vp: ViewportState) {
  return { x: worldX * vp.zoom + vp.panX, y: worldY * vp.zoom + vp.panY };
}

function screenToWorld(screenX: number, screenY: number, vp: ViewportState) {
  return { x: (screenX - vp.panX) / vp.zoom, y: (screenY - vp.panY) / vp.zoom };
}
```

#### 4.3 ViewportState 구조

```typescript
type ViewportState = {
  zoom: number;                        // 현재 줌 배율 (기본: 1.0)
  pan: { x: number; y: number };       // 현재 팬 오프셋 (픽셀)
  canvasSize: { width: number; height: number }; // 캔버스 DOM 크기
  worldBounds: {
    minX: number; minY: number;
    maxX: number; maxY: number;
  } | null;                            // 전체 노드 영역 (Fit Screen 계산용)
  isPanning: boolean;                  // 팬 중 여부 (cursor 변경용)
  lastCenterNodeId: string | null;     // 마지막 Center Node ID
};
```

#### 4.4 Zoom to Point 알고리즘

휠 줌 시 커서 위치를 기준점으로 유지하는 공식:

```typescript
function zoomToPoint(
  viewport: ViewportState,
  cursorScreenX: number,
  cursorScreenY: number,
  newZoom: number
) {
  const zoomRatio = newZoom / viewport.zoom;
  return {
    zoom: newZoom,
    panX: cursorScreenX - zoomRatio * (cursorScreenX - viewport.pan.x),
    panY: cursorScreenY - zoomRatio * (cursorScreenY - viewport.pan.y),
  };
}
```

---

### 5. 동작 방식 (How)

#### 5.1 사용자 동작

| 동작                  | 입력                                | 결과                    |
| ------------------- | --------------------------------- | --------------------- |
| 확대                  | `+` 키 / 휠 위 (Ctrl 불필요 — Ctrl은 가속)         | zoom 증가               |
| 축소                  | `-` 키 / 휠 아래 (Ctrl 불필요 — Ctrl은 가속)        | zoom 감소               |
| 100% 보기 + 원위치       | `0`                        | zoom = 1.0 + resetView            |
| **문서 교체**(열기·새 맵·불러오기·닫기) | 자동                  | zoom = 1.0 + resetView — 뷰포트는 문서 경계를 넘지 않는다 (2026-09-04, 아래 절) |
| 전체 화면 맞춤            | 툴바 ⊙ 버튼 (전용 단축키 없음)                | 전체 노드 영역에 맞게 zoom/pan |
| 팬 (이동)              | `H` 모드 빈 캔버스 드래그 / 휠클릭 드래그 / 우클릭 드래그 (Space는 자식 추가)      | pan 이동                |
| 선택 노드 중앙 이동         | 검색/아웃라인 행 클릭 시 자동 (전용 단축키·메뉴 없음)                    | 줌 유지, 선택 노드 화면 중앙     |
| 포커스 뷰               | `Alt + F`                         | 선택 노드+하위만 표시          |
| 전체화면                | `F11`                             | 브라우저 전체화면             |
| 전체화면 종료             | `ESC`                             | 일반 화면 복귀              |
| 빈 영역 클릭             | 마우스 클릭                           | 노드 선택 해제              |
| 노드 싱글 클릭            | 마우스 클릭                           | 노드 선택 + 추가 인디케이터 표시   |
| 노드 더블클릭             | 마우스 더블클릭                         | 텍스트 편집 모드 진입          |
| Minimap 클릭/drag (2026-09-21 구현) | minimap 클릭 · 화면 사각형 drag       | 클릭한 자리가 화면 중앙 · drag 는 실시간 pan |
| 터치 핀치               | 2손가락 핀치                           | zoom 변경               |

---

#### 5.2 시스템 처리

* `Viewport Store`가 zoom / pan 상태를 독립 관리
* zoom/pan 변경 → Viewport Store만 업데이트 → Document 재렌더링 없음
* 휠 이벤트 → `zoomToPoint()` 계산 → panX/Y 보정으로 커서 기준 확대
* Fit Screen → `worldBounds` 기준으로 zoom/pan 계산 (노드 영역 + 여백 padding)
* Center Node → 선택 노드의 worldX/Y → screen 중앙 기준 pan 계산 (zoom 불변)
* Focus Node View → 선택 노드 이외 상위 노드를 UI에서 숨김 처리 (DOM visibility)
* Minimap (2026-09-21 구현) → `worldBounds` 기준 축소 뷰, 현재 viewport 영역을 rect로 표시 (`minimapMath.ts`)

---

#### 5.3 표시 방식

* 무한 캔버스: SVG 기반 렌더링
* zoom 범위: 2% ~ 400% (0.02 ~ 4.0)
* 팬 중: 커서 `grab` → `grabbing` 전환
* Minimap (2026-09-21 구현): 우하단 고정 패널, 현재 보이는 영역 표시
* Status Bar (하단): zoom % / autosave 상태 / layout type / 커서 좌표(더미)

---

### 6. 규칙 (Rule)

---

#### 6.1 Zoom 범위 규칙

* 최솟값: `0.02` (2%)
* 최댓값: `4.0` (400%)
* 기본값: `1.0` (100%)
* 범위 초과 시 클램핑(clamping) 처리
* 하한을 2%까지 두는 이유: **맵 전체 맞추기(Fit)** 가 수백 노드짜리 큰
  맵도 전부 화면에 담을 수 있어야 하기 때문 (예전 하한 33%·10%에서는
  큰 맵의 Fit이 하한에 걸려 일부만 보였다). 축소 버튼(`-`)도 같은
  하한(2%)까지 내려간다.

---

#### 6.2 Center Node 규칙

* zoom 배율을 변경하지 않는다
* pan만 수행하여 선택 노드를 화면 중앙으로 이동
* 노드 미선택 상태에서 호출 시 동작 없음

---

#### 6.3 Fit Screen 규칙

* 전체 노드의 worldBounds (minX/Y ~ maxX/Y) 계산
* 캔버스 크기 대비 비율로 zoom 결정
* 여백(padding) 40px 적용
* 노드가 없는 빈 맵: 기본 zoom/pan으로 초기화
* 필요한 zoom이 아무리 작아도 **줌 하한(2%, §6.1)까지 내려가며 맵
  전체를 담는다** — 큰 맵(수백 노드)에서 Fit이 하한에 걸려 일부만
  보이던 문제의 근본 수정 (2026-07: 하한 33% → 10% → 2%)

---

#### 6.4 Focus Node View 규칙

* 선택 노드와 그 하위 Subtree 노드만 표시
* 상위 노드 및 다른 Subtree 노드는 UI에서 숨김
* Focus 해제: `Alt+F` 재입력 또는 Focus 버튼 재클릭 → 전체 노드 복원 (ESC 아님)
* Focus 상태에서도 편집 기능은 정상 동작

---

#### 6.5 Pan 규칙 (MVS 구현 — 2026-07 갱신)

* Pan은 **Pan 모드(H 키/✋ 버튼)의 빈 캔버스 드래그, 미들버튼 드래그,
  또는 마우스 오른쪽 버튼 드래그**에서 동작한다. 일반 모드의 빈 캔버스
  왼쪽 드래그는 **러버밴드 다중 선택**(§6.5.1)이다.
* **오른쪽 버튼 = 임시 Pan** (2026-07 추가): 오른쪽 버튼을 누른 채
  드래그하는 동안만 Pan으로 동작하고, 버튼을 떼면 자동으로 원래 모드로
  돌아온다 — Pan 모드 토글(H)을 켜고 끌 필요가 없다. 캔버스 위에서는
  브라우저 컨텍스트 메뉴를 표시하지 않는다 (`onContextMenu`
  preventDefault). Pan 모드 배지도 표시되지 않는다 (모드 전환이 아님).
* ★ **Pan 모드에서는 노드가 움직이지 않는다** (2026-09-21 사용자 결정:
  *"Pan 모드일 때는 노드 이동이 안 되도록 해줘"*). 노드 위에서 시작한
  드래그도 **화면 이동**이다.

  > **2026-07 에는 반대로 정했었다** — *"Pan 모드가 노드 드래그를 막으면
  > 좌/우 이동 등 노드 조작이 전부 안 되는 것처럼 보인다"*. 그때는 모드에
  > 든 것을 알려 주는 표시가 없어서 **모드를 켠 줄 모르고** 노드를 끌다가
  > 고장난 줄 알았던 것이다. 지금은 상단 배지 · 테두리 하이라이트 ·
  > `grab` 커서가 모드를 분명히 말한다. 그러면 **모드가 한 가지 일만 하는
  > 쪽**이 맞다 — 화면을 옮기려고 켠 모드에서 노드가 딸려 오면 맵이 조용히
  > 망가지고, 되돌리기로만 복구된다. 검증은 e2e288.
* ★ **막는 것은 "끌어 옮기는 것" 하나다 — 고르는 것은 된다**
  (2026-09-21 후속 보고: *"PAN 모드에서 노드 선택이 안 되니까 선택한
  노드만 모두 접기·펼치기가 안 된다 … 노드를 선택하여 이동하여 다른
  노드에 붙여넣기만 막아줘"*).

  > **원인은 포인터 캡처였다.** Pan 모드에서 누르는 즉시
  > `setPointerCapture` 를 걸면, 뒤따르는 `click` 이 눌린 노드가 아니라
  > **캡처한 `<svg>` 로 배달된다.** 그래서 노드의 `onClick`(선택)은 뜨지
  > 않고 `<svg>` 의 `onClick`(빈 곳 = 선택 해제)이 떠서, 노드를 고를 수도
  > 없고 이미 고른 것도 풀렸다. 아웃라인 분할에서 맵→아웃라인 동기화가
  > 끊긴 것도, `＋`/`−` 의 "선택한 노드만" 이 안 먹은 것도 전부 이 하나에서
  > 나왔다(§21.2-A 는 `interactionStore.selectedId` 를 본다).
  >
  > **고침** — 노드 위에서 시작한 Pan 은 **움직이기 시작한 뒤에만** 잡는다
  > (`deferCapture`, 노드 드래그가 쓰던 방법 그대로). 톡 누른 것은 캡처가
  > 없으니 그대로 노드 선택이 되고, 끌면 예전처럼 화면이 따라온다.
  > 빈 캔버스에서 시작한 Pan 은 눌리는 즉시 잡는다(선택될 노드가 없다).
  > 검증은 e2e289 — **되돌려 깨뜨리면** 누른 노드의 선택이 `null` 이 된다.
* Pan 모드 시인성: 상단 중앙 배지(✋ Pan 모드 — 드래그로 화면 이동 ·
  **노드는 고를 수 있고, 옮겨지지 않습니다** · H 키로 해제) + 캔버스 테두리 하이라이트 + 커서 `grab`(드래그 중 `grabbing`).
* Pan 범위 제한 없음 (무한 캔버스)

#### 6.5.1 러버밴드 다중 선택 (MVS 구현 — 2026-07)

* 일반 모드에서 빈 캔버스를 드래그하면 선택 사각형이 그려지고, 사각형에
  걸친 모든 노드가 다중 선택된다 (`interactionStore.multiSelectedIds`).
* 다중 선택 상태에서 스타일 탭(도형·색·테두리·강조·정렬)은 선택 노드
  전체에 **일괄 적용**되며 undo 한 단계로 기록된다
  (`updateNodesStyle` / `updateNodesTextAlign`).
* 사이드바 헤더에 "N개 노드 선택 · 일괄 편집" 표시. 단일 클릭·Esc로 해제.

---

#### 6.6 좌표계 분리 규칙

* World 좌표 ↔ Screen 좌표를 혼용 금지
* 레이아웃 엔진 및 노드 저장은 항상 World 좌표 기준
* 렌더링 및 마우스 이벤트 처리는 Screen 좌표 기준
* `worldToScreen()` / `screenToWorld()` 변환 함수 필수 사용

---

#### 6.7 Viewport Store 분리 규칙

* Viewport Store는 Document Store와 완전히 분리
* zoom/pan 변경은 Viewport Store만 업데이트
* Document 전체 재렌더링 없이 뷰포트 변경 가능
* 이유: zoom 변경 → document rerender → drag 성능 저하 방지

---

#### 6.8 Minimap 규칙 (2026-09-21 구현 — 사용자 요청)

> *"오른쪽 하단에 미니맵. 100% 보기 아이콘 다음에 미니맵 아이콘, 클릭하면
> 열리고, 화면 해상도에 맞춘 보기 창을 드래그해 그 부분을 표시. 창 크기는
> 현재 에디트 화면의 해상도로. 토글 키는 Alt+M 또는 Alt+H."*

구현: `apps/frontend/src/editor/canvas/Minimap.tsx` (그리기·포인터) +
`minimapMath.ts` (순수 계산, 단위 테스트 18항목). 켜고 끄기는
`editorUiStore.minimapOpen` — 하단 상태바 `100%` 아이콘 다음의 미니맵
버튼(`minimap-toggle`) · 패널의 × · `Alt+M` / `Alt+H`(한글 자판 `ㅡ`·`ㅗ` 포함).
`Alt` 없는 `H` 는 예전처럼 Pan 모드.

| 항목 | 규칙 |
|---|---|
| 그리는 것 | 배치된 노드(`visibleNodes` — 포커스 모드면 그 하위만)를 **자리·크기·색**만 작은 사각형으로. 연결선·글자는 없다 (노드가 많아도 가볍게) |
| 패널 크기 | **항상 같은 크기** — 캔버스 창의 24% × 36%, 200~360 × 110~320 px (`minimapPanelSize`). ★ 처음에는 맵 비율을 지켜 줄였는데, 세로로 긴 맵(2,808 노드 진행트리)에서 **폭 30px 띠**가 됐다 (2026-09-21 사용자 보고 "창과 표시창이 너무 작다") |
| 배율 | `max(맵 전체가 들어가는 배율, 표시창이 60×45 px 가 되는 배율)` (`MINIMAP_MIN_VIEW`). 맵이 들어가면(`fits`) 패널 가운데에 맵을 둔다 |
| 창 모드 | 그 배율로 맵이 다 안 들어가면(`fits = false`) 미니맵은 **화면 주변만** 보여 주는 창이 된다. 축마다: 맵이 창에 들어가면 맵 가운데, 아니면 `MinimapOriginMode` 대로 — **auto**(가만히): 표시창이 가장자리(6%) 안에 있는 동안 직전 창 유지, 아니면 표시창 중심으로 · **follow**(끄는 중): 직전 창을 두되 표시창이 밖으로 나간 **만큼만** 따라온다 = 사각형을 가장자리로 미는 동안 맵이 흐른다 (2026-09-21 "끝으로 옮기면 전체 맵이 빨리 안 보인다" 보고 뒤. 처음엔 끄는 동안 고정이었다) · **hold**(휠 뒤): 표시창과 무관하게 그 창 그대로(다음 클릭·끌기까지). 어느 경우든 맵 경계 밖으로는 안 나간다 |
| 휠 | 창 모드에서 미니맵 위 휠 = **창만** 옮긴다(`shiftOrigin`, 화면은 안 움직인다) — 다른 곳을 본 뒤 클릭하면 그리로 간다. 캔버스 휠 줌으로는 안 간다(stopPropagation) |
| 노드 색 | 팔레트의 **진한 테두리색**으로 칠한다(색 계열 없는 하위 노드는 `textSubtle`), 배경은 `surfaceAlt`. 처음엔 채움색을 썼는데 캔버스와 비슷해 구분이 안 됐다(2026-09-21 보고, 다크 테마에서 특히). 창 밖 노드는 그리지 않는다 |
| 화면 사각형 | 지금 보이는 world 영역 = **캔버스 창 px(W×H) ÷ 배율** (`viewportWorldRect`). 창을 키우거나 배율을 바꾸면 그대로 따라 커지고 작아진다 — "현재 에디트 창의 해상도" 가 곧 이 크기다 |
| 열 때 100% | 미니맵을 **여는 순간 배율을 100% 로** (2026-09-21 사용자 요청). 화면 중앙의 world 점(`C − pan/s`)은 그대로 두고 `setZoom(100)` + `setPan(−(w − C))`. 열린 뒤 배율 조정은 자유, 100% 가 아닐 때 다시 열면 또 100% (`Canvas` 의 `minimapWasOpen` 효과) |
| 끌기 | 사각형 안에서 누르면 포인터와 사각형 중심의 간격을 유지하며 **실시간 pan** (`panForCenter`, 포인터 캡처). 빈 곳을 누르면 **그 자리가 화면 중앙**이 되고 이어서 끌 수 있다 |
| 좌표 | world → viewBox: `(w − C)·s + C + pan`. mini = `(w − bounds.x)·scale`. 중심 (wx, wy) 로 가는 pan = `−(w − C)·s` (fitToNodes 와 같은 식) |
| 저장 | 열림 상태는 저장하지 않는다(세션 안에서만). 문서에도 아무것도 쓰지 않는다 |

검증: 단위 `minimapMath.test.ts` 35항목 · 브라우저 e2e291 35항목(900 노드 맵의 창 모드 · 끄는 중 창 따라오기 · 휠 · 대비 · 열 때 100% 포함).

---

### 7. 무한 캔버스 구조

```text
┌─────────────────────────────────────────────────────────────────┐
│ Toolbar / MenuBar                                               │
├────────────┬────────────────────────────────────────┬──────────┤
│            │                                        │          │
│ Left       │      Infinite Canvas (SVG)             │  Right   │
│ Sidebar    │    ┌─────────────────────────┐         │  Panel   │
│            │    │  Node Tree (World)       │         │          │
│            │    │    ○ Root               │         │          │
│            │    │   / \                   │         │          │
│            │    │  ○   ○                  │         │          │
│            │    └─────────────────────────┘         │          │
│            │                          [Minimap]     │          │
├────────────┴────────────────────────────────────────┴──────────┤
│ Status Bar: 75% | Saved | radial-bidirectional | (124, -32)    │
└─────────────────────────────────────────────────────────────────┘
```

> 참고 — UI 디자인 시안 v1.1에서는 좌·우 패널을 **하나의 좌측 통합 사이드바**로 합쳤다. 자세한 내용은 § 21 참조.

---

### 8. Status Bar 표시 항목

| 항목            | 설명                         | 단계     |
| ------------- | -------------------------- | ------ |
| zoom %        | 현재 줌 배율 (예: 75%)           | MVP    |
| autosave 상태   | Saved / Saving... / Error  | MVP    |
| layout type   | 현재 레이아웃 명칭 (예: 방사형-양쪽)     | MVP    |
| 노드 수·커서 좌표    | **더미 표시 (실데이터 연결 예정)**     | MVP    |
| collaborator 수 | 현재 접속 중인 협업자 수             | V1~    |
| 새 메시지 dot     | 미확인 협업 메시지 표시              | V2~    |

---

### 9. 예외 / 경계 (Edge Case)

* **노드 없는 빈 맵**: Fit Screen → 기본 zoom(1.0) + 캔버스 중앙 pan으로 초기화
* **단일 노드 맵**: Fit Screen → 루트 노드 중앙 배치
* **zoom 범위 초과**: 0.02 미만 / 4.0 초과 입력 → 클램핑 처리
* **Focus Node View + 루트 노드 선택**: 전체 맵 표시와 동일
* **pan 무한 이동 후 맵 분실**: `Fit Screen`으로 복구
* **터치 핀치 + 마우스 휠 동시**: 이벤트 우선순위 정책 필요 (터치 우선)
* **Fullscreen + Minimap**: Fullscreen 상태에서도 Minimap 표시 유지
* **매우 큰 맵 (노드 1000+)**: viewport culling으로 화면 밖 노드 렌더링 제외

---

### 10. 권한 규칙

| 역할      | 권한                                  |
| ------- | ----------------------------------- |
| creator | 전체 캔버스 조작 (zoom/pan/fit/focus 등)  |
| editor  | 전체 캔버스 조작 가능                       |
| viewer  | 읽기 전용 (zoom/pan은 가능, 편집 불가)        |

---

### 11. DB 영향

* 캔버스 뷰포트 상태(zoom/pan)는 **DB에 저장하지 않는다**
* 클라이언트 세션 메모리(Viewport Store)에서만 관리
* 맵 재접속 시 초기 뷰포트: Fit Screen 상태로 복원

> 선택적 확장: `maps.last_viewport` JSONB 컬럼에 마지막 뷰포트 저장 (사용자 편의 기능, 후순위)

---

### 12. API 영향

* 캔버스 조작(zoom/pan)은 서버 API 호출 없음 (순수 클라이언트 동작)
* Focus Node View: 로컬 상태 변경만 (API 없음)
* Minimap: 로컬 렌더링 (API 없음)

---

### 13. 연관 기능

* LAYOUT (`08-layout.md` — world 좌표 계산)
* SELECTION (`11-selection.md` — 선택 노드 기반 Center/Focus)
* NODE_RENDERING (노드 SVG 렌더링)
* HISTORY (Undo/Redo — viewport 상태 제외)
* SAVE (`14-save.md` — autosave 상태 표시)
* COLLABORATION (협업자 커서 표시, V2~)

---

### 14. 예시 시나리오

#### 시나리오 1 — Fit Screen으로 전체 맵 복원

1. 사용자: 팬 조작 후 맵 분실
2. 툴바 ⊙ (Fit) 버튼 클릭
3. 시스템: `worldBounds` 계산 → zoom/pan 재설정
4. 전체 노드가 화면에 맞게 표시

#### 시나리오 2 — 휠 줌 (커서 기준)

1. 사용자: 특정 노드 위에서 휠 위 (Ctrl 불필요 — Ctrl은 가속)
2. 시스템: `zoomToPoint()` 계산 → panX/Y 보정
3. 커서 위치의 노드가 제자리에 유지된 채 확대

#### 시나리오 3 — Center Node

1. 사용자: 검색 결과 또는 아웃라인 행 클릭
2. 시스템: 선택 노드의 worldX/Y → screen 중앙 기준 panX/Y 계산 (자동 — 전용 단축키·메뉴 없음)
3. zoom 불변, pan만 조정하여 해당 노드 화면 중앙 배치

#### 시나리오 4 — Focus Node View

1. 사용자: `## 기능 정의` 노드 선택 후 `Alt + F`
2. 시스템: 해당 노드 및 하위 Subtree만 표시, 상위 숨김
3. 집중 편집 모드로 전환
4. `Alt+F` 재입력 또는 버튼 재클릭 → 전체 노드 복원

#### 시나리오 5 — Minimap으로 빠른 탐색 (미구현 — 2단계)

1. 사용자: 대형 맵에서 특정 영역 탐색
2. Minimap의 원하는 위치 클릭
3. 시스템: 클릭 위치의 world 좌표로 pan 이동

---

### 15. 구현 우선순위

#### MVP

* Zoom In / Out (`+`/`-`, 휠) / 100% View (`0`)
* Fit Screen (툴바 ⊙ 버튼)
* Pan Canvas (H 모드 / 휠클릭 / 우클릭 드래그)
* Center Node (검색/아웃라인 클릭 시 자동)
* World ↔ Screen 좌표 변환
* Viewport Store 분리 구현
* Status Bar (zoom % / autosave / layout type)

#### 2단계

* Focus Node View (Alt + F)
* Fullscreen Mode (F11)
* Minimap
* 터치 핀치 줌 지원
* 커서 좌표 Status Bar 표시

#### 3단계

* 협업자 커서 위치 Canvas 표시 (V2~)
* 마지막 뷰포트 서버 저장 (`maps.last_viewport`)
* 대형 맵 viewport culling 성능 최적화

---

### 16. Zoom 스냅 포인트 정책 (미구현 — 백로그)

휠로 줌을 조작할 때 자주 쓰이는 배율에서 짧게 멈추는 스냅 동작을 제공한다.

#### 스냅 포인트 목록

```text
25% → 50% → 75% → 100% → 125% → 150% → 200% → 300% → 400%
```

#### 동작 규칙

* 휠로 줌 조작 시 위 배율에 도달하면 **약 50ms 스냅 딜레이**를 적용한다
* 스냅 딜레이 동안 추가 휠 입력이 없으면 해당 배율에 정지한다
* 추가 휠 입력이 있으면 딜레이 없이 다음 배율로 이동한다
* 스냅은 정밀 조작 보조 목적이며, 강제 고정이 아니다 (휠을 빠르게 돌리면 통과 가능)

#### 스냅 포인트 의미

| 배율   | 용도                          |
| ----- | ----------------------------- |
| 25%   | 대형 맵 전체 조망                  |
| 50%   | 절반 축소 — 구조 파악               |
| 75%   | 약간 축소 — 맥락 유지               |
| 100%  | 기본 배율 (실제 크기)              |
| 125%  | 약간 확대 — 편집 보조               |
| 150%  | 중간 확대 — Fit Screen 상한 기준   |
| 200%  | 2배 확대 — 세부 편집               |
| 300%  | 3배 확대                        |
| 400%  | 최대 배율                        |

---

### 17. Zoom 단계 크기 규칙

줌 조작 방식에 따라 단계 크기를 다르게 적용한다.

| 조작 방식               | 단계 크기 | 기준점                     |
| ------------------- | ------ | ------------------------ |
| 툴바 버튼 (`+` / `-`)   | 5% 단위 | 화면 중앙 기준                |
| 단축키 (`+` / `-` — 수정자 없음) | 5% 단위 | 화면 중앙 기준 |
| 마우스 휠 (Ctrl 불필요 — Ctrl은 가속)  | 연속 배율  | 마우스 커서 위치 기준 (`zoomToPoint`) |
| 트랙패드 핀치             | 연속 배율  | 핀치 중심점 기준               |

#### 설계 근거

* 휠/핀치는 연속 배율, 버튼·단축키는 5% 단위 (2026-07: 버튼/단축키 10% → 5%)
* 정확한 배율이 필요하면 % 표시를 클릭해 직접 입력한다 (§ 17.1)

#### 17.1 배율 직접 입력 (% 클릭)

하단 상태바의 현재 배율 표시(`NNN%`)를 클릭하면 인라인 숫자 입력창으로
바뀐다. **에디터·HTML 뷰어 동일 동작.**

* 범위: **2 ~ 400** (정수 %) — 벗어나면 경계값으로 클램프
* `Enter` = 적용, `Esc` = 취소, 포커스 이탈(blur) = 적용
* 에디터: `BottomStatusBar.tsx`의 `ZoomControl` (`useState` 인라인 전환)
* 뷰어: `#mm-zoom-pct` 클릭 → `#mm-zoom-input` 표시 (`exportHtml.ts`)
* 뷰어에도 에디터와 같은 **1:1(100% 보기) 버튼**(`#mm-zoom-100`)이 있다

---

### 18. Fullscreen 툴바 Auto-hide (미구현 — 백로그)

전체화면(Fullscreen) 모드에서 툴바 표시 방식을 별도 정의한다.

#### 동작 규칙

* 전체화면 진입 시 상단 툴바는 **기본 숨김** 상태로 전환한다
* 마우스 커서를 화면 상단으로 이동하면 툴바가 **자동으로 나타난다** (Auto-hide 방식)
* 마우스가 툴바 영역에서 벗어나면 일정 시간(권장: 1.5초) 후 다시 숨김 처리한다
* 키보드 단축키는 툴바 표시 여부와 무관하게 항상 동작한다

#### 이유

* 전체화면 모드의 목적은 캔버스 최대 활용이다 — 툴바가 상시 표시되면 목적에 반한다
* 필요할 때만 툴바를 노출하여 몰입 편집 환경을 제공한다

#### 구현 참고

```typescript
// 마우스 Y 위치가 툴바 높이(px) 이내일 때 툴바 표시
const handleMouseMove = (e: MouseEvent) => {
  if (isFullscreen) {
    setToolbarVisible(e.clientY <= TOOLBAR_HEIGHT);
  }
};
```

---

### 19. Focus Node View — Breadcrumb (상위 경로 표시) (미구현 — 백로그)

Focus Node View 활성 시 현재 포커스 위치의 상위 경로를 화면 상단에 표시한다.

#### 동작 규칙

* Focus Node View 진입 시 화면 상단에 **Breadcrumb 배너**를 표시한다
* Breadcrumb 형식: `Root > 상위노드명 > ... > 현재Focus노드명 (이 노드부터 보기)`
* 각 Breadcrumb 항목은 클릭 가능하며, 클릭 시 해당 노드로 Focus를 이동한다
* Focus 해제(`ESC` 또는 버튼 재클릭) 시 Breadcrumb도 함께 사라진다
* Focus 중첩 시 Breadcrumb도 중첩 경로를 반영하여 업데이트된다

#### 예시

```text
[전체 맵 구조]
Root
├── 전략        ← 숨김
│   ├── AI전략  ← Focus 진입점 (선택 노드)
│   │   ├── 모델 선택         ← 표시
│   │   └── 데이터 파이프라인  ← 표시
│   └── 비용절감 ← 숨김
└── 운영         ← 숨김

[Focus Node View 적용 결과]
AI전략
├── 모델 선택
└── 데이터 파이프라인

[Breadcrumb 표시]
Root > 전략 > AI전략 (이 노드부터 보기)
```

#### UI 위치

* 화면 상단 — 툴바 하단 또는 캔버스 최상단에 고정 배너로 표시
* 배너는 반투명 배경으로 캔버스 위에 오버레이
* 활성 상태에서 툴바 Focus 버튼도 하이라이트 표시

---

### 20. Freeform 보조 배치 정책 (자유배치 V1+ 예정)

Grid Snapping과 Collision Detection은 **freeform layout에서만** 선택적으로 적용한다.

Auto Layout 계열에서는 Layout Engine이 좌표를 결정하므로 사용자의 grid snapping을 적용하지 않는다.

| 항목 | MVP 정책 |
|---|---|
| Grid Snapping | 선택 옵션, 기본 **OFF** |
| Collision Detection | 기본 경고 또는 약한 보정 (강제 이동 없음) |
| Auto Layout 충돌 방지 | Layout Engine의 Measure / Arrange / CollisionResolver에서 처리 |
| Freeform 충돌 방지 | 사용자가 수동 위치 조정 가능하므로 강제 이동하지 않음 |

#### Grid Snapping 동작

* `freeform` layoutType에서 노드 drag 종료 시 가장 가까운 grid 격자에 snap
* Grid 크기: 기본 20px (사용자 설정 가능)
* Auto Layout 모드에서는 grid snapping 비활성 (Layout Engine이 좌표 결정)

#### Collision Detection 동작

* 두 노드의 bounding box가 겹칠 경우 경고 표시 또는 약한 보정(soft push)
* 강제로 노드를 이동시키지 않으며, 사용자가 직접 해소
* Auto Layout 계열의 충돌은 CollisionResolver가 Measure/Arrange 단계에서 자동 처리

---

## v1.1 추가 — UI 디자인 시안 반영 (2026-05-28)

> 시안 파일: `apps/frontend/EasyMindMap Editor.html` (디자인 초안 v1.1)
> 디자인 방향: 따뜻한 크림 + 앰버 액센트 (MindManager 계열) + 다크 옵션
> 아래 § 21~27 절은 v1.0 명세를 시각/구조 측면에서 보강한다.

---

### 21. 캔버스 영역 레이아웃 (시안 확정)

좌·우 두 개 패널 대신 **좌측 통합 사이드바** 하나로 단순화한다. 우측 패널은 폐지하고, 그 기능(Style/Layout/Content/Note·Tag/AI Inspector)은 좌측 사이드바의 "속성" 그룹에 통합한다.

```text
┌─────────────────────────────────────────────────────────────────┐
│ Top Toolbar                                                     │
├──────┬───────┬──────────────────────────────────────────────────┤
│ Rail │ Group │                                                  │
│ 44px │ Panel │     Canvas (SVG, flex:1)                         │
│      │ 300px │     점 그리드 배경 · 24px × zoom                  │
│ 탐색 │       │                                                  │
│  🌲  │ 아웃  │     ┌─ 좌상단: 레이아웃 힌트 뱃지                 │
│  🔍  │ 라인  │     ├─ 우상단: 플로팅 액션 툴바                   │
│  📑  │       │     │   · 노드 그룹: [+다중자식] [🗑삭제]         │
│  ⏱  │       │     │   · 보기 그룹: [✋Pan][🎯Focus][⊙Fit][⛶FS] │
│ ──── │       │     │                                            │
│ 속성 │       │     └─ 우하단(향후): Minimap                     │
│  🎨  │       │                                                  │
│  ▦   │       │                                                  │
│  🔗  │       │                                                  │
│  📝  │       │                                                  │
│  ✨  │       │                                                  │
├──────┴───────┴──────────────────────────────────────────────────┤
│ Bottom Status Bar (zoom 컨트롤 + 저장상태 + 협업 + 좌표)         │
└─────────────────────────────────────────────────────────────────┘
```

#### 21.0-1 접기/펼치기 아이콘 = **연결선이 노드를 떠나는 지점** (2026-08-05)

ThinkWise 처럼 아이콘을 **연결선이 시작되는 자리**에 놓는다. 예전에는
"자식이 있는 쪽 변의 한가운데"였는데, 트리·진행트리 계열은 연결선이
변 한가운데가 아니라 **왼쪽 안쪽(스파인)** 에서 시작하기 때문에 아이콘과
연결선이 서로 다른 곳에 있었다 (사용자 보고 — 화면 비교).

좌표는 `editor/canvas/collapseAnchor.ts` 한 곳에 모았고, **EdgeRenderer 의
각 경로 시작점과 한 쌍**이다. 연결선 모양을 바꾸면 이 파일도 같이 고친다.

| 레이아웃 | 아이콘 위치 (= 연결선 시작점) |
| --- | --- |
| 트리·오른쪽 (`tree`/`tree-right`) | 아래 변, **왼쪽에서 12px** |
| 진행트리 (`process-tree-*`) | 아래 변, **왼쪽에서 14px** |
| 트리·아래 (`tree-down`) | 아래 변 한가운데 |
| 계층형·방사형 (`hierarchy-*`/`radial-*`) | 좌/우 변 한가운데 (노드가 놓인 쪽) |
| 시간배치 (`timeline`·`timeline-center`) | 루트=오른쪽 변 · 그 아래=왼쪽 12px 스파인(자식 방향) |

* 노드 테두리를 파고들지 않게 **칩 반지름 + 1px** 만큼 바깥으로 민다 —
  접힘 `+N` 칩은 자릿수만큼 커지므로(8.5~13) 고정값이면 큰 칩이 노드를
  침범한다 (e2e46 [A] 가 이걸 잡았다).
* **HTML 뷰어도 같은 규칙**(exportHtml VIEWER_JS) — 에디터·뷰어 파리티.

검증: e2e106 [3a]~[3e] (레이아웃 5종 실측) · e2e45 [A][C] (에디터·뷰어).

#### 21.0 패널 머리글 — 제목 + ✕ 닫기 (2026-08-05)

패널(탐색·속성 공통)의 머리글은 `제목 / 부제 / ✕` 로 끝난다.
`✕`(`panel-close`)를 누르면 **패널이 접히고 레일만 남는다** — 레일의
'패널 접기' 버튼과 같은 동작이라, 보던 메뉴를 닫으려고 왼쪽 끝까지
커서를 옮길 필요가 없다.

> 예전에는 이 자리에 `⋯`(MoreH)가 있었지만 **onClick 이 없는 장식**
> 이었다. 눌러도 아무 일이 없는 버튼은 "여기 뭔가 더 있다"는 잘못된
> 신호를 준다 — 실제 동작이 있는 ✕ 로 바꿨다 (사용자 제안).
> 아이콘만 있는 버튼이므로 `title` + `aria-label` 은 남긴다
> (coding-conventions §5-1-1 의 예외 조항).

검증: e2e104 [1].

#### 21.1 좌상단 캔버스 힌트 뱃지

선택된 레이아웃과 자동 배치 상태를 작은 pill 형태로 알린다.

| 요소 | 값 |
|---|---|
| 위치 | `top: 14, left: 14`, `zIndex: 5` |
| 형태 | pill (`border-radius: 20`) |
| 내용 | `● {레이아웃명} ({엣지스타일}) · 자동 배치 · {n} 노드 · {zoom}%` |
| 예시 | `● 방사형 · 양쪽 (곡선) · 자동 배치 · 20 노드 · 100%` |

#### 21.1.1 노드 바로 열기 (2027-01-02)

`clickAction: 'open'` 인 노드는 누르면 **선택하고 연다**. 판정은 화면 없이 시험하는
`utils/directOpen.ts` 의 `shouldDirectOpen` 한 곳에 있다.

* 표식은 저장하지 않고 그때 정한다: `loginSiteId` 가 있으면 `Login`, http/https 링크가
  있으면 `Site`. 노드 크기·배치 계산에 넣지 않는다.
* 열지 않고 선택만 하는 경우: 전체 스위치 끔, Ctrl·⌘·Shift·Alt, 끌기, 길게 누르기,
  더블클릭의 둘째 누름, 편집을 마치는 누름, 연결선·붓·중심주제 배치 모드, 다중 선택,
  기본 편집기(임베드).
* 여는 일은 누른 처리 안에서 **동기로** 한다. 늦추면 브라우저가 팝업으로 막는다.
* 열 수 있는 주소는 http/https 뿐이다 (`packages/emm-parser/src/login-link.ts`).

#### 21.2 우상단 플로팅 액션 툴바

노드에서 **끌지 않고 뗀 우클릭**(넓은 화면의 터치는 길게 누르기)은 노드 메뉴를 연다 (2027-01-02, `NodeActionMenu.tsx`). 이와 함께 노드 선택 시 사용 가능한 액션을 우상단 플로팅 툴바에 **세 그룹**(노드·중심·보기)으로 노출한다. 중심 그룹은 여러 중심주제(2026-09-15, 08-layout §23.1).

| 그룹 | 라벨 | 버튼 | 활성 조건 | 단축키 |
|---|---|---|---|---|
| 노드 | **노드** | `+` (`add-node`, 2026-09-22 사용자 요청) — 선택 없음: **중심 노드 추가**(새 중심주제와 같다) · 선택 있음: 메뉴(`add-menu`) `자식 노드 추가` / `여러 노드 추가…`(`add-menu-multi`, 2026-09-28 — `Ctrl+Space` 가 다른 프로그램에 잡힌 PC 를 위해 `setMultiAddOpen(true)` 로 같은 `MultiAddDialog` 를 연다) — **캘린더 추가는 2026-12-13 부터 [첨부 추가](`attachment-add-calendar`) 메뉴 맨 아래**(단위: 주(월~일, 노드만) · 월(YYYY/MM) · 분기 · 반기 · 1년 — 노드 또는 노드 내용의 표, 주 시작 요일 선택; `singleWeekOutline`·`monthsOutline`·`monthTableOutline`(분기·반기·1년 표 = 한 달에 노드 하나)). 예전 설명: `달력 노드 추가…`(`CalendarNodeDialog` — 노드 글·조상에서 년도·월을 읽어 미리 채운 창, 년도 → 1월~12월 · 년월 → `[NN주] YYYY/MM/DD(일) ~ MM/DD(토)` → 날짜 노드 7개(`YYYY/MM/DD(요일)`, 공휴일은 `\n[이름]`; 일요일·토요일·공휴일 `textColor` 빨강 `#DC2626`, 고른 달이 아닌 날은 회색 `#A3A3A3` + `borderStyle:'dashed'` — `utils/koreanHolidays.ts` 2024~2030 표 + 고정 공휴일), `utils/calendarNodes.ts` · `addChildOutlineBulk` 한 번 = undo 1단계(`OutlineItem.style` 을 노드에 복사). **표로 붙여넣기** 체크(`calendar-as-table`, 월을 골라야 켜짐) → 노드를 만들지 않고 `updateNodeText` 로 선택 노드 내용 끝에 `calendarTable()` GFM 표(일~토 7열 · 일요일·공휴일 `**N**`, 이름 없음)를 붙인다, 2026-09-22 사용자 수정 1·2차). 사용자 가이드 03 | 항상 | — (다중 추가는 캔버스 `Ctrl+Space` 팝업 = 메뉴 `여러 노드 추가…`) |
| 노드 | | 🗑 노드 삭제 | 선택 노드 있을 때 | `Del` |
| 노드 | | 🖌 스타일 복사 (`style-copy`, 2026-09-19) — 선택 노드의 겉모습을 붓에 담아 클릭/러버밴드로 다른 노드에 칠한다. 05-node-style §20 | 선택 노드 있을 때(켜진 뒤엔 항상 — 재클릭 = 끄기). 칸반 제외 | `ESC` 끄기 |
| 중심 | **중심** | ◎ 새 중심주제 (`center-add`) — **배치 모드**를 켠다(2026-10-02): 십자 커서 + 상단 배지 `center-place-badge`, 캔버스 빈 자리 클릭 = 그 자리에 새 중심(08-layout §23.1) | 항상 (칸반 제외). 켜진 뒤 재클릭 = 끄기 | `ESC` 끄기 |
| 중심 | | ↑ 이 가지를 중심주제로 올리기 (`center-promote`) | 선택이 1레벨 가지일 때 | — |
| 중심 | | ⇢ 다른 중심주제를 이 중심의 가지로 묶기 (`center-merge`) | 선택이 중심 루트이고 중심이 둘 이상일 때 | — |
| 보기 | **보기** | ✋ Pan 모드 | 항상 | `H` |
| 보기 | | 🎯 선택 Focus | 선택 노드 있을 때 | `Alt+F` |
| 보기 | | ＋ 모두 펼치기 / − 모두 접기 (**선택에 따라 범위가 갈린다** — 아래 §21.2-A) | 항상 | `Alt+=` · `Alt+-` (선택 있을 때) |
| 보기 | | ⊙ Fit Screen | 항상 | — (전용 단축키 없음) |
| 보기 | | ⛶ Fullscreen | 항상 | `F11` |

##### 21.2-A ★ ＋/− 는 **선택에 따라 범위가 갈린다** (2026-09-21 사용자 결정)

> *"아무 노드를 선택하지 않은 상태에서 모두 펼치기는 말 그대로 모두
>  펼치기로 동작하고, 노드를 선택한 상태에서 모두 펼치기를 선택하면
>  선택한 노드의 하위 노드들 모두 펼치기로."*

| 선택 | ＋ 모두 펼치기 | − 모두 접기 |
|---|---|---|
| 없음 | 맵 전체를 편다 | 자식 있는 노드를 전부 접는다 → **중심 + 1레벨만** 보인다 |
| **중심(root)** | 위와 같다 | 위와 같다 — 중심의 하위 = 맵 전체이므로 **셈으로도 같다** |
| 보통 노드 | 그 노드와 **모든 자손**을 편다 | **그 가지를 통째로** 접는다 — 고른 노드 자신까지 (2026-09-21 재결정, 아래) |
| 여럿 | 고른 것 전부에 같은 규칙 (중심이 섞이면 전체) | 〃 |

판정은 `utils/expandScope.ts` **한 곳**에 있다 — 같은 단추가 맵 툴바와
아웃라인 머리말 두 곳에 있어서, 나눠 두면 언젠가 한쪽만 고쳐져 **같은
기호가 다른 일을 한다**(`coding-conventions` §5-1-6). 단위 13항목.

★ **전용 단추 ⊞/⊟ 는 없앴다** — ＋/− 가 선택에 따라 같은 일을 하므로 두면
같은 기호가 둘이 된다. 단축키 `Alt+=`·`Alt+-` 는 그대로 둔다.

★ **맵을 열면 노드 하나가 이미 선택돼 있을 수 있다**(샘플·마지막 선택).
맵 전체에 걸려면 **빈 곳을 한 번 클릭**해 선택을 풀거나 중심을 고른다 —
이 사실을 모르면 "왜 전체가 안 접히지?" 가 된다(시험이 실제로 헛돌았다).

★ **접기는 고른 노드 자신까지 접는다** (2026-09-21 후속 보고: *"노드를
선택하고 모두 접기를 클릭하면 해당 노드 하위의 모든 노드를 모두 접어 줘,
지금은 해당 노드의 2레벨 이하의 노드만 접힌다"*).

처음(2026-09-08)에는 고른 노드를 **편 채** 두어 직계 자식이 보였다 —
전체 접기가 1레벨을 남기는 것에 맞춘 셈이었다. 그러나 가지 하나를 골라
접을 때 기대하는 것은 **그 가지가 닫히는 것**이라, 한 번 더 토글을 눌러야
닫히니 "안 접힌다" 로 보였다. `documentStore.collapseSubtree` 자체를
바꿨으므로 `Alt+-` 도 같이 바뀐다 (같은 말을 두 손잡이가 한다).

검증은 e2e288 · e2e289.

> 시각 처리: 그룹 사이에 1px divider, 그룹 시작에 9.5px 700 weight `letter-spacing: 0.4` 의 uppercase 라벨.

#### 21.3 점 그리드 배경

캔버스 배경은 단일 `background` shorthand로 페인트한다 (React가 shorthand/longhand 충돌 경고를 발생시키지 않도록).

```ts
style={{
  background: `${tokens.canvas} radial-gradient(circle at center, ${tokens.border}aa 1px, transparent 1px) 0 0 / ${24 * scale}px ${24 * scale}px repeat`,
}}
```

- 그리드 간격 = `24 * zoomScale` → 줌과 함께 자연스럽게 늘어남
- 다크 테마에서는 `tokens.canvas`가 어두워지면서 그리드 점도 자동으로 약하게 보임

---

### 22. 4방향 노드 추가 인디케이터 시각 명세 (NODE-IND-01~04)

선택 노드가 있을 때 SVG 내부에 인디케이터를 함께 그린다. `02-node-editing.md § NODE-IND` 의 4종 기능 정의를 시각화한다.

```text
                  [+]   ⬆ NODE-IND-01 — 부모 노드 중간 삽입
                   :    : (점선)
                   :
   NODE-IND-03 [+]:::::[ 선택 노드 ]:::::[+]  NODE-IND-04
   형제(이전)              :              형제(다음)
                           :
                          [+]   ⬇ NODE-IND-02 — 자식 노드 추가
```

| 속성 | 값 |
|---|---|
| 원 반지름 | 11px |
| 원 테두리 | 1.8px (앰버 primary) |
| 원 배경 | surface (라이트: 흰색 / 다크: 어두운 회색) |
| 십자(+) | 5px × 5px, 1.8px stroke, 둥근 끝 |
| 연결자 | 점선 `2 3`, primary 색, 1.3px |
| Root에서 disabled | ⬆ ⬅ ➡ 모두 opacity 0.25 (자식 추가만 활성) |
| 단축키 안내 | 인디케이터 옆 텍스트 라벨 **표시하지 않음** (시각 노이즈 방지). 안내는 캔버스 위 별도 placement 또는 우상단 툴바의 `+` 버튼 hover tooltip으로 제공 |

---

### 23. 노드 자동 크기 & 자동 줄바꿈 (NR-03, NR-04 시각 구현)

노드 폭은 텍스트 길이에 따라 자동 결정되며, max-width 초과 시 자동 줄바꿈한다. **수동 줄바꿈(`\n`)은 항상 우선**한다.

#### 23.1 depth별 폭/높이 토큰

| depth | 역할 | minW | maxW | fontSize | fontWeight | lineHeight | padX | padY |
|---|---|---|---|---|---|---|---|---|
| 0 | Root | 170 | 260 | 18 | 700 | 24 | 22 | 14 |
| 1 | Branch | 150 | 240 | 14 | 600 | 18 | 14 | 9 |
| 2 | Leaf | 130 | 320 | 13 | 500 | 18 | 14 | 9 |

> Branch에 아이콘(NS-05)이 있는 경우 `padX + 22px` 만큼 텍스트 공간을 좌측에 추가 확보한다.

#### 23.2 글자 폭 측정 (Pretendard 기준 경험치)

| 문자 종류 | 폭 |
|---|---|
| CJK (한/중/일) | `fontSize × 1.00` |
| 공백 | `fontSize × 0.34` |
| 숫자 | `fontSize × 0.58` |
| 기타 (영문/기호) | `fontSize × 0.55` |

#### 23.3 줄바꿈 알고리즘 (의사 코드)

```text
1. text를 \n 기준으로 segments 분리 (수동 줄바꿈 보존)
2. 각 segment에 대해:
   a. 공백 단위로 토큰화
   b. innerMaxW = maxW - padX*2 - iconReserve
   c. 토큰을 한 줄에 누적, 누적 폭 > innerMaxW 이면 줄 분리
   d. 단일 토큰이 innerMaxW 보다 길면 글자 단위로 break
3. 최종 폭 = clamp(min, ceil(widest_line + padX*2 + iconReserve), max)
4. 최종 높이 = line_count * lineHeight + padY*2
```

#### 23.4 텍스트 렌더링

- SVG `<text>` 다중 줄: 각 줄을 별도 `<text>` 요소로, `y`는 `(i - (n-1)/2) * lineHeight + fontSize * 0.34` 로 수직 중앙 정렬
- 텍스트는 항상 `text-anchor="middle"` (수평 중앙)
- Branch 아이콘이 있으면 텍스트 `x` 를 `+10px` 시프트하여 아이콘과 겹치지 않게

---

### 24. 태그 칩 시각 명세 (TAG-04, `docs/assets/태그2.png` 형식)

태그는 노드 **하단 외부**에 깃발(리본) 모양 칩으로 표시한다. 노드 우상단에 떠 있는 채움 뱃지는 액션 버튼처럼 보이므로 사용하지 않는다.

#### 24.1 형태

```text
┌─ 노드 ─────────────────┐
│  에디터 코어 — 노드 CRUD  │
└────────────────────────┘
  ◢ MVP  | ✕   ◢ Core | ✕    ← 노드 하단, 좌측에서부터 정렬
   ↑
   화살표 꼬리 (좌측)
```

#### 24.2 측정값

| 속성 | 값 |
|---|---|
| 위치 | 노드 bottom + 6px gap |
| 정렬 | 노드 좌측 edge + 8px 들여쓰기부터 좌→우 |
| 칩 높이 | 16px |
| 화살표 꼬리 폭 | 6px |
| 내부 padding X | 8px |
| ✕ 핸들 폭 | 14px |
| 칩 사이 gap | 4px |
| 라벨 폰트 | 10px / 600 / letter-spacing 0.2 |
| 우측 라운드 | radius 3px |
| 테두리 | 0.8px (칩 색상 family border) |

#### 24.3 색상 family 매핑

태그 명칭별 의미색을 고정 매핑한다. 사용자가 직접 색을 선택하지 않아도 일관된 색 분류가 가능하다.

| 태그명 | family | light bg | light text | dark bg | dark text |
|---|---|---|---|---|---|
| `MVP` `Core` | amber | `#FEF3C7` | `#92400E` | `#3B2A0A` | `#FBBF24` |
| `AI` | violet | `#EDE9FE` | `#5B21B6` | `#2E1B4C` | `#C4B5FD` |
| `Export` | teal | `#CCFBF1` | `#115E59` | `#134E4A` | `#5EEAD4` |
| `V1` `V2` `V3` | blue | `#DBEAFE` | `#1E40AF` | `#172554` | `#93C5FD` |
| `Q1`~`Q4` | green | `#DCFCE7` | `#166534` | `#14532D` | `#86EFAC` |
| `Auth` `UI` `UX` | rose | `#FFE4E6` | `#9F1239` | `#4C0519` | `#FDA4AF` |
| 그 외 | slate | `#F1F5F9` | `#475569` | `#1E293B` | `#94A3B8` |

> 노드 데이터 모델: `node.tags: string[]` (다중 태그). 단일 `node.tag: string` 도 호환.

#### 24.3.1 ✕ 핸들 동작 (MVS 구현 — 2026-07)

캔버스 태그 칩의 **✕ 클릭 = 해당 태그 삭제** (`documentStore.removeNodeTag`).
✕ 핸들은 투명 히트 원(r=7)으로 클릭 판정을 넓히고, `pointerdown`/`click`을
`stopPropagation` 해 노드 선택·드래그로 번지지 않는다. 호버 시 "태그 삭제"
네이티브 툴팁 표시. (노트·태그 탭의 칩 ✕와 동일한 동작으로 통일)

#### 24.4 SVG path 정의

```text
M  x0,        ymid       — 화살표 꼬리 끝
L  x1,        ytop        — 좌상단 (x1 = x0 + arrowW)
L  x2 - 3,    ytop        — 우상단 직전
Q  x2,  ytop, x2, ytop+3  — 우상단 라운드
L  x2,        ybot - 3    — 우측 수직
Q  x2,  ybot, x2-3, ybot  — 우하단 라운드
L  x1,        ybot        — 좌하단
Z
```

#### 24.5 ✕ 삭제 핸들

- 라벨과 ✕ 사이 1px 세로 divider (`opacity 0.25`)
- ✕ 자체는 두 개의 line으로 그려 1.2px stroke (`opacity 0.65`)
- 호버 시 opacity 1.0로 진해짐 (구현 시 `<g pointer-events="auto" style="cursor:pointer">`)

---

### 25. 줌 적용 범위 — 확정 (6.7 규칙 시각 구현)

Viewport Store 분리 규칙(§ 6.7)을 시각적으로 명확히 한다.

| 영역 | 줌 적용 |
|---|---|
| Top Toolbar | ❌ 고정 |
| Left Unified Sidebar | ❌ 고정 |
| Bottom Status Bar | ❌ 고정 |
| Canvas SVG `<g>` 내부 (노드/엣지/인디케이터/태그/Soft Lock) | ✅ |
| 점 그리드 배경 | ✅ (`backgroundSize × scale`) |
| 캔버스 좌상단 힌트 뱃지, 우상단 플로팅 툴바 | ❌ 고정 |
| 협업 커서 화살표 | ✅ (scale로 좌표 보정) |

#### 25.1 SVG 구현

```html
<svg viewBox="0 0 W H">
  <g transform="translate(CX,CY) scale(scale) translate(-CX,-CY)">
    <!-- edges, nodes, indicators, tags, soft-lock -->
  </g>
</svg>
```

- `translate-scale-translate` 패턴으로 캔버스 중앙 기준 확대
- React 리렌더링 없이 `transform` 속성만 갱신하므로 60fps 유지

---

### 26. Soft Lock 시각 표현 (V1 — `25-map-collaboration.md` 참조)

다른 사용자가 편집 중인 노드는 다음 두 가지로 표시한다.

| 요소 | 사양 |
|---|---|
| 외곽 테두리 | 노드 외곽 2.5px 편집자 색 실선 (1px stroke + 3px outer padding) |
| 편집자 라벨 | 노드 하단 외부 (태그 칩과는 별도 라인) — `✏ {이름} 편집 중` 둥근 pill |
| 라벨 색 | 편집자 협업 색상 채움 + 흰색 글자 |
| 라벨 크기 | 92 × 18, radius 9, fontSize 10 / 600 |
| 협업 커서 | 화살표 + 이름 태그가 노드 우상단 외부에 떠 있음 |

> Soft Lock 노드는 다른 사용자가 클릭해도 편집 진입이 차단된다 (`shake` 애니메이션 + 토스트 안내).

---

### 27. 레이아웃별 엣지 스타일 (시안 확정)

레이아웃마다 시각적 구분이 명확하도록 엣지 그리기 방식을 분리한다. 사용자 지정 엣지 스타일은 V1+ 기능이며, MVP에서는 레이아웃 종류에 따라 자동 결정된다.

| 레이아웃 | 엣지 스타일 | 굵기 |
|---|---|---|
| `radial-bidirectional` | cubic bezier (S-curve), 부드러운 곡선 | 2.2px (root→branch), 1.6px (branch→leaf) |
| `radial-right` / `radial-left` | cubic bezier | 동일 |
| `tree-right` | **들여쓰기 스파인** (부모 좌하단 12px 위치에서 수직선 + 자식 좌단으로 수평선) | 2.2 / 1.6 |
| `tree-up` / `tree-down` | orthogonal **V-H-V** | 2.2 / 1.6 |
| `hierarchy-right` | **중앙 elbow** (직각 가로→세로→가로 H-V-H) | 1.4 |
| `process-tree-*` | 왼쪽 14px 스파인 직각선 (화살표 없음) | 1.8 |
| `timeline` | 루트→주제: 시간축을 따라가다 꺾임 / 주제 이하: 왼쪽 스파인 | 1.8 |
| `freeform` | 곡선 (radial과 동일) | 동일 |
| `kanban` | 엣지 비표시 (보드 컬럼/카드 시각 그룹화로 대체) | — |

#### 27.1 들여쓰기 스파인 — Tree-right 예시

```text
└─ Q1 기반 구축          ← 부모 좌하단 12px 지점에서 수직선
   ├─ 인증 시스템         ← 수평선으로 자식 좌단 연결
   ├─ 에디터 코어
   └─ 자동저장 엔진
```

```ts
// 부모 좌하단 12px 스파인
const px = parent.x - parent.w/2 + 12;  // 부모 좌측 + 12px
const py = parent.y + parent.h/2;       // 부모 하단
d = `M ${px} ${py} V ${toY} H ${toX}`;
```

#### 27.2 중앙 elbow — Hierarchy-right 예시

```text
parent right edge  ──┐                ┌── child left edge
                     │                │
                     └────────────────┘
                          mid X
```

```ts
const midX = fromX + (toX - fromX) * 0.5;
d = `M ${fromX} ${fromY} H ${midX} V ${toY} H ${toX}`;
```

#### 27.3 timeline 엣지

* 루트→주제: 시간축을 따라가다 주제 x에서 꺾여 내려/올라감
  (`M rootRight rootY H topicX V topicEdge`)
* 주제 이하: 왼쪽 스파인 세로 아웃라인 (08-layout.md §22 참조)

---

### 28. 디자인 토큰 (요약)

> 자세한 토큰은 `apps/frontend/src/components/design-tokens/theme.ts` 참조.

#### 28.1 라이트 테마 — "Warm Productivity"

| 토큰 | 값 |
|---|---|
| `bg` | `#FAF7F2` (크림) |
| `canvas` | `#F5F0E8` |
| `surface` | `#FFFFFF` |
| `border` | `#E8E0D2` |
| `text` | `#1F1B16` |
| `primary` | `#D97706` (앰버) |
| `primarySoft` | `#FEF3C7` |
| `accent` | `#0284C7` (스카이) |
| `success` | `#15803D` |
| `danger` | `#DC2626` |

#### 28.2 다크 테마 — "Modern Dark"

| 토큰 | 값 |
|---|---|
| `bg` | `#0F1115` |
| `canvas` | `#14171D` |
| `surface` | `#181A20` |
| `border` | `#2A2E38` |
| `text` | `#E8E6E3` |
| `primary` | `#F59E0B` (앰버) |
| `primarySoft` | `#3B2A0A` |
| `accent` | `#38BDF8` |
| `success` | `#4ADE80` |
| `danger` | `#F87171` |

#### 28.3 노드 색상 family

브랜치 노드(depth 1)는 5종 의미색 중 하나를 가진다. 각 family는 `{fill, text, border}` 3-색 세트로 정의된다.

| family | 의미 | light fill | light text | light border |
|---|---|---|---|---|
| amber | 기본 / 강조 | `#FEF3C7` | `#78350F` | `#F59E0B` |
| blue | 전략 / 시스템 | `#DBEAFE` | `#1E3A8A` | `#3B82F6` |
| green | 결과 / 지표 | `#DCFCE7` | `#14532D` | `#22C55E` |
| red | 리스크 / 경고 | `#FEE2E2` | `#7F1D1D` | `#EF4444` |
| violet | 협업 / 사람 | `#EDE9FE` | `#4C1D95` | `#8B5CF6` |

다크 테마는 위 값에 대응되는 어두운 톤을 사용한다.

---

### 29. Tweaks 패널 — **삭제됨 (2026-08-02)**

디자인 시안 검토용 우하단 플로팅 패널('t' 핫키)이었다. "최종 빌드에서
제거된다"는 원래 계획대로 코드째 삭제했다 — 아웃라인에서 노드를 편집하다
't' 한 글자에 패널이 오발동한 사용자 보고가 계기. 패널이 하던 일은 모두
정식 UI로 대체돼 있다: 테마 = 상단 다크 토글, 레이아웃 = 레일 '레이아웃'
탭, Inspector 탭 = 레일 아이콘. 샘플 주제 전환('meta')은 함께 삭제
(개발 모드 초기 샘플은 로드맵 맵 하나만 유지).

---

### 30. 참고 — 시안 파일

- 데모: `apps/frontend/EasyMindMap Editor.html` (브라우저 직접 열람 가능)
- 컴포넌트 구조: `apps/frontend/src/editor/canvas/`, `apps/frontend/src/editor/node-renderer/`, `apps/frontend/src/editor/edge-renderer/`, `apps/frontend/src/components/`
- 적용 가이드: 패치 zip의 `README_적용방법.md`

#### 24.5 라벨 폭 측정 (2026-07 수정)

라벨 폭은 `글자 수 × 6.2px` 고정 계산이 아니라 **문자 종류별 근사 폭**
(`measureTextApprox` — 한글·CJK ≈ 폰트크기 1.0배, 숫자 0.58, 라틴 0.55,
공백 0.34)으로 잰다. 한글 태그에서 라벨이 ✕ 핸들과 겹치던 문제 수정.

---

### 아웃라인 분할 화면 (MVS 구현 — 2026-07)

좌측 레일의 아웃라인 아이콘(분할 화면 모양)을 켜면 사이드 패널이 아니라
**메인 편집 영역이 좌(아웃라인 편집)/우(맵)로 분할**된다. 가운데 세로
스플리터로 비율(20~75%)을 조절한다. 맵과 실시간 양방향 동기화.

#### 아웃라인 모드 / 맵 모드 전환 (2026-07)

- 분할 보기와 별개로, 상단 툴바(다크 토글 옆)에 **아웃라인 모드 ↔ 맵
  모드** 토글이 있다. 누르면 **편집 영역 전체**가 아웃라인
  전용(맵 숨김) ↔ 맵 전용으로 바뀐다 (editorUiStore.mainView).
  아이콘은 이모지가 아닌 인라인 SVG(`I.Outline` 불릿 목록 / `I.MindMap`
  중심 노드+세 갈래)로, 버튼은 **전환될 대상**을 표시한다 — 맵 모드=목록
  아이콘, 아웃라인 모드=마인드맵 아이콘. (구 🗺 이모지가 우산처럼 보이던
  시인성 문제 해결.)
- **분할 보기가 켜져 있으면 이 토글은 비활성**(분할이 이미 아웃라인+
  맵이므로). 분할을 닫아야 전체 모드로 전환할 수 있다.
- 아웃라인 전체 모드의 ✕는 "맵 모드로 전환"으로 동작한다.
- **HTML 뷰어에도 동일**: 헤더에 **아웃라인 분할(◫)** + **아웃라인/맵
  전체 토글**(에디터와 같은 SVG 아이콘 — `OUTLINE_ICON`/`MINDMAP_ICON`
  innerHTML 교체) 버튼을 추가. 뷰어 아웃라인은 읽기 전용 네비게이션
  (들여쓴 트리 + 캐럿 접기/펴기 + 노트 배지 클릭=노트 팝업), **행 클릭
  = 그 노드를 맵에서 중앙+노란 강조**(검색 이동과 동일). 분할 중 전체
  토글 비활성도 에디터와 같다. (exportHtml.ts — `#mm-outline`,
  `buildOutline`, `mm-outline-split`/`mm-outline-full` 바디 클래스)
- 검증: E2E e2e53 (에디터 전체 토글·분할 중 비활성 / 뷰어 분할·전체·
  비활성·행 클릭 중앙+강조·JS 오류 0).

아웃라인에서 허용되는 편집 (의도적 제한 — 그 외는 맵/속성 탭에서):
- 텍스트 수정: 더블클릭(또는 Enter/F2)
- 레벨 변경: Tab 들여쓰기 / Shift+Tab 내어쓰기 (들여쓰기 = 맵 레벨)
- 노드 추가/삭제: 행 호버 시 ＋형제/＋자식/🗑 버튼, Delete 키

행에 콘텐츠 인디케이터(노트 종류 배지·링크·첨부·멀티미디어)를 표시하고,
클릭 시 맵과 동일하게 동작한다 — 링크 열기(여럿이면 목록), 노트 뷰어
팝업, 첨부는 새 탭.

#### 아웃라인 ↔ 맵 선택 동기 (2026-07)

- **호버 버튼 자리 상시 예약**: ＋형제/＋자식/🗑 버튼은 호버 전에도
  자리를 차지(visibility만 전환)한다 — 예전에는 호버 순간 버튼이
  끼어들며 인디케이터가 왼쪽으로 밀려, 인디케이터를 누르려다 삭제
  버튼이 눌리는 오클릭이 났다 (레이아웃 이동 0).
- **아웃라인 → 맵**: 행을 클릭하면 선택 + 맵에서 해당 노드를 **화면
  중앙**에 보여주고(접힌 조상 펼침 포함), **검색 선택과 동일하게 노란
  채움(#FFE066) + 붉은 테두리(#DC2626) + 진한 글자(#1F1B16)로 강조**한다
  (setSearchHitId — 다크 모드도 같은 고정색이라 시인성 동일). 아웃라인만
  선택하면 맵에서 어느 노드인지 알기 어렵던 문제 해소. 검색 이동과
  달리 **배율은 그대로 유지** — requestCenterNode(id, 현재 zoom).
  이후 맵에서 다른 노드를 직접 클릭하면 강조는 해제된다(selectOne).
- **맵 → 아웃라인**: 맵에서 노드를 선택하면 아웃라인이 해당 행으로
  **자동 스크롤**(scrollIntoView nearest·smooth — OutlineScrollSync).
  아웃라인 안에서의 선택은 이미 보이는 행이라 움직이지 않는다.
- 검증: E2E e2e50 (352노드 실맵 — 호버 시 인디케이터 x이동 0,
  아웃라인 클릭 → 맵 중앙 dx=dy=0·줌 유지·노란+빨강 강조(라이트/다크),
  맵 클릭 → 행 자동 스크롤).

### 검색 (MVS 구현 — 2026-07)

검색 패널이 실제 맵을 검색한다 — 노드 텍스트·태그·노트 본문·링크
(라벨/URL) 대소문자 무시 부분 일치, 결과에 경로·일치 위치 표시,
클릭 시 캔버스 노드 선택. (최대 50건)

### 노드 텍스트 기본 정렬 = 중앙 (2026-07 변경)

노드 텍스트 기본 정렬을 왼쪽 → **중앙**으로 변경 (스타일 탭에서
왼쪽/오른쪽 선택 가능). 내보내기 뷰어 동일.

#### 아웃라인 분할 — 노드 전체 내용 표시 (2026-07 보강)

아웃라인 행은 한 줄 요약이 아니라 **노드 내용 전체**를 보여준다:
여러 줄 텍스트(줄바꿈 유지, 인라인 마커는 제거해 표시), 노드에 붙인
사진(축소 썸네일). 편집도 여러 줄 — 더블클릭 후 Enter 저장,
Shift+Enter 줄바꿈 (캔버스 노드 편집과 동일).


---

## MVS 구현 — 다크 모드 · 전역 툴팁 (2026-07)

- **다크 모드**: 상단 툴바 🌙/☀ 토글 — 디자인 토큰(THEMES.light/dark,
  theme.ts)을 통째로 교체해 에디터 전체(캔버스·노드·사이드바·상태바)가
  전환된다. 선택은 localStorage(`easymindmap.theme`)에 저장. HTML
  내보내기 뷰어도 자체 🌙 토글 보유 (20-export.md).
  [서버 연결 예정] users.ui_preferences로 이관.
- **전역 커스텀 툴팁** (utils/globalTooltip.ts): 네이티브 title 툴팁은
  커서 아래에 떠서 커서가 설명 텍스트를 가린다 — title 속성(HTML)과
  <title> 자식(SVG 인디케이터·접기 토글)을 가진 모든 요소에 대해
  요소 "위쪽 중앙"(공간 없으면 아래)에 즉시 표시하는 커스텀 툴팁으로
  전수 대체. 호버 중에는 네이티브 툴팁이 겹치지 않게 title을 잠시
  떼어내고, 벗어나거나 클릭하는 순간 원복한다.


---

## MVS 구현 — 캔버스 실픽셀 배율 (2026-07)

- 캔버스 svg의 viewBox를 **실제 컨테이너 픽셀 크기**(ResizeObserver)로
  맞춘다 — 예전 고정 1400×760 viewBox는 화면 폭에 맞춰 통째로
  축소되어, **줌 100%인데도 글자가 실제 px보다 작게 보였고 HTML
  내보내기 뷰어와 크기가 달라 보이는 원인**이었다. 이제 100% = 1
  world unit = 1 CSS px — 뷰어와 동일 배율 (e2e37: 같은 노드 폭
  150px = 150px).
- 좌표 변환(getViewScale/clientToViewBox)·fit·휠 줌은 모두 W/H를
  참조하므로 상태화된 크기를 자동으로 따른다.

## MVS 구현 — 뷰포트는 문서 경계를 넘지 않는다 (2026-09-04 사용자 보고)

**증상.** 로그인해 문서함에서 맵을 열었는데 **캔버스에 아무것도 안 보이고**,
'맵 전체 맞추기' 를 눌러야 그제야 맵이 나타났다.

**원인.** 확대·이동은 `viewportStore` 에 있고 문서는 `documentStore` 에
있어, 문서를 통째로 바꿔도 뷰포트가 **그대로 남았다.** 앞 맵에서 180% 로
구석을 보다가 닫고 다른 맵을 열면, 새 맵의 중심(원점)이 그 화면 밖에
놓인다 — 노드는 다 있는데 카메라가 엉뚱한 곳을 보고 있었다. 새로고침한
직후에는 재현되지 않고(뷰포트가 초기값), **같은 탭에서 맵을 바꿔 열 때만**
난다. e2e188 ②에서 그대로 재현했다.

**고친 것.** `documentStore.asDocumentSwap`(맵 닫기·새 맵·샘플·열기·
불러오기 — 되돌리기 스택을 끊는 바로 그 자리)에서 `viewportStore.reset()`
을 함께 부른다. 새 문서는 새로고침한 것과 같은 자리(100% · 원위치,
CANVAS-06)에서 시작한다. 같은 문서 안의 편집·되돌리기·템플릿 적용·
아웃라인/칸반 왕복은 이 경계를 지나지 않으므로 뷰포트가 그대로다
(e2e188 ④·⑥).

**왜 fit 이 아니라 100% 인가.** 큰 맵을 fit 하면 글자를 읽을 수 없는
배율(10% 안팎)이 되고, 새로고침·`?map=` 새 탭이 이미 100% 원위치로 여는
것과도 어긋난다. 처음 보는 자리는 한 가지여야 한다 — 중심 주제가 화면
가운데(진행트리는 왼쪽 위)에 있는 100%.

**보강 — 첫 화면을 레이아웃에 맞춘다** (2026-09-29 사용자 지적: ChatGPT 로 만든
2,847노드 트리 맵이 "위부분에 공간이 많이" 빈 채로 열렸다). 원점(CX, CY)을 화면
가운데에 놓는 것은 사방으로 자라는 방사형에는 맞지만, 트리·오른쪽은 중심 주제를
원점 위 235px(`TREE_RIGHT_ROOT_Y_OFFSET`), 진행트리는 250px 에 두고 **아래로만
자라므로** 위 1/5 이 늘 비었다(실측: 918px 캔버스에서 중심 주제 위 변이 186px).
`viewportStore.reset()` 이 **첫 화면을 켠다**(`homeArmed`). 켜져 있는 동안 캔버스는
**배치(nodes)·레이아웃이 바뀔 때마다** 현재 배치를 보고 — `tree-right` · `tree-down` ·
`process-tree-right` 면 중심 주제 위 변이 **화면 위 72px**(`HOME_TOP_GAP`)에 오도록
세로만 옮긴다(가로는 그대로: 트리는 왼쪽 241px, 진행트리는 40px; `setHomePan`). 나머지
레이아웃은 예전처럼 가운데(pan 0). 사용자가 화면을 옮기거나 배율을 바꾸는 순간
(`setPan`·`setZoom`·`zoomIn/Out`·맞추기·센터 요청) 첫 화면은 꺼지고, 그 뒤에는 배치가
바뀌어도 손대지 않는다. 같은 문서 안의 레이아웃 변경·되돌리기·아웃라인/칸반 왕복은
`reset` 을 지나지 않는다.

> **왜 "한 번만" 이 아니라 "켜져 있는 동안 계속" 인가** (2026-09-29 보강, e2e316). 처음엔
> `reset` 직후 **한 tick 뒤에 그때의 배치로 한 번** 잡았다. 그런데 그 뒤에 배치가 바뀌면
> (큰 맵의 늦은 렌더·글꼴 로드·노드 크기 측정·열기 흐름의 `setLayoutType`) 그 값이 낡는다
> — 2,847노드 맵이 중심 주제 없이 **빈 화면**으로 열리고 미니맵은 내용이 화면보다 4,000px
> 아래에 있다고 보여 준 실사용 보고가 있었다(로컬의 개발·프로덕션 빌드, URL 열기·문서함
> 열기·닫고 다시 열기·맞추기 뒤 원위치 시나리오 어느 것에서도 재현되지 않았다). 마지막
> 배치가 이기도록 바꾸면 원인이 무엇이든 첫 화면은 맞는다. 검증 `guide04-home-view.mjs`
> 8항목 (⑦ 낡은 pan(+4000) 뒤 배치 변경 → 다시 72px, ⑧ 사용자가 옮긴 뒤엔 그대로).

> **HTML 뷰어도 "조작 전까지 계속"** (2026-10-05, e2e334). 뷰어(`exportHtml` VIEWER_JS)의 `home()` 은
> 시작할 때 **한 번만** 그 순간의 화면 크기로 잡았다. 뒤에서 처음 열린 탭은 크기 0 으로 시작해
> 중심 주제가 **왼쪽 위 `(0,0)`** 에 붙었고(dev 공개 링크에서 실제로 봤다), 공개 화면은 잠김 띠를
> 잰 뒤 iframe 을 줄여 세로도 어긋났다. 에디터와 같은 원칙으로 — 사용자가 화면을 움직이기
> 전까지(view 가 첫 화면 그대로인 동안) `ResizeObserver`·`visibilitychange` 마다 다시 잡는다.
> 숨은 탭은 그리기를 멈춰 `ResizeObserver` 가 오지 않으므로 `visibilitychange` 가 함께 있어야 한다.

> **첫 화면 보호 — 렌더 단계** (2026-10-01, 같은 보고가 Ctrl+F5 뒤에도 이어짐: 중심 주제가 화면
> 아래 ~820px, pan +668 상당. 프로덕션 빌드·창 2000×975·DPR 1.25·로딩 중 미니맵·느린 응답
> 어느 조건에서도 재현되지 않았다). 효과가 스토어를 맞추는 것과 별개로, **문서를 연 뒤
> 사용자가 아무 조작도 하기 전**(document 수준 `pointerdown`·`wheel`·`keydown`, `homeSeq` 가
> 바뀌면 다시 "조작 없음")에는 캔버스가 **렌더 단계에서 첫 화면 pan 을 쓴다**(`homeGuard` =
> `homeArmed && !gestureSinceHome && zoom === 100`). 스토어 pan 이 어떤 경로로 어떻게 바뀌어
> 있어도 화면은 맞고, 첫 조작 뒤에는 스토어 그대로. 의도한 뷰(갱신 뒤 화면 유지 `keepView`)는
> `homeArmed: false` 로 넣어 보호가 덮지 않는다. **진단 훅** `window.__emm.viewport()` —
> DevTools 콘솔에서 스토어·실효 pan·캔버스 크기·루트 좌표·루트 화면 위치를 한 번에 본다
> (다음 보고 때 이 출력을 받는다). 검증 ⑨~⑫ (12항목).
>
> **2026-10-02 사용자 측정** — 새로고침 뒤 아무것도 누르지 않고 `__emm.viewport()`:
> `rootScreenTop 72 · homeGuard true · store pan (0, −98)` — **열자마자의 화면은 맞다.** 앞서
> 본 어긋난 pan(266.65, −154.99 같은 소수점 값)은 그 뒤의 조작(미니맵 끌기·툴바 ⊙ 센터 등)에서
> 온 코드 계산값이다. 그래서 **변경 이력 로그**를 뒀다: `viewportStore.logViewport` 가
> setPan·setZoom·zoomIn/Out·setHomePan·reset·requestFit·requestCenterNode·keepView 와 캔버스의
> 조작 감지(종류·대상 testid·키)를 호출 스택 몇 줄과 함께 마지막 60개까지 남기고,
> `__emm.viewportLog()` 로 본다(⑬). 다음 보고는 "무엇을 눌렀더니" 까지 이 로그로 읽는다.

## MVS 구현 — 큰 맵: 뷰포트 컬링 · "여는 중" 안내 (2026-09-30 사용자 보고)

> 보고: "2,847노드 맵을 불러온 뒤 한참 동안 편집 상태가 안 된다", "불러오는 동안 안내가
> 없다". 계측(프로덕션 빌드, 4,629노드 MD 불러오기): 불러오기 **24초** — 그중 Canvas 렌더
> 한 번이 13~18초, 다 열린 뒤 **노드 클릭 한 번에 1.7초**. JS 가 아니라 SVG 요소 2만여 개의
> 브라우저 레이아웃·페인트였다(개발 프로파일 `(program)` 34초). 노드 렌더 함수 호출도
> 불러오기 한 번에 37,032회(2,847 × 13벌)였다.

**고친 것 네 가지** (e2e322 `guide04-large-map.mjs` 14항목):

1. **뷰포트 컬링** — 노드가 `CULL_MIN_NODES`(400) 이상이면 화면(+사방으로 화면 크기의
   절반, `CULL_MARGIN`)에 걸리는 노드·엣지·접힘 칩만 DOM 에 둔다. 선택·편집·검색 강조·
   드롭 대상·다중 선택 노드는 화면 밖이어도 그린다(툴바·편집창이 붙는다). 배치(`nodes`)는
   전부 계산하므로 맞추기·검색 센터·드롭 판정·연결선·미니맵은 예전 그대로다. 작은 맵은
   전부 그린다 — 기존 e2e 는 그대로 통과한다. 결과: 같은 맵 불러오기 **1.7초**, 클릭 **17ms**.
2. **`NodeRenderer` 는 `memo`** — pan·선택·안내 문구 하나에 캔버스가 다시 렌더돼도 props 가
   같은 노드는 건너뛴다. 그러려면 캔버스가 노드마다 새 클로저를 만들면 안 된다: `onSelect(id)`
   시그니처로 바꾸고 `useCallback`+ref 로 **같은 함수 하나**를 넘긴다. `setMultiSelectedIds([])`
   는 이미 비어 있으면 같은 참조를 유지한다(새 `[]` 는 구독자 전부를 다시 그렸다).
3. **O(n²) 두 곳** — 엣지의 부모 찾기 `visibleNodes.find` 와 접힘 칩의 자식 평균 `for (c of
   visibleNodes)` 를 `visibleById`·`childrenOf`(부모→자식 Map) 로. `EditorPage` 의
   `buildKanbanFromMap(map)` 은 `useMemo`.
4. **"여는 중" 안내** — `editorUiStore.openingLabel` 이 있으면 `EditorPage` 가 화면 가운데에
   스피너 + 문구(`'제목' 여는 중 — 4,629개 노드를 그리는 중…`, 300노드 이상이면 수를 붙인다)를
   띄운다. 무거운 렌더가 시작되기 **전에** 그려져야 하므로 `withOpening`(utils/opening.ts)이
   한 프레임을 기다린 뒤 일을 시작하고, 렌더가 끝나 그려진 뒤(다음 프레임)에 지운다. MD/HTML/ZIP
   불러오기(`NewMapPanel.applyImported`)와 서버 맵 열기(`openMapHere` — 내려받는 동안은
   "맵을 여는 중…", 받은 뒤 노드 수를 붙인다)가 쓴다.

**남은 비용** — 맞추기(2%)처럼 화면에 노드 1천 개 이상이 들어오면 그만큼 그린다(그때는 글자가
안 보이니 상자만 그리는 최적화가 다음 단계). 불러오기 경로는 여전히 레이아웃을 두 번 계산한다
(loadMap 뒤 문서함이 닫히며 캔버스 크기가 바뀐다).

### 31. 연결선 — 노드와 노드를 잇는 선 (2026-09-22 사용자 요청)

> 요청: "노드와 노드를 연결하는 연결선 — ① 종류는 각진 선·모서리 둥근 직선
> ② 선 두께·선 색·선 종류(실선·점선)·양쪽 끝 화살표·그냥 직선 ③ 가운데에
> 하위 노드를 달거나 선 가운데·위·아래에 글(도형 있음/없음)". 설계 확인 뒤
> 결정 둘: **기본 선 색은 파란색**, **곁가지 상자는 트리 노드가 아니라 연결선의
> 라벨**이다.

**자료형** — `SampleMap.connectors?: Connector[]` (`packages/emm-parser/src/model.ts`).
`{ id, from, to, shape?, width?, color?, dash?, arrows?, label?: { text, place?, shape? } }`.
트리와 무관하므로 노드 안이 아니라 **문서 맨 위에** 산다. 기본값(`ConnectorLayer.tsx`
`CONNECTOR_DEFAULTS`): rounded · 1.6 · `#2563EB` · solid · end. 라벨 기본은 가운데 · 둥근.

**저장소** — `documentStore.addConnector(from, to)`(같은 from→to 가 있으면 그 id,
같은 노드면 null) · `updateConnector(id, patch)` · `removeConnector(id)`. 각각 `set()`
한 번 = undo 한 단계. `deleteNode`·`deleteNodesBulk` 는 끝에 `pruneConnectors` 로 끝
노드가 사라진 선을 걷어낸다 (되돌리면 맵 스냅샷째 돌아온다).
`interactionStore.selectedConnectorId` · `connectMode: { fromId }`.

**만들기(연결 모드)** — 툴바 [연결](`connect-node`) 이 선택 노드를 `fromId` 로 모드를
켠다 → 화면 위 가운데 배지(`connect-hint`) → `Canvas.selectOne` 에서 다른 노드를 누르면
`addConnector` → 모드 끝 → **연결선 선택**(노드 선택 해제, `setInspectorTab('style')`).
시작 노드를 다시 누른 것은 무시, 빈 곳·Esc 는 취소.

**선택·삭제** — 선의 넓은 투명 획(`data-connector-hit`, 14px)·라벨을 누르면 선택.
노드를 누르면 풀린다(둘 중 하나만 선택된다). Delete = `removeConnector`, Esc = 해제.
툴바 휴지통도 연결선을 골랐으면 그것을 지운다. 사이드바 머리말은 "선택 · 연결선".

**그리기 순서** — 트리 엣지 → **연결선 층**(`ConnectorLayer part="lines"`) → 노드 →
**라벨 층**(`part="labels"`) → 오버레이. 끝 노드가 접히거나 Focus 밖이면(`visibleById`
에 없으면) 그 선은 그리지 않는다.

**기하** (`connectorGeometry.ts`, 순수 함수 — 뷰어 `exportHtml.ts` 의 JS 와 **같은 식**):

| 두 상자 | 길 |
|---|---|
| x 범위가 겹친다(위아래) | 둘 다 **오른쪽 변** → 오른쪽 바깥 세로 줄기(`max right + 40`) → 고리 |
| a 가 b 의 왼쪽 | a 오른쪽 변 → 가운데 x 에서 꺾어 → b 왼쪽 변 (같은 높이면 직선) |
| a 가 b 의 오른쪽 | 거울상 |

세로 줄기는 **두 노드 사이 높이에 있는 다른 상자를 지나게 되면 그 오른쪽 + 40** 으로
밀린다(`loopTrunkX`, 더 걸리는 게 없을 때까지) — 오른쪽으로 펼친 트리에서 줄기가
자식들을 관통하던 것을 캡처로 보고 넣었다. 가로 변이 다른 노드와 같은 높이면 그 노드
뒤로 지나간다(선은 노드 뒤 층) — 완전한 경로 탐색은 하지 않는다.
`rounded` 는 꺾이는 점을 반지름 12 의 Q 곡선으로, `elbow` 는 직각. 화살촉 크기
`7 + 굵기×2.2`. 파선 `4w 3w`, 점선 `0.1w 2.4w`(둥근 끝).

**닿는 면** (2026-09-23 사용자 요청: "연결선의 시작 면과 끝 선이 닿는 면을 설정할 수
있게 — 왼쪽 노드 아래에서 오른쪽 노드 아래로") — `fromSide`/`toSide`: `auto`(기본) ·
`top` · `bottom` · `left` · `right`. 둘 다 auto 면 위 표의 예전 규칙 그대로. 하나라도
정하면 `routeBySides` (auto 쪽은 `resolveSide` — 상대 노드 중심이 있는 쪽, 더 먼 축):

| 두 면 | 길 |
|---|---|
| 같은 면 (아래→아래 …) | 그 면 바깥 `loopTrunk`(같은 장애물 회피, 4방향) 줄기로 도는 고리 — 면 한가운데 → 줄기 → 면 한가운데 |
| 마주 보는 면, 서로를 향해 나옴 (STUB×2 이상 떨어짐) | 가운데(x 또는 y)에서 한 번 꺾는 ㄷ |
| 마주 보는 면, 등짐 | STUB(24) 만큼 나와 두 상자 사이의 빈 자리(떨어져 있으면 틈의 가운데, 겹치면 둘 아래/오른쪽 바깥)로 돌아감 (6점) |
| 직각인 면, 모서리가 두 면 앞(STUB 이상)에 있음 | 모서리 한 점에서 꺾는 ㄱ (3점) |
| 직각인 면, 아니면 | STUB 만큼 나와 ㄹ 자 (5점) |

줄기를 장애물 너머로 미는 데는 **한도**(`MAX_TRUNK_PUSH` = 160)가 있다 — 세로로 빽빽한
열 옆에서 아래→아래를 고르면 줄이 촘촘히 이어지는 한 끝없이 밀려 맵 전체를 도는 고리가
됐다(2026-09-23 캡처). 작은 비킴(노드 한둘)만 허용한다.
한도를 넘으면 원래 자리(둘 바깥 + 40)로 두고 노드 뒤로 지나간다(선은 노드 뒤 층).
예전 규칙의 오른쪽 줄기(`loopTrunkX`)도 같은 한도를 쓴다.
**줄기 옮기기** (2026-09-29 사용자 제안: "연결선을 선택하여 좌우로 드래그해 높이를
조절") — `Connector.offset`(px). `trunkSegment(pts)` 가 가운데 변(4점→1, 5점→1, 6점→2;
2·3점 길은 없음)을 찾고 `shiftTrunk` 가 세로 줄기면 x, 가로 줄기면 y 를 민다. 고른
연결선의 줄기 한가운데에 손잡이(`data-connector-handle`, `TrunkHandle`)가 뜨고, 화면
px 를 그 요소의 `getScreenCTM()` 역행렬로 world 로 바꿔 끈 만큼 `offset` 을 쓴다. 첫
움직임만 undo 에 남기고 끄는 동안 `setHistoryPaused` — 한 번 끌기 = undo 1단계(색
피커와 같은 규칙). 패널 "줄기 위치" 는 값과 [제자리로](`connector-offset-reset`).
**보강 (같은 날 사용자 보고 "줄기 끌기가 안 된다")** — 손잡이를 선 층에 그렸더니 줄기 한가운데에
앉은 라벨(캡처의 "기사")이 그 위를 덮어 클릭이 라벨로 갔다. 손잡이는 **라벨 층 맨 뒤**(맨 위)로
옮기고 라벨 상자와 겹치면 줄기 방향으로 라벨 바깥(+14)까지 비켜 놓는다(`TrunkHandle avoid`).
또 **줄기 선 자체**에 넓은 투명 획(`data-connector-trunk`, `TrunkGrip`)을 얹어 줄기 어디를 잡아도
끌린다 — 둘 다 `useTrunkDrag` 한 벌이다.
mmd `offset:`(±2000 안, 0 은 쓰지 않는다) · 뷰어 `connShiftTrunk` 같은 식.
붙은 같은 점은 `dedupePoints` 로 없앤다(화살촉 방향이 0 벡터가 되지 않게). 패널은
"닿는 면" 절의 시작 면·끝 면 단추 5개씩(`connector-from-side-*`·`connector-to-side-*`),
자동을 고르면 값을 지운다. mmd 는 `fromSide:`·`toSide:` (auto 는 쓰지 않는다).

**라벨** — `connectorMid` 로 선 길이의 한가운데와 그 변의 방향(가로/세로)을 잡고
`labelBox` 로 자리: 가운데(선 위에 얹음) · 위/아래(가로 변이면 위/아래, 세로 변이면
왼쪽/오른쪽, 간격 6) · 곁가지(길이 40 의 줄기 끝, 세로 변이면 오른쪽·가로 변이면
아래). 도형 없음/둥근/사각/캡슐/원 — 채움은 `t.surface`, 테두리는 선 색, 글 13px.
도형 없음은 글 뒤를 바탕색 획(paint-order stroke)으로 살짝 지워 선 위에서도 읽힌다.
**곁가지는 노드가 아니다** — 자식을 달거나 옮길 수 없고, 아웃라인·검색·MCP 에도
나오지 않는다.

**mmd** — `emm` 선언 블록 `connectors:` 번호 키 아래 `from`/`to` 는 **노드 경로**
(`중심 > 가지 > 하위`, `utils/nodePath.ts`). 경로 조각은 내보낼 때 견출이 되는 글과
같은 규칙(가지 = 블록 앞 첫 줄, 중심 = 블록 앞 줄들을 한 줄로)이라 왕복이 맞는다.
같은 글이 둘이면 첫 번째. 라벨 줄바꿈은 ` / `. 불러올 때 못 찾는 경로는 그 선만 버린다
(`applyDeclaredConnectors`). HTML 메타·서버 저장은 맵 JSON 그대로.

**검증** — 단위 `connectorGeometry.test.ts` 40(면 15 · 줄기 6 포함) · `nodePath.test.ts` 14 · 파서
`declaration.test.ts` ⑥ 6 · 브라우저 `guide03-connector.mjs` 52 (e2e303 · e2e306 · e2e314).
**협업** — 연결선은 pro 협업 Y.Doc 의 `connectors` 맵으로 함께 흐른다(2026-09-29,
pro-e2e31). 그전에는 노드만 실려 상대 화면에 오지 않았다.
