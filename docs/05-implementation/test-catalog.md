# 테스트 카탈로그 (MVS E2E)

> **이 문서의 역할**: MVS(에디터 프런트엔드) 개발 과정에서 각 PR마다
> 작성·실행한 Playwright E2E 테스트를 **기능 영역별로** 정리한 회귀
> 검증 목록이다. "무엇이 이미 검증되어 있는가"를 한눈에 보고, 회귀
> 실행 시 어떤 테스트를 돌려야 하는지 고르는 기준표다.
>
> **갱신 규칙 (중요)**: 코드가 업데이트되어 **새 E2E를 추가하거나 기존
> 테스트를 바꿀 때마다 이 문서도 함께 갱신**한다. 각 배치 작업의
> 커밋에 테스트 파일과 이 표의 변경을 같이 담는다. (feature 문서의
> "검증: E2E eNN" 문구와 짝을 이룬다.)
>
> **★ 번호는 겹치면 CI 가 막는다** (2026-09-04). 번호를 손으로 잡는데
> **동시에 열린 PR 은 서로를 못 봐서**, 병합 순서에 따라 같은 번호를
> 둘이 가져간 적이 세 번 있다(e2e186·e2e188·e2e189). 앞의 둘은 아무도
> 못 알아채고 `main` 에 들어갔다. 그래서 CI 의 `catalog` 잡이 표 행의
> 번호 중복을 검사한다.
>
> 행을 쓰기 **직전에** 다음 빈 번호를 다시 본다 — 작업을 시작할 때 잡은
> 번호는 그 사이에 남이 가져갔을 수 있다.
>
> ```bash
> grep -o '^| e2e[0-9]\+' docs/05-implementation/test-catalog.md \
>   | grep -o '[0-9]\+' | sort -n | tail -1
> ```
>
> 이미 겹쳤다면 **다른 문서가 참조하지 않는 쪽**을 옮긴다 — 교차 참조를
> 안 건드린다: `grep -rn "e2eNNN" docs/ | grep -v test-catalog`
>
> (갱신 이력의 `N차`는 예전부터 겹친 것이 여럿 있어 검사하지 않는다.
> 번호만 유일해야 한다.)

---

## 1. 개요

- **도구**: Playwright(Chromium) — 실제 브라우저에서 앱을 구동하고
  DOM·SVG 좌표를 실측하는 통합 테스트. 단위 테스트가 아니라 **사용자
  시나리오 재현** 방식이다.
- **실행 환경**: 개발 서버(`apps/frontend`, Vite) + 헤드리스 Chromium.
  테스트 스크립트는 세션 스크래치패드에 `eNN.cjs`로 보관한다(저장소에
  커밋하지 않는 개발 자산 — 산출물은 이 카탈로그와 feature 문서의 검증
  문구).
- **검증 데이터**: 합성 입력 + **로컬 전용 실제 파일**(was.md,
  ubuntu-wp.html 352노드 WordPress 가이드, ChatGPT 대화 내보내기 등)로
  실사용 시나리오를 재현한다. 실제 파일은 **저장소에 커밋하지 않는다**
  — 저장소의 적합성 코퍼스(packages/emm-parser/conformance)는 전량
  합성본이다(2026-08-04 실문서 3종 합성 교체).
- **판정 방식**: 각 테스트는 `PASS/FAIL` 체크를 출력하고 하나라도
  실패하면 비정상 종료한다. 좌표·색상·개수를 **실측**해 비교한다
  (스냅샷 이미지가 아니라 계산값 단언).

---

## 2. 영역별 테스트 목록

각 행: **테스트 ID · 대상 기능 · 핵심 검증 항목 · 관련 feature 문서**.

### 2.1 노드 편집·인디케이터·부분 강조

| ID | 대상 | 핵심 검증 | 문서 |
|---|---|---|---|
| e2e355 | **맵 내장 MD 첨부 → 웹 편집기 (opener 다리)** (2026-10-31 사용자 보고 — pro-dev 에서 내장 `.md` 를 누르면 편집기가 아니라 `blob:` 원문 탭) | 단위 `src/utils/mdEmbedBridge.test.ts`(test:unit 체인) **31 PASS** — ①주소 `/md-editor/?src=opener&key=<노드id>~<첨부id>&name=` 세 키뿐·해시(토큰) 없음·이름의 `#`·`&` 안전 ②data URL ↔ 문자열(UTF-8 한글·이모지·BOM 제거·퍼센트 인코딩·원래 MIME 유지·200KB 청크 btoa 왕복) ③한도 2MB·맵 합계 10MB(옛 내용 빼고 셈) ④hello→load(readOnly 포함), save→맵 반영→saved ok, targetOrigin=앱 origin, **다른 origin·다른 키·모양 틀린 메시지 무시**, 읽기 전용 save 거절 ⑤한도 초과 save → `ok:false`+한국어 이유·맵 그대로 ⑥첨부가 사라지면 load 안 보냄. **되돌려 깨지는지**: 답장 targetOrigin 을 `"*"` 로 → 1 FAIL, origin 검사 제거 → 5 FAIL. 편집기 사본은 `okpojung/markdown-editor@b816552` 의 `index.html` 과 바이트 동일(`cmp` · sha256 `a06fe45f…`). 맵 반영은 `replaceEmbeddedAttachment`(같은 항목, url·size 만 — 되돌리기 한 단계·자동저장 대상). **브라우저 e2e 는 하지 못했다** — 이 세션은 npm 레지스트리·jsDelivr CDN 이 막혀 프런트를 띄울 수 없었다. 타입 검사·빌드는 CI, 실물은 dev 배포 확인(번들의 `src=opener`·편집기의 `emmOpener`) | attachment-storage.md §7.5 · public/md-editor/README.md |
| e2e353 | **MD 첨부 → 웹 마크다운 편집기 새 탭** (2026-10-31 사용자 요청) | 단위 `src/utils/mdEditorUrl.test.ts`(test:unit 체인) **15 PASS** — ①`.md`·`.MARKDOWN` 은 마크다운, `.pdf`·`.mdx`·이름 없음은 아님 ②주소 = `/md-editor/?att=&api=&name=` 세 키뿐, `api` 끝 `/` 제거, 이름의 `#`·`&` 가 쿼리를 깨지 않음 ③**토큰은 쿼리에 없고 해시 `#t=` 에만**, `access_token` 쿼리 안 씀 ④토큰 없으면(dev 인증) 해시도 없음. **되돌려 깨지는지**: 토큰을 `&t=` 로 쿼리에 붙이는 변이 → 5 FAIL. 편집기 사본은 원본 커밋 `38d2f32` 의 `index.html` 과 바이트 동일(`cmp` · sha256 `c56da07a…`), LICENSE 고지 원문 동일(`diff`). **브라우저 e2e 는 하지 못했다** — 이 세션에서 npm 레지스트리가 막혀(`ENOTFOUND`·프록시 403) 프런트 의존성을 설치할 수 없었다. 타입 검사·빌드(`dist/md-editor/` 포함)는 CI 로 확인. 저장(`PUT …/content`)은 백엔드 별도 PR | attachment-storage.md §7.4 · public/md-editor/README.md |
| e2e18 | 부분 강조(마크) | 하이라이트 인접 tspan 글자 겹침 0(실측)·툴바 토글 해제·툴바 버튼 ≥26px | 03-node-indicator |
| e2e28 | 사진 노드 드래그 | 네이티브 드래그 고스트(주황 창) 차단 + 이동은 정상 | 02-node-editing |
| e2e35 | 마크가 줄바꿈에 걸침 | 강조 구간 밀림 버그 수정(에디터+뷰어) | 06-node-rendering |
| e2e51 | 형광펜 다크 시인성 | ==하이라이트== 구간 글자 = 진한 고정색(#1F1B16)·노란 띠 유지(에디터·뷰어 라이트/다크 동일) | 06-node-rendering |
| e2e344 | **표 셀 줄바꿈 = `<br>`** (2026-10-15 사용자 요청: "표 셀 줄바꿈 해줘" — 그 전 질문 "GFM 표 셀 안을 줄바꿈할 수 있나") | **왜 `<br>` 인가** — GFM 표는 줄 하나가 곧 한 행이라 셀 안에 진짜 줄바꿈을 넣을 길이 없다. GitHub 이 안내하는 표기가 `<br>` 이라 그것을 쓴다(우리가 다른 표기를 만들면 같은 mmd 가 GitHub·VS Code·Obsidian 에서 깨져 보인다). **원문은 `<br>` 그대로 두고 보여 줄 때만 나눈다**: `mdTable.cellLines/cellFromLines`(`<br>`·`<br/>`·`<br />`, 대소문자 무관) · 열 폭 = **가장 긴 줄** · 행 높이 `rowHs[]` = 그 행에서 줄이 가장 많은 셀 기준 `줄수×lineH+6`(`lineH=cellFs+4`) — **한 줄 행은 예전 `cellFs+10` 과 같은 값**이라 기존 맵의 표가 한 픽셀도 안 움직인다 · `rowTop()`·`cellLineY()`(행 안 세로 가운데). 고친 자리 여덟: 캔버스(`NodeRenderer` 줄마다 `<text>`) · 아웃라인/칸반(`RichTextHtml` `<br>` 요소) · 노트 표(`NoteTagTab`) · 노트 뷰어 팝업(`NoteViewerPopover`) · HTML 뷰어(`exportHtml` 의 `cellLines2`·`rowHOf2`·`rowTop2`·`cellLineY2`·`appendCellLines` — 측정식이 에디터와 다르면 표가 박스를 넘친다) · 표 팝업(`TableDialog` 셀 입력칸을 **여러 줄 textarea** 로, Enter=셀 안 줄바꿈 / Ctrl+Enter=확인, `cleanCell` 이 `<br>` 로 저장) · 복사 ⧉(HTML 은 `<br>`, **TSV 는 공백** — 엑셀이 다음 행으로 읽는다) · mmd 왕복(글자 그대로 통과). **검증** — 단위 `tableDialog.test.ts` **+12항목**(한 줄 표 22/44 불변 · `<br>` 행만 38 · `rowTop` 누적 · 두 줄 간격=lineH·행 가운데 · 열 폭 52→32 · `\|` 와 함께) · `noteTable.test.ts` **+3** · `importMapFile.test.ts` **+3**(내보낸 MD 한 줄 · 되읽은 노트 표에 `<br>` · 두 번째 내보내기 동일) — 프런트 단위 **705 PASS**. **브라우저**(vite + 크로미움) — 커밋한 `scripts/doc-shots/guide03-table-br.mjs` **13항목 PASS**(캔버스 기하·팝업 textarea/Enter·MD 보기·아웃라인·노트 표·노트 뷰어 팝업, 가이드 그림 2장을 같은 실행에서 찍는다) + 커밋하지 않은 e2e **18항목 PASS**(위와 겹치는 것 + **HTML 내보내기 뷰어**: 맵 SVG 두 줄·리터럴 없음, 뷰어 아웃라인, 뷰어 노트 패널 + **MD 내보내기** 원문 `50,000원<br>부가세 포함`·셀 안 줄바꿈이 행으로 새지 않음). **되돌려 깨지는 것까지** — 같은 e2e 를 고치기 전 코드에 돌리면 **4 PASS / 14 FAIL**(셀에 `<br>` 이 글자로 보이고 표 높이 42 그대로, 팝업 셀은 `INPUT`) | 04-node-content §14.6-a · markdown-export §1.5 · 가이드 03 「표」 · 가이드 05 |

### 2.2 붙여넣기·기사 사진

| ID | 대상 | 핵심 검증 | 문서 |
|---|---|---|---|
| e2e38 | 기사 붙여넣기 사진 위치 | 이미지가 문단 사이 원위치 보존·지연로딩 자리표시자(1px gif→data-src) 복원 | 04-node-content |
| e2e39 | ThinkWise식 붙여넣기 | 선택+붙여넣기 = 하위 노드에 모두, 노트 분리 없음·클립 배지·편집 중 붙여넣기 | 02-node-editing |
| e2e40 | 노드 텍스트 중간 인라인 사진 | 사진이 텍스트 줄 사이 원문 위치·노드 높이 확대·개별 제거·뷰어 파리티 | 04-node-content |
| e2e41 | 기사 사진 다운로드 내장 | CORS 허용=data URL 내장 / 차단=원본 URL 폴백, 원문 위치 보존 | 04-node-content |
| e2e324 | **그림만 붙여넣기 = 선택 노드의 첨부** (2026-10-01 사용자 요청 — 캡처를 Ctrl+V 하면 하위 노드 사진이 아니라 선택 노드의 📎 첨부로) | 구성: 프런트 단위(`pasteIntent.test.ts`, `test:unit`) **15항목** — ①그림만 → `attach-image` ②그림+공백 → 첨부 ③그림+글자 → `child-node` ④글자만·기사 사진만 → 하위 노드 ⑤표+그림 비트맵 → 하위 노드(표 우선 규칙 유지) ⑥빈 클립보드·공백만 → `nothing` ⑦이름 `image.png`·빈 이름·`blob.webp` → `캡처-YYYYMMDD-HHMMSS.<확장자>`(jpeg→jpg · svg+xml→svg · mime 없음→png), 진짜 파일 이름은 지킨다. `Canvas.handlePaste` 는 `attach-image` 면 `addNodeAttachment(selectedId, {kind:'file', url: attachFileWithProgress})` — 드롭과 같은 길. **첨부 탭 단추 「📋 첨부파일로 이미지 붙여넣기」**(사용자 제안) — 단위(`clipboardRead.test.ts`) **14항목**: ①png+html 항목 → 그림 1개 ②같은 그림 두 형식 → png 우선 ③글자만·빈 클립보드 → 빈 배열 ④항목 2개 → 2개 ⑤오류 문장(권한 거부·그림 없음·그 밖) ⑥첨부 종류 `attachmentKindFor`(png→file · mp3→audio · mp4→video · pdf→file) · `isImageFileName`. **업로드 뒤 같은 문서 확인**(Codex #603) — `documentStore.docEpoch` 가 문서 경계(`asDocumentSwap`)마다 +1, 업로드 전후가 다르면 붙이지 않고 알린다(붙여넣기·드롭·첨부 탭 세 길). 단위(`docEpoch.test.ts`) **5항목**: ①숫자 ②맵 열기(resetHistory) +1 ③같은 문서 편집 그대로 ④resetHistory 없는 loadMap 그대로 ⑤다른 맵 또 +1. **사용자 실측(10-01, pro-dev)** — 그림만 + 선택 → 📎 첨부 OK · 글+사진 기사 + 선택 → 하위 노드 내용 OK · 편집 중 Ctrl+V → 그 노드 내용 OK. **한계(정직하게)** — 자동 브라우저 e2e 는 이 컨테이너에 프런트 의존성(npm 403)이 없어 못 돌렸다. CI 의 type-check·build·`test:unit` 이 검사한다 | 02-node-editing.md §5.2 「그림만 붙여넣기」 · user-guide 03 「사진·기사 붙여넣기」 · `pasteIntent.ts` |
| e2e325 | **문서함 📊 대시보드 구역 · 연결 주소 줄 + 노드를 내용째 추가** (2026-10-01 사용자 요청: "내 문서에서 대시보드맵을 퍼블리싱에 넣지 말고 대시보드 구분을 따로 — 제대로 연결될 퍼블리싱 URL 을 제공" · "노드 추가 시 노드 자체만이 아니라 노드 내용까지 포함" — 22-dashboard.md v3.4 §4.2 · §7) | **코어**: `MapBrowser.tsx` — `viewMode==='dashboard'` 판정 하나로 `📊 대시보드 (N)` 구역(내 트리 아래 · 퍼블리싱 위, 진짜 폴더 아님 — 되돌리면 원래 폴더), 머리글 "N개가 연결 주소로 열려 있습니다", 맵마다 `DashLinkRow`(링크 공개 = `…/p/{id}?embed=1` + 주소 복사·iframe 코드·열어 보기 / 보관 = 취소선 + 다시 열기 / 없음 = [🔗 연결 주소 만들기] → `publishMap(…,'public')`). **검증은 유료 저장소 PR 검사**(`dashboard.ui.e2e.mjs` 가 이 코어를 `CORE_SHA` 로 얹어 띄운다 — 유료 기능이 있어야 대시보드맵이 생긴다): 구역 순서(DOM 순서 대시보드 머리글 < 이 맵 < 퍼블리싱 머리글) · 연결 줄 `data-state` none → 만들기 → open · 서버 publish-status public·미진열 · 표시 주소가 `/p/{publishId}?embed=1` · 링크를 열어도 대시보드 구역에 그대로 · 단추 3개 · 보관 → 🔒 · [다시 열기] → **같은 주소** — **UI 49 PASS**(노드를 내용째 추가하는 유료 쪽 항목은 유료 카탈로그) · HTTP 110 PASS · 프런트 tsc·vite 빌드. 가이드 13 스크린샷 2장(문서함 · 카드 ③)이 같은 실행에서 나왔다 | 22-dashboard §4.2 · §7 · 가이드 13 §2 · §6 · §7 |
| e2e326 | **대시보드 공개 화면 — 갱신 표시를 위쪽 막대로(⟳·간격) · 문서함 연결 주소 줄 뺌** (2026-10-01 사용자 요청: "연결 주소 줄은 필요 없다 — 퍼블리싱 아이콘에서 다 본다" · "링크로 열었을 때 시간·연결 상태를 대시보드맵을 열었을 때와 똑같이 상단에, 리프레시 간격 설정도 같이" — #606, 22-dashboard.md v3.5) | **코어**: `PublicMapPage` — 왼쪽 아래 배지 대신 뷰어 머리말 위 34px `public-dashboard-bar`(머리말과 같은 색, `--viewer-dash` 만큼 iframe 을 내림), 알약 `🟢 지금 시각 · ⟳ · [끔/10초/30초/1분/5분]` — 간격은 에디터와 같은 `emm.dash.interval`, 끔이면 스스로 묻지 않고 ⟳ 로만, ⟳ 는 표식과 상관없이 다시 받음. `MapBrowser` — `DashLinkRow`(e2e325) 제거, 📊 대시보드 구역은 그대로. **검증은 유료 저장소 PR 검사**(포털 흉내 페이지 안 iframe): 막대 맨 위 = 끼운 iframe 맨 위 · 막대 아래 = 뷰어 맨 위(±2px) · ⟳ · 간격 기본 10 · 시계가 흐름 · 스스로 갱신 10.3초 · 간격 끔 → 값을 바꿔도 12초 그대로 → ⟳ 로 바로 · `emm.dash.interval=0` 기억 · 문서함에 연결 줄 0개 — **UI 49 PASS** · HTTP 110 PASS. 가이드 13 그림 2장(문서함 · 사내 포털 iframe) 다시 찍음 | 22-dashboard §4.2 · §4.7 · 가이드 13 §2 · §7 |

### 2.3 캔버스·레이아웃·선택

| ID | 대상 | 핵심 검증 | 문서 |
|---|---|---|---|
| e2e19 | Pan·러버밴드·방사형 이동 | Pan 모드 분리·다중선택 일괄스타일·좌우 이동·맞춤 +버튼 | 10-canvas / 11-selection |
| e2e20 | 방사형·양쪽 반대쪽 이동 | 빈 공간 드롭 = 새 1레벨 브랜치, 같은쪽 드롭은 취소 | 08-layout |
| e2e21 | 좌우 이동 안내·레벨 표기 | "왼쪽 이동" 배지·중심=1레벨 표기·드롭존 동기 회귀 | 08-layout |
| e2e22 | 반대쪽 형제 드롭존 | 상/하 드롭 = 그쪽 side로 이동(우↔좌, 3레벨→좌 형제) | 08-layout |
| e2e23 | 도형·테두리·시간배치 | 도형 4종(화살◀▶·원통·별)·테두리 이중선·시간배치 레이아웃 | 05-node-style / 08-layout |
| e2e30 | 맵설정·최소줌·표 마크 | 노트 인라인 강조 팝업·194노드 전체 맞춤·표 셀 마크·레벨별 맞춤/도형·우클릭 임시 Pan·최소줌 2% | 10-canvas |
| e2e42 | 방사형·양쪽 배치 버그 | MD 불러오기 후 좌·우 모두 배치·한쪽 레이아웃 종전대로·저장 side 존중 | 08-layout |

### 2.4 칸반

| ID | 대상 | 핵심 검증 | 문서 |
|---|---|---|---|
| e2e24 | 칸반 편집 | 카드 드래그(서브트리 포함)·강조 툴바·사진 붙여넣기·아웃라인 분할·카드 추가 | 09-kanban |

### 2.5 접기/펼치기·접힘 칩

| ID | 대상 | 핵심 검증 | 문서 |
|---|---|---|---|
| e2e26 | 뷰어 접기 토글 위치 | ①진행트리 = 토글 전부 아래 ②기본 맵(노드별 오버라이드 포함): **'모두 접기' 후 에디터 칩 방향 분포 = 뷰어 칩 방향 분포**(최근접 노드 rect 기준 1:1 파리티 — 뷰어 칩은 별도 칩 레이어 g.mm-toggle, open 토글 제외) + 좌·우 존재 + 유효 방향만. B4 현행화(2026-07-31): 옛 "전부 좌/우" 고정 기대를 파리티 기반으로 교체 — 샘플 맵이 바뀌어도 유효 | 03-node-indicator |
| e2e45 | 접기 3건 | 토글 전부 하단(트리·오른쪽)·모두 접기/펴기(2레벨)·뷰어 재배치 | 03-node-indicator |
| e2e46 | 접힘 칩·줌 | 칩 자리 확보·숨은 노드 수 표시(에디터·뷰어)·최상위 레이어·줌 5%·직접 입력·1:1 | 03-node-indicator / 10-canvas |
| e2e46b | 칩 다른 레이아웃 | 방사형·오른쪽/트리·아래 칩 숫자·겹침·최상위 | 03-node-indicator |
| e2e49 | 방사형·양쪽 모두 접기 백지 | layoutBlock depth 누락 수정·JS 오류 0·좌우 분할 유지 | 20-export |
| e2e49b | 뷰어 레이아웃 전수 스윕 | 8개 레이아웃 × 전 조작(접기/펴기·토글·fit·검색·다크) pageerror 0 | 20-export |

### 2.6 내보내기·불러오기 (MD/HTML/ZIP)

| ID | 대상 | 핵심 검증 | 문서 |
|---|---|---|---|
| e2e319 | **대시보드맵 — 코어의 규칙과 자리** (2026-09-30 사용자 승인 "이대로 진행", 22-dashboard.md v3.1. 알맹이(변수·ops·열쇠·화면)는 유료라 그 e2e 는 **pro 카탈로그**에 둔다) | 구성: API 단위 `test/dashboard-rules.test.mjs` **22항목**(CI `test:dashboard`) — 일반맵→대시보드: 통과 · 기능 꺼짐 `DASHBOARD_FEATURE_OFF`(이유 문장 실음) · 퍼블리싱 등록(공개·보관) `DASHBOARD_PUBLISHED` · 협업맵 `DASHBOARD_COLLAB` · 겹친 노드 ID `DASHBOARD_DUP_IDS`(셋까지 보여 줌) / **되돌리기는 언제나** — 기능이 꺼져도 · 퍼블리싱 등록돼 있어도 / 대시보드인 채 협업맵 → 막음 · 풀면서 협업맵 → 됨 · 이미 대시보드면 기능 재검사 안 함 / 저장 잠금 `DASHBOARD_LOCKED`(일반맵·칸 없는 옛 행은 안 막음) / 겹친 ID 찾기 — 깊은 자식 · **둘째 중심** · 저장된 문서 모양 `{map:…}` · 이상한 문서에 던지지 않음. **연결** — `MapsService.update` 가드(무거운 검사는 정말 들어갈 때만), `saveDocument` 403(자동저장·MCP·직접 호출 모두 같은 문), `getDocument` 의 `dashboard` · 편집 잠금 안 잡음 · `ProContract.renderDashboardDoc?`(실패해도 원문으로 연다), 목록 `viewMode`, `PublishService` 가 대시보드맵 퍼블리싱 거절. 화면 — 문서함 `📊 대시보드맵`(퍼블리싱 다음 순위) · 공유·퍼블리싱 단추 자리 비움 · `mapSession` 읽기 전용 + **화면 편집 잠금**(`setViewerLocked`, 서버발 교체는 통과) · `@pro` 자리 둘(`ProDashboardToggle` · `ProDashboardLive`) · 스텁은 **되돌리기 단추만**(`DashboardRevertButton`). **한계(정직하게)** — 이 세션은 npm 저장소가 정책(403)으로 막혀 API·프런트 전체 빌드·타입체크를 돌리지 못했다. 규칙 파일만 전역 `tsc` 로 컴파일해 22/22 를 확인했고, 나머지는 CI 가 검사한다. 실물은 pro 가 붙은 dev 에서 사용자와 확인한다 | 22-dashboard.md §4 · §5 · §7 · §8 |
| e2e320 | **읽기 전용 배지가 도구줄 끝 단추를 밀어내지 않는다** (2026-09-30, 대시보드맵 pro 화면 시험이 잡았다) | **원인**: 읽기 전용 배지는 이유 문장을 통째로 한 줄에 그렸다(`nowrap`, 폭 제한 없음). 대시보드 문구("… 프로그램이 내용을 바꿉니다 (고치려면 일반맵으로 되돌리세요)")가 배지 하나로 약 480px 을 먹어, 1400px 창에서 도구줄 끝의 [📊 일반맵으로 되돌리기]·저장·닫기가 **화면 밖**으로 밀렸다(Playwright: `element is outside of the viewport` 로 30초 클릭 실패). **수정**: 배지 최대 폭 300px(아이콘 모드 150px) + 말줄임, 전문은 툴팁 · 대시보드 문구를 짧게 · 툴팁이 모든 이유에 "다른 세션에서 편집 중" 이라고 적던 것을 이유별로. **검증**: pro PR 검사의 화면 시험(코어 이 커밋을 `CORE_SHA` 로 얹어 빌드, 1400×860) — 수정 전 20/21(되돌리기 클릭 실패) → 배지 폭만 묶었을 때도 여전히 넘침(스크린샷) → **도구줄이 실제로 넘치는지 재서 줄이도록**(`TopToolbar` layout effect, scrollWidth>clientWidth 면 compact→iconOnly) 고친 뒤 되돌리기 1200 · 닫기 1286 ≤ 1400 — 화면 시험 **26/26 PASS** | 22-dashboard.md §4.3 · user-guide 13 |
| e2e321 | **대시보드맵을 사내 시스템에 붙이는 링크** (2026-09-30 사용자 요청: "지식창고가 아니라 사내시스템 첨부·하위 페이지용 퍼블리싱 URL" — 22-dashboard.md v3.3 §4.7) | **결정**: 새 공유 링크를 만들지 않고 **기존 퍼블리싱을 연다** — 퍼블리싱은 이미 "링크를 아는 사람만"(링크 공개 + 지식창고 미진열)이 기본이고, 스냅샷이 아니라 저장된 문서를 그대로 내준다. 열림 조건(`openWhere`)을 두 벌 두지 않는다. **규칙**(코어 단위 `dashboard-rules` **26 PASS**, 22→26): 링크로만 퍼블리싱한 맵 → 대시보드 **통과** · 진열·판매 중이면 `DASHBOARD_PUBLISHED`(무엇을 하면 되는지 말함) · 되돌리기는 언제나 · 진열 `DASHBOARD_NO_LISTING` · 판매 `DASHBOARD_NO_PRICE` 문장. **연결**: `PublishService` — 대시보드 퍼블리싱 허용 · `setListed(true)`/`setPrice` 409 · `status.dashboard` · `getPublished` 가 `renderDashboardDoc` 로 **채운 문서** + `dashboard`·`stamp` · 새 `GET /published/{id}/stamp`(문서 시각 \| 변수 표식, **값 없음**, 본문과 같은 열림 조건) · `ProContract.dashboardStamp?`. 화면 — 공개 화면(`PublicMapPage`)이 대시보드면 10초마다 stamp 를 묻고 바뀌었을 때만 다시 받음(탭 숨으면 멈춤, 404 면 "링크가 닫혔습니다") · `?embed=1` 은 돌아갈 막대 없음 · 왼쪽 아래 `🟢 📊 시각` · 퍼블리싱 창에 **📊 사내 시스템에 붙이기**(iframe 코드·머리말 없는 주소 복사, 지식창고·값 줄 숨김) · 비공개로 돌려도 대시보드 탭 잠금 유지 · 문서함 `📊 대시보드맵 🔗/🔒`, 줄에 🌐 단추, 지식창고 단추 없음 · 읽기 전용 문구는 대시보드가 먼저. **HTTP·화면 e2e 는 pro 카탈로그**(pro-e2e34 — 유료 모듈이 있어야 채움·표식이 돈다) | 22-dashboard.md §4.7 · 27-publish-share.md 부록 · user-guide 13 §7 |
| e2e318 | **자리표시 사진 주소가 MD 불러오기를 영원히 멈추게 하던 것** (2026-09-30 사용자 보고: 같은 mmd 를 [MD 파일 불러오기] 하면 "⚠ 사진을 가져오지 못해 원본 주소만 남겼습니다 — getaddrinfo ENOTFOUND …" 만 뜨고 맵이 열리지 않는다) | **원인** — 우리 문서를 담은 맵에는 `![](https://…png)`·`![배경](https://...)`·`![대체](http URL)` 같은 **자리표시 주소**가 본문에 있다(파일 1856·20959·28510·43681행). `resolveRemoteImages` 가 그 주소로 사진을 받으러 가면 서버는 `ENOTFOUND`(그 안내가 사용자가 본 것), 이어서 브라우저 `fetchImageAsDataUrl` 의 canvas 경로가 `new Image()` 에 `ERR_INVALID_URL` 주소를 넣는데 **onload·onerror 어느 쪽도 오지 않고 시간제한도 없어** 약속이 영원히 안 끝났다 → `loadMap` 이 호출되지 않는다. **고침** — `utils/imageUrl.ts` `isFetchableImageUrl`(http(s) + `new URL` 파싱 + 호스트에 글자)로 `remoteImages`·`importRemoteImage`·`fetchImageAsDataUrl` 입구에서 자리표시 주소를 걸러 **링크(🔗)로만 남기고**(서버에도 묻지 않는다 — 안내도 뜨지 않는다), `imageSize`·canvas 경로 `<img>` 로드에 8초 시간제한. **재현·확인** — 문서함 ▸ `+ 새 맵` ▸ MD 파일 불러오기에 사용자 파일을 넣는 브라우저 스크립트(vite + 크로미움, `setInputFiles`): 수정 전 **160초 뒤에도 안 열림**(CDP 프로파일: `resolveRemoteImages` 대기) → 수정 후 dev 모드 68초에 열림(2,847노드를 dev 모드로 여러 번 그리는 시간 — 프로덕션 빌드는 아래). 단계 계측: 파싱 114ms · 사진 정리 37ms(링크 4) · loadMap 122ms. 단위 `imageUrl.test.ts` **9항목**(보통 주소·포트·`https://…png`·`https://…`·`https://...`·`http URL`·상대 경로·data URL·빈 문자열). ★ 함정: `embedImage.ts` 를 고치면 HMR 이 스토어를 두 벌로 만들어 `page.evaluate` 가 옛 스토어를 읽는다 — vite 재시작 | user-guide 08 · e2e317 |
| e2e317 | **코드 안의 ``` 를 살려 내보내고 되읽는다 + .md 를 HTML 로 오판하지 않는다** (2026-09-29 사용자 보고: 2,847노드 "easymindmap docs — GitHub 연동" 맵의 mmd 를 [MD 파일 불러오기] 하면 "뷰어 HTML 이 아닙니다" 로 거절, 억지로 읽으면 중심주제 209개·노드 1,521개) | **원인 두 가지** — ① `NewMapPanel` 이 본문 어디든 `id="easymindmap-map"` 이 있으면 HTML 로 봤는데 우리 문서를 담은 맵은 노트에 그 글이 있다. ② 용어집 노트의 코드블록이 ```` ```emm … ``` ```` 예시를 품고 있는데 내보내기가 같은 세 개 백틱으로 감싸 안쪽 ``` 이 바깥 펜스를 먼저 닫았다(첫 어긋남은 파일 320행) → 뒤의 코드가 본문으로 새어 `# 프로젝트 A` 같은 줄마다 중심이 생겼다. **고침** — ① `looksLikeHtmlFile(name, text)`: 확장자 .html 이거나 내용이 `<!doctype html`·`<html` 로 **시작**할 때만(첫 글자 `<` + 뷰어 id 도 허용). ② 파서 `fence.ts`(`openFence`·`isClosingFence`·`fenceFor`·`fencedBlock`): 여는 펜스의 백틱 수를 기억하고 같거나 긴 백틱만의 줄만 닫는 펜스로; 직렬화 세 곳(노트 코드·노드 본문 코드·pushBodyBlocks)과 `splitNodeBody` 가 코드 안의 가장 긴 백틱 줄 +1 길이로 감싼다. API 복사본 동기화 목록에 `fence.ts` 추가. **검증** — 파서 `test/nested-fence.test.ts` **16항목**(긴 펜스 안 ``` 은 코드 · 중심 수 · fenceFor 3/4/5 · 왕복 뒤 노트 본문·언어·두 번째 내보내기 동일 · 노드로 배치도 같음) · 프런트 `importMapFile.test.ts` ④ **7항목** 추가(합계 23) · **사용자의 실제 파일**(2.3MB, 44,834행)을 새 파서로 읽으면 **중심 1 · 노드 2,847 · 가지 12**(HTML 내보내기의 원본 맵과 같다; 예전 파서는 중심 209). 회귀: 파서 단위 246 · 프런트 `tsc -b`·unit 통과 · API `tsc`·`test:mcp` 통과 · `check:emm` 일치. **알아 둘 것** — 이미 내보낸 옛 파일도 새 파서로는 바르게 읽힌다(안쪽 ```` ```emm ```` 줄에 info 가 있어 닫는 펜스가 아니다) | emm-spec §3.3 · markdown-export §1.6 · user-guide 08 |
| e2e25 | 내보내기/불러오기 왕복 | HTML 메타데이터 복원·MD 본문 수정 반영·일반 MD 파싱·사진 있으면 ZIP | 20-export / 21-import |
| e2e27 | 첨부 왕복 | 첨부 드롭→MD=ZIP·작은 첨부 인라인(data URL)·ZIP 직접 불러오기 복원 | 20-export |
| e2e29 | 실파일 완전 변환 | 실사용 보고서형 MD(로컬 전용, 저장소 미포함): 절 순서·전체 견출·머리말→루트 노트·문단/표/인용/코드·넘침 0 | 21-import |
| e2e31 | 다중 파일 변환 | 5개 파일 공통 불변식(변환 성공·링크 원문·표 마크 없음)·개별 규칙 | 21-import |
| e2e32 | 구조 규칙·템플릿·굽기 | was.md 절/자식/불릿·새 맵 메뉴·라이브러리 템플릿·레벨 레이아웃 복원·뷰어 정렬 | 21-import / 22(구 번호) |
| e2e47 | 기본 템플릿 | 트리-진행트리맵 골격·MD 메타데이터 레벨별 layoutType·목록 첫 항목·시작 | 21-import |
| e2e261 | **빈 노드 MD 왕복 — 이름 없는 노드가 사라지지 않는다** (2026-09-15, 사용자 요청서) | 구성: `packages/emm-parser` `test/empty-node.test.ts` **13항목** + `apps/frontend` `src/utils/importMapFile.test.ts` **8항목**(Vite SSR 러너 `scripts/run-vite-test.mjs`). **버그** — 앱은 2026-08-05 부터 글자를 모두 지운 노드를 저장하는데, 내보내기가 `## `(행 끝 공백)로 쓰고 파서는 `^#{1,6}\s+(.+)$` 만 견출로 봐서 ①빈 노드가 사라지고 ②그 하위가 한 단계 올라가며 ③7레벨 이상은 `###` 이름의 노드가 됐다(재현 스크립트 before/after 는 PR 본문). **고침** — 내보내기: 빈 제목은 `##` / `-` 만(행 끝 공백 없음); 불러오기: `##` · `## `(옛 파일) · `## #`(닫는 기호만) · `-` 만 있는 항목을 **이름 없는 노드**로(`attach(…, allowEmpty)`), 사전 스캔(h1Mode)·닫지 않은 emm 블록 끊기(`parse.ts`·`declaration.ts`)도 빈 견출을 견출로. 코드 펜스 안은 그대로 제외. **메타데이터 왕복** — 스타일·노트가 다른 빈 노드 2개 사이에 이름 있는 노드를 끼워 `serializeEmm → parseMarkdownMapFile` 로 돌렸고, 같은 키 `''` 를 순서대로 소비해 **스타일·노트가 뒤바뀌지 않았다**. **되돌려 깨지는 것 확인** — 파서 수정만 되돌리면 13항목 중 11 FAIL. 회귀: 적합성 13/13 · 파서 단위 136 · API `test:mcp` 전부 통과 · `sync:emm --check` 일치. **함정** — `importMapFile` 은 모듈 사슬(`embedImage → apiClient → supabaseAuth`)에 `import.meta.env` 가 있어 tsx 로 못 돈다 → Vite `ssrLoadModule` 러너를 두고 `test:unit` 에 그 줄로 등록했다. **범위 밖** — "(제목 없음)" 흐린 표시, 리스트 항목이 견출로 바뀌는 문제, 이름이 `#` 인 노드(`## #` 로 나가 빈 노드로 읽힘 — 이스케이프는 표준 정렬 때) | emm-spec §3.1·§5.4 · markdown-export §1.1·§2 · e2e226 |
| e2e262 | **리스트 항목 MD 왕복 — `- 항목` 이 `### 항목` 견출로 바뀌지 않는다** (2026-09-15, 사용자 지적 — 내보낸 파일을 다시 불러온 화면) | 구성: `packages/emm-parser` `test/list-form.test.ts` **19항목** + `apps/frontend` `src/utils/importMapFile.test.ts` 에 **4항목** 추가(합계 12, Vite SSR 러너). **버그** — 파서는 `- a`/`- b` 를 견출의 하위 노드로 읽는데, 내보내기는 깊이만 보고 `### a`/`### b` 로 써서 왕복 뒤 리스트가 견출로 바뀌었다(7레벨 이상만 `-`). **고침** — 파서가 리스트 출신 노드에 `mdForm: 'list'` 를 남기고(`model.ts`·`parse.ts`), 직렬화(`serialize.ts` walk)가 ①그 노드를 깊이와 상관없이 `-` 로 ②그 하위는 표시가 없어도(앱에서 새로 붙인 노드) 들여쓴 `-` 로 ③같은 형제 묶음에서 견출이 먼저 나왔으면 뒤의 리스트 출신 형제는 견출로(리스트가 견출 뒤에 오면 파서가 그 견출의 자식으로 읽어 구조가 깨진다) 쓴다. 제목뿐인 항목은 빈 줄 없이 붙여 쓴다(`- a`/`- b`). **확인** — ① 왕복 뒤 트리·표시가 같고 두 번 왕복해도 파일이 같다 ② 리스트 아래 새 노드 → 들여쓴 `-` ③ 빈 항목 `-` ④ 견출 뒤 리스트 형제 → 견출로, 형제 관계 유지 ⑤ 리스트→견출→소절 리스트 순서 ⑥ 항목의 링크·노트(`>`)는 'note' 배치에서 노트로 돌아온다(견출과 같은 규칙) ⑦ 7레벨 이상은 예전과 같음. 프런트: 메타데이터 주석이 있는 파일로 다시 읽어도 `enrich` 가 `mdForm` 을 보존해 **두 번째 내보내기도 리스트**. 회귀: 적합성 13/13(스냅숏은 `mdForm` 필드 추가만 — 갱신 전 출력과 diff 로 확인) · 파서 단위 168 · API `test:mcp` 통과 · `sync:emm --check` 일치 · 프런트 `tsc -b` 통과. **알려진 한계** — 'node' 배치에서 항목 바로 아래 인용문은 견출 때와 똑같이 본문 줄로 합쳐진다(앱은 메타데이터로 복원). 순번 항목(`1. `)은 번호를 글자에 품은 채 `- 1. 항목` 으로 나간다(글자는 그대로) | markdown-export §1.2·§2 · emm-spec §4.3 · e2e261 |
| e2e265 | **MD 메타데이터 주석 폐기 — MD 는 본문 + ```emm 선언뿐** (2026-09-15, 사용자 결정 1안: "JSON 에 노드 내용까지 담는 것이 제일 문제, 옛 v1 파일은 폐기해도 된다, 코드를 단순하게") | 구성: `packages/emm-parser` `test/declaration-out.test.ts` **22항목** + `apps/frontend` `src/utils/importMapFile.test.ts` **전면 재작성 16항목**(Vite SSR 러너) + `test/inline-images.test.ts` ③ 갱신. **바꾼 것** — 내보내기: 파일 끝 `easymindmap:v1:BASE64` 주석을 쓰지 않는다. 대신 `declareFromMap`(`emmDeclaration.ts`)이 맵 설정을 `levels:`(레벨별 layout·shape·font, 같은 값이 이어지면 생략) + `map:`(서버 맵 ID)로 되돌려 `buildDeclaration`(`declaration.ts`)으로 첫 헤딩 아래 ```emm 블록에 쓴다(`buildEmmBody(map, images, {declaration, attachmentPaths})`). 첨부는 그 노드 아래 `📎 [이름](files/이름)` 줄로. 불러오기: 메타 판별·`enrich`(텍스트 짝짓기)·`nodeHeadingText` 제거 — 우리 MD 도 손글씨 MD 도 같은 길(본문 파싱 + 선언 → 맵 설정). 파서: `📎` 줄 → 노드(루트 포함)의 첨부, `files/` 상대 경로 사진 → 배치와 무관하게 노드 사진(예전엔 메타가 복원했고 본문에서는 버렸다 — 이제 본문이 유일한 출처), 루트의 `emm` 코드 노트는 다시 내보낼 때 건너뛴다(선언 블록이 왕복마다 늘지 않게). 제거: `serializeEmm`·`buildMetaComment`·`encodeMetaBase64`·`decodeMetaBase64`·`MD_META_RE`·`MD_META_BLOCK_RE`·`withPackagedImagePaths`·`nodeHeadingText`, 적합성 러너의 [M] 메타 왕복 검사, CLI 의 메타 검증. HTML 내보내기의 `#easymindmap-map`(MapFileMeta)은 그대로 — 무손실 형식은 HTML. **확인** — ① `buildDeclaration ↔ readDeclaration` 왕복, template/levels 배타, 빈 선언 ② 선언 블록이 제목 바로 아래, 루트 emm 노트로 보이고 두 번 왕복해도 블록 1개·파일 동일 ③ 첨부 줄: files/ 는 📎, http 는 URL, blob 뿐이면 빠짐, 다시 읽으면 노드의 첨부(루트 포함) ④ 🔗·📎 줄이 노드를 늘리지 않는다 ⑤ files/ 사진이 node·note 배치 모두에서 노드 사진으로(사진 노드가 생기지 않음). 프런트: 레벨별 레이아웃·도형·글자 크기가 선언으로 나가고 맵 설정·노드 layoutType 으로 돌아온다, 리스트 표시·여러 줄 노드가 두 번째 내보내기에서도 유지, 선언 없는 손글씨 MD 도 같은 길. 사용자 시험 파일(8절) 전체: 선언 포함 왕복 후 트리·글자 동일. 회귀: 파서 단위 210 · 적합성 13/13 · API build·test:mcp · `sync:emm --check` · 프런트 `tsc -b` 통과. **알아 둘 것** — 옛 v1 파일의 파일 끝 주석은 무시된다(본문만 읽힘, 스타일 소실). 단일 .md 로는 첨부·사진 바이트가 오지 않는다(ZIP). 노드별 스타일이 필요하면 HTML 내보내기. 2안(성긴 `overrides:`)은 필요해지면 같은 블록에 더한다 | emm-spec §2.1·§3.7·§4·§5.2 · 22-map-file-meta · markdown-export §1.10·§2 · emm-prompt-templates §2.5 · e2e261~263 |
| e2e266 | **여러 중심주제 1단계 — 두 번째 `#` 는 새 중심주제(읽기·배치)** (2026-09-15, mmd 표준 세션 결정: "뿌리는 보이지 않는 노드, `#` 이 둘이면 중심주제 2개" — ThinkWise 플로팅 노드 모양) | 구성: `packages/emm-parser` `test/centers.test.ts` **31항목**(두 번째 `#` → `centers[0]` · 중심별 머리말 노트 · 좌/우 배분 중심마다 · 본문 왕복 후 중심 수·노드 수 보존 · 빈 `#` = 이름 없는 중심(내보낼 때 `#` 만) · `##` 로 시작한 문서 뒤의 `#` · 중심 하나인 문서는 `centers` 없음) + 적합성 코퍼스 **14/14**(신규 `multi-center.md` 중심 3개 · `meeting-h1mode.md` 는 h1Mode 폐기로 중심 4개 스냅숏 갱신, 노드 12→11: `> 인용문` 뒤 `끝.` 문단이 셋째 중심의 머리말 노트가 된다). 프런트엔드는 `tsc` 오류 목록을 변경 전후로 비교해 **새 오류 0**(이 세션은 npm 레지스트리 403 으로 의존성을 못 깔아 vite 빌드·브라우저 확인을 못 했다 — CI 의 type-check·test:unit·build 로 대신 확인). **브라우저 확인(할 일)**: 좌측 [불러오기] 에 `packages/emm-parser/conformance/cases/multi-center.md` 를 넣으면 중심주제1(하위노드1~3) 오른쪽 160px 에 중심주제2(하위노드4~6), 그 오른쪽에 이름 없는 중심이 나란히 보이고 중심 사이에 연결선이 없어야 정상. 둘째 중심의 노드를 클릭·더블클릭해 글을 고치면 저장된다(추가·삭제·이동은 2단계). | 08-layout §23 · emm-spec §3.1 |
| e2e264 | **홈페이지 내용 — 소개 · mmd 표준 · 지식창고** (2026-09-15 사용자 요청: "홈페이지 컨텐츠를 만들어 줘 · 퍼블리싱 대신 좋은 단어") | 구성: **진짜 nginx**(배포 `nginx.conf` 그대로) + **빌드본 dist** + **진짜 크로미움**. **15항목**. **A. 홈 5** 제목 · 메뉴 3 · 특장점 **6장** · mmd 소개 블록 · 예시 코드가 보인다. **B. mmd 표준 5** `/emm` 이동 · **비교표 8행** · mmd 열 · **목표 6개** · ★**출처를 밝힌다**(`§1.1`). **C. 지식창고 4** `/library` 이동 · 제목이 `지식창고` · 부제가 *둘러보세요* · 빈 안내가 `[지식창고에 올린다]`. **D. 반응형 1** ★390px 에서 **가로 스크롤 0** — 비교표를 `overflow-x` 상자에 가뒀다(문서 규칙: 넓은 표는 제 상자 안에서 구른다). **콘솔 오류 0**. **★ 내용은 지어내지 않았다** — 홈의 특장점은 `product-highlights.md`(5가지 약속), mmd 쪽은 `emm-spec.md` §1(배경·목표·비교표)에서 그대로 옮겼다. 비교표 값도 스펙 문서의 표 그대로이고 화면에 **출처를 적어 두었다**. 없는 기능을 적으면 손님이 와서 찾다가 없다는 것을 알게 되는데, 그것이 가장 비싼 거짓말이다. **용어 결정** — 손님에게는 **지식창고**라고 부른다(경로 `/library`). `퍼블리싱맵` 은 내부 용어라 뜻이 안 잡히고 `마켓·스토어` 는 무료뿐인 지금 값부터 연상시킨다. `창고` 의 "넣어 두는 곳" 느낌은 부제 *둘러보세요* 로 덜었다 | apps/site · 27a-paid-publish.md §0.4 ⑵ · product-highlights.md · emm-spec.md §1 |
| e2e269 | **여러 중심주제 3단계 — 아웃라인·검색·칸반·HTML 뷰어·MCP 의 둘째 중심 + `#` 없는 문서의 최상위 항목 → 중심(A-1 ②)** (2026-09-16, #490·#493 후속) | 구성: `packages/emm-parser` `test/centers.test.ts` 31→**48항목**(`##`만 있는 문서 → 첫 `##` 이 첫 중심·맵 이름은 파일 이름·`###` 은 가지·`####` 은 자식·둘째 `##` 은 새 중심·mdForm 없음·왕복 보존 / 목록만 있는 문서 항목마다 중심·들여쓴 항목은 가지 / 순번 절 중심·문단은 머리말 노트 / 항목 뒤 `#` 는 새 중심 / 머리말은 첫 중심 노트) + 적합성 코퍼스 **15/15**(신규 `headingless-centers.md` 중심 3개, `numbered-sections.md` 스냅숏 갱신 19→18: 'Prompt:'·'Response:' 두 중심). 프런트: tsc 오류 전후 비교 **새 오류 0**; 뷰어 인라인 스크립트를 떼어 `node --check` 구문 검사 통과. API: `append-to-map`·`check-items`·`emm-to-doc`·`doc-to-emm` 을 global tsc 로 단독 타입 검사 통과, `sync:emm`. **브라우저 확인(할 일)**: ① 중심이 둘인 맵에서 [아웃라인] — 최상위 행이 둘, 둘째 행에서 ＋자식 → 그 중심의 가지 ② 좌측 [검색] 에 둘째 중심 가지 이름 → 결과에 뜨고 클릭하면 이동 ③ [칸반] — 둘째 중심의 가지도 컬럼 ④ [내보내기 ▸ HTML] 열기 — 중심 둘이 에디터 자리 그대로, 노드 수가 전체, [모두 접기] 뒤에도 둘째 중심이 오른쪽에 ⑤ MCP `append_to_map(parent:"중심주제2")` → 그 중심의 가지, `check_items(nodes:["중심주제2 > 가지"])` ⑥ [불러오기] 에 `## A / ## B` 만 있는 MD → 중심 A·B, [묶기] 로 하나로. | 08-layout §23.2 · emm-spec §3.1 |
| e2e268 | **여러 중심주제 2단계 — 편집: 중심 추가·끌어 옮기기·삭제·묶기·올리기, 둘째 중심 안의 노드 편집** (2026-09-15, 1단계 #490 후속. 선언 블록 위치·머리말·묶기/올리기의 **세부**는 mmd 표준 세션에서 정하는 중 — 이 PR 의 묶기/올리기는 `mindmap-markdown-alignment.md` A-1 의 문구("하나의 중심주제로 묶기"·"첫 번째 가지를 중심으로 올리기")를 앱 트리 편집으로 구현한 것이고, 표준이 정해지면 세부를 맞춘다) | 구성: `apps/frontend` `src/stores/centers.test.ts` **81항목** — 읽기 헬퍼 11(찾기·깊이·부모·색인·경로·중심 판정·최상위 선택) · 둘째 중심 안의 추가/형제/상위/삭제/일괄/appendChildren 11 · 중심 건너 옮기기 15(child·before·center root·moveNode·다중) · 중심 추가/자리 저장(반올림)/자리 지움/첫 중심 자리 거부/중심 삭제/되돌리기/일괄 삭제 9 · 묶기(첫 중심으로·둘째 중심으로 — 옛 첫 중심은 새 id 가지)·올리기(id 유지·손자·중심 루트 거부·둘째 중심 가지)·되돌리기 20 · 접기/모두 접기·펼치기/좌우/레벨 레이아웃/루트 레이아웃 8 · Codex 지적 3건(레벨 레이아웃 폴백은 그 중심의 가지에서 · 묶기 후 전역 레이아웃 동기화·되돌리기 · 레이아웃 탭 중심 스코프) 7. 기존 `moveNodesRelative.test.ts` 18 · `subtreeCollapse.test.ts` 7 회귀 PASS. 이 세션은 npm 레지스트리 403 이라 global tsc 로 CommonJS 컴파일 + zustand 스텁으로 돌렸다(CI 는 tsx). **브라우저 확인(할 일)**: ① 우상단 툴바 [중심 ▸ ◎] → 오른쪽 빈 자리에 "중심 주제" 가 생기고 선택된다 ② 그 루트를 끌면 드롭존 없이 따라오고 놓은 자리에 남는다(새로고침 후에도) ③ 그 루트의 + 로 가지를 붙이고 첫 중심의 노드를 그 가지 위로 끌어 옮긴다 ④ 1레벨 가지를 고르고 [↑] → 새 중심이 되고 하위가 가지가 된다 ⑤ 중심 루트를 고르고 [⇢] → 중심 하나로 묶인다, Ctrl+Z 로 돌아온다 ⑥ 둘째 중심 루트 + Del → 그 중심째 사라진다. | 08-layout §23.1 · 10-canvas §21.2 |
| e2e328 | **새 중심주제 배치 모드 — 클릭한 자리에 중심 추가** (2026-10-02 사용자 보고: "중심노드를 추가시 내가 원하는 위치에 추가할 수가 없다" — 전에는 누르는 즉시 맨 오른쪽 자동 배치) | 구성: 프런트 단위(`centers.test.ts` 보강, `test:unit`) **+3항목** — ①`addCenter(text, {dx:120.6, dy:-40.4})` → 맨 뒤 + `pos {121,-40}`(반올림) ②자리 없이 만든 중심은 `pos` 없음(자동 배치 유지) ③자리 중심 삭제. UI: 툴바 `center-add` 가 `viewportStore.placingCenter` 토글(highlight) → Canvas 십자 커서 + `center-place-badge` → 빈 캔버스 클릭 = `addCenter(undefined, {dx: w.x-CX, dy: w.y-CY})` + 선택, 노드 클릭·Esc·재클릭 = 취소. **레이아웃 단위(`centerPos.test.ts`) 8항목** — ①방사형·tree-right·tree-down·hierarchy-right·process-tree-right 다섯 레이아웃에서 `pos {250,-120}` → 둘째 루트 가운데 = (CX+250, CY-120) ②맵은 방사형·둘째 중심만 트리여도 자리 정확 ③pos 없으면 자동 배치(첫 중심 오른쪽·CY 높이). Codex P1: 트리 계열은 루트를 원점에서 옮겨 놓아 전에는 클릭·드롭 지점과 어긋났다 → `computeLayout` 이 루트 위치를 빼 준다. **사용자 실측(10-02, pro-dev)** — 새로고침 뒤 ◎ → 빈 자리 클릭 → "원하는 자리에 잘 생긴다". **한계(정직하게)** — 자동 브라우저 e2e 는 이 컨테이너에 프런트 의존성(npm 403)이 없어 못 돌렸다. CI 의 type-check·build·`test:unit` 이 검사한다 | 08-layout.md §23.1 · 10-canvas.md §21.2 · user-guide 03 「중심 노드를 원하는 자리에」 |
| e2e329 | **대시보드 퍼블리싱 창 단순화 · 공개 화면 갱신 표시는 바닥글 줄 가운데** (2026-10-02 사용자 요청: "대시보드맵 퍼블리싱 팝업에서 비공개(보관)·링크 공개 버튼 필요 없다 · 하단의 퍼블리싱 취소도 필요 없다 · 새 탭에서 열기 했을 때 시간 표시줄을 하단의 줄 가운데에" — #612, 22-dashboard.md v3.6) | **코어**: `PublishPanel`(대시보드맵) — 처음은 [🔗 링크 만들기] 한 번 = 링크 공개, 등록 뒤 보관/공개 전환·[퍼블리싱 취소] 없음, 예전에 보관해 둔 맵만 [🔗 링크 다시 열기]. `PublicMapPage` — #606 의 위쪽 34px 막대를 걷고 같은 알약(🟢 📊 지금 시각 · ⟳ · 간격)을 뷰어 바닥글(26px) 가운데에 얹음(붙인 화면·새 탭 같음, 맵 영역이 줄지 않음). **검증은 유료 저장소 PR 검사**: [링크 만들기] 한 번 → publish-status visibility=public · `publish-visibility`·`publish-vis-private`·`publish-stop` 0개 · 포털 iframe 안 알약 바닥 6px 안·가로 가운데 ±3px · 위쪽 막대 0개 · 새 탭(1280×760)에서도 바닥 줄 가운데 · 기존 갱신·간격·⟳ 항목 그대로 — **UI 53 PASS** · HTTP 110 PASS. 가이드 그림 3장(붙이기 칸 · 포털 iframe · 새 탭) | 22-dashboard §4.7 · 가이드 13 §7 |
| e2e267 | **홈페이지 기능·AI 메뉴 — `/function` · `/ai`** (2026-09-15 사용자 요청: "문구에 AI 를 포함 · 특장점은 6개로 하되 확장성 있게 · 기능(`/function`) 추가", 이어서 "AI 연동은 별도 메뉴로 빼자 — 기능에서는 AI 기능만, `/ai` 에서는 사상·C,D 차이") | 구성: **진짜 nginx**(배포 `nginx.conf` 그대로, SPA 폴백 포함) + **빌드본 dist** + **진짜 크로미움**. **43항목**. **A. 다섯 화면 공통 25** (`/`·`/function`·`/ai`·`/emm`·`/library`) 메뉴 **5개**(홈·기능·AI 연동·mmd 표준·지식창고) · 현재 메뉴 강조(`aria-current`)가 그 페이지 · `h1` 존재 · **콘솔 오류 0** · ★**390px 에서 가로 스크롤 0**(비교표는 `.tablewrap` 안에서만 구른다). **B. `/function` 5** 묶음 **6개** · 항목 **30개** · AI 묶음의 [자세히 보기] 가 `/ai` · **가이드 출처 6줄** · ★**`/function` 본문에 `OAuth`·`PAT`·`emm_` 가 없다**(붙이는 법은 `/ai` 몫이라는 사용자 결정을 글자로 고정한 것) . **C. `/ai` 11** 표 2개(도구 **6행** · 비교 **6행**) · 설명 카드 6장(사상 4 + 앱 안의 AI 2) · 본문에 *맵은 대화의 부산물이 아니라 결과물* · *되돌릴 수 없는 것은 AI 에게 주지 않는다* · *고른다* · *클라이언트* · *무기한* · *폐기* · `create_map` · `check_items`. **D. 길잡이 3** 메뉴 클릭으로 `/function` 이동(새로고침 없이) · [AI 연동 자세히 보기] 클릭으로 `/ai` · 이동 뒤 메뉴 강조도 따라온다. **되돌려 깨지는 것 확인** — `App.tsx` 의 `'/ai'` 줄만 빼고 다시 빌드하면 **10 FAIL**(`/ai` 가 홈으로 떨어진다), 되돌리면 43/43 PASS. **★ 내용은 지어내지 않았다** — `/function` 은 사용자 가이드에 장이 있는 기능만 적고 묶음마다 **어느 장에서 왔는지**를 화면에 적는다. `/ai` 의 도구 6개는 `apps/api/src/mcp/mcp-tools.ts` 의 배열, 사상은 `mcp-connector.md` §2-1·§2-3, C·D 비교표는 §9.2.1 을 옮긴 것이다(그 절에 역참조를 달았다 — 원본은 문서다). **확장성** — 카드 내용은 `src/content/{features,functions}.ts` 에 데이터로 있고 화면은 개수를 세지 않는다(3→2→1열). 항목을 더할 때 손대는 곳은 배열 하나다 | apps/site · 27a-paid-publish.md §0.4 ⑵ · mcp-connector.md §2-1·§2-3·§9.2.1 · e2e264 |
| e2e288 | **Pan 모드에서 노드가 딸려 오던 것 + [모두 펼치기·접기]의 범위를 선택에 맞춘다** (2026-09-21 사용자 요청 둘) | 구성: 진짜 vite + 크로미움 + **진짜 에디터**. 접힘은 화면에 몇 개 그려졌나가 아니라 **문서의 `collapsed`** 로 가리고, 선택은 스토어로 직접 세운다. **① Pan** — 배지 문구 · 노드를 끌어도 **중심 기준 좌표가 그대로**(473,−244 → 473,−244)이고 화면만 끌린다(722 → 942) · 모드를 끄면 노드 드래그가 화면을 끌지 않는다. **② 범위** — 선택 없음: 전체 접기/펼치기 · **보통 노드**: 그 아래만 (★ 같은 날 오후 e2e289 에서 **고른 노드 자신까지 접는 쪽**으로 뒤집혔다 — 이 행의 기대값도 그때 함께 고쳤다) · 다른 가지는 건드리지 않는다 · ★**중심 선택은 선택 없음과 같다**(셈으로도 같다 — 중심의 하위 = 맵 전체). **17항목 PASS** · 단위 `expandScope.test.ts` **13항목**(중심이 섞인 다중 선택 포함) · 되돌려 깨짐 확인(Pan 모드에서 노드가 473 → 719 로 끌려간다). ★ **함정** — 맵을 열면 **노드 하나가 이미 선택돼 있다**(실측 `sel=b1-2`). "선택 없음" 을 클릭만으로 만들려다 시험이 헛돌았다 — 스토어로 `select(null)` 해야 한다. ★ **뒤집은 결정** — 2026-07 에는 "Pan 모드여도 노드는 움직인다" 였다(모드 표시가 없어 고장난 줄 알았기 때문). 지금은 배지·테두리·커서가 모드를 말하므로 **모드가 한 가지 일만 한다**. ⊞/⊟ 전용 단추는 ＋/− 와 같은 일이 되어 **없앴다**(§5-1-6) | 10-canvas §6.5 · §21.2-A |
| e2e293 | **문서함 [↻ 새로고침] — 폴더·내 맵·공유받은 맵을 다시 읽는다** (2026-09-21 사용자 요청: "공유받은 문서 목록을 갱신하려고 Ctrl+F5 를 누른다 — 내 문서함 뒤에 새로고침 버튼") | 구성: 인증 모드 vite + 진짜 크로미움(`scripts/doc-shots/guide01-browser-refresh.mjs`), API 는 route 스텁(phase 0: A맵 · phase 1: A·B맵 + 공유 S맵, 두 번째 `/maps` 는 700ms 지연). ① 버튼이 "내 문서" 바로 오른쪽, 첫 목록에 A맵만 ② 서버 상태를 바꾼 뒤 클릭 → 읽는 동안 `↻ 읽는 중…` + 비활성, 끝나면 **`/folders`·`/maps`·`/maps/shared` 각 +1**, 새로 저장된 B맵과 **공유받은 S맵**이 목록에, 버튼 다시 활성 ③ 두 번째 클릭도 +1/+1/+1. **9항목 PASS**(2회 연속). 알아 둘 것: 문서함을 열면 첫 목록을 두 번 읽는다(mount 효과 + lastSavedAt 효과 — 예전부터 그랬다, 이번 범위 아님) | document-library §5 |
| e2e311 | **DB 백업 — 운영 네이티브 PostgreSQL 분기 + 설정 파일 (B20 ⑤, 미리 만들어 둠)** (2026-09-28 사용자 질문 "운영 구축 후에 설정해야 하나, 미리 해 둘 수 있나" → 스크립트 쪽은 미리) | 구성: `scripts/emm-db-backup.test.sh` 가짜 docker + **가짜 `runuser`** **39 → 54항목**. **⑪ 15항목** — `/etc/emm-backup.env`(시험용 파일, `EMM_BACKUP_ENV` 로 지정) 에 `PG_MODE=native`·SMTP·`OFFSITE_DIR` 을 두고: `DB=native … 앱DB=easymindmap` 으로 시작 · 담을 목록 · ✅ 파일 · 파일의 `OFFSITE_DIR` 로 복사 · `last-success` · **docker 를 한 번도 부르지 않음**(가짜 docker 호출 로그가 비어 있음) · `runuser -u postgres -- pg_dumpall` 로 담음 / gotrue 빠진 덤프 → 실패 + 메일(`--mail-rcpt ops@test`, `--mail-from` 은 `<>` 안쪽 — 따옴표 값이 벗겨짐) + 실패 알림도 docker 없이 / **cron 줄 `OFFSITE_DIR=`(빈 값)이 파일보다 우선** → "없습니다" 경고 / 메일 설정 없는 파일 → "메일 설정을 찾지 못해 알리지 못했습니다" + curl 안 부름 / `--check` 도 native. 기존 ①~⑩ 39건 그대로. **함정 둘** — ⑴ `envof ""` 가 `docker inspect ""` 를 불러 native 에서도 docker 가 호출됐다(가짜 docker 는 아무 이름에나 SMTP 를 돌려줘 "메일 설정 없음" 시험까지 잘못 통과했다) → 빈 이름이면 바로 돌아가게 ⑵ 파일 로더가 `${!k:-}` 로 "빈 값 = 없음" 으로 봐서 cron 의 `OFFSITE_DIR=`(끈다)이 파일 값에 덮였다 → `${!k+x}`(정해져 있으면 빈 값이라도 존중). **런북 §2.1 ⑤** — 구축 날 VM-03 에서 할 넷(ⓐ 스크립트+env ⓑ NAS 권한·마운트 ⓒ --check·손 실행 ⓓ cron). `scripts/emm-backup.env.example` 신규. **한계** — 진짜 네이티브 PG 로는 돌리지 못했다(운영이 아직 없다). 구축 날 ⓒ 출력으로 확인한다 | runbook §2.1 ⑤ · backlog B20 ⑤ · e2e286 |
| e2e310 | **앱 로그아웃이 AI 커넥터 세션까지 지운다 — GoTrue `/logout` 기본 global → `scope=local`** (2026-09-27, ChatGPT 대화에서 "400 We couldn't connect your account") | 구성: 프런트 단위(`logoutRules.test.ts`, `test:unit`) **3항목** — ①scope 가 `local` ②경로가 `/logout?scope=local` ③`global` 이 없다. **실측(§12.10)** — 올바른 자리(새 채팅 + `emm` 플러그인)에서 ChatGPT 가 도구를 두 번 호출 → GoTrue `POST /oauth/token 400 "Invalid Refresh Token: Refresh Token Not Found"` ×4. `supabaseAuth.signOut()` 이 `/logout` 을 scope 없이 불러 GoTrue 기본 `global`(`DELETE FROM sessions WHERE user_id=?`)이 그 사용자의 세션 전부 — ChatGPT·claude.ai 의 OAuth 세션까지 — 지웠다. 09-24 의 "안 불린다" 는 커스텀 GPT 안에서 시험한 것이라 무효(§12.9 정정). **실측(09-27, pro #176 뒤)** — 다시 연결 한 번 → 새 채팅에서 `list_maps` 성공(맵 20개 = 내 맵 17 + 공유 3, 54초). **이것은 API 경로의 증거일 뿐** — `list_maps` 는 프런트 `signOut()` 을 지나지 않으므로 옛 프런트여도 같은 결과가 난다(Codex #569). 프런트 판은 사용자가 em-dev 에서 확인 — `index-DnyNqHE1.js` 에 `logout?scope=local` **1건**, API 는 health `commit`=pro 2a224f2. **서버 확인(09-28)** — 새 판에서 로그아웃(204)한 뒤 `auth.sessions` 에 ChatGPT 세션(09-27 04:55)을 포함해 로그아웃 이전 세션 5개가 그대로 남았다(로그아웃 뒤 새로 생긴 1개는 제외) — global 이면 전부 사라졌을 것. **끝(09-29)** — 다음 날 같은 ChatGPT 채팅에서 목록 정상 + 서버 근거: GoTrue `/oauth/token 200`(01:17:36Z)과 ChatGPT 세션(09-27 04:55)의 `updated_at`(09-29 01:17:36)이 같은 초 = refresh 갱신이 그 세션에서 일어났다(§12.10 닫힘). **갱신 뒤 `tools/call` 도 닫힘(09-29)** — 새 채팅에서 API 로그 `MCP [openai-mcp/1.0.0] ← tools/call:list_maps → 200` ×4 (05:43 칩 있음 · 05:48 칩 없음). 같은 채팅에서는 칩을 한 번만 고르면 된다. 같은 날 ChatGPT 에서 `create_map` — 문서함에 맵 **1개**(192 노드). 단 `assertTitleAvailable` 이 같은 제목의 재호출을 거절하므로 맵 1개 ≠ 호출 1회(Codex #584); 호출 횟수는 `append_to_map` 으로 확인 — API 로그 `tools/call:append_to_map → 200` **×1**(읽기 `list_maps`·`get_map` 은 ×2), 가지 1개. 이 관찰에서는 쓰기 1회 — 표본 1개라 일반화하지 않음, `idempotentHint:false` 인 쓰기 도구의 중복은 **열린 위험**(Codex #586). ChatGPT 의 확인 창은 **안 뜬다**(기본 "저위험 도구 허용", 사용자 화면 09-29) — §12.3 의 "띄운다" 를 정정. `destructiveHint:true` 도구가 묻는지는 미확인. 이 컨테이너에는 프런트 의존성이 없어 시험은 Node 타입 제거 실행으로 돌렸고 CI 의 `test:unit` 이 같은 것을 돈다 | mcp-connector.md §12.10 · user-guide 12 §2-D · `logoutRules.ts` |
| e2e307 | **MCP 로그 구멍 — 가드의 모든 거절 · 메타데이터 · 겉면 authorize** (2026-09-24, ChatGPT 대화에서 도구가 안 불리는데 서버 흔적이 0건) | 구성: 코드 변경만(로그). **실측(§12.9)** — 재연결 두 번은 GoTrue 에서 token 200 으로 끝났는데, 그 뒤 1시간 동안 ChatGPT 의 `/v1/mcp` 요청이 0건이고 모델은 "도구가 없다"고 답했다. 가드는 JWT 검증 실패만 warn 이었고 토큰 없음·PAT 폐기·형식 오류·OAuth 미설정은 소리 없이 401 이라 "안 왔다"와 "조용히 거절됐다"를 못 갈랐다. `mcp-auth.guard.ts` 의 다섯 거절 자리를 `reject()` 하나로 모아 `MCP 거절 [UA] 토큰=<모양>: 이유` warn, `oauth-metadata.controller.ts` 의 PRM·AS 문서 읽기와 `oauth-authorize.controller.ts` 의 302 에 UA·scope 한 줄. 토큰 값·state·PKCE 는 적지 않는다. **검증** — 의존성 없는 컨테이너라 타입만 봤고 CI 의 `test:mcp-http`(401 경로 여럿)가 같은 자리를 지난다. 실물은 재배포 뒤 [새로 고침]·새 채팅 두 실험(§12.9) | mcp-connector.md §12.9 · api-spec 40a |
| e2e302 | **MCP 요청 로그 — ChatGPT 가 "액션이 없다" 는데 서버에 근거가 없었다** (2026-09-22, e2e301 후속) | 구성: 코드 변경만(로그). ChatGPT 계정 연결은 **성공**(겉면이 통했다 — §12.7)했는데 액션 목록이 비어 있고, API 가 MCP 요청을 한 줄도 남기지 않아 `tools/list` 가 왔는지조차 몰랐다. `mcp.controller.ts` 가 POST 마다 `MCP [UA] ← 메서드(들) → 상태` 한 줄(`tools/call` 은 도구 이름), 405 도 한 줄, 가드의 토큰 거절은 debug→warn. 본문·토큰은 안 적는다. **검증** — 의존성 없는 컨테이너라 타입만 봤고 CI 의 `test:mcp-http`(진짜 서버)가 같은 경로를 지난다. 실물은 재배포 뒤 API 컨테이너 로그(사용자 가이드 12 §2-D 스크립트) | mcp-connector.md §12.7 · user-guide 12 §2-D · api-spec 40a |
| e2e301 | **MCP — ChatGPT 연결 실패의 진짜 원인(`openid` → 토큰 교환 500)과 인가 서버 겉면** (2026-09-22 사용자 보고 "연결 오류가 난다" + GoTrue 로그) | 구성: `test:mcp` 의 `mcp-oauth.test.mjs` 단위 — 전체 **59항목 PASS**(새로 24) + `test:mcp-http` 의 `mcp-oauth-http.test.mjs`(진짜 API + **가짜 GoTrue** 한 장 :3406) **+22** — 겉면 문서 둘(200 · issuer · authorization_endpoint · 토큰/등록/JWKS 보존 · openid 없음 · OIDC 항목 없음 · 캐시 헤더) · `/v1/oauth/authorize` 302(GoTrue 경로 · openid 만 제거 · PKCE/state/resource 보존 · 인증 없음) · OAuth 끈 배포에서 둘 다 404 · GoTrue 못 읽으면 502. PRM 검사는 `[GoTrue]` → `[우리 주소]` 로 바뀜(CI 가 그 자리에서 빨간불로 잡아 줬다). **실측** — GoTrue 로그: DCR 201 → authorize 302 → 동의 200 → **`POST /oauth/token` 500 "HS256 is not supported for ID token signing"** ×4. ChatGPT 는 PRM 의 `scopes_supported`(email) 와 무관하게 `openid` 를 덧붙인다. 첫 진단(DCR 단계 실패, 손 등록 우회)은 **틀렸고 로그가 바로잡았다**(§12.5). **고친 것** — 우리 API 가 인가 서버의 겉면: PRM `authorization_servers` = 우리 주소, `/.well-known/oauth-authorization-server`(+`openid-configuration`)는 GoTrue 문서를 받아 issuer·authorization_endpoint 만 바꿔 내고, `/v1/oauth/authorize` 가 `openid` 를 떼고 GoTrue 로 302. 토큰·등록·JWKS·서명키·가드는 그대로. **단위** — `stripOpenId` ⑤(openid 만 · 순서 유지 · 비면 기본 · undefined · 공백) · `rewriteAuthorizeUrl` ⑥(GoTrue 경로 · scope 정리 · PKCE/state/resource/redirect_uri 보존 · scope 없음 · 다중 값 첫 값 · undefined 건너뜀) · `authorizationServerMetadata` ⑧(issuer · authorization_endpoint · 토큰/등록/JWKS 보존 · openid 제거 · OIDC 전용 항목 제거 · PKCE/grant/auth method 보존 · scopes 없을 때 기본 · 문서 자리 둘) · PRM 이 겉면을 가리킴 ①. **한계(정직하게)** — 컨트롤러 둘은 이 컨테이너에 의존성이 없어 타입만 봤고 HTTP 시험은 CI 에서 돈다. 실물 확인은 dev 재배포 뒤 ChatGPT 플러그인 재생성. ChatGPT 가 `id_token` 없는 토큰 응답을 거절할지는 모른다(§12.6). claude.ai 새 연결도 같은 겉면을 지나므로 다시 붙여 확인할 것 | mcp-connector.md §12.5·§12.6 · user-guide 12 §2-D · api-spec 41c·41d·41e |
| e2e292 | **MCP — ChatGPT 에서 쓸 수 있나 + 도구 힌트(`annotations`)** (2026-09-21 사용자 질문: "ChatGPT 채팅창으로도 MCP 맵 도구를 쓸 수 있나? 어떻게 설정하나?") | 구성: `test:mcp` 의 JSON-RPC 단위(`mcp-jsonrpc.test.mjs`) — 전체 41항목 PASS(새로 6). **판정** — ChatGPT 개발자 모드의 커스텀 MCP 커넥터 요건(Streamable HTTP · OAuth · 동적 클라이언트 등록)은 §10 으로 **이미 갖춰져 있었다**. 빈 것은 `readOnlyHint` 하나 — ChatGPT 는 이 힌트가 없는 도구를 전부 쓰기로 보고 **맵 목록·읽기까지 매번 확인 창**을 띄운다. 그래서 여덟 도구에 `annotations` 를 달았다: ①읽기 전용은 `list_maps`·`get_map`·`get_open_map` 셋 ②나머지 다섯은 `readOnlyHint:false` ③`destructiveHint:true` 는 **있는 내용을 바꾸는** `check_items`·`update_map_from_github` 둘(Codex P2 — 규격에서 false 는 "덧붙이기만" 약속이라 체크 한 글자도 true) ④덧붙이기만 하는 셋은 false ⑤GitHub 로 나가는 둘만 `openWorldHint` ⑥힌트 없는 도구 없음. **한계(정직하게)** — OpenAI 문서 사이트가 이 컨테이너의 프록시에 막혀 원문을 못 읽었고(검색 요약이 일치하는 부분만 썼다), **ChatGPT 화면을 실제로 눌러 본 것도 아니다** — 유료 요금제가 필요하고 확정은 사용자가 붙여 보는 것으로 난다(§12.4 에 모르는 것 넷). `tools/list` 에 필드가 하나 늘 뿐이라 claude.ai 커넥터는 다시 등록하지 않아도 된다 | mcp-connector.md §12 · user-guide 12 §2-D · api-spec 40a |
| e2e291 | **미니맵 — 우하단 축소 전체 보기, 화면 사각형 끌어서 이동** (2026-09-21 사용자 요청: "100% 보기 아이콘 다음에 미니맵 아이콘, 클릭하면 열리고 화면 해상도에 맞춘 보기 창을 드래그, 토글 키 Alt+M 또는 Alt+H") | 구성: vite 개발 서버 + 진짜 크로미움(`scripts/doc-shots/guide04-minimap.mjs`), 샘플 맵. ① 처음엔 닫힘 → 상태바 버튼 → 패널이 캔버스 우하단, 버튼 켜진 색, 노드 사각형 10개 넘게 ② ★ 화면 사각형 크기 = **캔버스 창 px ÷ 배율 × 미니맵 배율**(실측 267×158 = 1556×918 ÷ 92%) ③ 200% → 너비 절반 ④ 사각형을 40×20px 끌면 pan 이 −40/배율·−20/배율 만큼, 사각형도 그만큼 이동 ⑤ 빈 곳 (8,8) 클릭 → 사각형 중심이 (8,8) ⑥ `Alt+M` 닫힘/열림, `Alt+H` 닫힘 + **Pan 모드는 그대로**, `H` 단독은 여전히 Pan 토글 ⑦ 패널 × → 닫힘 + 버튼 꺼진 색. ⑧ ★ **900 노드 맵**(가지 300 × 하위 2): 패널은 그대로 창의 24%×36%(360×320), `fits=0` 창 모드, 표시창 ≥ 60×45(실측 78×47), 패널 안에 다 보임, 30px 끌기 → pan −30/배율, 놓은 뒤에도 패널 안 ⑨ ★ 60% 에서 열면 **100%** 로 + 화면 중앙 world 점 그대로, 연 뒤 150% 자유, 다시 열면 또 100% (2026-09-21 사용자 보고 "창과 표시창이 너무 작다" + "열 때는 100% 로"). ⑧-b ★ 끄는 중 사각형을 아래 끝으로 밀면 모드 `follow` 로 창 원점이 내려가고(창이 흐른다) 사각형은 패널 아래 끝에 붙는다, 놓으면 `auto` ⑧-c 휠 −200(CSS −100) → 창 원점 −100/배율, 모드 `hold`, **화면(pan·배율)은 그대로**, 클릭하면 풀린다 ⑧-d 노드 색이 배경(surfaceAlt)과 다르고 l1B 가지는 진한 파랑 `#3B82F6` (2026-09-21 보고 "배경과 맵 색이 비슷해 구분이 안 된다" · "끝으로 옮기면 전체 맵이 빨리 안 보인다"). **35항목 PASS**(2회 연속) · 단위 `minimapMath.test.ts` 35항목(경계·화면 영역·panForCenter 왕복·고정 패널·fits/창 모드·auto 유지/따라오기·follow 가장자리 붙기·hold·경계·휠 shiftOrigin·mini↔world 왕복) · 가이드 04 스크린샷 2장이 같은 스크립트에서 나온다. ★ 함정: vite 를 띄운 채 브랜치를 바꾸면 HMR 로 스토어 모듈이 두 벌 떠 캔버스가 옛 맵을 그린다(DOM 30 노드 vs 스토어 300 가지) — vite 를 다시 띄우면 정상 | 10-canvas §6.8 |
| e2e290 | **MCP — GitHub 저장소 문서 → 새 맵 · 저장소 변경 반영(노드 단위)** (2026-09-21 사용자 요청: "github 저장소를 지정하면 문서 폴더 하위 문서들을 새맵으로 — 폴더 트리 그대로, 파일 제목 노드 + GitHub URL 하이퍼링크, 목차 2레벨까지 노드(중요 표·내용은 노트), 최종 업데이트 시간을 노트로" · "OOO 맵을 업데이트 해줘" · "OOO 맵의 OOO 노드를 업데이트" · "현재 선택한 노드의 내용을 업데이트" · "파일 단위 및 2레벨 목차 단위까지") | 구성: 단위 `apps/api/test/github-docs.test.mjs` **81항목**(`test:mcp`) + `mcp-jsonrpc.test.mjs` 갱신(도구 여덟 · 이름 예외 하나). 새 파일 `mcp/github-client.ts`(GitHub REST: 기본 브랜치·트리·파일별 마지막 커밋·raw 원문, `GITHUB_TOKEN` 선택, 한도 문장) · `mcp/github-docs.ts`(순수: 저장소 지정 해석 · 문서 폴더 판정 · `##`·`###` 절 나누기 · 폴더 트리→맵 · 갱신 계획·적용) · `mcp-tools.ts` 도구 둘. **확인** ① 저장소 지정: `owner/repo`·https·`.git`·`tree/브랜치/경로`, 빈 값·owner 만·이상한 글자 거절 ② 문서 폴더 자동(docs/doc/…, 대소문자)·마크다운만·바이트순·blob sha ③ 절 나누기: front matter 걷기 · 펜스 안 `#` 은 견출 아님 · 표·목록·코드(lang)·인용문 · `####` 는 굵은 글 · 사진 줄 버림 · 제목 없는 문서 · `##` 없는 `###` ④ 맵: 루트 출처 노트 왕복 · 폴더 먼저·README 먼저·이름순 · 1레벨 색·방향 · 폴더/문서 링크·라벨 · `최종 업데이트: 시각 · 커밋 · 파일` 왕복 · 머리말 문단·표 노트 · `##`→자식·`###`→손자 · 커밋 모름 "(알 수 없음)" · id 전부 유일 ⑤ 계획: 추가·수정·삭제·그대로 · 옛 맵(sha 없음)은 커밋 시각 비교(뒤면 수정·앞이면 그대로) · 폴더·문서 범위 · 범위 판정(폴더·문서·절·전체·아님) · 절 제목 사슬 ⑥ 적용: 원본 불변 · 수정 노드 id 유지 · 갱신 노트 새것 · 절은 제목으로 짝지어 id 유지, 없어진 절 삭제·새 절 추가 · 생성 노트만 교체·사용자 노트 보존 · 사용자 노드 보존 · 루트 "가져옴" 갱신 · 1레벨 색 유지 · 빈 폴더 함께 삭제 · 새 폴더 사슬(폴더는 문서 앞) · **절 범위는 그 절만**(문서 제목·갱신 노트·다른 절 그대로) · 사라진 절은 알리고 둔다 · 다른 저장소 링크 무시 ⑦ Codex 지적 둘 반영: 트리는 문서 폴더 아래만 재귀(가짜 fetch 로 한 층씩 내려감 확인)·잘리면 중단, 출처 경로의 공백 왕복. **한계(정직하게)** — 진짜 GitHub·DB·Claude 대화로는 못 재 봤다(이 컨테이너는 GitHub API 연결이 막혀 있다). dev 배포 뒤 "okpojung/easymindmap 저장소의 docs/user-guide 폴더를 emm 새 맵으로" → "그 맵을 업데이트 해줘" 로 확인이 남았다. 익명은 문서 50개까지 — 더 크면 API 서버 `GITHUB_TOKEN` | mcp-connector §9.14 · §2-3 · api-spec 40a · user-guide 12 |
| e2e289 | **Pan 모드에서 노드를 고를 수 없던 것 + [모두 접기]가 가지를 통째로 닫지 않던 것** (2026-09-21 사용자 보고 둘 — e2e288 후속) | 구성: 진짜 vite + 크로미움 + **진짜 에디터**(아웃라인 분할 포함). **원인** — Pan 모드에서 누르는 즉시 `setPointerCapture` 를 걸어 뒤따르는 `click` 이 노드가 아니라 **캡처한 `<svg>` 로** 갔다. 그래서 노드의 `onClick`(선택) 대신 `<svg>` 의 `onClick`(빈 곳 = 선택 해제)이 떠서 **고를 수도, 고른 것을 지킬 수도 없었다** — 맵→아웃라인 동기화가 끊긴 것도, ＋/− 의 '선택한 노드만' 이 안 먹은 것도 여기서 나왔다. **고침 ①** 노드 위에서 시작한 Pan 은 **움직인 뒤에만** 잡는다(`deferCapture`). **고침 ②** `collapseSubtree` 가 **고른 노드 자신까지** 접는다(2026-09-08 의 '직계 자식은 남긴다' 를 사용자가 뒤집었다 — *"지금은 해당 노드의 2레벨 이하의 노드만 접힌다"*). **19항목 PASS** — ① 배지 문구 ② Pan 모드에서 누른 노드가 선택되고 다른 노드로 옮겨간다 ③ ★ 맵에서 고른 것이 **아웃라인 줄에 강조로 비친다**(배경 `rgb(254,243,199)` · `font-weight 600`) ④ 아웃라인 → 맵도 그대로 ⑤ ★ 그래도 **끌어 옮기는 것은 막힌다**(부모 `b1` → `b1` 그대로, 화면은 끌린다, 선택도 안 바뀐다) ⑥ ★ 눌러 고른 노드에 `−` → **그 가지가 통째로**(`b1` 까지) 접히고 다른 가지는 그대로, `+` 로 되돌아온다 ⑦ 빈 곳 클릭은 Pan 모드에서도 선택 해제 ⑧ Pan 을 끄면 붙여넣기가 되살아난다(`b1` → `b5`) ⑨ 콘솔 오류 0. 단위 `subtreeCollapse.test.ts` 7 → **9항목**(잎만 고른 경우 · 여럿 고른 경우 추가). **되돌려 깨뜨리기** — `deferCapture` 를 끄면 ②③⑤⑥ 이 `sel=null` 로 6건 FAIL(사용자가 본 그대로). ★ **함정** — 빈 캔버스 좌표를 고정으로 쓰면 왼쪽 사이드바에 맞는다(실측 (40,700) 은 `DIV`) → `elementFromPoint` 로 `svg` 인 자리를 **찾아서** 누른다 | 10-canvas §6.5 · §21.2-A · 04-레이아웃과-보기 |
| e2e294 | **유료 맵은 pro 없이도 새지 않는다 — 서버가 자르고, 검색도 2레벨까지만** (2026-09-21, 27b §10 2단계. 사용자가 법·세무 확인과 PG 계약이 끝났다고 알린 뒤 시작) | 구성: 진짜 PostgreSQL 16 + **진짜로 빌드한 API**(:3010) + 진짜 HTTP(비인증 = 손님의 눈). 판정은 "무엇이 남았나" 가 아니라 **"응답 어디에도 그 글자가 없다"** 다 — 깊이 4에 노트·첨부·링크를 층층이 심은 맵으로 센다. **48항목 PASS**. ① 무료일 때는 4레벨·노트까지 전부 온다(기준선) ② 값 매기기 — 하한 1,000원 미만·상한 100,000원 초과·소수점·비숫자 **네 가지 거절**, 매기면 `visibility` 가 함께 `paid` 로, 지식창고에서 내려가지 않는다 ③ ★★ **유료 맵도 열리되 잘려 온다** — 중심·1레벨은 보이고 3·4레벨 없음, **2레벨 노드의 노트 없음**(가장 틀리기 쉬운 자리), 중심 노트·링크 이름·첨부 이름·코드 노트 전부 없음, `stats` 는 자르기 **전**(6노드·깊이 4·첨부 1·노트 3·가려진 3) ④ `og.html` 로도 안 샌다(같은 판정을 쓰는 둘째 길) ⑤ ★★ **스무고개가 안 통한다** — 3레벨 낱말·노트 낱말로는 그 맵이 검색에 안 잡히고, **2레벨(목차) 낱말로는 잡힌다**(발견 자체는 된다). 카드에 값이 실리고 건수도 2레벨 색인으로 센다 ⑥ 값 없이 `visibility='paid'` 로 바꾸는 길은 400 으로 막힌다(값 없는 유료 맵을 못 만든다) ⑦ 지식창고 토글이 값을 내리지 않는다(회귀 — `!== 'public'` 이면 값이 조용히 내려갔다) ⑧ 값을 내리면 4레벨·노트·검색이 **전부 돌아온다** ⑨ `/v1/features` 에 `map-sales` 가 꺼진 채 이유와 함께 있다. **되돌려 깨뜨리기 두 번** — 자르기를 빼면 ③⑦ 이 **14건 FAIL**(전문이 그대로 나간다), 색인 경계를 빼면 ⑤ 가 **3건 FAIL**(3레벨 낱말로 맵이 잡힌다). 단위 `trim-for-preview.test.mjs` **37항목**(★ 목록에 없는 새 칸은 나가지 않는다 · 여러 중심주제 · 깊이를 늘려도 노트는 안 나간다 · 깨진 문서는 빈 미리보기). DB: 델타를 **돌고 있는 DB 에 적용**해 확인하고, 빈 DB 에 `schema.sql` 을 부어 **네 객체가 같게 생기는지**(칼럼·함수·인덱스·제약) 대조했다. ★ **설계에서 바꾼 것 둘** — ⑴ 색인 경계를 '유료로 바꿀 때 다시 만든다'(절차)가 아니라 **트리거가 두 색인을 늘 함께** 만드는 쪽으로(절차가 한 번 빠지면 전문인 채로 남고 아무도 모른다) ⑵ 402 스텁 대신 **`/v1/features`** 로(코어에 유료 경로를 뚫지 않는다 — open-core-boundary §4.1). ★ **함정** — 실측 DB 에 `{map:{text,children}}` 모양의 옛/시험 문서가 있었다. `root`·`branches` 가 없어 `preview_text` 가 NULL 이 되는데, **그 경우 내용 검색에서 빠지는 쪽(fail-closed)이라 새지는 않는다** | 27b §5 · api-spec `/published` · 27b §0.2 |
| unit-ftm | **떠 있는 도구막대 메뉴 구성 계약** (2026-12-13 사용자 보고: "캘린더 추가 메뉴가 없어졌다" — 실제로는 `[+]`(툴팁 "자식 노드 추가") 안에만 남아 못 찾은 것. 메뉴 구성을 지키는 검사가 CI 밖 `guide03-calendar.mjs` 뿐이라 항목이 빠져도 `test:unit` 이 통과하던 빈틈) | `src/editor/canvas/floatingToolbarMenus.test.ts` — ① [첨부 추가] 메뉴 7항목 순서 고정, `attachment-add-calendar` 맨 아래 ② `CanvasFloatingToolbar` 폰·데스크톱 두 렌더 모두 `onAddCalendar={openCalendar}` · 옛 `add-menu-calendar` 없음 · 대화상자 2곳 ③ `CalendarNodeDialog` 단위 5종(주·월·분기·반기·1년) · testid 12개 · 주는 표 비활성 · 월 표→노드 내용 · 분기 이상 표→한 달에 노드 하나 ④ 4개 언어 문구 ⑤ 자기 자신과 `calendarNodes.test` 가 `test:unit` 에 등록돼 있는지. **메뉴 항목을 옮기거나 없애려면 이 테스트와 10-canvas 문서를 함께 고친다** | 10-canvas §21.2 |
| e2e312 | **`+` 메뉴 ▸ 여러 노드 추가…** (2026-09-28 사용자 보고: "`Ctrl+Space` 가 다른 소프트웨어에 할당되어 다중 노드 추가가 작동이 안 된다 — 노드 추가 하위 메뉴에 넣어 달라") | `guide03-calendar.mjs` ② 에 3항목 추가: 메뉴에 `여러 노드 추가…` 가 있다 · 누르면 `multi-add-dialog` 가 뜬다(Esc 로 닫힘). `03-add-menu.png` 재촬영 — **55항목 PASS** | 10-canvas §21.2 · user-guide 03·09 |
| e2e330 | **미니맵 — 맵 밖으로는 못 간다** (2026-10-02 사용자 요청: 첫 화면 보고의 뒤끝 — 변경 이력으로 "미니맵 사각형 끌기"가 원인으로 확정된 뒤 "미니맵 바깥 빈 영역은 못 가게 가둬줘") | `minimapMath.clampCenterToBounds(wx, wy, bounds, view)`: 화면 사각형이 노드 경계 밖으로 나가지 않게 중심점을 축마다 자른다(맵이 화면보다 작은 축은 가운데). `Minimap.centerAt`(클릭·끌기)과 HTML 뷰어 `minimapCenterAt` 이 쓴다. 단위 `minimapMath.test.ts` ⑨ **5항목**(안쪽 그대로 · 위 빈 공간 → 위 변 · 밖 → 모서리 · 작은 축 가운데 · 경계 없음) · 브라우저 `guide04-large-map.mjs` ⑨(2,441노드 맵, 미니맵 왼쪽 위 빈 구석 클릭 → 화면 왼쪽 위가 맵 경계에 붙고 중심 주제가 화면 안) · `guide08-viewer-home-minimap.mjs` ③-b(뷰어 같은 규칙). **보강 2026-10-03** (사용자: "가둠은 됐는데 미니맵 위쪽 여백이 너무 많다") — `paddedBounds` 여백이 각 변 12% 라 4만 px 맵은 위 여백만 5,000px(창 ≈4,600px 보다 큼). 상한 `MINIMAP_PAD_MAX`=300 을 둬 큰 맵에서는 창이 맵 위 여백에 붙는다. 단위 ① 상한 1 · ⑥⑦ 기대값을 여백 상한 기준으로 갱신(전부 통과) · 브라우저 미니맵 35 · 큰 맵 15 | user-guide 04 미니맵 · e2e291 |
| e2e331 | **대시보드 공개 화면 — 새 탭은 제목 줄 가운데에 시각·연결 상태** (2026-10-02 사용자 요청: "새 탭에서 열기 하면 시간 표시·연결 아이콘이 사라졌다 — 대시보드맵을 열었을 때처럼 제목 줄 중앙에 시간 및 연결 등 정보를" — #615, 22-dashboard.md v3.7) | **코어**: `PublicMapPage` — 제목 줄(ViewerBar, `isFreshTab`)이 있는 탭은 갱신 알약을 그 가운데에(`data-placement=title`), 상태 글 `🟢 연결됨 · ⏳ 확인 중 · ⚠️ 연결 끊김` 함께. 제목 줄이 없는 화면(embed 등)은 바닥글 가운데 그대로. 알약은 한 화면에 하나. 🔌 연결 카드는 주인 도구라 링크 화면에 두지 않음. **검증은 유료 저장소 PR 검사**: 퍼블리싱 창 [새 탭에서 열기]를 실제로 눌러 popup — 제목 줄 있음 · 알약 가운데(가로·세로 ±3px) · 상태 글 · 알약 1개 · 시각이 흐름. 붙인 화면·제목 줄 없는 탭은 바닥글 가운데 그대로 — **UI 56 PASS** · HTTP 110 PASS. 가이드 그림 `13-dashboard-newtab.png` 다시 찍음 | 22-dashboard §4.7 · 가이드 13 §7 |
| e2e332 | **대시보드 새 탭 — 뷰어 머리말 한 줄에 시각·연결·닫기 (제목 줄 없앰)** (2026-10-03 사용자 요청: "새 탭 제목 줄 가운데 시간 표시랑 ✕ 닫기 버튼을 아래 줄로 이동하여 한 줄로" — #616, 22-dashboard.md v3.8) | **코어**: `buildStandaloneHtml(…, hostSlots)` — 머리말에 빈 칸 `#mm-host-center`(270px)·`#mm-host-right`(76px)를 비우고 좌표를 `postMessage(emm-host-slots)` 로(load·resize·ResizeObserver, 숫자만, 내보내기 파일엔 없음). `PublicMapPage` — 새 탭 대시보드는 ViewerBar 없이, 그 iframe 에서 온 좌표 위에 알약(`🟢 연결됨 📊 시각 ⟳ 간격`)과 `✕ 닫기`(closeTabOr). 좌표 전·머리말 숨김은 바닥글 가운데. **검증은 유료 저장소 PR 검사**([새 탭에서 열기] popup): viewer-bar 0 · 머리말 맨 위 · 알약 중심 = `#mm-host-center` 중심 ±2px(frameLocator 로 iframe 안 칸을 잼) · 알약이 검색칸 왼쪽에서 끝남 · 닫기 중심 = `#mm-host-right` ±2px · 상태 글 · 알약 1개 · 시각이 흐름 · **✕ 닫기로 탭이 닫힘** — **UI 59 PASS** · HTTP 110 PASS. 가이드 그림 `13-dashboard-newtab.png` 다시 | 22-dashboard §4.7 · 가이드 13 §7 |
| e2e333 | **MCP `import_github_docs` — 기본은 저장소 전체 · 익명 50개 넘어도 가져옴** (2026-10-04 사용자 질문·요청: "GitHub 저장소 내용을 새 맵으로 할 때 /doc 하위 문서만 읽나? https://github.com/K-PaaS/container-platform 처럼 저장소 전체가 문서인 경우 — 저장소 전체에서 문서를 찾아서 새 맵을") | **바꾼 것**: `path` 가 없으면 예전엔 뿌리의 docs/doc/documentation/documents/wiki 를 먼저 찾아 그 아래만(없으면 전체) → 이제 **언제나 저장소 전체**. `isSkippedPath` — node_modules·vendor·third_party·bower_components·dist·build·out·target·coverage·__pycache__·site-packages·점(.) 폴더 건너뜀(폴더 이름만, `path` 로 고른 곳 위쪽은 안 봄). 전체 목록이 잘리면 문서 폴더로 물러섬(결과 문장에 알림). 익명 50개 초과 **거절 → 전부 가져오고 커밋 시각만 앞 50개**(나머지 "(알 수 없음)", 결과 문장에 수). 도구 설명·`path` 설명 갱신(사용자가 폴더를 말할 때만 path). **확인**: 단위 `github-docs.test.mjs` **86항목**(+5: 저장소 전체 — 가이드 폴더 전부·뿌리 README · node_modules(깊은 곳)·vendor·.github·dist·Build 건너뜀 · 파일 이름은 안 봄(dist.md·.hidden.md) · `path:vendor/docs` 는 읽음 · 고른 폴더 아래 node_modules 는 건너뜀) — 이 컨테이너에서 `tsc` 로 두 파일만 빌드해 돌렸다. **실제 저장소 목록으로 재 봄**: K-PaaS/container-platform 를 git 으로 받아(파일 675개) `selectDocFiles(…, '')` → **66개**(뿌리 README 1 · architecture 5 · check-guide 5 · install-guide 37 · use-guide 18). 예전 판정도 "문서 폴더 없음 → 전체" 였지만 66 > 50 이라 익명이면 **거절**됐다. 진짜 MCP 호출(대화)로는 못 재 봤다 — 이 세션의 GitHub API 는 이 저장소에 막혀 있다 | mcp-connector §9.14 7·8 · api-spec 40a · 가이드 12 |
| e2e334 | **HTML 뷰어 첫 화면 — 크기가 정해진 뒤에도 가운데로** (2026-10-05 dev 공개 화면에서 발견 → 사용자: "문제2가지를 고쳐줘". 공개 링크를 열었더니 맵이 왼쪽 위 모서리에 붙어 중심 주제 모서리만 보였다) | **원인** — 뷰어의 `home()` 은 시작할 때 **한 번** 그 순간의 화면 크기로 가운데를 잡는다. 크기 0 으로 시작하면(뒤에서 처음 열린 탭) 가운데가 `(0,0)` 이 되고, 뒤에 크기가 바뀌어도(공개 화면은 잠김 띠를 잰 뒤 iframe 을 줄인다) 그대로였다. **고침** — 사용자가 화면을 움직이기 전까지는 `ResizeObserver`·`visibilitychange` 때마다 첫 화면을 다시 잡는다(view 가 첫 화면과 다르면 더는 손대지 않는다). **검증(dev 실물 `srcdoc` 에 고친 코드를 끼워 같은 출처 iframe 으로 측정, 1000×700)** — 고치기 전: 0×0 으로 시작 → 중심 주제 `(0,0)` · 1000×300 으로 시작 → `(500,114)`. 고친 뒤: 1000×700 `(500,314)` · ★0×0 시작 `(500,314)` · ★1000×300 시작 `(500,314)` · ★사용자가 105% 로 확대한 뒤 높이를 바꾸면 **105% 그대로**(되돌리지 않는다) — **4/4 PASS**. **함정** — 숨은 탭은 그리기를 멈춰 `ResizeObserver` 가 오지 않는다(자동 조작 브라우저의 탭이 그랬다) → `visibilitychange` 를 함께 건다. 끌기(pointer) 시험은 가짜 포인터 이벤트가 `setPointerCapture` 에서 막혀 무효라 확대 단추로 바꿨다 | `export/exportHtml.ts` VIEWER_JS · 10-canvas "첫 화면" |
| e2e335 | **다국어 — 한국어·English·简体中文·日本語** (2026-10-05 사용자 요청: "WORLDWIDE 영업 — 영어·중국어·일본어 언어 선택", i18n.md P1·P2) | `src/i18n` — `useTr()`/`tr()`·영역별 사전 9개(네 언어 같은 키, 빠지면 **타입 오류** — 영어 키 하나를 지워 tsc 가 실패하는 것까지 확인). 언어 고르기: 로그인 화면·⚙ 개인 설정(`settings-dialog`)·공개 링크 화면. **화면 점검**(vite 인증 모드 + Playwright, `emm.lang` 을 넣고 문서함 → 에디터 → 속성 탭 6개 → 탐색 탭 5개 → 계정 메뉴 → 개인 설정, 텍스트 노드·title·placeholder·aria-label 의 한글을 수집): en·zh·ja 각 **한글 문구 = 테스트 계정 이름(`홍길동`)·언어 목록의 `한국어` 뿐**. `i18n.test` 키×언어 PASS · `test:unit` 전체 PASS · AST 검사로 사전 밖 한글 리터럴은 데이터·AI 지시·관리자 콘솔만 남음 | i18n.md |
| e2e336 | **모바일 웹 — 폰 브라우저에서 편집·문서함·뷰어** (2026-10-05 사용자 요청: "Mobile 에서도 easymindmap web 을 사용할 수 있도록", mobile-web.md) | Playwright 모바일 흉내(isMobile·hasTouch, en-US·ja-JP·zh-CN) 360×740 · 390×844 · 844×390(가로) · 1400×860. **셸**: 네 크기 모두 `scrollWidth` = 화면 폭, 상단·하단 막대 넘침 0, 서랍을 열어도 캔버스 크기 그대로(360×644 등), ⋯ 메뉴 10항목 전부 동작. **캔버스(CDP 터치)**: 첫 화면 30노드 전부 화면 안(21%), 한 손가락 끌기 이동(−60,−48)·선택 0, 핀치 21→63%(×3.00) **가운데 점 이동 0**, 두 손가락 이동(+60,+30), 탭→탭 = 편집, 길게 누르기 = 노드 메뉴 14항목(각 ≥44px), 노드 끌어 다른 노드 아래로 이동. **데스크톱 회귀**: 사각 선택 8노드·가운데 단추 이동·마우스 끌어 옮기기·더블클릭 편집 그대로, 휠 확대가 커서에서 밀리던 것(−5,+3px) 0 으로 고침. **HTML 뷰어** 58항목(머리말 93/49/46px, 핀치 ×3 가운데 이동 0, 노트 아래 시트, 접기 30→28). 기존 스크립트 guide01-browser-refresh·guide04·guide08·mcp-token 통과 | mobile-web.md |
| e2e337 | **화면 언어를 계정에 — 어느 기기에서나 같은 언어** (2026-10-05 사용자 요청: "로그인 후 프로필에 언어 설정 시 DB 에 저장하고 모든 기기에 적용", i18n.md P3) | `users.language` 열(더하는 델타 `2026-10-05-user-language.sql`) · `PUT /v1/account/language` · 프로필 응답 `language`/`languageReady`. vite 인증 모드 + Playwright, 프로필·언어 API 를 스텁해 **11항목**: ①계정 ja·브라우저 en → ja 로 바뀌고 다시 올리지 않음(PUT 0)·브라우저에도 ja ②계정이 비었으면 지금 언어(zh)를 올림 ③개인 설정 안내문이 "계정에 저장" · 고른 언어 즉시 적용 · PUT zh,en ④열 없는 서버 → "이 브라우저에 기억" 안내 · 언어는 바뀌고 PUT 0. **되돌려 깨지는 것까지**: 되먹임 방지(applyingFromServer)를 빼면 ① 이 PUT 1 로 실패 | i18n.md §1 |
| e2e338 | **폰은 Pan 모드로 시작 · ✋ 단추 상시 · 안내문 4초** (2026-10-05 사용자 요청: "모바일에서는 맵을 열면 기본 PAN 모드, PAN 아이콘은 ...에 숨기지 말고 기본 표시, 안내문은 작게 / 3~5초 보이다 사라지게" — 실기기 스크린샷 첨부) | Playwright 390×844(isMobile·hasTouch·CDP 터치) + 1400×860, **17항목**: 폰 — 맵을 열면 Pan · ✋ 단추 툴바에 보임(40px) · 안내문 한 줄 24px · ⋯ 에 Pan 중복 없음 · 4초 뒤 안내문 사라짐(✋ 는 남음) · Pan 에서 노드 위 끌기 = 화면 이동(60,40)·노드 그대로 · 탭으로 선택 · ✋ 로 끄면 안내 없음 · 다시 켜면 다시 4초 · 끄고 새 맵을 열면 다시 Pan. 데스크톱 — 기본 Pan 꺼짐(그대로) · H 로 켜면 안내 · 4초 뒤 사라짐 · 정보 칩의 '· Pan 모드' 는 남음 | mobile-web.md §2 |
| e2e342 | **문서함(폰) ▸ 길게 눌러 끌어서 옮기기** (2026-10-14 사용자 요청: "폰에서도 폴더 이동을 길게 눌러 끌 수 있게") | HTML 끌기는 손가락으로 시작되지 않아 포인터 이벤트로(`longPressProps`): 0.45초 누름 → 끌기(진동·이름표), 그 전에 8px 넘게 움직이면 스크롤로 보고 놓아 줌, 끄는 동안 `touchmove` 막음, `elementFromPoint` 로 `data-drop-folder`/`data-drop-home`, 끝 56px 자동 굴림, 놓은 뒤 click 삼킴. 구성: pro-dev 실물 번들 · Playwright `hasTouch`/`isMobile` 390×844 · **CDP `Input.dispatchTouchEvent`** 로 실제 터치(누름·이동·뗌)를 보낸다 · api-dev 스텁(e2e341 과 같은 데이터). **dev 실물(pro `87fead0`) 18 PASS / 0 FAIL** — ⓪ 폰 카드 배치·평소엔 이름표/🏠 띠 없음 ① 짧게 누르기는 지금처럼 펼침(끌기 아님) ② 누르자마자 쓸면(스크롤) 0.45초 지나도 끌기 안 됨·요청 없음 ③ 맵 길게 눌러 폴더B 로: 이름표·화면 아래 🏠 띠·`data-drop=on` → PATCH `/maps/m2 {folderId:B}`, 끝나면 사라짐, **놓은 뒤 그 맵이 열리지 않음**(GET `/maps/m2` 0) ④ 폴더A→B PATCH `/folders/A {parentId:B}` 하나만 ⑤ 자기 하위 위에서는 강조 없음·요청 없음 ⑥ 🏠 띠에서 떼면 `{parentId:null}` ⑦ 끄는 동안 목록 scrollTop 그대로. 변경 전 번들에서는 끌기 항목만 FAIL·대조 항목(①②⑤) PASS 로 하네스를 확인했다. **검증하지 못한 것**: 실제 iOS/안드로이드 기기(진동·말풍선 끄기) · 끝 56px 자동 굴림(데이터가 짧아 목록이 구르지 않는다) — ⑦ 은 굴릴 거리가 0 이라 약한 확인이다 | document-library.md · 가이드 08 |
| e2e356 | **MCP 새 맵의 저장 폴더 — `folder`·`create_folder`·`list_folders`·```` ```emm ```` `folder:`** (2027-01-01 사용자 요청: "create_map 에 저장 폴더 지정 기능") | **원인** — `createMap` 이 `MapsService.create` 에 `folderId` 를 넘기지 않았고, 파서는 `folder:` 를 모르는 키로 조용히 버렸다. **단위** `folder-tool.test.mjs` **53항목**: 이름·대소문자·경로·id·홈 · 없는 폴더 거절과 후보 · create_folder(층별, 실패 시 정리) · 동명 거절 · emm 블록·인자 우선·모르는 키 경고 · 폴더별 이름 중복 · list_maps·list_folders · import_pdf·import_github_docs. **통합**: 진짜 PostgreSQL 16 + 빌드본 API(`AUTH_MODE=supabase`) + HTTP JSON-RPC **14 PASS** — `create_map(folder:"90.Youtube")` → `list_maps(folder:"90.YouTube")` 에 그 맵, 홈에는 없음, 폴더 없이 부르면 홈(REST `folderId:null`), 만든 맵·폴더는 지움. **되돌려 깨지는 것까지**: folderId 를 안 넘기면 28 FAIL · 대소문자를 가리면 6 · 동명을 통과시키면 6 | mcp-connector.md §9.18 |
| e2e352 | **MCP `get_map` ↔ `create_map`·`append_to_map` — 저장소 사진이 왕복해도 원래 크기로** (2026-10-17 사용자 요청: "왕복할 때 사진 크기도 원래대로 들어가게 고쳐 줘") | **원인** — e2e351 로 get_map 이 저장소 사진을 서버 주소로 보여 주지만, 그 본문을 create_map 으로 되돌리면 파서가 원격 사진처럼 자리표시 크기(320×200)를 넣었다. **고친 것** — `absolutizeStored` 가 주소 끝에 표시 크기 조각 `#emm=WxH` 를 단다. `sizeDataUrlImages` 안의 `restoreStoredImage` 가 이 꼴(우리 get_map 만 붙인다)을 알아보고 크기를 되살리고 조각을 떼어 상대 경로 `/v1/attachments/<id>` 로 돌린다 — create_map·append_to_map 둘 다(같은 함수를 지난다). 조각 없는 주소는 손대지 않는다. **검증** — 단위 `doc-to-emm.test.mjs` **28항목**(+3·고침 1: 조각에 크기 · create_map 왕복 → 상대 경로·10×10/5×5 · append_to_map 왕복 → 320×96 · 조각 없는 남의 주소는 그대로 320×200). 고치기 전 4항목 FAIL. 나머지 `test:mcp` 그대로 PASS. **dev 실측(2026-10-17, pro #243 배포 뒤 health `41de9b7265dd`)** — 검증 맵 `613505f7…` 의 `get_map` 이 저장소 사진 7장에 `#emm=WxH` 를 달아 보여 줌(예: `#emm=640x129`), 그 주소 하나를 `append_to_map` 으로 같은 맵에 붙인 뒤 다시 `get_map` → 붙인 노드의 사진이 같은 첨부·`#emm=640x129` 그대로(자리표시 320×200 아님). 앱 화면은 사람이 볼 일로 남김. **남는 위험** — 새 맵의 사진이 원래 맵의 첨부를 가리킨다(원래 맵에서 지워 정리되면 깨짐 · 원래 맵 접근 권한이 없는 사람에겐 안 보임) | mcp-connector §9.5 |
| e2e351 | **MCP `get_map` — 저장소로 옮긴 사진·첨부도 보이게** (2026-10-17 사용자 요청: "get_map 에도 첨부 저장소로 옮긴 사진이 보이게 고쳐 줘" — e2e350 dev 실측에서 그림 12장 중 5장만 보였다) | **원인** — 저장 때 서버가 8KB 이상 data URL 사진을 첨부 저장소로 옮기고 `/v1/attachments/<id>` 상대 경로를 남기는데, 직렬화기는 http(s)·data URL 만 알아 그 사진을 건너뛰었다(원래 있던 동작 — 붙여 넣은 사진도 같다). **고친 것** — 컨트롤러가 요청 주소(`requestOrigin`, `PUBLIC_API_URL` 우선)를 `tools.call(…, { origin })` 으로 넘기고, `docToEmm(doc, { origin })` 이 사본에서 사진(`image`·`images[]`)과 첨부(`attachments[].url`)의 상대 경로에 서버 주소를 붙인다(`absolutizeStored`). 머리줄 "사진 N장(files/ 경로 a장 · 저장소 주소 b장)". 직렬화기(코어 공통)는 그대로. **검증** — 단위 `doc-to-emm.test.mjs` **25항목**(+7: 저장소 사진 4곳이 서버 주소로 · 문서 안 사진은 files/ 그대로 · 첨부도 서버 주소 · 수 1·2(같은 사진 한 번, images 가 있으면 옛 image 는 안 셈 — #652 Codex) · 원본 문서 불변 · origin 없으면 예전 그대로 · create_map 으로 왕복해도 같은 주소). 고치기 전 5항목 FAIL 확인. 나머지 `test:mcp` 그대로 PASS. **dev 실측(2026-10-17, pro #242 배포 뒤 health `8ac49f39bdb6`)** — e2e350 의 검증 맵 `613505f7…` 를 `get_map` → "사진 12장(files/ 경로 5장 · 저장소 주소 7장)", 저장소 사진 7장이 `https://api-dev.mindmap.ai.kr/v1/attachments/<id>` 로 제자리에 보임(고치기 전 5장). **남은 것** — 왕복한 사진의 크기는 원격 사진처럼 자리표시(320×200) | mcp-connector §9.5 |
| e2e350 | **MCP `import_pdf` — PDF 의 그림을 글이 아니라 노드 사진으로** (2026-10-17 사용자 요청: "시스템 구성도 요약 그림의 글자를 인식해 모두 넣었는데, 그림일 때는 이미지로 첨부해 줘") | **먼저 밝힌 것** — 사용자가 본 맵(`2026년 코레일유통 정보시스템 유지보수`, 1144 노드)은 `import_pdf` 가 만든 것이 아니다: 루트에 `import_pdf` 의 "출처: PDF" 노트가 없고 "[그림] … / 표시 텍스트: …(판독불가)" 꼴 — AI 가 PDF 를 보고 그림을 글로 옮겨 `create_map` 한 것이다. 그때까지 `import_pdf` 는 그림을 **아예 버렸다**. **구성** — 새 파일 `mcp/pdf-image.ts`(노드 `zlib` 만): 내용 스트림의 `Do` 가 이미지 XObject 를 그린 자리(CTM 상자)를 `PageText.draws` 로 적고, DCT(JPEG)는 바이트 그대로, 그 밖(Flate·LZW·RL·필터 없음)은 화소를 풀어 PNG 로 다시 싼다 — DeviceGray·RGB·CMYK(→RGB)·Cal*·ICCBased(N)·Indexed, 1·2·4·8·16비트, `Decode [1 0]`, SMask(투명도). 2.5MB 넘는 PNG 는 화소를 2·3…배 줄여 맞춘다. 장식은 뺀다: 24pt·16px 미만, 읽은 쪽 절반(3쪽) 이상에 되풀이(로고), 같은 쪽의 같은 그림. 맵 하나 100장·40MB. 그림 해석 예산은 글 읽기 예산(`overBudget`)과 따로 — 큰 사진 하나로 PDF 전체를 거절하지 않는다. `pdf-map.ts` 가 그림을 쪽·위 가장자리 순으로 본문 차례 사이에 끼워 `그림 (p.N)` 노드의 사진(`images[]`, 표시 폭 640)으로 넣는다. 저장할 때 서버가 data URL 을 첨부 저장소로 옮긴다(`doc-images.ts`). 인자 `images:false` 로 끌 수 있다. INSTRUCTIONS 에 "그림 속 글자를 표시 텍스트로 옮기지 말라" 한 문장. **검증** — 단위 `pdf.test.mjs` **86항목**(+19 — #650 Codex 반영 +7: SMask 의 `/Decode` · 400만 화소 넘는 그림은 풀면서 줄임 · TIFF 예측자 2 · 이름 붙은 색 공간 `/CS0` · JPEG+SMask 는 넣고 셈 · RGB `/Decode` 성분마다 · 풀기 예산(시도까지), 일곱 다 고치기 전 FAIL; PNG 인코더 왕복 · 자리 기록(스텐실 제외) · 고른 그림 쪽·위치·형식 · 뺀 까닭(작음·되풀이 로고 3·JPX) · RGB 화소 그대로 · JPEG 바이트 그대로 · Indexed 1비트 팔레트 · Decode 뒤집기·SMask · 같은 쪽 중복 · 맵 배치(글 없는 쪽도 가지) · 수 · 2.5MB 넘는 1200² 잡음 → 600²), `mcp-jsonrpc` 49(인자 `images`). **실측** — 저장소의 `docs/assets/맵진행방향.pdf`(5쪽, 워드 PDF): 그림 12장 전부 PNG 로 원본 그대로(직접 열어 확인), 슬라이드 가지마다 제자리, 151ms. 사용자의 코레일 PDF 는 이 컨테이너에 없어 **그 PDF 로는 재 보지 못했다**(그 맵에도 원본 PDF 첨부가 없다). **dev 실측(2026-10-17, pro #241 배포 뒤 health `2a269790282e`)** — 연결된 emm 커넥터로 `import_pdf(url=저장소의 맵진행방향.pdf 공개 주소)` → "그림 12장은 … 노드 사진으로 붙였습니다", 맵 `613505f7-6039-4ccb-8057-a816507fcf18`(제목 `[검증] PDF 그림 → 노드 사진`). `get_map` 에는 사진이 5장만 보이는데, 저장할 때 8KB 이상 사진 7장이 첨부 저장소로 옮겨져 `/v1/attachments/<id>` 참조가 되고 `get_map`(serialize)은 data URL 사진만 보여 주기 때문이다(**원래 있던 동작** — 붙여 넣은 사진도 같다). 앱 화면에서 12장이 다 보이는지는 사람이 확인할 일로 남겼다. **못 하는 것** — 선·글자로 그린 벡터 도형(그림이 아니라 글로 들어간다), JPEG 2000·JBIG2·팩스 압축(건너뛰고 센다), 인라인 이미지 | mcp-connector §9.17 · user-guide 12 |
| e2e349 | **표·코드블록 편집 팝업 — 창 끌어 옮기기 · 격자에서 긴 셀 다 보이기 · ↵ 줄바꿈 단추 · 노트 뷰어 표/코드 ✎ 편집** (2026-10-15 사용자 요청) | **20 PASS** (dev 실물 Playwright + API 스텁, pro `d54a45f`) — ① 제목줄 끌기 dx-200/dy+120·화면 밖 고정 ② 긴 셀 입력칸 높이=내용 ③ 격자 ↵=셀 안 줄(`<br>` 안 보임)·MD ↵=`<br>`·표 3줄 유지·모드 왕복 ④ 노트 표 ✎→같은 팝업→저장 ⑤ 코드블록 팝업 끌기 ⑥ 노트 코드 ✎→코드블록 팝업→저장 | rich-node-content.md P5-c |
| e2e348 | **받는 표의 긴 셀 자동 줄바꿈 `<br>`** (2026-10-15 사용자 요청: "pdf 또는 AI 로 노드 안에 표·노트(표) 첨부 시 셀 가로 길이가 너무 길면 맵이 이상해진다 — 주변 노드 폭을 보고 자동으로 줄바꿈") | 공개 파서 `table-wrap.ts` `wrapTableCells` 를 `parse.ts flushTable` 에 — md 불러오기·AI·MCP `create_map`/`append_to_map` 공통. 단위 `packages/emm-parser/test/table-wrap.test.ts` **15 PASS**(프런트 `test:unit` 체인): ① 좁은 표는 같은 배열(무변경) ② 사용자 화면의 표(KRS 유지관리 대상, 158em) → 57.2em(상한 58em), 좁은 열(구분)·머리글 그대로, `<br>` 를 빈칸으로 되돌리면 원문과 같음(글자 손실 0) ③ 원래 `<br>` 존중 ④ 링크·코드 한 덩어리 ⑤ 빈칸 없는 한글 30자 → 10em×3줄 ⑥ 열 12개면 열 최소 폭 유지 ⑦ 파서 경로 — 노드 표·노트 표 모두 `<br>`, 짧은 표는 없음. **되돌려 깨지는 것 확인**: 파서에서 줄바꿈을 빼면 ⑦ 2건 FAIL. 실제 줄: `OS : Windows 10, Windows Server / ⏎ DB : MS-SQL(로컬) / Oracle19C(서버) / ⏎ 통신방식 : …` — 구분 기호 `/` 뒤에서 끊긴다. **알아 둘 것**: 이미 만든 맵의 표는 그대로(다시 불러오면 적용) · MCP `import_pdf` 는 표를 만들지 않는다(쪽 글을 문단으로 담는다) — 화면의 표는 AI 가 PDF 를 읽어 `create_map` 한 경로로 보인다 | rich-node-content.md P5-b |
| e2e347 | **연결 맵 — 노드를 새 맵으로 떼어 저장 · 저장된 맵 연결 · 잠금 · 문서함 연결 수** (2026-10-14 사용자 요청, 공개 코어 — 같은 날 사용자 결정) | 구성: **pro-dev 실물 번들**(pro `d38b9a4`, 코어 #640) + Playwright `page.route` 로 문서·편집 잠금·저장을 흉내 낸 작은 서버(큰맵 P: 가지1⊃잎1 · 연결 노드 lk→C, 작은맵 C: C가지1⊃C잎, 붙일맵 D). **19 PASS / 0 FAIL** — ① `?map=P` 로 열면 연결 노드가 C 의 중심주제 내용으로 보이고 C가지1·C잎이 그 아래에, 아이콘 줄에 연결 배지, 이 탭이 C 의 잠금도 쥠 ② 다른 브라우저 컨텍스트에서 C 를 열면 `readonly-badge` ③ C잎을 큰 맵 안에서 고치고 ☁ 저장 → 큰 맵 PUT 의 lk 는 `linkMapId`+이름만(하위 없음, C 노드 없음), C PUT 은 중심주제 = 연결 노드 내용 + 고친 잎, 명시 저장이라 `keepVersion` ④ 가지1 선택 → 🔗 ▸ 새 맵으로 저장 → POST /maps '가지1', 그 맵 문서 = 중심 가지1 · 가지 잎1, 큰 맵 저장본의 b1 은 연결·하위 없음, 화면은 그대로, 새 맵 잠금도 쥠 ⑤ 🔗 ▸ 저장된 맵 붙이기 → 고르기 창에 지금 맵은 없음, 이미 연결된 C 는 '이미 연결' 안내, D 를 새 중심주제로 → d1 이 보이고 저장본 둘째 중심이 연결(가지 없음) ⑥ 문서함 정보 팝업 `browser-info-linked` '맵 2개에 연결됨'(목록 응답의 `linkedFrom`). Codex 지적 3건(연결 맵 저장 실패를 '저장됨'으로 삼키던 것 · 고리가 바깥 상태를 덮어쓰던 것 · 무변경 저장의 색인)은 병합 전에 고쳤다. **검증하지 못한 것**: 서버의 `map_links` 집계(`syncMapLinks`·목록 `linkedFrom`)는 스텁이라 실물 DB 로 돌리지 못했다 — dev 에 델타 적용 뒤 확인 · 연결 안의 연결(깊이)·고리 차단의 화면 동작 · 잠금을 잃었을 때(하트비트 held=false) 회색 전환 | linked-maps.md |
| e2e346 | **MCP `import_pdf` — PDF → 새 맵, 요약 없이 글 전체(11번째 도구)** (2026-10-14 사용자 요청: "PDF 를 첨부하면 맵으로" · 결정: "요약하지 말고 내용을 구조화해서 PDF 내용을 모두 담아야 한다") | 구성: 단위 `apps/api/test/pdf.test.mjs` **67항목**(`test:mcp` 에 추가; Codex 리뷰 네 차례 반영 +14 — 압축 폭탄(스트림 하나·문서 합계)·뒤에 오는 간접 `/Length` 와 글 속 `endstream`·`/Rotate` 90 상속·270·같은 스트림을 `/Contents` 에 되풀이·`q` 600단 복원·`pages` 로 건너뛴 쪽 사이 문단 잇지 않기·`q` 1,024단 초과 거절·한 쪽 글자 조각 100,000 초과 거절·객체 스트림 안의 `/Length`·Form XObject 의 글꼴 상속·글자열 크기 상한(쪽 2MB). `q` 600단 복원(짝 맞춤 확인)을 뺀 13항목은 고치기 전 FAIL 확인 — 시험 PDF 를 테스트 안에서 zlib 로 만든다: 글자열·필터·암호·객체 스트림·증분 저장·WinAnsi·Type0 한글 ToUnicode·Wingdings·Form·책갈피·쪽 범위·그림자 사슬·머리글/쪽 번호·문단·목록 단계·**원문 글이 모두 맵에**·한 장 통째로) + `mcp-jsonrpc.test.mjs` 도구 열하나·openWorld 다섯(49항목). 새 파일 `mcp/pdf-parse.ts`(노드 `zlib` 만, 외부 패키지 없음) · `mcp/pdf-map.ts`, `attachments/remote-image.ts` 에 `fetchRemotePdf`(SSRF 방어 그대로 + `%PDF-` 머리 확인), `McpModule` 이 `AttachmentsModule` 을 import(`McpToolsService` 의 `@Optional()` 다섯째 인자 — MapsModule 이 이미 같은 모듈을 import 하므로 DI 순환 없음). **결정(§9.17)** 서버가 맵을 만든다 · 빼는 것은 머리글/바닥글·쪽 번호·겹친 글자뿐(숫자로 알림) · PDF 는 앱 첨부(`AttachmentsService.open` 권한)·url·data_base64(대화 첨부는 도구로 못 받는다). **실측(개발 PC)** 고려대 가이드라인 5쪽 100% · NIA 보고서 18쪽 100% · "Attention Is All You Need" 15쪽 99.9%. **한계(정직하게)** — 이 컨테이너에서는 npm 레지스트리가 막혀 `npm ci` 를 못 했다. 전역 TypeScript 6 로 `src` 를 옮겨 pdf 60 PASS, `@nestjs/*`·`pg` 를 스텁한 채 mcp-jsonrpc 49 PASS(패치 전 코어에 새 시험을 돌리면 '도구는 열하나' FAIL 확인), 나머지 `test:mcp` 단위 9개 그대로 PASS, `tsc --noEmit` 오류 273 → 281 — 늘어난 8건은 전부 `@types/node` 누락(`Buffer`·`zlib`) 이고 다른 새 오류 0. 실제 `tsc`·`nest build`·`pro-module-di`·부팅 스모크는 **CI 에 맡겼다**. **dev 에서 실제 첨부·URL·AI 대화로는 아직 재 보지 않았다** **dev 실측(2026-10-15, Aside → dev)** 도구 11개 보임 · url=고려대 가이드라인 → 맵(제목 17·문단 53·노드 71, 원문 그대로) · 한글 줄바꿈 자리에서 낱말이 띄어 이어지던 버그("제시함으로 써")를 보고받아 `joinLine` 으로 고침(+7 시험) | mcp-connector §9.17 · user-guide 12 |
| e2e345 | **MCP `get_youtube_transcript` — 유튜브 영상 URL → 맵(10번째 도구, 읽기 전용)** (2026-10-14 사용자 요청: "유튜브 영상 URL 을 주고 맵으로 만들어 줘") | 구성: 단위 `apps/api/test/youtube.test.mjs` **62항목**(`test:mcp` 에 추가; Codex 리뷰 반영 +2 — `t=` 로 중간부터 읽으면 그 앞 챕터에도 가지를 만들라던 안내. 고치기 전 1항목 FAIL 확인 — 주소 해석·`t=`·시각·챕터·자막 XML(srv3 포함)·소리 표시·트랙 고르기·문단/쪽 나누기·이어 읽기·가짜 fetch 클라이언트(ANDROID→IOS, `LOGIN_REQUIRED` 는 한 번만·바로 이유)·결과 문장) + `mcp-jsonrpc.test.mjs` 도구 열·읽기 전용 넷·openWorld 넷(46항목). 새 파일 `mcp/youtube.ts`(외부 의존 없음). **결정(§9.16)** 서버는 영상 정보·챕터·시각 붙은 자막만 돌려주고 요약과 `create_map` 은 부른 AI 가 한다(서버 AI 호출 없음). **한계(정직하게)** — 이 컨테이너에서는 npm 레지스트리가 막혀 `npm ci` 를 못 했다. 전역 TypeScript 6 로 `src` 를 옮겨 youtube 62 PASS, `@nestjs/*` 를 스텁한 채 mcp-jsonrpc 46 PASS(패치 전 코어에 새 시험을 돌리면 '도구는 열' FAIL 확인), `tsc --noEmit` 오류 수는 main 과 같음(273 — 전부 의존성 누락, 새 오류 0). 실제 `tsc`·`nest build`·`test:mcp` 전체는 **CI 에 맡겼다**. 실제 YouTube 실측은 개발 PC 에서만 했다(7분 한국어 영상 챕터 8 · 58분 영상 · 자막 없음 · 없는 영상 · `t=300` · `lang:"en"`) — **dev 서버 IP 에서 로봇 확인(`LOGIN_REQUIRED`)으로 막히는지는 아직 재 보지 않았다** | mcp-connector §9.16 · user-guide 12 |
| e2e343 | **MCP `push_map_to_github` — 맵에서 고친 내용을 GitHub 파일에 반영(9번째 도구)** (2026-10-14 사용자 요청: `import_github_docs`·`update_map_from_github` 로 만든 맵에서 고친 내용을 저장소 파일에) | 구성: 단위 `apps/api/test/github-push.test.mjs` **105항목**(`test:mcp` 에 추가; Codex 리뷰 반영 +11 — 같은 글 둘에서 첫째 고침이 사라지던 짝짓기, 새 절 안의 메모가 반영 뒤 사라지던 것. 고치기 전 5항목 FAIL 확인) + `github-docs.test.mjs` **86항목**(그대로 통과 — `sectionizeRanged`·`selectNoteBlocks`·`ensureFolderChain` export, `FILE_META_RE` 고침) + `mcp-jsonrpc.test.mjs` 도구 아홉. 새 파일 `mcp/github-push.ts`(순수: 표시 읽기·파일 이름·줄 범위 절 비교·원문은 바뀐 줄만 고침·새 파일 그리기·반영 뒤 맵 맞추기·확인 코드·blob sha·허용 목록) · `github-client.ts` 의 `GithubWriter`(Git Data·Pulls). **결정(§9.15)** 새 파일 = 태그 `새파일`(`새파일:이름.md`) 또는 이름 머리 `[새파일]` · 파일 안은 내용·밖은 메모(`메모` 태그·`[메모]`) · 미리보기 → 확인 코드(`confirm`) · 기본 PR · 파일 삭제 안 함 · 쓰기 토큰 `GITHUB_WRITE_TOKEN` + 허용 목록 `GITHUB_PUSH_ALLOW`. **한계(정직하게)** — 이 컨테이너에서는 npm 레지스트리가 막혀 `npm ci` 를 못 했다. 그래서 TypeScript 6 `transpileModule` 로 `src` 를 옮겨 단위 테스트를 돌렸고(github-push 105 · github-docs 86 · emm-to-doc 40 · doc-to-emm 18 · append-to-map 56 · check-items 44 · map-template 42 PASS), `@nestjs/*` 가 필요한 `check-items-tool`·`mcp-jsonrpc`·`pro-module-di` 와 실제 `tsc`·`nest build` 는 **CI 에 맡겼다**. 진짜 GitHub 쓰기·DB·AI 대화는 못 재 봤다 — dev 배포 뒤 시험용 저장소로 확인이 남았다 | mcp-connector §9.15 · user-guide 12 |
| e2e341 | **문서함 ▸ 폴더·맵을 끌어서 옮기기** (2026-10-14 사용자 요청: "폴더 드래그 및 파일 드래그로도 이동") | 데스크톱 표의 폴더 줄·맵 줄 `draggable` → 폴더 줄에 놓으면 그 안으로, 끄는 동안 맨 위에 뜨는 🏠 홈 띠(`browser-drop-home`)에 놓으면 최상위로. 이동은 📂 버튼과 같은 경로(`moveMapTo`·`moveFolderTo`). 놓을 수 없는 곳(제자리·자기·자기 하위)은 `preventDefault` 를 하지 않아 금지 커서, 놓을 자리는 `data-drop=on` + 테두리. 🏠 홈 띠는 **합계 줄 위에 덮어** 그린다 — 처음엔 목록 맨 위에 끼워, 끌기를 시작하는 순간 모든 줄이 **34px 밀려** 손 아래 줄이 바뀌었다(이 e2e 로 dev 실물에서 잡았다 · Playwright `dragTo` 가 목표를 놓쳐 멈춤). 접힌 폴더 위 0.7초 → 펼침, **0.7초 안에 떠나면 예약 취소**(Codex 지적 — 스친 폴더가 뒤늦게 펼쳐져 줄이 밀렸다). 구성: **pro-dev 실물 번들**에 Playwright `page.route` 로 api-dev·auth-dev 스텁(폴더 A⊃A1·B, 맵 m1∈A·m2∈홈), PATCH 를 기록. **dev 실물(pro 커밋 `57383b8`) 18 PASS / 0 FAIL** — ⓪ 끌기 시작 전후 줄 위치 차 0px(고치기 전 34px)·끌지 않을 때 홈 띠 없음·줄이 draggable ① 맵→폴더 PATCH `/maps/m2 {folderId:B}`·끝나면 띠 사라짐 ② 폴더→폴더 PATCH `/folders/A {parentId:B}` 하나만(안의 맵 PATCH 없음) ③ 자기 하위·지금 부모·자기 자신 위는 `dragover` 거부(`defaultPrevented=false`) + 요청 없음 3건 ④ 끄는 동안 홈 띠 표시·놓으면 `{parentId:null}` ⑤ 접힌 폴더 위 0.7초 → 펼침·강조·놓지 않고 끝내면 해제 ⑥ 0.7초 안에 떠나면 안 펼침. 함정 3가지 — Playwright `dragTo` 는 **놓을 수 없는 곳**(dragover 미허용)이면 놓기를 끝내지 못하고 기다린다 → 거부 항목은 `DragEvent` 를 직접 보내 `defaultPrevented` 로 잰다 · 홈 띠처럼 **끌기를 시작해야 생기는 목표**는 `dragTo` 가 먼저 찾다가 멈춘다 → `page.mouse` down·move·up · 데스크톱 폴더 토글에는 `aria-expanded` 가 없다(폰만) → 펼침은 ▼/▶ 글자로. 폰(compact)은 HTML 끌기가 손가락으로 되지 않아 대상 밖(⋯ 시트) | document-library.md · 가이드 08 |
| e2e340 | **문서함 ▸ 폴더를 다른 폴더로 이동 — 안의 맵·하위 폴더도 함께** (2026-10-14 사용자 요청: "#폴더를 다른 하위폴더로 이동할수 있게… 폴더이동시 폴더내의 파일도 같이 이동") | 서버(`PATCH /v1/folders/:id {parentId}`, 자기·자손 400, 같은 이름 409)는 이미 있었고 화면에 길이 없었다. `MapBrowser` 폴더 줄 관리 칸에 📂 `browser-folder-move`, 폰 ⋯ 시트에 `m-folder-move` → `FolderPickerDialog` 에 `disabledIds = folderSubtreeIds(…)`(자기·하위 흐림). 폴더의 `parent_id` 하나만 바뀌므로 맵(`folder_id`)·하위 폴더(`parent_id`)는 **따로 옮기지 않아도 따라간다**. **보강(Codex 지적)**: 고르는 창에서 Esc 를 누르면 문서함의 Esc 처리도 함께 돌아 **문서함까지 닫혔다** — 맵 이동 창에도 원래 있던 문제. 창이 떠 있으면 문서함 쪽이 비켜선다(`moving || movingFolder`). 단위 `folderTree.test.ts` **4 PASS**(손자까지 · 중간 폴더 · 하위 없음 · 고리 데이터에서도 끝남 — 체인에 넣었다). **검증하지 못한 것**: 이 세션은 npm 레지스트리가 네트워크 정책에 막혀 `npm ci` 가 안 돼 브라우저 e2e 를 돌리지 못했다 — 타입 검사·단위·빌드는 CI 로 확인 | document-library.md · 가이드 08 |
| e2e339 | **관리자 콘솔 ▸ 주소록관리 탭 자리 · 인증번호 메일 실패를 말한다** (2026-10-14 사용자 요청: "관리자 메뉴에서 팀구독자 대상으로 주소록 관리화면" · 보고: "/admin 인증번호 받기가 오류" — #628) | **① 자리**: `AdminPage` — `collab` 기능이 켜진 서버에서만 회원관리 뒤에 '주소록관리' 탭(`admin-tab-contacts`), 알맹이는 `@pro` 의 `ProContactsAdminPanel`(공개판 스텁은 기능 패널). 탭이 실제로 서고 팀 요금제 회원 주소록이 열리는지는 **유료 저장소 PR 검사**(코어 `9be5c1f` 에 얹어 Playwright)에서 확인. **② 인증번호 메일 실패**: SMTP 가 거절하면 예외가 그대로 올라가 화면에 `Internal server error` 만 떴다 → **503 + 메일 서버 응답**, 보내지 못한 번호의 재발송 대기를 풀어 곧바로 다시 누를 수 있게. 빌드한 `AccountService` 에 실패하는 가짜 메일을 붙여 **3 PASS**(503 · 문장에 SMTP 응답 `535-5.7.8 …` · `email_verifications` 대기 풀림). **재현하지 못한 것**: dev 의 가입 인증번호 발송은 `sent:true`, 비관리자 계정으로 `/admin` 을 Playwright 로 돌리면 "관리자 계정이 아닙니다" 가 정상 — 관리자 계정에서 난 오류의 원인은 이 PR 뒤 화면에 뜨는 문장으로 가린다 | collaboration/30 §5 · admin-console |
| e2e327 | **첫 화면 보호(렌더 단계) + 진단 훅** (2026-10-01 사용자 보고: Ctrl+F5 뒤에도 중심 주제가 화면 아래 ~820px — 스크린샷 미니맵으로 pan +668 상당) | **재현 시도** 프로덕션 빌드(`vite preview`)에서 사용자 HTML 의 원본 맵을 `?map=` 로 열며 창 2000×975 · DPR 1.25 · 로딩 중 미니맵 켬 · 2.5초 느린 응답 — 셋 다 72px. **고침** 원인과 무관하게 맞도록: 문서를 연 뒤 사용자가 아무 조작도 하기 전(document `pointerdown`·`wheel`·`keydown`, `homeSeq` 바뀌면 초기화)에는 캔버스가 **렌더 단계에서 첫 화면 pan** 을 쓴다(`homeGuard`; `storePanX/Y` 와 실효 `panX/Y` 를 가름). `refreshFromServer` 의 `keepView` 는 `homeArmed:false` 로 넣어 의도한 뷰를 지킨다. 진단 훅 `window.__emm.viewport()`(스토어·실효 pan·캔버스·루트·rootScreenTop·노드 수). **검증** `guide04-home-view.mjs` ⑨ 조작 전 스토어 pan +668 → 화면 72px ⑩ 포인터 조작 뒤 스토어 +300 → 따른다(471) ⑪ `homeArmed:false` 뷰는 보호 안 함 ⑫ 훅 출력 ⑬ 변경 이력 `__emm.viewportLog()`(reset·setHomePan·gesture·스택) — **13항목 PASS** · 회귀 `guide04-large-map` 14 · `guide03-connector` 58 · tsc·unit·build. **사용자 측정(2026-10-02)**: 새로고침 뒤 클릭 없이 `rootScreenTop 72 · homeGuard true · pan (0,−98)` — 열자마자는 맞다; 앞선 어긋남은 조작 뒤의 코드 계산 pan | 10-canvas "첫 화면 보호" · e2e316 |
| e2e323 | **MD 왕복 레이아웃·노트 복원 + HTML 뷰어 첫 화면·미니맵** (2026-09-30 사용자 보고: "내보냈다 불러오면 레이아웃이 틀리다", "노트를 '노드로' 옵션 없이 원래대로", "HTML 도 원래 레이아웃이 아니다 · HTML 에 미니맵") | **원인** ① `declareFromMap` 이 `settings.levelLayouts` 만 봐서 `import_github_docs` 처럼 노드 `layoutType` 에만 있는 레이아웃(진행트리 안의 트리 열)이 `levels:` 에 안 나가 되읽은 맵이 전부 진행트리가 됐다 ② 노트가 블록으로 나가는데 되읽기는 앱 옵션(노드로)을 따라 코드·표가 자식 노드가 됐다(2,847 → 4,629노드) ③ 뷰어는 열 때 2% 전체 맞추기라 12개 열이 실처럼 보였다. **고침** ① `deriveLevelLayouts(branches)`: 깊이별 자식 있는 노드의 layoutType 이 전부 같으면 그 깊이의 레이아웃으로(설정이 있으면 설정 우선) ② 선언 키 `blocks: note`(내보내기가 적음) → `parseMarkdownMapFile` 이 옵션과 상관없이 노트 배치 + `adjacentQuoteIsBody`(견출에 붙은 `>` = 본문 줄, 빈 줄 뒤 `>` = 노트; 내보내기가 여러 줄 노드의 나머지 줄을 붙여 쓰도록 `pushBodyBlocks` 변경) · 안내에 "노트는 원래대로 복원했습니다" ③ 뷰어 `home()`(100% · 트리는 위 72px/왼쪽 40px · 방사형은 가운데) + 미니맵(▦ 단추, 노드 사각형·화면 사각형·클릭·끌기·localStorage). **검증** 파서 `test/blocks-note.test.ts` **14** · 프런트 `emmDeclaration.test.ts` ⑤ **6** · `importMapFile.test.ts` ⑤ **9**(①② 기대값 갱신) · 브라우저 `guide08-viewer-home-minimap.mjs` **9** · **사용자 실제 맵**(HTML 내보내기의 2,847노드) 을 MD 로 내보냈다 옵션 "노드로" 로 되읽음: 노드 2,847 · 노트 7,411 · 깊이 1·2 tree-right 그대로(3+ 는 상속과 같은 tree-right) · restoredNotes. 회귀: 적합성 15/15 · 파서 단위 260 · API `test:mcp` · `check:emm` · 프런트 tsc·unit·build · `guide03-connector`·`guide05-note-multi`·`guide01-browser-refresh`. **알려진 한계** 노트 안 줄 끝 두 칸 공백·표 빈 마지막 칸은 되읽으며 정리돼 두 번째 내보내기 글자만 다르다 | emm-spec §3.7 · markdown-export §1.10·§2 · 20-export 뷰어 절 · user-guide 08 |
| e2e322 | **큰 맵 — 뷰포트 컬링 · NodeRenderer memo · "여는 중" 안내** (2026-09-30 사용자 보고: "2,847노드 맵을 불러온 뒤 한참 편집이 안 된다", "불러오는 동안 안내가 없다") | **계측**(임시 렌더 카운터 + 긴 작업 타임라인, 프로덕션 빌드, 4,629노드 MD): 불러오기 24초 — Canvas 렌더 5회 중 하나가 13~18초, computeLayout 2회, NodeRenderer 13,887회; 다 열린 뒤 **클릭 1,716ms**(노드 렌더는 2개뿐 — SVG 2만 요소의 브라우저 레이아웃). **고침** — ① 400노드 이상이면 화면(+절반 여백)에 걸리는 노드·엣지·접힘 칩만 DOM 에(선택·편집·검색·드롭·다중 선택 노드는 예외) ② `NodeRenderer` memo + 안정된 `onSelect(id)`/`onOpenPopover` + 빈 다중선택 같은 참조 ③ 엣지 부모 찾기·접힘 칩 자식 평균의 O(n²) 제거, `buildKanbanFromMap` memo ④ `openingLabel` 오버레이(`withOpening`·`afterPaint`) — 불러오기·서버 열기. **결과**(같은 계측): 불러오기 **1.7초** · 클릭 **17ms** · NodeRenderer 12회. 브라우저 `guide04-large-map.mjs`(vite + 크로미움) ① 2,441노드 진행트리를 열면 DOM 19개 ② 먼 노드 센터 → 그 노드 DOM 에, 중심 주제는 빠짐 ③ 화면 밖 노드 선택 → 그려짐 ④ 맞추기(2%) — 화면(+여백)에 든 1,164개 빠짐없이 ⑤ 원위치 → 다시 일부 · 중심 주제 72px ⑥ 선택 18ms ⑦ 30노드 맵은 전부 ⑧ 781노드 MD 불러오기 — 오버레이 [true,false] · 문구에 노드 수 · 끝나면 없음 — **14항목 PASS**. 회귀: `guide04-home-view` 8 · `guide03-connector` 58 · `guide04-layout-nested` 17 · `guide03-calendar` 55 전부 통과 · 프런트 `tsc -b`·unit·build | 10-canvas "큰 맵" 절 · user-guide 04 |
| e2e316 | **첫 화면 보정을 "한 번" 에서 "켜져 있는 동안 계속" 으로** (2026-09-29 사용자 보고: e2e315 배포 뒤에도 2,847노드 진행트리 맵이 **빈 화면**으로 열림 — 미니맵은 내용이 화면보다 ~4,000px 아래) | **조사** — 사용자가 보낸 HTML 내보내기의 원본 맵(중심 1·가지 12·노드 2,847·process-tree-right)을 로컬 vite(개발 빌드)와 `vite preview`(프로덕션 빌드)에서 API 응답을 가로채 `?map=` URL 열기로 재현 → 중심 주제 위 72px 정상. 문서함 같은 탭 열기·미니맵 연 채 열기·닫고 다시 열기·맞추기 뒤 원위치·다시 열기+뷰 유지 시나리오 모두 72px. **재현하지 못했다.** dev 번들(`index-Dw9Lmrj1.js`)에 e2e315 코드가 있는 것은 확인. 한 번짜리 보정은 "잡은 뒤 배치가 바뀌면" 낡는 구조라, 원인과 무관하게 **마지막 배치가 이기도록** 바꿨다: `viewportStore.homeArmed`(reset 이 켜고 setPan·setZoom·zoomIn/Out·requestFit·requestCenterNode 가 끈다) + 캔버스 효과가 `[homeArmed, nodes, layoutType]` 마다 현재 배치로 `setHomePan`(같은 값이면 안 건드림, 배율 100 이 아니면 안 함). 모듈 변수 `handledHomeSeq` 제거. **검증** `guide04-home-view.mjs` ①~⑥ 그대로 + ⑦ 첫 화면이 살아 있을 때 낡은 pan(+4000)을 흉내 내고 노드를 추가하면 다시 위 72px ⑧ 사용자가 옮긴 뒤(setPan)엔 노드를 추가해도 그대로 — **8항목 PASS**. 사용자 맵 URL 열기 재현 72px | 10-canvas "뷰포트는 문서 경계를 넘지 않는다" 보강 · e2e315 |
| e2e315 | **첫 화면(원위치)을 레이아웃에 맞춘다 — 트리·진행트리는 중심 주제를 위쪽에** (2026-09-29 사용자 지적: ChatGPT 로 만든 2,847노드 트리 맵이 "위부분에 공간이 많이" 빈 채로 열렸다) | **원인**: 원점을 화면 가운데에 놓는데 트리·오른쪽은 중심 주제가 원점 위 235px, 진행트리는 250px 에 있고 아래로만 자란다(실측 918px 캔버스에서 중심 주제 위 변 186px). **수정**: `viewportStore.reset()` → `homeSeq` → 캔버스가 한 tick 뒤 레이아웃을 보고 tree-right·tree-down·process-tree-right 면 중심 주제 위 변을 72px 에 (세로만). 브라우저 `guide04-home-view.mjs`(vite + 크로미움, 4,882노드 문서 가져오기 모양 맵): ① 트리·오른쪽+레벨별 진행트리 열기 → 위 72px·100%·pan x 0 ② 진행트리 ③ 트리·아래 ④ 방사형은 가운데 그대로 ⑤ 같은 문서에서 레이아웃만 바꾸면 이동 상태 그대로 ⑥ 다시 열면 다시 위 72px — **6항목 PASS**(2회). ★ 함정: vite 를 띄운 채 `viewportStore.ts` 를 고치면 HMR 이 스토어를 두 벌로 만들어 ⑥ 이 거짓 실패한다 — vite 재시작으로 해결(doc-shots README 의 알려진 함정) | 10-canvas "뷰포트는 문서 경계를 넘지 않는다" 보강 · user-guide 04 |
| e2e314 | **연결선 줄기 끌어 옮기기** (2026-09-29 사용자 보고: "연결선이 노드 연결선과 겹치지 않도록 — 선택하여 좌우로 드래그해 높이를 조절할 수 있게") | 단위 `connectorGeometry.test.ts` ⑧ 6항목(4점 줄기 판정 · offset 으로 줄기만 이동 · 가로 줄기는 y · 3점 길은 그대로 · 6점 길 · 0/NaN) — 전체 40 PASS. 브라우저 `guide03-connector.mjs` ⑩ 8항목 추가(손잡이 표시 · 마우스로 40px 끌면 배율(72%)로 환산된 offset 저장 · 줄기가 그만큼 이동 · 패널 값·[제자리로] · undo 한 단계·redo · 제자리로 → 값 삭제 · mmd `offset:` 왕복 · HTML 뷰어 줄기 거리 일치) — **52항목 PASS**(2회). **보강(같은 날 "줄기 끌기가 안 된다")**: 손잡이가 줄기 가운데 라벨 밑에 깔려 있었다 → 라벨 층 위로 + 라벨 비킴 + 줄기 선 자체를 잡는 획. ⑪ 6항목 추가(손잡이가 라벨과 안 겹침 · `elementFromPoint` 로 맨 위가 손잡이/줄기 획 · 줄기 선을 잡아 30px 끌면 offset · 라벨도 따라감) — **58항목 PASS**(2회) | 10-canvas §31 · emm-spec §3.7 · user-guide 03 |
| e2e306 | **연결선 — 시작 면·끝 면 고르기** (2026-09-23 사용자 요청: "두 번째 연결선을 왼쪽 노드의 아래에서 오른쪽 노드의 아래면으로 이으면 깔끔하겠다 — 시작 면과 끝 면을 설정할 수 있게") | 단위 `connectorGeometry.test.ts` ⑦ 15항목(auto 해석 · 둘 다 auto 는 예전 규칙 · 아래→아래/위→위/왼→왼 고리 + 사이 상자 회피 · 마주 봄 ㄷ/등짐 6점 · 직각 ㄱ/ㄹ · 한쪽만 정함 · 점 정리) — 전체 34 PASS. 브라우저 `guide03-connector.mjs` ⑨ 10항목 추가(패널 단추 · 아래→아래 시작/끝점이 면 한가운데 · 줄기가 둘 아래 바깥 · 문서 저장 · 왼쪽 아래→오른쪽 아래 4점 · 오른쪽→위 · 자동 복귀로 값 삭제 · mmd `fromSide/toSide` 왕복 · HTML 뷰어 같은 고리) — **44항목 PASS**(3회 연속). 파서 `declaration.test.ts` ⑥ 에 면 키 포함 | 10-canvas §31 · emm-spec §3.7 · user-guide 03 |
| e2e308 | **손님 [구매하기] → 파일 받기 → 환불 기록** (2026-09-24, 27b §8.2.1. 사용자 결정: *"수동 환불로 먼저 연다"*) | 브라우저 e2e307(vite + 크로미움 + **실제 API**(목 모드) + **실제 PostgreSQL 16**, 다운로드 파일 내용까지 읽는다): 잠김 띠에 [구매하기] · **사기 전에** "다운로드 전에는 전액 환불"·무엇을 받는지·**무엇이 안 들어가는지**(사진·첨부) · 이메일·휴대폰 없이는 결제 불가 · 목 모드면 **가짜 주소로 보내지 않고 왜인지 말한다** · 원장에 미결제 생성 · 관리자 [결제완료 처리](목 모드) → paid · 손님이 이어서 → **열쇠 1개만** 만들어진다 · [파일 받기] → **다시 불러올 수 있는 뷰어 HTML**(`id="easymindmap-map"`) · `downloaded_at` 이 찍힌다(청약철회 경계) · 관리자 목록에 제목·이메일·다운로드 여부 · **이유 없는 환불 거절** · 사유를 적으면 `refunded`+사유 기록 · **두 번 누르면 409** · 환불 뒤에는 같은 열쇠로 못 받고 **만료·없음·환불을 구분하지 않는다** — **27항목 PASS**. **문지기 1** — 실 PG 모드에서 [결제완료 처리] 는 409 로 막히고 원장도 그대로다. 되돌려 깨뜨리기: 그 판정을 빼면 **돈을 받지 않은 판매가 `paid` 가 된다** | 27b §8.2.1 · open-core-boundary §5.4 |
| e2e309 | **산 사람의 사진·첨부 — 코어가 열고 판정은 유료가 한다** (2026-09-27, 27b §8.2.2 **8단계**) | 브라우저 e2e309(vite + 크로미움 + **실제 API** + **실제 PostgreSQL 16** + **실제 파일 저장소**, 진짜 PNG·txt 를 올려 유료 맵에 걸고 받은 zip 을 풀어 본다): **열쇠 없이 404** · **아무 열쇠나 대도 404** · 무료 공개 경로로도 404(값을 매긴 맵이다) · 결제 뒤 열쇠 → **사진을 받는다**(PNG 매직 바이트) · `no-store`·`no-referrer` · 첨부 파일도 받는다 · ★**같은 열쇠로 다른 맵의 첨부는 404**(먼저 그 맵의 것인지 보고 그다음에 묻는다) · 브라우저에서 [파일 받기] → **.zip**(`files/bonus.txt` 원본) · 사진이 **data URL 로 박혀** 있다 · **서버 주소가 남아 있지 않다** · 화면이 첨부 수를 말한다 — **16항목 PASS**. 되돌려 깨뜨리기: 구매 판정을 빼면 **열쇠 없이 아무나** 유료 맵의 사진·첨부를 받는다(3 FAIL). **설계** — 내보내기를 두 벌로 만들지 않았다: 손님이 받는 파일은 저자의 `[내보내기]` 와 **같은 함수**(`buildExportPackage`)가 만들고, **첨부를 가져오는 길만** 갈아 끼운다(`AttachmentBytesFetcher`) | 27b §8.2.2 · api-spec `POST /published/{id}/attachment` · open-core-boundary §5.4 |
| e2e303 | **연결선 — 노드와 노드를 잇는 선** (2026-09-22 사용자 요청: 각진/둥근 · 두께·색·실선/점선 · 화살표 양쪽/한쪽/없음 · 선 가운데/위/아래/곁가지 라벨. 결정: 기본 파랑, 곁가지는 라벨) | 브라우저 `guide03-connector.mjs`(vite + 크로미움, 샘플 맵): 툴바 [연결] → 배지 → 끝 노드 클릭 → 선 1개·선택·스타일 탭 패널 · 기본값(파랑 `#2563EB`·둥근 Q·끝 화살표·1.6) · 패널로 각진/두께 3/파선 `12 9`/양쪽·없음/점선/색·기본(파랑) 복귀 · 라벨 두 줄·곁가지 줄기·캡슐 rx=h/2·도형 없음·원·위 · 끝 노드 접으면 감춤/펼치면 복귀 · 노드 클릭에 선택 해제 · 선 클릭 재선택 · Esc · Delete · 되돌리기(라벨째) · 연결 모드 Esc 취소 · 같은 from→to 중복 없음 · 끝 노드 삭제 → 정리 → 되돌리기 · mmd 내보내기 `connectors:` 경로 → 다시 읽어 같은 선 · HTML 뷰어 `.mm-conn`/라벨/파랑/둥근/선 층 맨 뒤 — **34항목 PASS**(4회 연속). 단위 `connectorGeometry.test.ts` 19(고리 줄기 장애물 회피 포함) · `nodePath.test.ts` 14 · 파서 `declaration.test.ts` ⑥ 6 | 10-canvas §31 · emm-spec §3.7 · user-guide 03 · 09 |
| e2e304 | **저자 화면 — 값 칸 잠금·셈 · 정산 계좌 · 판매·정산 창** (2026-09-22 사용자 요청 "저자 화면부터 만들어줘", 27b §8.1.1·§8.1.2) | 브라우저 e2e304(vite + 크로미움 + **실제 API**(:3010, 유료 모듈 적재) + **실제 PostgreSQL 16**): 계정 메뉴에 [💰 판매·정산] · 창의 계좌 배지(확인됨/등록 전/확인 대기/반려됨+사유) · 계좌번호 칸이 없다 · 등록 → 서버 문장이 남는다 → DB 에 그대로 · 판매 내역 행(제목·값·수수료·저자몫) · 아직 받지 않은 금액 · 정산 회차 · **퍼블리싱 대화상자**: 계좌 확인 전 값 칸 잠김(칠 수도 없다)+사유+그 자리 등록, 확인 뒤 열림 · 4,900원 → 수수료 −490 · 원천징수 −145 · 받는 금액 4,265(합치지 않는다) · 범위 밖 경고 — **28항목 PASS**. 되돌려 깨뜨리기: 값 칸 잠금을 빼면 2 FAIL(계좌 없는 저자가 값을 매긴다) | 27b §8.1.1·§8.1.2 · open-core-boundary §5.4 |
| e2e305 | **관리자 콘솔 ▸ 판매관리** — 요율 · 계좌 확인/반려 · 정산 회차 · 보냄 표시 (2026-09-22, 27b §8.3.1) | 브라우저 e2e305(vite + 크로미움 + **실제 API**(:3010) + **실제 PostgreSQL 16**, 서버와 같은 규칙으로 만든 진짜 관리자 표): 탭이 설정관리 앞에 난다 · 요율 6칸이 DB 값 · 저장이 DB 까지 · **요율 150% 는 서버가 거절하고 그 문장이 보인다**(DB 그대로) · 확인 대기가 위로 · 계좌번호는 화면에 없다 · [확인] → `ready` → **그 순간 저자의 값 칸이 풀린다** · **사유를 취소하면 아무 일도 없다** · 사유를 적으면 반려 + 저자 화면에 그 문장 · 정산 회차 결과(저자몫·원천징수·보낼 돈)와 건너뛴 이유 · [보냄 표시] → 단추가 사라지고 DB 에 기록 · 화면이 "송금이 아닙니다" 라고 적는다 — **19항목 PASS**. **꺼진 서버(라이선스에 map-sales 없음) 6항목 PASS** — 탭도 계정 메뉴 줄도 나지 않고 값 칸 대신 안내만. 되돌려 깨뜨리기: 정산 끝 날짜를 그날 **끝까지**로 늘리지 않으면 그날 판 45,000원이 통째로 빠진다 | 27b §8.3.1 · open-core-boundary §5.4 |
| e2e300 | **안쪽(3레벨) 노드에 레이아웃을 걸어도 맵이 흐트러지지 않는다 — 노드 id 충돌 + 서브트리 배치 결함 9종** (2026-09-22 사용자 보고: "[36주] 노드를 선택하고 진행트리·오른쪽으로 바꾸니 맵이 엉망, 심각한 오류. 원인 조사와 재발 방지 대책") | **원인**: ① `createNodeId` 가 `node-<ms>-<0~999>` 라 달력 노드 40개를 한 틱에 만들면 절반 넘게 id 가 겹쳤고, 서브트리 오버라이드는 id 로 노드를 떼었다 붙여 엉뚱한 자리·소실(헤드리스 재현: id 둘만 같아도 65→64, 겹침 9, y=−30) ② 그 밑의 배치 결함 9종(08-layout 조사 절 표 A~I). **검증** — 단위 `layoutInvariants.test.ts` 12항목(결함별 고정 사례 10 · 사슬 행렬 400조합 · 무작위 200맵, 겹침 0 · id 유일 · 노드 수 일치) · `nodeIds.test.ts` 6항목(한 틱 200개 유일 · `dedupeNodeIds`·`loadMap`) · 개발 도구 `scripts/layout/fuzz.ts` 1500씨앗 0 · `matrix.ts` 진행트리 1000조합 0 (조사 시작 때 무작위 117/1200 · 행렬 200/1000 이 실패했다) · 브라우저 `guide04-layout-nested.mjs`(vite + 크로미움, 샘플 맵에 보고 모양을 만들어 **레이아웃 탭 버튼**으로 [36주]에 진행트리 → 엔진(`computeLayout`)·화면(`[data-node-id]` rect, 접기 칩 제외) 모두 겹침 0, 노드 수 그대로, 날짜 7개 한 줄, 37~40주 아래로; 계층형·방사형·시간배치 2종·트리·오른쪽도 각각; B 에 진행트리) **17항목 PASS**(3회 연속 — id 고치기 전엔 3회 중 2회가 겹침·중복 그리기로 실패했다). 남은 조합: 08-layout 조사 절 끝 | 08-layout 조사 절 · user-guide 04 |
| e2e313 | **회원만 산다 + [🧾 내 구매]** (2026-09-29 사용자 요청 — 27b §7 의 비로그인 구매를 **되돌렸다**, §7.4) | 브라우저 e2e310(vite + 크로미움 + **API 두 대**(개발 모드 :3010 · **인증 켠 :3011**) + 실제 PG16 + 실제 파일 저장소): 인증 켠 서버에서 **비로그인 결제 401** · 문장이 [내 구매]까지 말한다 · **원장에 행이 안 생긴다** · 로그인하면 결제되고 `buyer_user_id` 가 붙는다 · 이미 산 맵은 409 · 내 구매 목록에 보이고 **남의 구매는 안 보인다** · 계정 메뉴에 **[🧾 내 구매]**(판매·정산과 다른 줄) · [다시 받기] 로 **새 열쇠를 받아** 파일을 받는다 · 사진·첨부까지(.zip · `files/` · data URL) · 다시 받은 것도 원장에 센다 · 환불된 구매는 **목록에 남되** [다시 받기] 가 없고 다른 구매는 그대로 받을 수 있다 — **20항목 PASS**. **★★ 되돌려 깨뜨리기 두 겹** — 경로의 판정만 빼면 **서비스가 잡는다**(401·원장 0), 두 겹을 다 빼면 **비로그인 결제가 그대로 생긴다**(`buyer_user_id` NULL). **설계** — 받는 일은 `salesFile.ts` 한 자리(결제 직후와 [내 구매]가 같은 함수를 쓴다) | 27b §7.4 · open-core-boundary §5.4 |
| e2e299 | **노드 노트 — 문단·코드·표도 여러 개, 배지에 개수** (2026-09-22 사용자 요청: "체크는 여러 개인데 문단·코드·표는 1개만 된다 — 여러 개 되게 하고 체크처럼 아이콘 위에 개수") | 구성: vite 개발 서버 + 진짜 크로미움(`scripts/doc-shots/guide05-note-multi.mjs`), 샘플 맵 `b2-1`. ⓪ 노트 없음 ① `+문단` 한 번 넣은 뒤에도 버튼 활성, 두 번 → 문단 2, 안내 "(지금 2개)" ② `+코드` 두 번 → 코드 2 ③ 표 2 는 스토어로(격자 흐름은 e2e282 노트 표) + 글 채움 → 문단 2·코드 2·표 2 = 6, `+표` 활성 ④ 캔버스 인디케이터 `data-node-ind` 의 마지막 `<text>` = `2` (문단·코드·표) ⑤ 문단 배지 클릭 → "문단 노트 2개" 팝업에 두 문단, 코드 배지 → "코드 노트 2개" + echo 1·2 ⑥ 아웃라인(`mainView:'outline'`) 배지 `data-outline-ind-count` = 2 (새로 — 예전 아웃라인엔 개수가 없었다) ⑦ HTML 내보내기 뷰어 `data-marker-count` = 2 ⑧ undo 한 번 → 글 채움만 되돌아감. **14항목 PASS**(2회 연속). `guide05-note-table.mjs` ② 는 "+표 비활성" → "계속 활성 + (지금 1개)" 로 바꿔 16항목 PASS. 바뀐 코드는 `NoteTagTab`(한도·비활성 제거, `note-add-<type>` testid)·`OutlineEditorPane`(개수 배지)뿐 — 스토어·파서·팝업·뷰어는 이미 여러 개를 다뤘다 | user-guide 05 |
| e2e298 | **우상단 `+` — 선택 없음: 중심 노드 · 선택 있음: 메뉴(자식 노드 / 달력 노드)** (2026-09-22 사용자 요청: "바탕화면에서 + 는 중심노드 추가, 노드 선택 후 + 는 자식 노드 추가·달력 노드 추가 메뉴. 달력은 년도가 있으면 1월~12월, 년월이 있으면 주별". 년도·월은 묻지 않고 읽기만 할까 물어 와 **읽어서 미리 채운 창**으로 합의. **같은 날 수정(249차)**: 주 노드 문구 `[36주] 2026/08/30(일) ~ 09/05(토)` · 범위 노드 1개 대신 **날짜 노드 7개** `2026/08/30(일)` … · 일요일·공휴일 빨간 글자·토요일 파란 글자 · **표로 붙여넣기** 체크. **2차 수정(250차)**: 토요일도 빨강 · 그 달이 아닌 날은 회색 점선 · 공휴일 노드는 줄바꿈 `[이름]` · 표에는 이름 없음 · **노드에 표 2개** 렌더(사용자 보고: 두 번째 표가 파이프 원문으로 보였다). **251차**: HTML 내보내기 뷰어도 표 전부. **252차**: 코드 블록도 여러 개 — 표·코드를 원문 순서대로(`nodeBlocks`)) | 구성: vite 개발 서버 + 진짜 크로미움(`scripts/doc-shots/guide03-calendar.mjs`), 샘플 맵. ① 선택 없음: 버튼 안내 "중심 노드 추가", 클릭 → 중심이 하나 늘고 선택, 메뉴 없음 ② `b1-1` 을 "2026년" 으로 → `+` → 메뉴(자식/달력) → 달력 → 창에 **2026 · 월 전체** 미리 채움, 미리보기 "1월 … 12월 (12개)", 확인 → 기존 자식 뒤에 1월~12월 12개 ③ "9월" 자식 선택 → 창에 **조상의 2026 + 9월**, 미리보기 "[36주] … [40주] (5주 …)", 공휴일 안내(빨간 글자·회색 점선), `Ctrl+Enter` → 주 노드 5개 문구 `[36주] 2026/08/30(일) ~ 09/05(토)` … `[40주] 2026/09/27(일) ~ 10/03(토)`, 36주 아래 날짜 노드 7개 `2026/08/30(일)` … `2026/09/05(토)`, 모든 주 7개, 스토어: 8월의 08/30·08/31 `textColor #A3A3A3` + `borderStyle dashed` · 09/01 없음 · 09/05(토) `#DC2626`, 37주 일·토 빨강, 39주 추석 연휴 목·금·토 빨강 + 글 `2026/09/24(목)\n[추석 연휴]`…, 40주 10/01~03 회색 점선, **화면의 SVG** `<text fill>` 회색/기본/빨강 · `rect stroke-dasharray` 점선/실선 · 09/25 노드 `<text>` 2줄, undo 한 단계로 전부 ⑦ "10월" 노드 → 체크박스 사용 가능 → 체크 → 미리보기 "노드 내용에 달력 표 (일~토 7열 × 5주)", 월 "전체" 로 바꾸면 체크 꺼지고 비활성, 다시 고르면 살아남, 확인 → 노드 내용 = `10월` + 빈 줄 + `| 일 | 월 | … | 토 |` 표, `| **3** |`·`| **5** |`·`| **9** |` 굵게만(이름 없음), 자식 노드 없음, 화면에 `data-node-table` 격자(선 11개 = 7열×5행), undo 한 단계 → `10월` ⑧ "11월" 노드 글 = `11월 메모` + 9월 표 + `가운데 글` + 10월 표 + `끝 글` → `data-node-table` **2개**, 둘째가 첫째 아래(겹침 없음), 파이프 원문 `<text>` 없음 · 사이 글·끝 글 보임 · 둘째 표 아래가 노드 박스 안, 둘째 표 더블클릭 → 표 팝업의 입력값에 `31`(10월 표) ⑧-b "12월" 노드 글 = `12월 메모` + js 코드 + `표 앞 글` + 표 + `표 뒤 글` + sh 코드 + `끝 글` → `data-node-code` **2개** + `data-node-table` 1개, 위에서 아래로 코드1 → 표 → 코드2(겹침 없음), 펜스 원문 `<text>` 없음 · 사이 글·`echo hi` 보임, 둘째 코드가 노드 박스 안, 둘째 코드 더블클릭 → 팝업의 코드에 `echo hi` · 언어 `sh`, Esc → 글 그대로 ⑨ **HTML 내보내기**(`buildStandaloneHtml` 로 만든 파일을 새 컨텍스트에서 열어) 뷰어 SVG 의 머리글 배경 `rect[opacity=0.16]` 수 = 보이는 노드의 `parseMdTables` 합(≥3) · 코드 패널 `rect[rx=5]` 2개 · 펜스 원문 없음·`ls -la` 보임 · 파이프 원문 `<text>` 없음 · 사이 글·끝 글 보임 ④ 정보 없는 노드 → 올해 기본, Esc → 아무것도 안 넣음 ⑤ 메뉴 "자식 노드 추가" 는 예전처럼 하나 추가 + 선택 ⑥ 빈 곳 클릭 → 메뉴 닫힘. **52항목 PASS**(3회 연속) · 단위 `calendarNodes.test.ts` 63항목(토요일 빨강 · 다른 달 회색 점선 · 공휴일 `\n[이름]` · 표 이름 없음 포함; 사용자가 든 표기 전부 · 날짜/비년도 구분 · 조상 년도 · 주 번호 · 9월 5주 문구·날짜 7개·글자색 · 1월 첫 주 `[01주] 2025/12/28(일) ~ 2026/01/03(토)` 신정 빨강 · 12월 `[53주]` · 공휴일 표(한글날·대체공휴일·추석·2027 설날·표 밖 2035 는 고정만) · 달력 표 헤더/빈 칸/굵게+이름 · 미리보기 3종) · `nodeBlocks.test.ts` 18항목(코드 2개 순서·beforeLines·parseMdCodes · 표·코드 섞인 순서 · 예전 before/after 와 같은 다듬기 · 펜스 안 파이프·닫지 않은 펜스·빈 펜스 · `replaceCodeBlock(index)`) · `tableDialog.test.ts` +13항목(`parseMdTables` 순서·before/after · `layoutMdTables.plainText`/`beforeLines` · 빈 줄로 붙은 표 · `tableBlockGaps` 3경우 · `replaceMdTable(index)`) · 가이드 03 스크린샷 8장 | 10-canvas §21.2 · functional-spec NE-013b |
| e2e297 | **[+ 모두 펼치기]/[− 모두 접기] 뒤 화면 — 선택이 있으면 그 노드를 100% 로 화면 중앙에** (2026-09-21 사용자 보고: "노드를 선택하고 모두 펼치기 하면 배율이 기본 100% 상태에서 보여야 하는데 전체 맵이 보이도록 아주 작아진다") | 구성: vite 개발 서버 + 진짜 크로미움(`scripts/doc-shots/guide04-expand-zoom.mjs`), 샘플 맵. ① b1 접고 50% 에서 b1 선택 → [+] → b1 펼쳐지고 **100%**, b1 중심이 캔버스 중앙(±3px) ② 150% 에서 [−] → 하위 접히고 100% · 중앙 ③ 다중 선택(b2·b3, 대표 b2) 40% → [+] → 둘 다 펼쳐지고 대표 b2 가 100% 중앙 ④ 선택 없음 [+] → 예전처럼 전체 맞추기(100% → 92%). **11항목 PASS**(2회 연속). 원인: 툴바가 접기/펼치기 뒤 무조건 `onFitView()`(맵 전체 맞추기)를 불렀다 → 선택이 있으면 `requestCenterNode(대표, 100)` | 03-node-indicator 모두 접기/펼치기 |
| e2e296 | **러버밴드 다중 선택 + 레이아웃 탭 — 고른 노드 전부의 하위에 적용 · 접힘 숫자 배지 유지** (2026-09-21 사용자 보고: "3개를 드래그해 골라 트리·오른쪽으로 바꾸면 첫 노드만 바뀐다 / 접힌 노드를 여럿 고르면 첫 노드의 접힌 숫자가 사라진다") | 구성: vite 개발 서버 + 진짜 크로미움(`scripts/doc-shots/guide04-layout-multi.mjs`), 샘플 맵. ① b1·b2·b3 다중 선택(대표 b1) → 탭 안내 "3개 노드 선택 — 각 노드의 하위…", `트리 · 오른쪽` 클릭 → **셋 다** `tree-right`, b4·맵(root) 그대로, undo 한 단계, undo 로 셋 다 복구 ② 단일 선택은 예전처럼 그 노드만(안내 "선택한 노드(b2) 하위") ③ b1·b2·b3 접고 단일 선택하면 선택 노드 배지만 숨는다(전제) → 다중 선택이면 **b1 배지도 남고** 숨은 노드 수(8)가 보이며 +/− 인디케이터는 없다. ③-b ★ 접힘 칩 글자색: 라이트는 밝은 글자, **다크 테마(primary `#F59E0B`)에서는 어두운 글자** (2026-09-21 보고 "다크모드에서 접기 숫자 시인성이 떨어진다"). **13항목 PASS**(2회 연속) · 단위 `layoutBulk.test.ts` 9항목(셋 한 번에 · 하위 오버라이드 초기화 · root 그대로 · undo 1단계 · root 건너뜀 · 빈 목록) · **되돌려 깨짐 확인**(배지 필터를 예전으로 되돌리면 ③ FAIL) · 가이드 04 스크린샷 2장 | 11-selection §2 · 08-layout |
| e2e295 | **유료 맵의 잠김 띠 — 전부가 아니라는 사실을 화면이 말한다** (2026-09-21, 27b §8.2. e2e294 의 화면 쪽) | 구성: 진짜 vite + 진짜 크로미움 + 진짜 API·PostgreSQL 16. ★ **화면이 무엇을 가리는가는 여기서 세지 않는다** — 가리는 것은 서버의 일이고(e2e294) 여기 온 것은 이미 잘린 것이다. 여기서 세는 것은 **"전부가 아니라는 사실을 말해 주는가"** 다. **17항목 PASS**. ① 무료 맵에는 띠가 없다(기준선) ② 유료면 띠가 뜨고 *"미리보기입니다 — 2단계까지만"* · **노트·첨부·링크는 들어 있지 않다**는 것 · 값 `4,900원` · 규모(`6개 노드 · 최대 4단계 · 첨부 1개 · 노트 2개`) · `가려진 노드 3개` 를 말한다 ③ ★ **[구매하기] 단추 대신 왜 못 사는지를 적는다**(`/v1/features` 의 `map-sales` 가 꺼져 있다) — 눌러 보고 나서야 실패를 만나지 않게. ★ 다만 **서버가 준 `reason` 을 그대로 보이지 않는다**: 그 문장은 운영자용이라("모듈이 코어보다 오래된 판일 수 있습니다") 손님에게는 뜻도 없고 속사정을 흘리는 일이다 — 화면 문구는 "아직 구매할 수 없습니다 — 판매 준비가 끝나면 열립니다" 다(시험이 '모듈' 이라는 낱말이 없는 것까지 센다) ④ 띠가 뷰어를 가리지 않는다(iframe top 86, bottom 900/900 으로 화면 안) + **iframe 안에도 3레벨이 없다**(서버가 이미 잘랐다) · 1레벨은 있다 ⑤ 콘솔 오류 0. ★ **함정** — CORS 는 `localhost` 와 `127.0.0.1` 을 **다른 출처로 본다**. 시험 브라우저가 `127.0.0.1:5199` 인데 API 의 `CORS_ORIGIN` 이 `localhost:5199` 라 화면이 통째로 "서버에 연결할 수 없습니다" 였다 | 27b §8.2 · e2e294 |
| e2e287 | **퍼블리싱 창이 화면보다 길 때 X 가 화면 밖으로 밀려 있던 것** (2026-09-21 사용자 지적: "왜 퍼블리싱 팝업창 오른쪽에 X (닫기) 아이콘이 없나") | 구성: 진짜 vite + 크로미움 + API·PostgreSQL 16 에 실제 `PublishPanel` 을 **여러 창 높이**(640·720·800·900·1250)로 띄워 `getBoundingClientRect()` 로 잰다. **원인** — × 는 #506 부터 있었다. **보이지 않았을 뿐이다**: 이 창은 미리보기 그림까지 담아 974px 인데 바깥이 세로 가운데 정렬이라 화면보다 길면 위아래로 똑같이 넘치고, 넘친 **위쪽에 제목과 ×** 가 있다. 바깥이 `position: fixed` 라 **스크롤해서 닿을 수도 없다**(실측: 화면 900 에서 패널 top **−37**, × top **−26**). `DialogXButton` 만 옮기고 같은 규칙의 나머지 절반(`maxHeight` + 본문 스크롤)을 안 옮긴 것이 뿌리다(coding-conventions §5-1-7). **고침** — 패널을 `maxHeight: calc(100vh - 32px)` + `boxSizing: border-box` + 세로 flex 로 묶고 **본문만** 구르게 한다(제목·×·[닫기]는 고정). **확인** ① 네 높이 모두 패널이 화면 안에 들어오고 ★X·[닫기]가 보이며 **눌러서 닫힌다** ② 큰 화면에서는 예전처럼 가운데에 뜨고 **군더더기 스크롤이 없다** ③ ★ 끝까지 굴려도 X 는 제자리다. **21항목 PASS** · 되돌려 깨짐 확인(640px 에서 X top −156 — 사용자가 본 그대로). **정직하게** — 이 결함은 내 변경 이전부터 있었다(#523 시점 **928px**). #524 가 [올리기] 단추와 안내로 **46px** 을 더해 974px 이 되면서 **더 많은 창 크기에서 드러났다**. **다른 팝업은 걸리지 않는다** — 맵 저장·[저장 안 됨]은 짧고, 다중 추가·코드 블록은 textarea 가 `rows={9}`·`rows={10}` 으로 묶여 있다 | coding-conventions §5-1-7 · e2e273 · e2e284 |
| e2e286 | **DB 백업을 NAS 로 — `OFFSITE_DIR`(표식 파일 · 바이트 비교 · 60일 보관)** (2026-09-21 사용자 결정: 첨부 NAS(hng1)와 다른 NAS hng2 의 `hng2/easymindmap_db_backup`, 지금은 dev · 운영이 서면 운영만) | 구성: `scripts/emm-db-backup.test.sh` 가짜 docker **27 → 39항목**. **⑩ 12항목** — 표식(`.emm-offsite`) 없는 디렉터리: 실패 문구 · "서버 안 백업은 남아 있다" · 로컬 파일은 지우지 않음 · `last-success` 없음(성공이 아니다) · 메일 발송 · **그 디렉터리에 아무것도 쓰지 않음**(마운트가 빠져 로컬 빈 디렉터리일 때 "보냈다"고 착각하지 않게) / 표식 있는 디렉터리: ✅ 문구(경로·60일) · 사본 생성 + 90일 지난 것 삭제 · 60일 안 된 것 유지 · `.tmp` 안 남김 · `cmp` 로 원본과 동일 · `last-success` 기록. 기존 ①~⑨ 27건 그대로 통과. **설계** — `cp → cmp → mv`(반쪽 파일이 정식 이름이 되지 않게), `timeout`(NAS 무응답 시 매달리지 않게, 마운트는 `soft`), 보관 기간은 서버(14일)와 따로(60일). `OFFSITE_CMD` 는 그대로 두되 `OFFSITE_DIR` 이 있으면 무시. **런북 §2.1** — DSM 공유 폴더·NFS 권한 · `soft` 마운트(첨부의 `hard` 와 왜 다른가) · 표식 · cron 한 줄 · 운영(VM-03 네이티브, B20 ⑤) 전환 · **복원 리허설 절차**(격리 망에 빈 PG + 그것만 보는 GoTrue 를 띄워 표 개수 비교 + 비밀번호 로그인, 운영에서는 `pg_createcluster` 둘째 클러스터). **한계(정직하게)** — NFS 마운트·복원 리허설은 이 환경에 docker·NAS 가 없어 돌리지 못했다. 스크립트 로직만 가짜 docker 로 검증했고, 실물은 dev 에서 사용자가 첫 실행한 출력으로 다듬는다 | runbook §2.1 · backlog B14 ④ · B20 ⑤ · e2e275 |
| e2e285 | **미리보기가 왜 실패했는지 화면이 말한다** (2026-09-21 사용자 보고: "여전히 미리보기가 제대로 만들어지지 않는다" — 그런데 원인을 좁힐 근거가 화면에 하나도 없었다) | 구성: 진짜 vite + 크로미움 + API·PostgreSQL 16 에 실제 `PublishPanel`. **실패를 진짜로 만든다** — Playwright `route` 로 그 맵의 문서 조회만 503 으로 막는다. **원인** — `uploadPreview` 가 `catch {}` 로 이유를 버리고 "만들지 못했습니다" 한 줄만 띄웠다. 기능을 살리는 판단(27a §2.2)은 맞았지만 **이유까지 버린 것**이 틀렸다. **고침** — 서버가 말한 이유를 안내에 싣고, 안내는 사라지므로 **대화상자에도 붉은 칸으로** 남긴다("퍼블리싱과 지식창고는 그대로입니다" 로 실패의 범위까지). **확인** ① 성공하면 오류 칸이 없다 ② ★ 막으면 `문서 저장소가 응답하지 않습니다` 가 안내와 화면 둘 다에 뜬다 ③ ★ 실패해도 `/p/{id}` 는 200 이고 등록도 그대로다 ④ 막은 것을 풀면 다시 만들어지고 오류 칸이 사라진다. **11항목 PASS** · 되돌려 깨짐 확인(②의 두 항목 FAIL — 옛 코드는 이유를 안 적는다) · e2e284 21항목 회귀 통과 | 27a §2.2.3 · e2e283 |
| e2e284 | **지식창고는 체크가 아니라 단추로 반영한다** (2026-09-21 사용자 지적: "체크하는 순간 서버에 반영되는 것은 좋은 인터페이스가 아닌 것 같은데… 미리보기가 다 만들어진 것을 확인하고 저장 버튼을 눌렀을 때 저장하는 방법이 낫지 않을까") | 구성: 진짜 vite + 크로미움 + API·PostgreSQL 16 에 실제 `PublishPanel`. **화면 글자가 아니라 서버 상태**(`publish-status` · `GET /published`)로 가린다. ① 바꾼 것이 없으면 단추가 꺼져 있다 ② ★ **체크만으로는 서버가 바뀌지 않고** 단추가 켜지며 "아직 올라가지 않았습니다 · 미리보기를 확인한 뒤" 라고 적는다 ③ ★ **체크한 채 창을 닫아도 올라가지 않는다**(사용자가 물었던 그 자리) — 다시 열면 체크도 서버 상태로 돌아와 있다 ④ ★ 단추를 눌러야 올라가고 홈페이지 목록에 실제로 뜬다 ⑤ ★ **내리는 것도 같은 길**(체크 해제 → [내리기]) — 목록에서만 빠지고 `/p/{id}` 는 200 으로 그대로 열린다. **21항목 PASS** · 되돌려 깨짐 확인(단추가 아예 없어 ① FAIL). 문서함 행의 📚 토글은 확인 대화가 있어 즉시 반영을 유지하되, 그 대화가 "미리보기 그림이 카드로 함께 나갑니다" 를 알린다 | 27a §0.4 · e2e277 · e2e283 |
| e2e283 | **퍼블리싱 미리보기가 엉뚱한 맵을 그리던 것 + 접힌 맵이 작게 그려지던 것** (2026-09-21 사용자 보고: "미리보기가 완료가 안 된다" — 111노드 맵의 카드에 **중심 하나만** 나왔다) | 구성: 진짜 vite + 진짜 크로미움 + 진짜 API·PostgreSQL 16 에 **실제 `PublishPanel`** 을 띄우고, 문서 스토어에는 **다른 맵**(빈 맵)을 넣어 문서함에서 연 상황을 그대로 만든다. [미리보기 다시 만들기] 를 누른 뒤 **서버에 올라간 PNG 를 내려받아** 배경 아닌 픽셀(잉크) 수를 잰다. **원인 ①** — `uploadPreview` 가 `useDocumentStore` 의 맵, 즉 **편집기에 열린 맵**으로 그렸다. 문서함 행의 🌐 로 열면 `mapId` 는 그 행의 맵인데 스토어에는 다른 맵이 있어 **엉뚱한 그림**이 올라갔다(편집기가 빈 맵이면 중심 하나). **원인 ②** — 배치 엔진이 접힌 가지의 자식을 쳐내(`pruneCollapsed`) 접어 둔 맵이 노드 몇 개짜리 그림이 됐다. **고침** — 편집기에 열린 맵일 때만 스토어를 쓰고 아니면 `getDocument` 로 **그 맵**을 받아 온다(배치·간격도 그 문서의 값). 실루엣은 접힘을 풀고 그린다(`expandAll`). **확인** — ② 올라간 잉크 124592 = 그 맵을 직접 그린 값과 **정확히 일치** ③ 접힌 맵(가지 6개 접힘)도 79노드 전부 그린다 ④ 지식창고 줄이 상태를 말한다. **14항목 PASS** · **되돌려 깨짐 확인**(8건 FAIL — 올라간 잉크가 **빈 맵과 같은 35040**, 접힌 맵은 7노드: 사용자가 본 증상 그대로 재현). ★ **함정** — 잉크 **양**으로 크다/작다를 재면 안 된다. 노드 하나를 2배로 키워 그리므로 빈 맵도 3만이 넘는다 — **같은 그림인가**로 가려야 한다 | 27a §2.2 · e2e198 · e2e277 |
| e2e282 | **노드 노트 표 블록 — +표 격자 → 표 팝업(격자/MD) → 그려진 표 + ✎** (2026-09-19 사용자 요청: "노드 노트의 표 삽입 메뉴도 노드 내용의 표처럼 n×n 설정 및 렌더링된 표 편집 화면과 MD 편집 화면으로") | 구성: vite 개발 서버 + 진짜 크로미움(`scripts/doc-shots/guide05-note-table.mjs`), 노트·태그 탭. ① `+표` → 10×10 격자가 버튼 아래 **사이드바 안**(오른쪽 끝 맞춤)에 뜨고 3행 × 4열 라벨 ② 팝업 3×4 를 채우고 값 열 가운데 정렬, **MD 보기**에 `\| 항목 \| 값 \| 단위 \| 비고 \|`+`\|---\|:---:\|---\|---\|`, 확인 → 노트 표 블록 원문이 **옛 형식 그대로**(줄=행 · ` \| `=열 · 바깥 파이프 없음 · 정렬 구분선만), 노트 탭에 그려진 표(머리글 4 · 2행, 값 열 `text-align: center`), `+표` 비활성(노드당 1개) ③ ✎ → 같은 팝업에 셀이 채워져 있고 고치면 원문·그려진 표 갱신(정렬 유지) ④ 더블클릭도 팝업, Esc 취소는 원문 그대로 ⑤ 노드 배지(⊞) 팝업의 표 머리글 동일 ⑥ MD 내보내기(`buildEmmBody`)에 GFM 표 + 정렬 콜론. **17항목 PASS**(3회 연속) · 단위 `noteTable.test.ts` 12항목(바깥 파이프 제거·장식 구분선 제거/정렬 구분선 보존·`\|` 보존·왕복·옛 데이터·빈/한 줄 → undefined) · 가이드 05 스크린샷 2장이 같은 스크립트에서 나온다 | 04-node-content §14.7 |
| e2e281 | **스타일 복사(붓) — 한 노드의 겉모습을 클릭·러버밴드로 다른 노드에** (2026-09-19 사용자 요청: "하나의 노드를 선택 후 스타일복사 버튼을 누르면 커서 옆에 붓이 표시되고, 노드를 선택하면 내용을 뺀 스타일(도형·배경색·글자맞춤·글자색)이 복사된다. 하나씩도, 드래그로 여러 노드도. ESC·배경 클릭으로 해제") | 구성: vite 개발 서버 + 진짜 크로미움(`scripts/doc-shots/guide03-style-copy.mjs`). 원본 b1 에 육각형·파란 채움·글자색·굵게·왼쪽 맞춤. ① 선택이 없으면 붓 버튼 비활성 ② b1 선택 → 붓 버튼 → 모드 켜짐, **커서 오른쪽 아래에 "🖌 스타일 복사" 붓**이 따라다닌다, 버튼이 켜진 색 ③ b2 클릭 → 도형·채움·글자색·굵게·글자맞춤·색 계열이 b1 과 같고 **글·아이콘은 그대로**, b2 가 선택되고 **붓 모드는 유지** ④ 빈 곳 드래그(러버밴드)로 b3-1·b3-2 → 둘 다 한 번에, **undo 한 단계** ⑤ 중심주제에 칠하면 도형은 바뀌고 colorKey 는 root 그대로 ⑥ `ESC` → 붓 사라지고 버튼 꺼짐, **선택은 유지** ⑦ 빈 캔버스 클릭 → 해제 + 선택 해제 ⑧ 붓 버튼 재클릭 → 해제; `Ctrl+Z` 두 번에 러버밴드 둘이 함께, 한 번 더에 b2 ⑨ ★ **흰 노드**(2레벨 · colorKey 없음) b1-1 을 떠서 색 가지 b4 에 칠하면 붓에 `l2` 계열이 담기고 b4 가 **그려진 채움 `#FFFFFF`** 가 된다, `Ctrl+Z` 로 원래 색 (2026-09-19 사용자 보고 "배경색이 흰색은 적용이 안 된다" — 기본 흰색은 명시 색이 아니라 colorKey 부재 + 깊이라 가지 색이 남았다; 깊이로 레벨 기본 계열을 채워 뜨도록 수정, **되돌리면 ⑨ 두 항목 FAIL 확인**). **27항목 PASS**(2회 연속) · 단위 `stylePainter.test.ts` 25항목(fontSize 제외·root colorKey 보호·통째 교체·빈 붓 = 기본 모습·깊이별 기본 계열·스토어 undo 1단계) · 가이드 03 스크린샷 3장이 같은 스크립트에서 나온다 | 05-node-style §20 · 10-canvas §21.2 |
| e2e280 | **지식창고에서 맵을 새 탭으로 열고 그 탭을 닫는다** (2026-09-19 사용자 요청: "게시된 맵을 클릭하면 현재 페이지에서 열리고 돌아가는 버튼이 없어 브라우저 뒤로가기로 돌아간다 — 새 탭에서 열고 닫는 버튼이 있었으면 좋겠다") | 구성: **운영과 같은 2단 nginx**(홈페이지 `:8090` → `/p/`·`/assets/` 를 앱 `:8091` 로 프록시)에 두 앱의 **진짜 빌드본**, 진짜 API·PostgreSQL 16, 진짜 크로미움. ① 카드가 `target=_blank` + `rel=noopener` (★ `noreferrer` 가 아니다 — 돌아갈 자리를 referrer 로 정한다) ② 찾아 둔 상태에서 눌러도 **원래 탭의 검색어가 그대로** 남는다 ③ 맵이 실제로 그려진다 ④ 새 탭에 막대가 뜨고 `[← 지식창고]` 가 **`?q=` 까지 그대로** 데려간다 ⑤ 막대와 뷰어 틀이 겹치지 않고 화면 아래로도 넘치지 않는다(38px) ⑥ `[✕ 닫기]` 로 **탭이 실제로 닫히고** 지식창고 탭은 살아 있다 ⑦ ★ 같은 탭으로 들어온 사람에게는 막대를 **그리지 않는다**(브라우저 뒤로가기가 이미 있다) — 그때 틀은 예전처럼 화면 전체 ⑧ 지식창고를 거치지 않은 새 탭은 닫기만 있다. **27항목 PASS** · 단위 `viewerChrome.test.ts` 21항목(오픈 리다이렉트 방어 포함) · 되돌려 깨짐 확인(카드에 `target` 이 없어 ① FAIL). ★ **함정** — `ctx.newPage()`+`goto` 는 about:blank 이 기록에 남아 `history.length`가 2 라 **새 탭이 아니다**(실측). 다른 페이지에서 `target=_blank` 로 열어야 진짜 새 탭이다 | 27a-paid-publish §0.4 · e2e277 |
| e2e279 | **HTML 뷰어 — 중심을 접었다 펴면 배치가 바뀌어 있던 것 + 첫 중심의 연결선·표시가 옛 `root.layoutType` 을 따르던 것** (2026-09-18 사용자 보고: "타로카드 비밀의 문 요약.html 파일을 열어서 중심주제에서 하위 노드들을 접고 다시 펼치면 레이아웃이 변경되어 있다") | 구성: 사용자가 올린 실제 내보내기 파일(151노드 · 진행트리 · 세로 115%)을 **진짜 크로미움**(Playwright)으로 열어 원본 뷰어와 고친 뷰어를 같은 절차로 비교. **원인 ①** — 접기 칩을 한 번이라도 누르면 `DYN` 이 영영 켜져, 모두 다시 펼쳐도 에디터가 구운 좌표(`assignFixed`)로 돌아오지 않고 뷰어 자체 배치(`reflowFixed` — 간격 배율·오버라이드 밀기를 모른다)로 그렸다. **원인 ②** — 그 재배치와 상단 표시가 `root.layoutType`(옛 값 tree-right 가 남아 있었다)을 먼저 봐서 진행트리 맵이 트리·오른쪽으로 다시 놓였다(엔진은 첫 중심을 언제나 편집기 맵 레이아웃으로 놓는다). **고침** — 내보낼 때의 접힘 상태를 기억(`_c0`)해 두고 render 마다 "지금 접힘 상태가 그때와 다른가"로 `DYN` 을 정한다 → 접었다 도로 펴면 구운 좌표 그대로. 첫 중심의 배치 기준·상단 표시는 `mapLayout` 을 먼저 본다. **확인(크로미움, 같은 파일)** — ① 루트 칩 접기(루트 `collapsed`=true, 숨은 노드 150) → 펼치기: 원본 뷰어 1레벨 좌표가 구운 값과 **다름**([182,304] vs [173,472]) · 고친 뷰어 **같음** ② 모두 접기 → 모두 펼치기: 원본 다름 · 고친 뷰어 같음 ③ 상단 표시: 원본 "트리·오른쪽" · 고친 뷰어 "진행트리·오른쪽" ④ 처음 열었을 때는 둘 다 구운 좌표. 뷰어 스크립트 `node --check` OK · 프런트 tsc 새 오류 0. **알려진 한계** — 일부만 접힌 동안의 배치는 여전히 뷰어 자체 배치라 에디터의 접힘 배치와 간격이 다를 수 있다(엔진이 뷰어에 없다). **이미 내보낸 파일은 그대로다** — 다시 내보내야 새 뷰어가 들어간다 | 20-export §뷰어 표 · e2e187 · e2e278 |
| e2e278 | **간격 배율 × 진행트리 — 세로 간격을 늘리면 중심의 연결선이 여러 줄로 갈라지던 것** (2026-09-18 사용자 보고: "중심노드에서 하위노드 연결선이 1개가 아니고 여러개로 보인다" — 첨부 화면은 진행트리·151노드·세로 115%) | 구성: 프런트 단위 `src/layout/applySpacing.test.ts` **19항목**(CI `test:unit`) + 사용자 실제 맵(HTML 내보내기의 구운 좌표 151노드)을 엔진에 통과. **원인** — `applySpacing` 이 세로 배율을 노드 **중심점**에 곱했다. 진행트리는 자식 행을 **윗변 기준**으로 나란히 놓으므로 높이가 다른 형제(짧은 제목 36px · 두 줄 54px · 긴 본문 396px…)의 윗변이 배율 뒤 제각각 벌어지고, 중심→1레벨 가로 줄기 `midY = (루트 아래변 + 가지 윗변)/2` 가 높이 종류만큼(사용자 맵은 **6줄**) 갈라졌다. **여러 중심주제 배포(#490~#495)와 무관** — 그 직전 엔진(5374fc5~1)도 같은 입력에 6줄, 세로 100% 면 전·후 모두 1줄. **고침** — 부모의 배치가 윗변 정렬 행(진행트리 모든 레벨 · 트리아래 1레벨)이면 그 노드의 **윗변**을 루트 기준으로 늘리고, 세로로 쌓는 배치는 예전처럼 중심점. **확인** — ① 진행트리 세로 90·100·115·200% 모두 1레벨 윗변 종류 1 · 줄기 높이 종류 1 (높이 종류 3개) ② 150% 는 100% 보다 행이 아래(배율 무시 아님) ③ 루트 좌표 불변 ④ 2레벨 행도 윗변 1 ⑤ 1레벨에 트리·오른쪽 오버라이드가 걸려도 1레벨 행은 윗변 1, 그 아래 세로 쌓기는 순서 유지 ⑥ 트리·아래 윗변 1 ⑦ 트리·오른쪽은 예전대로 중심 거리 비 1.5 ⑧ 둘째 중심(루트 id ≠ root)의 1레벨 행도 윗변 1·줄기 1 — 부모 id 를 중심 루트로 바꾸는 단계를 간격 조정 앞으로 옮겼다(Codex 지적, 되돌리면 2 FAIL). 사용자 맵: 고치기 전 midY 6종 → 고친 뒤 **1종**. **함께 고친 것** — HTML 뷰어가 첫 중심의 연결선 모양을 `map.root.layoutType`(옛 값이 남을 수 있다 — 사용자 파일은 root=tree-right · 편집기=진행트리)으로 골라 진행트리 자리에 트리 연결선을 그렸다 → 엔진과 같이 **편집기의 맵 레이아웃**을 굽는다. **한계** — 브라우저 확인은 이 환경에서 `npm ci` 가 403 으로 막혀 못 했다. 확인 방법: 그 맵을 열고 레이아웃 탭 세로 간격을 115% 로 두면 중심 아래 가로 줄기가 한 줄이어야 한다 | 08-layout §6.8.1 · e2e242 |
| e2e275 | **DB 백업 확인 단계가 큰 덤프에서 거짓 실패 — `grep -q` + `pipefail` = SIGPIPE** (2026-09-18 dev 에서 처음 거는 날 실제로 났다: `--check` 는 `postgres gotrue` 를 보고도 본 실행이 "'gotrue' 이 백업 파일 안에 없습니다" 로 끝나고 알림 메일까지 갔다) | 구성: `scripts/emm-db-backup.test.sh` 가짜 docker **24 → 27항목**. **원인** — 확인 단계 `gzip -cd 파일 \| grep -qE '^\\connect gotrue'` 에서 `-q` 가 첫 일치에서 끝나면 아직 풀 내용이 남은 gzip 이 SIGPIPE(141) 로 죽고, `set -o pipefail` 이 그것을 실패로 본다. `\connect gotrue` 는 이름순이라 덤프 **앞쪽**에 오고 그 뒤에 `postgres`(맵 데이터, 수 MB)가 이어지므로 진짜 DB 에서는 항상 난다. 가짜 시험은 덤프가 40KB 라 파이프 버퍼(64KB) 안에 다 들어가 걸리지 않았다. 단독 재현: `{ echo '\\connect gotrue'; 30MB } \| gzip` 뒤 `set -o pipefail; gzip -cd \| grep -q` → exit 141. **고침** — `grep -c` 로 끝까지 읽고 건수를 비교한다(`HITS`). **⑨ 3항목 추가** — 3MB 패딩 덤프에서 ✅ 파일이 생기고 · "없습니다" 가 없고 · `last-success` 를 남긴다. **되돌려 깨지는 것 확인** — `origin/main` 스크립트로 같은 시험 → ⑨ 3건 FAIL(24 통과 3 실패), 고친 것 27/27 PASS. **교훈** — `pipefail` 아래에서 `… \| grep -q` 는 입력이 파이프 버퍼보다 클 때 거짓 실패한다. 같은 저장소의 `health-watch.sh` 는 `printf \| grep` 이라 입력이 작아 무관하지만, 큰 입력을 `grep -q` 에 물릴 때는 `grep -c` 나 `head` 없이 끝까지 읽어야 한다 | runbook §2.1 · backlog B14 ④ |
| e2e277 | **지식창고 올리기 — 퍼블리싱과 다른 기능으로 정리** (2026-09-18 사용자 정리: "퍼블리싱은 블로그 등에 쓸 URL을 만드는 것이고, 지식창고는 불특정 다수에게 무료/유료로 공개하는 것이다. 지식창고는 별도 URL을 만들지 않는다") | 구성: **진짜 PostgreSQL 16 + 진짜 빌드본 API**(서버 30) + **진짜 vite + 진짜 크로미움 + 그 API**(화면 24). **총 54항목**. **A. 서버 30** ① ★**등록조차 없는 맵을 `listed:true` 한 번으로** — 주소가 생기고 공개가 되고 목록에 뜬다(비인증으로 열리는 것까지) ② 보관(비공개) 중이면 열어 준다 ③ ★**내리면 목록에서만 빠진다** — 주소·공개 상태 그대로, 링크는 여전히 200 ④ 협업맵은 403(`publish()` 의 규칙이 그대로 온다) + 거절 뒤 등록이 생기지 않는다 ⑤ 문서함 목록이 `listed` 를 실어 준다(true/false/등록 없으면 undefined) ⑥ 남의 맵은 404 ⑦ 거친 입력 4종 400 + 아무것도 안 바뀐다. **B. 화면 24** ① 평범한 맵 행에는 공유·폴더 이동이 그대로 ② ★**퍼블리싱된 맵 행에는 그 둘이 없고 📚 토글이 선다**(퍼블리싱·이름변경·삭제는 유지) ③ 눌러서 켜지고 **서버·홈페이지 목록까지** 실제로 반영 ④ 다시 눌러 내려도 주소는 산다 ⑤ 퍼블리싱 대화상자: 상태 단추가 **"무료공개" 가 아니라 "🔗 링크 공개"** · `📚 지식창고에 올린다` 체크로도 올라간다 · "목록에는 뜨지 않습니다" 안내 · 유료공개 준비 중. 콘솔 오류 0. **되돌려 깨지는 것 확인** — `setListed` 의 등록·공개 처리 블록만 빼면 서버 30항목 중 **15 FAIL**, 되돌리면 30/30. **이름을 바꾼 이유** — `visibility='public'` 을 **"무료공개" 라고 부르지 않는다**. 무료/유료는 **지식창고**의 구분이라, 둘 다 "공개" 면 저자는 무엇이 다른지 알 수 없다(실제로 "같은 개념 아니냐" 는 물음을 받았다). **DB 값은 그대로** `'public'` — 바꾼 것은 사람에게 보이는 말뿐이다. **함정 셋(전부 시험 쪽)** ⑴ dev 인증 헤더는 `x-user-id` 다 — `x-dev-user` 로 보내면 조용히 `DEV_USER_ID` 로 붙어 **"남의 맵" 시험이 헛돌았다**(200 이 나와 한때 진짜 구멍인 줄 알았다). ⑵ 같은 폴더에 같은 이름이면 **409**(의도된 규칙)라 두 번째 실행부터 통째로 헛돌았다 → 제목에 실행별 꼬리표. ⑶ 행을 제목 `startsWith` 로 찾으니 **이전 실행이 남긴 동명 맵**을 눌러, 화면은 켜졌는데 서버는 다른 맵이 켜져 있었다 → 정확히 일치로. **회귀** — 깨끗한 DB 에서 `smoke` 전체 통과 · `test:og`·`test:search-term`·`test:table-ready`·`test:version-prune` 통과 · 프런트 `tsc -b` 통과. (더러운 DB 에서는 smoke 가 5건 실패하는데 **내 변경 때문이 아니라** 반복 실행이 남긴 `DUPLICATE_PATCH`·중복 제목 탓이다 — 새 DB 로 확인했다) | 27a-paid-publish.md §0.4 ⑵·⑶ · api-spec PATCH …/publish/listed · e2e270 | **보강 (2026-09-18)** — 배포 뒤 사용자가 *"책장 아이콘이 없다"* 고 알렸다. 배포된 번들을 받아 문자열로 확인하니 `publish-panel-x`(#506)는 있고 `browser-map-listed`·`지식창고`(#511)는 **없었다** — 코드가 아니라 **프런트엔드가 아직 다시 빌드되지 않은 것**이었다(pro 가 core 를 `ARG CORE_SHA` 로 가져간다). 그 김에 **따로 배포될 때의 구멍**을 고쳤다: 화면만 먼저 올라가면 `listed` 가 `undefined` 로 와서 퍼블리싱 행의 아이콘이 **빈 칸**이 됐다(공유도 책장도 없음). 판정을 `knowsListed(m)` 한 곳으로 모으고, 모르는 서버에서는 **옛 아이콘(공유·폴더 이동)을 그대로** 둔다 — `tableReady`·`columnReady` 와 같은 규칙이다. 검증: **옛 API 를 흉내 내는 프록시**(`/v1/maps` 응답에서 `listed` 를 떼어 낸다)로 같은 화면을 띄워 **양쪽 5항목씩** 확인했다 — 새 API 는 책장, 옛 API 는 공유·폴더 이동, 둘 다 아이콘이 비지 않는다.
| e2e276 | **표 셀 안의 `\|` — GFM 이스케이프로 통일 (예전 `¦` 폐기)** (2026-09-17, 사용자 요청) | 구성: 프런트 `tableDialog.test.ts` ② 재작성(+3 → 24: 원문 `a\|b`, 파서 `a|b`, keepEscape 원문 유지, 왕복 동일) + 파서 `table-align.test.ts` ⑤ **5항목**(node 배치 노드 글자 `\|` 유지·열 2개, splitNodeBody 원문 유지, 내보내기 `\|`, 두 번 왕복, 표 노트) + 브라우저 `guide03-table.mjs` **+2 → 25**(셀 `NVMe|SATA` → 화면 `|`·열 수 유지, 원문 `NVMe\|SATA`). **구현** — 공용 `splitPipeCells(line, {keepEscape})`/`escapePipe`(`mdTable.ts`)를 mdTable·TableDialog(replaceMdTable 판정·cleanCell)·RichTextHtml·NoteViewerPopover·copyTable 이 쓴다; HTML 뷰어 JS 에 같은 `splitPipeCells`(parseMdTable·노트 표); mmd 파서 `pipeCellsKeepEscape`(flushTable 정규화)·직렬화 `nodeRowCells`(이스케이프 존중, 원문 유지)·`pushTableNote`. **함정** — 파서 ⑤가 처음 3 FAIL: `stripLinks` 의 일반 백슬래시 해제(`\.`·`\-` 등, ChatGPT 내보내기용)가 `\|` 까지 풀어 열이 늘었다 → flushTable 이 `\|` 를 자리표시로 감싸 링크 추출을 지나게 한 뒤 되돌린다. 회귀: 파서 단위 전체 · 적합성 15/15 · API build·test:mcp · sync:emm · 프런트 tsc·test:unit 통과 | markdown-export §1.5 · rich-node-content P5 · 03-노드-편집 · e2e274 |
| e2e274 | **표 GFM 열 정렬 — 구분선 콜론을 파서·캔버스·아웃라인·HTML 뷰어·mmd 왕복에 반영 + 팝업 열 정렬 버튼** (2026-09-17, 사용자 요청) | 구성: `packages/emm-parser` `test/table-align.test.ts` **9항목**(node 배치에서 콜론 구분선 유지·`splitNodeBody.aligns`·내보내기 `\|:---\|:---:\|---:\|`·두 번 왕복 동일 / 콜론 없는 구분선은 예전처럼 제거·`\|---\|` / note 배치 표 노트 정렬 / 앱 노드 원문 정렬) + 프런트 `tableDialog.test.ts` **6항목 추가**(21) + 브라우저 `guide03-table.mjs` **4항목 추가**(23: 가운데 버튼 aria-pressed·입력칸 정렬, MD 원문 `\|---\|:---:\|---:\|---\|`, 편집창 원문, 아웃라인 td text-align center/right). **구현** — `mdTable.ts` `aligns`(`alignOfSepCell`/`sepCellOfAlign`) · `TableDialog` 정렬 상태·⇤↔⇥ 버튼(커서 열, 입력칸 textAlign)·`buildMdTable(…, aligns)` · `NodeRenderer` 셀 x(구간 폭 합산 후 center/right) · `RichTextHtml` td textAlign · `exportHtml.ts` 뷰어 parseMdTable aligns + SVG/HTML 셀 · mmd `parse.ts` flushTable(콜론 구분선 유지) · `serialize.ts` `sepAligns`·`NodeBodyBlock.aligns`·`pushTableNote`. **함정** — 브라우저 ⑦이 처음에 실패: 수정 팝업을 여는 세 곳(`NodeRenderer`·`OutlineEditorPane`·`RichTextHtml`)이 `buildMdTable(headers, rows)` 로 initialMd 를 만들어 **정렬을 떨어뜨렸다** → `parsed.aligns` 전달. 회귀: 파서 단위 전체 · 적합성 15/15(코퍼스에 정렬 콜론 없음 → 스냅숏 불변) · API build·test:mcp · sync:emm · 프런트 tsc·test:unit 통과. **알아 둘 것** — 정렬은 GFM 규정대로 열 단위; 셀 `\|` 는 여전히 `¦`(표준 `\\|` 는 파서 미지원) | markdown-export §1.5·§2 · emm-spec §3.3 · rich-node-content P5 · 03-노드-편집 · e2e271 |
| e2e273 | **팝업의 오른쪽 위 닫기 × — 전수 확인** (2026-09-18 사용자 지적: "팝업창 오른쪽에는 모두 X 를 추가해 달라고 코딩 규칙에 넣고 모두 확인하여 수정해 달라고 했는데 아직 반영이 안 된 팝업창이 있다") | 구성: **진짜 vite + 진짜 크로미움**. 실제 컴포넌트를 띄워 × 를 눌러 본다(임시 하네스, 커밋하지 않는다). **31항목** = 5팝업 × 6 + 콘솔 1. **전수 확인 결과** — `DialogFrame` 을 쓰는 것은 `UserMenu` **하나뿐**이었고, 규칙(§5-1-7)이 있는데도 × 가 없는 팝업이 **일곱**이었다: 퍼블리싱 · 맵 저장 · 폴더 고르기 · 다중 노드 추가 · 코드 블록 · 표 · [저장 안 됨] 경고. 여기에 문서함 **상세 정보 카드**까지 여덟. **고침** — `DialogFrame` 이 쓰던 × 를 **`DialogXButton`** 으로 내보내고 여덟 곳이 그것을 쓴다(생김새·28×28·오른쪽 위 10px·`{testId}-x` 가 전부 같아진다). 패널에 `position: 'relative'`, 제목 줄에 `paddingRight: 34`. **여섯 팝업을 `DialogFrame` 으로 옮기는 것은 남은 빚**이다 — 본문 구성이 저마다 달라 한 번에 옮기면 회귀가 난다. **항목** 팝업마다 ①열린다 ②× 가 있다 ③× 가 패널 오른쪽 위 11px ④× 크기 28×28(다섯이 모두 같다) ⑤**글자가 × 를 침범하지 않는다** ⑥× 로 닫힌다. **되돌려 깨지는 것 확인** — 퍼블리싱의 `<DialogXButton>` 한 줄을 지우면 그 항목만 FAIL, 되돌리면 31/31. **함정** — ⑤를 처음에 **요소의 상자**로 쟀더니 5개 중 4개가 헛되이 FAIL 했다. `paddingRight` 를 줘도 상자는 패널 끝까지 간다 — 재야 할 것은 **글자**라 `Range.getClientRects()` 로 바꿨다. **함께 고친 것: 상세 정보 카드가 아래로 잘렸다**(같은 날 사용자 지적). 원인은 `window.innerHeight - 250` 으로 **높이를 추측**한 것 — 퍼블리싱 링크 줄 + 마지막 저장 자리가 붙으면 250 을 넘는다. 실제 높이를 `useLayoutEffect` 로 재고(그려지기 전에 돈다) 셈을 `utils/popupPosition.ts` 로 빼 **단위 14항목**으로 시험한다(`test:unit`) — 옛 셈이었다면 88px 잘렸다는 것을 시험이 직접 보인다. 마지막 빗장으로 `maxHeight: calc(100vh - 16px)` + `overflowY: auto`. **회귀** — 프런트 `tsc -b` · `npm run build` · `test:unit` **284항목** 전부 통과. **못 한 것(정직하게)** — 상세 정보 카드의 × 와 잘림은 **브라우저로 직접 확인하지 못했다**. 그 카드는 문서함 안에 인라인으로 있어 로그인된 클라우드 세션이 필요하다. 셈은 단위 시험이, 존재는 타입체크가 받친다 | coding-conventions §5-1-7 · e2e247 |
| e2e272 | **헬스 감시 판정을 jq 로 — `status` 값을 JSON 으로 읽는다** (2026-09-17 사용자 요청 "jq 로 바꿔줘". 이전에는 `grep -q '"status":"ok"'` 문자열 매칭이라 공백 있는 JSON 은 정상인데 degraded 로, 중첩 필드의 `"status":"ok"` 는 degraded 인데 정상으로 잘못 봤다) | 구성: **가짜 헬스 엔드포인트 :3999**(python `http.server`, 경로마다 다른 응답) + `STATE_DIR` 을 임시 디렉터리로 두고 `scripts/health-watch.sh` 를 실제로 돌려 `state=` 출력을 본다. 메일 단계는 이 환경에 docker 가 없어 "메일 설정을 찾지 못했습니다" 로 끝난다(판정은 그 앞에서 끝나므로 무관 — 메일은 e2e153 이 지킨다). **jq 있음 10항목** ①`{"status":"ok"}` → ok ②공백·줄바꿈 있는 JSON → ok ③`status` 가 마지막 키 → ok ④`{"status":"degraded",missingTables}` → degraded ⑤★`{"status":"degraded","checks":{"db":{"status":"ok"}}}` → **degraded**(옛 grep 은 ok 였다) ⑥`status` 없는 JSON → degraded ⑦HTML 200 → degraded ⑧HTTP 503 → down ⑨404 → down ⑩닫힌 포트 → down. **jq 없음(폴백) 8항목** — `env -i PATH=<jq 없는 디렉터리>` 로 돌려 ①~④·⑥~⑧ 같은 결과, ⑤는 **ok**(폴백의 알려진 한계 — 런북 §2.2 에 jq 를 깔라고 적었다). **되돌려 깨지는 것 확인** — `origin/main` 의 옛 스크립트로 같은 서버를 치면 ② → `degraded`(정상인데 알림), ⑤ → `ok`(나쁜데 침묵). 새 스크립트는 둘 다 맞다. `bash -n` 통과 | runbook §2.2 · e2e153 |
| e2e271 | **노드 표 삽입·수정 팝업 — 툴바 ⊞ 격자 → 표 팝업(격자/MD 보기) → 더블클릭·✎ 수정** (2026-09-17, 사용자 요청: "표도 아이콘으로 추가하여 … 10×10 격자 … 코드블럭 팝업창처럼 표 팝업창 … MD 표 형태로 볼 수 있도록 아이콘") | 구성: 단위 `src/editor/node-renderer/tableDialog.test.ts` **15항목**(emptyTable 최소 2×2 · buildMdTable 셀 정리(`|`→`¦`, 줄바꿈→공백) · spliceMdTable 줄 경계 · replaceMdTable 첫 표만·코드 펜스 안 파이프 무시·없으면 덧붙임 · 파서 왕복) + 브라우저 `scripts/doc-shots/guide03-table.mjs` **19항목**(220차에 6 추가)(vite + Playwright, 실제 앱): ① ⊞ → 10×10 격자, 3×4 위에서 라벨 "3행 × 4열" ② 팝업 격자 머리글 1 + 2행 × 4열 ②-b **행·열 버튼은 커서 셀 기준**(220차): 1행 2열에서 +행 → 2행이 빈 행·포커스 2x2, −행 → 그 행 삭제, 머리글 2열에서 +열 → 3열 신설·단위는 4열로, −열 → 삭제, 머리글에 커서면 −행 비활성 ③ MD 보기 원문 = `| 항목 | 값 | 단위 | 비고 |` + 구분선 + 데이터, MD 에서 고친 셀이 격자로 돌아올 때 반영 ④ 확인 → 편집창 원문에 표, 팝업 닫히면 툴바 복귀, 커밋 후 `[data-node-table]` 렌더 ⑤ 표 더블클릭 → "표 수정" 팝업 프리필, 저장 후 노드 표 갱신 ⑥ 편집 중 ⊞ 재클릭(표 있음) → 수정 팝업 ⑦ 아웃라인 보기 `[data-html-table-edit]` ✎ → 팝업 → 저장 → 행 텍스트 반영 ⑧ `{ }` 코드 팝업 → 펜스 삽입 → 코드 패널 렌더(매뉴얼 캡처). **구현** — `TableDialog.tsx`(팝업 + `TableGridPicker` + build/splice/replace/hasMdTable), `MarkToolbar` ⊞ 버튼(`onApply('table', {rows, cols})`, 격자가 편집창 위에 뜨도록 zIndex 30), `NodeRenderer`(tableDlg 상태·blur 가드·표 `<g data-node-table>` 더블클릭 + 투명 히트 rect — 없으면 격자선 사이 더블클릭이 노드 텍스트 편집으로 새어 나갔다), `OutlineEditorPane`(삽입·수정), `RichTextHtml`(✎ → replaceMdTable). **함정** — ⑤ 첫 실행에서 더블클릭이 팝업을 못 열었다: 표 내부는 격자선·글자뿐이라 히트 대상이 없어 아래 노드 박스가 받았다 → 투명 rect. ⑥ 표가 들어간 뒤 노드가 커지자 격자 선택기가 textarea 아래에 깔려 클릭이 막혔다 → 툴바 zIndex. 회귀: 프런트 `tsc -b` · `test:unit`(신규 포함) 통과. **범위 밖** — 칸반 카드 편집 툴바는 예전처럼 코드·체크·표 버튼이 동작하지 않는다(카드에서는 ✎ 로 수정) | rich-node-content §3 P5 · 03-노드-편집 · e2e57~59 · e2e63 |
| e2e270 | **지식창고 검색 — 이름뿐 아니라 맵 내용까지** (2026-09-17 사용자 요청: "지식창고는 내 문서함의 검색처럼 검색창을 추가하고, 검색하면 맵 이름뿐만 아니라 맵 내용에도 검색 내용이 있으면 검색에 포함하도록") | 구성: **진짜 PostgreSQL 16**(schema.sql + listed 델타) + **진짜 빌드본 API** + **진짜 nginx**(배포 `nginx.conf`) + **빌드본 dist** + **진짜 크로미움**. **총 99항목** = 서버 34 + 화면 31 + 여백 15 + 단위 19. **씨앗** — 저자 한 명, 상태가 다른 맵 8개(진열 4 · **안 나와야 할 것 4**: 비공개(보관)·진열 안 함·등록 취소·휴지통). 안 나와야 할 넷은 이름과 내용에 **일부러 검색어를 심었다**. **A. 서버 34** ① 검색 없으면 진열된 4개 + `matchCount` 없음 ② `q=회의` → 이름이 맞은 A + **내용만 맞은 B**(건수 3·1) ③ ★**새지 않는다** — 안 나와야 할 넷을 **검색어 2개 × 4맵 = 8번** 확인 ④ 응답에 색인 평문이 없고 주는 칸은 6개뿐 ⑤ `_`·`%` 가 패턴이 아니라 글자다 ⑥ 영문 대소문자 무시 · 공백뿐이면 검색 아님 ⑦ **검색 중에도 커서 페이지네이션**(두 쪽 합 = 한 번에 받은 것) ⑧ 거친 입력 5종(300자·패턴 문자만·**NUL**·HTML·SQL 조각) 모두 200 + 0줄 ⑨ 찾은 맵은 그 주소로 열리고, 비공개 맵 주소는 여전히 404. **B. 화면 31** 검색창·안내 문구 · 이름 강조(`<mark>`) · **내용 건수 뱃지**(`내용 3건`) · `?q=` 가 주소에 남고 그 주소를 새로 열면 같은 결과 · 못 찾았을 때 문구가 "아직 진열된 맵이 없습니다" 와 **다르다** · [전체 보기]·✕ 로 복귀 · ★ 안 나와야 할 넷이 **화면에도** 없다(검색어 5개) · **늦게 온 옛 답이 새 결과를 덮지 않는다**(빠른 타자) · 390px 가로 넘침 0. **C. 여백 15** 다섯 화면(`/`·`/function`·`/ai`·`/mmd`·`/library`) × 좌·우 여백 ≥16px · 가로 넘침 0. **D. 단위 19** `common/search-term.ts` — 제어문자 제거 · 공백/빈 말 · 100자 자르기 · ILIKE 이스케이프. **함정** — 그 파일의 제어문자 판정을 처음에 `/[\u0000-\u001F\u007F]/` 로 적었더니 편집 도구를 거치며 **이스케이프가 그 문자 자체로** 바뀌어 소스에 진짜 NUL 이 들어갔다(시험은 통과했지만 git 이 `Bin 0 -> 2326 bytes` 로 보았다). 코드포인트 비교(`c < 0x20 || c === 0x7f`)로 바꿔 그럴 자리를 없앴다 — e2e267 의 `\u3000` 과 같은 사고다. **되돌려 깨지는 것 확인** — `listListed` 가 `q` 를 무시하게 되돌리면 서버 34항목 중 **16 FAIL**, 되돌리면 34/34. **★ 고친 버그 둘 (둘 다 원래 있던 것)** ⑴ **NUL 한 글자로 500** — `?q=a%00b` 가 PostgreSQL `22021` 로 질의를 터뜨렸다. 지식창고 검색은 **비인증**이라 누구나 보낼 수 있었고, **문서함 검색도 같았다**(실측). 다듬는 규칙을 `common/search-term.ts` 한 벌로 모아 `MapsService.list`·`listShared`·`PublishService.listListed` 가 함께 쓴다 — 검색은 세 곳이지만 규칙은 한 벌이어야 한다. ⑵ **휴대폰에서 글이 화면 끝에 붙었다** — `.wrap` 과 겹쳐 쓴 칸(`hero`·`head`·`band`·`cta`)이 `padding: 44px 0 20px` 로 `.wrap` 의 좌우 20px 를 함께 지우고 있었다. 데스크톱에서는 `max-width` 로 가운데 정렬돼 안 보였고, e2e267 이 **가로 넘침만** 재서 통과했다 — 넘치지 않아도 붙어 있을 수 있다. 위아래만 주도록 고쳤다(다섯 화면 전부). **회귀** — API `test:og`·`test:table-ready`·`test:version-prune`·`test:schema-degrade`·`smoke` 전부 통과. `test:mcp` 의 `스텁: PRO_INSTALLED=false` 1건은 **내 변경을 치워도 실패한다**(이 환경 문제 · CI 에서는 통과). | api-spec.md GET /published · 27a-paid-publish.md §0.4 ⑵·⑶ · e2e264 · e2e267 |
| e2e263 | **여러 줄 노드·블록 노드 MD 왕복 — 줄바꿈·인용문이 사라지지 않고 코드 노드가 깊어지지 않는다** (2026-09-15, 사용자 지적: "##8 하위는 원본은 줄바꿈되어 있는데 변환된 MD 는 한 줄", "인용문 표시도 사라졌다") | 구성: `packages/emm-parser` `test/node-lines.test.ts` **19항목** + `apps/frontend` `src/utils/importMapFile.test.ts` 에 **4항목** 추가(합계 16, Vite SSR 러너). **버그 ①** — 견출 아래 `>` 인용문은 'node' 배치에서 그 노드의 추가 줄이 되는데, 내보내기 `splitNodeBody` 가 첫 블록 앞의 줄을 모두 공백으로 이어 **한 줄 견출**로 써서 왕복 뒤 줄바꿈·인용문 표시가 사라졌다(앱은 메타데이터로 복원하지만 MD 본문은 손실). **버그 ②** — 코드 펜스로 시작하는 노드는 라벨 `### 코드` 를 견출로 써서 다시 읽으면 "코드" 노드가 끼어들어 왕복마다 한 단계 깊어졌다. **고침** — `serialize.ts`: 제목은 첫 줄, 나머지 줄은 제목 아래 `>` (빈 줄은 `>` 만, 행 끝 공백 없음); 루트만 `singleLine` 으로 예전처럼. 블록으로 시작하는 잎 노드(하위·노트·링크·사진 없음, depth>1)는 제목 줄 없이 블록만(`labelTitle`). `nodeHeadingText` 는 첫 줄이 되지만 옛 한 줄 파일도 `flatKey` 폴백으로 메타데이터와 짝지어진다(프런트 시험). **확인** — ① 견출+인용문(빈 줄 포함) 왕복 뒤 글자·트리 동일, 두 번 왕복 파일 동일 ② Shift+Enter 여러 줄(견출·리스트 항목) ③ 코드 펜스 잎 노드 라벨 없음·두 번 왕복 동일 ④ 표 잎 노드 ⑤ 하위 있는 블록 노드는 라벨 유지(예전 동작, 알려진 한계) ⑥ 가지는 라벨 유지 ⑦ 루트 한 줄. 사용자 시험 파일(`빈노드-불러오기-테스트.md`, 8절) 전체 왕복: 글자(줄바꿈 포함)·트리 동일, 두 번 왕복 동일. 회귀: 적합성 13/13(스냅숏 변화 없음) · 파서 단위 187 · API `test:mcp` 통과 · `sync:emm --check` 일치 · 프런트 `tsc -b` 통과. **알려진 한계** — 'note' 배치에서는 `>` 가 노트가 된다(예전과 같음). 블록으로 시작하고 하위가 있는 노드는 라벨 아래에 블록·하위가 형제로 읽힌다(앱은 메타데이터로 복원) | markdown-export §2 · e2e261 · e2e262 |

### 2.7 HTML 뷰어 파리티·인터랙션

| ID | 대상 | 핵심 검증 | 문서 |
|---|---|---|---|
| e2e33 | 툴팁·다크·뷰어 인터랙션 | 커스텀 툴팁(위쪽)·다크 토글/유지·뷰어 Pan/⌖ 중앙/(+)(−)/커스텀 툴팁 | 20-export |
| e2e34 | 노트 폰트·팝업 크기 | 노트 폰트 기본 13pt·팝업 자동 크기(최대 화면 1/2×1/2)·뷰어 반영 | 20-export |
| e2e36 | 뷰어 파리티 8건 | 줌 바·선택 점선 오버레이·⌖ Focus·노트 15pt·노드 색·다크 노트 | 20-export |
| e2e37 | 100% 파리티·검색 | 100% 노드 폭 일치·노트 글자 상속·에디터/뷰어 검색 강조·중앙 이동·조상 펼침 | 16-search / 20-export |
| e2e48 | 로고·검색·줌 7건 | 로고 배지·파비콘·100 확대경 아이콘·다크 강조 글자·검색 중앙 100%·fit 파리티·키보드 5% | 20-export / 16-search |

### 2.8 검색·아웃라인

| ID | 대상 | 핵심 검증 | 문서 |
|---|---|---|---|
| e2e13 | 아웃라인 표시·노트창 | 아웃라인 여러 줄·사진 표시·노트 입력창 15행·svg user-select none | 10-canvas |
| e2e14 | 아웃라인/편집 안정화 | 편집 textarea 드래그 고스트 차단·부분 선택 안정화·여러 줄 H 감싸기·아웃라인 강조 (2026-07-31 셀렉터 현행화: 편집창=body 포털 `textarea`, 미니 툴바=`[data-testid=mark-toolbar]` 7버튼) | 02-node-editing |
| e2e50 | 아웃라인 ↔ 맵 동기 | 호버 버튼 인디케이터 밀림 0·아웃라인 클릭=맵 중앙+검색식 강조(라이트/다크)·맵 클릭=행 자동 스크롤 | 10-canvas |
| e2e53 | 아웃라인 모드/맵 모드 전환 | 에디터 전체 토글·분할 중 비활성 / 뷰어 분할·전체 아웃라인·행 클릭=중앙+강조·JS 오류 0. 아이콘은 이모지→인라인 SVG(목록/마인드맵) 재디자인 후 육안 시인성 확인(라이트·다크·뷰어) | 10-canvas / 20-export |
| e2e54 | markmap 파리티(코드·체크) | `- [x]`→체크 노트(자식 노드 아님)·MD 내보내기 `- [x]`/`- [ ]`/백틱 보존(왕복)·인라인 코드 모노+회색 밴드(에디터·뷰어)·미니 툴바 `{ }` 통일(`<>` 제거 확인)·뷰어 JS 오류 0. | emm-spec §3.5~3.6 |
| e2e55 | 노드 전체 강조 밑줄 | 스타일 탭 밑줄 토글 → 에디터 노드 전체 underline 렌더·뷰어 파리티(st.underline 베이크)·JS 오류 0 | 05-node-style §15 |
| e2e57 | P1 실사용 재현(키보드) | { } 버튼 코드블록 삽입·**스마트 Enter**(열린 펜스 안=줄바꿈, 닫힌 뒤=커밋)·H 버튼→다크 쨍한 밴드 실측+캡처 — page.fill이 놓친 Enter=커밋 함정을 실키보드로 재현·수정 검증 | rich-node-content P1 |
| e2e56 | 리치 노드 P1(노드 코드 블록) | 노드 텍스트 속 ``` 펜스 → 회색 패널+모노 줄(마커 숨김·일반 텍스트 유지·박스가 패널 포함)·뷰어 파리티·JS 오류 0 | rich-node-content P1 |
| e2e58 | 하이라이트 다크 잔여 표면 + 언어 라벨 | 미니 툴바 H 버튼 자체가 다크에서 진한 글자(#1F1B16)·칸반 **컬럼 헤더/카드** ==형광== 노란 배경+진한 글자·코드 패널 언어 라벨(✎) 클릭→**팝업 편집기**(언어·코드 프리필)→언어 교체(bash→python) | rich-node-content P1 |
| e2e59 | P1 사용성(순서·팝업·배지) | 코드 블록 **앞/뒤 텍스트 원문 순서** 렌더(위 텍스트=패널 위, 아래=패널 아래 — 에디터+뷰어 실측)·{ } 팝업 삽입 후 편집 유지(e2e57 [A]와 세트)·검색 결과 **종류 배지**([노드]/[태그]/[노트]/[링크] 제목 앞 색 칩 — 에디터 다크 실측+뷰어)·뷰어 JS 오류 0. (e2e37 [S2]의 sub 꼬리표 기대값도 배지 기준으로 갱신) | rich-node-content P1, user-guide 03·06 |
| e2e60 | 리치 노드 P2(체크박스) | 노드 텍스트 `- [ ]`/`- [x]` 줄 → 체크박스 글리프(마커 숨김·항목 텍스트 유지)·**글리프 클릭 = 원문 토글**(재클릭 복귀)·미니 툴바 ☑ 버튼(- [ ] 삽입/해제)·뷰어 파리티(pos.ck 베이크, 읽기 전용)·뷰어 JS 오류 0 | rich-node-content P2 |
| e2e62 | 새 맵 메뉴 정리(3단 아코디언) | 상위 3개 메뉴(새 맵/서버/Local)·**Local 하위는 접힘 기본, 클릭 시 트리 펼침**(MD→배치 옵션(중복 없음 1개)→HTML→ZIP)·하단 '등록된 템플릿에서 시작' 제거·**새 맵 직후 템플릿 선택 = 골격 시작**(제목=중심 주제)·건너뛰기 = 기본 골격. (파일 불러오기를 쓰는 전 테스트에 "Local 펼침 보장" 스니펫 일괄 반영, e2e37도 '노트로' 명시) | 21-import §MVS, user-guide 02 |
| e2e78 | Phase 3 Supabase Auth 풀스택 | 구성: 로컬 PG16(:55432, 스키마 4종) + API :3001(`AUTH_MODE=supabase`) + **mock GoTrue :9999**(같은 JWT_SECRET로 실 HS256 발급 — 가입/로그인/refresh/로그아웃) + vite :5198(`VITE_SUPABASE_URL` 주입). ①비로그인 ☁=로그인 폼(저장 숨김) ②오답 비밀번호 오류 ③가입 즉시 로그인+☁ 저장(실 JWT→API→DB) ④새로고침 세션 유지(persist)+목록 열기 ⑤로그아웃 복귀+타 계정 목록 분리. **API 단위 8단언**(auth-api-test.mjs): 무토큰/위조 서명/만료/aud 불일치=401, 유효 토큰 목록·생성, JIT public.users 생성, 사용자별 분리. dev 모드 회귀 e2e-cloud/cloud2 무변화(공유 dev 사용자 잔여 맵 = 테스트 격리 이슈로 DB 비우고 단독 재확인) | backend-phase1.md Phase 3 |
| e2e77 | 표 ⧉ 스트립(겹침 해소) | ①에디터 노드 표: ⧉가 표 **바깥 오른쪽 위 스트립**(MD_TABLE_COPY_STRIP=13)에 — 마지막 열 머리글("남은 NVMe")과 bbox 겹침 없음 실측 + 클릭 복사(TSV)·복사됨 ✓ 유지 ②HTML 뷰어 동일 파리티+JS 오류 0 ③아웃라인/칸반 HTML 표: 래퍼 paddingTop 스트립(버튼 bottom ≤ 표 top) ④노트 팝업: 표=paddingTop 20 스트립, 문단=paddingRight 30px 예약(computed style) | 04-node-content §14.6, user-guide 03 |
| e2e76 | MD 블록 분리 변환 | ①markmap.md '노드로' 불러오기 → Blocks 아래 **코드·표·이미지가 각각의 자식 노드 3개**로 분리(제목 노드에 뭉치지 않음 — data-node-id 상이 실측, markmap 파리티) ②내보내기(ZIP)→ZIP 재불러오기(메타 enrich): 노드 수 21=21·분리 구조·내장 이미지 유지(블록-노드는 `표`/`코드` 라벨 견출로 나가고 같은 키로 복원) ③표 바로 뒤 인용문(※ 첨부)은 표 노드 본문에 이어 붙음(lastBlockNode). 원칙: MD 독립 블록=분리, 기사 붙여넣기(텍스트 중간)=한 덩어리 | markdown-export.md §1.0, user-guide 08 |
| e2e75 | MD 왕복(블록·이미지 URL) | ①'노드로' 불러오기→MD 내보내기: 노드 안 표=**파이프 표(구분선 포함)**·코드=펜스·체크=- [x]로 여러 줄 저장(한 줄 뭉개기 없음, splitNodeBody), 표 뒤 텍스트(※첨부)는 표 뒤 인용문(>) — 원문 순서 indexOf 실측, 링크=🔗 [라벨](url) ②내보낸 MD 재불러오기(메타 enrich): 노드 수 동일+표 격자 유지+잉여 🔗 자식 노드 0(🔗/이미지 문단 폴딩) ③'노트로' 불러오기→내보내기: 노트 4종도 MD 블록으로 ④![](이미지 URL) → **다운로드+data URL 내장**(page.route로 PNG 서빙)+"사진 1개 내장" 안내 ⑤404 URL → 이미지 제거+링크(🔗) 폴백+"링크로 대체" 안내. emm-parser 적합성 코퍼스 12/12(🔗 폴딩으로 bodyRT=원본 노드 수 일치, 스냅숏 갱신) | markdown-export.md §1.7·§2, user-guide 08 |
| e2e74 | 표 원문 위치·문단 ⧉·아이콘 통일 | ①노드: 앞 텍스트 < 표 < 뒤 텍스트(※첨부) **y 실측**(표 뒤 텍스트가 표 위로 올라가던 문제 수정 — mdTableAt 앵커링) ②뷰어 동일 순서 파리티+JS 오류 0(뷰어 parseMdTable에 before/after 추가) ③노트 문단 팝업 ⧉(머리말→루트 문단 노트 경유)=텍스트 복사+복사됨 ✓ ④**복사 아이콘 통일**: 노드 코드/표·아웃라인 코드/표 전부 '⧉'만(호버 툴팁). e2e56·63·73의 옛 '⧉ 복사' 라벨 기대도 현행화 | 04-node-content §14.6, user-guide 03·05 |
| e2e73 | 표 복사(⧉)·HTML 표 붙여넣기 | ①노드 표 ⧉ → **클립보드 text/html(`<table>` + 인라인 테두리 스타일 — 웹 에디터에 테두리째 붙음)+text/plain(TSV) 동시** 실측(clipboard-read 권한)+복사됨 ✓ ②아웃라인 표 ⧉ 동일 ③노트 표 팝업 ⧉('노트로' 불러온 ⊞ 인디케이터 경유) ④웹 표(text/html) Ctrl+V → 하위 노드 = 파이프 MD 표 격자(마커 숨김)+⧉ ⑤**MD 내보내기 = 파이프 표 형식 저장** ⑥편집 중 붙여넣기도 파이프 변환(textarea.value 실측) ⑦뷰어 노드 표 ⧉ 클릭 피드백+JS 오류 0. 함정: MD 내보내기 버튼 title은 "내보내기 (Markdown…" | 04-node-content §14.6, user-guide 03 |
| e2e72 | 편집 중 마크 라이브 미리보기 (B6) | 편집 진입=미리보기 레이어+textarea 글자 투명(캐럿만)·`==형광==`/`**굵게**`/백틱 타이핑 즉시 노란 띠·가짜 굵게(text-shadow)·회색 띠·마커 흐림(0.35)·**미리보기 텍스트=원문 1:1(글자 수 불변)**·미리보기↔textarea 메트릭 완전 동일(캐럿 정렬 전제)·커밋 후 기존 렌더(마커 숨김)·코드 펜스 줄 흐림+블록 안 띠·스마트 Enter 불변. 함정: SVG 코드 패널 공백은 NBSP일 수 있어 공백 유연 매칭 | 02-node-editing §18, user-guide 03 |
| e2e71 | 색상 슬라이더 드래그 성능 | 피커 드래그 재현(15ms 간격 input 41발+change): ①반영 100ms 스로틀 — MutationObserver 실측 41입력→~7회 반영 ②마지막 값 반드시 반영 ③**드래그 전체 = undo 1단계**(첫 변경만 기록, 이후 setHistoryPaused — 되돌리기 1번에 드래그 전 색) ④단발 설정(input+change 1회, 기존 테스트 패턴) 동작 불변 | 05-node-style §4 |
| e2e70 | 템플릿 적용 = 지정 노드 색 보존 | 사용자 재현 절차 그대로: 칸반에서 카드 3개에 서로 다른 채움 지정 → 템플릿 라이브러리 '트리-진행트리맵' **적용** → ①칠한 3개 색 유지(최빈값과 다른 색=강조 보존) ②칠하지 않은 노드는 템플릿 레벨 스타일로 교체(갈아입히기 유지) ③되돌리기 1번=적용 취소. 함정: "첫 노드=레벨 대표" 휴리스틱은 처음 칠한 노드가 대표가 되어 보존 실패 — 최빈값(다수결)으로 판정 | 05-node-style §4, user-guide 02 |
| e2e69 | 색상 전 경로·팝업 위치·첨부 열기 | 2026-07-31 4차: ①색상 매트릭스 — 라이트 채움/테두리/글자 즉시 반영·**하이라이트 + 지정 글자색 = 지정색 우선(버그 수정)**·다크 왕복 불변·루트 동일·뷰어 tspan 파리티+JS 오류 0 ②칸반 채움 지정 → 진행트리 전환 = **색 유지** (보고 재현 방어 — 스토어·레이아웃 경로 모두 이상 없음 실측) ③링크 19개: 팝업이 **노드 오른쪽**(left ≥ 노드 right) + 19항목 + **호버 강조**(배경·700·↗, 비호버와 대비) ④첨부 팝업 동일 + **txt = blob 새 탭**(MIME 보정, 본문 실측) ⑤**docx = 즉시 다운로드**. 함정: '문서 선택'은 button이 아니라 label, 넓은 노드는 fit 후 좌표 클릭 | 05-node-style §4, 04-node-content §14.5, user-guide 05 |
| e2e68 | 칸반 Del·러버밴드·카드 색 + 되돌리기/히스토리 분리 | 2026-07-31 3차: ①칸반 카드 클릭+Del=서브트리 삭제(undo 복구) ②빈 영역 드래그=러버밴드 다중 선택(강조 표시)→스타일 탭 "N개 일괄" + 채움 일괄=카드 배경 반영→Del=**일괄 삭제 undo 1단계**(deleteNodesBulk) ③카드 색: 어두운 채움→밝은 고정 글자·테두리·글자색 지정 우선 (맵 styledText 규칙) ④**되돌리기/히스토리 분리**: undo=세션 한정 99단계(카운터 두 자리), 히스토리 패널=가짜 목록 없이 안내(서버 저장 연결 시 저장일시별 버전·새 맵 복귀 규칙 예고). 함정: 인스펙터 탭이 직전 '레이아웃'을 유지하므로 색 입력 전 '스타일' 탭 클릭 필요 | 08-layout §7.6, 12-history-undo-redo, 13-version-history, user-guide 04·09·10 |
| e2e67 | 칸반 스크롤·커스텀 색 다크·undo 카운터 | 2026-07-31 2차 3건: ①커스텀 색 노드 = 라이트/다크 전환에 글자색 불변 — 밝은 채움→#1F1B16·어두운 채움→#F8F5EF 고정, 글자색 지정 존중, 기본 노드는 테마 따라 변경(대조군), **뷰어 다크 토글 파리티** ②undo 카운터(`undo-depth`): 0→-1→-2→redo -1→새 편집 0 ③칸반 코드/표 스크롤 영역(`data-html-scroll`) 드래그 = 카드 이동 없음 + **보드 dragStart 차단**(텍스트 선택 후 네이티브 드래그가 포인터 이벤트를 가로채 다음 카드 드래그가 먹통 되던 실버그 — probe로 격리) + 일반 영역 카드 드래그 정상 | 05-node-style §4, 08-layout §7.6, 12-history-undo-redo, user-guide 01·04·09 |
| e2e66 | 칸반 폭·undo 레이아웃·뷰포트 보존 | 2026-07-31 보고 3건: ①큰 MD→칸반 전환 시 카드(넓은 표·코드·긴 URL)가 **컬럼 폭(300px)을 넘지 않음** + 표/코드는 카드 안 가로 스크롤 실측 ②칸반 전환→**되돌리기 = 이전 레이아웃(맵)까지 복원**(history `{map, layout}` 엔트리) + 되돌리기 2=샘플 맵, 다시 실행 2=칸반 복귀 ③맵 전체 맞추기→100% 보기→아웃라인 전체 왕복 = **줌·위치 그대로**(Canvas 재마운트 fit 재실행 가드 — 칸반 왕복·undo 복귀 포함) | 08-layout §7.6, 12-history-undo-redo, user-guide 04 |
| e2e65 | 아웃라인 열기 = 보던 위치 | 아웃라인 분할/전체 진입 시 **선택 노드(있으면) 또는 맵 화면 중앙 최근접 노드**의 행으로 스크롤 (was.md 110노드 — 검색 중앙 이동 후 선택 해제 → 분할/전체 열기 → 해당 행 가시 + 첫 행은 지나감 실측. 전체 모드는 맵 DOM이 사라지므로 토글 시점 캡처 검증) | 10-canvas, user-guide 04 |
| e2e64 | 레이아웃 탭 선택 없음 = 맵 전체 | 선택 해제 상태에서 레이아웃 버튼 **전부 활성** + "선택한 노드가 없어 맵 전체에 적용됩니다" 안내 + 클릭 = 전체 맵 레이아웃 변경(상태바 실측)·하위 노드 선택 시 메인 전용 비활성 기존 동작 유지 | 08-layout, user-guide 04 |
| e2e63 | 리치 노드 P4(표면 정합) | 아웃라인 행·칸반 카드/헤더: 체크 글리프(**클릭=원문 토글, 맵 동기**)·코드 모노 패널(**⧉ 복사→복사됨 ✓** + **언어 라벨(✎)→팝업 편집기** — 맵 패널과 동일 헤더)·표 격자·마커 원문 숨김 / 검색(에디터·뷰어)·뷰어 아웃라인·인스펙터 요약: ☑/☐·⧉코드·⊞표 접기 표시·뷰어 JS 오류 0. (e2e13의 낡은 셀렉터(첫 svg·svg textarea·옛 툴바 타이틀·붙여넣기 정책)도 현행 UI 기준으로 갱신) | rich-node-content P4 |
| e2e61 | 리치 노드 P3(배치 옵션·A4) | 새 맵 패널 "MD 블록 배치" 라디오(기본 노드·기억)·**노드 배치**: 인용문·코드 패널·표 격자·체크 글리프가 노드 본문에·**A4 초과** 블록 → 노트 이동 + 안내 문구·**노트 배치**: 기존 방식(노드 블록 0). (e2e29/31/54는 '노트로'를 명시 설정해 노트 규칙을 계속 검증) | rich-node-content P3, markdown-export §1.0 |

### 2.9 AI 생성

| ID | 대상 | 핵심 검증 | 문서 |
|---|---|---|---|
| e2e43 | AI 생성 플로우 | 툴바→AI 탭·키 미등록 비활성·mmd 템플릿 내장·(모킹) 응답→맵·기록·401 오류·영속 | 18-ai |
| e2e44 | AI 설정 개선 | 우선순위·자동 해석·모델 선택/직접 입력·프롬프트 v3·마이그레이션·**Gemini 실시간 모델 목록 조회**·키 발급 도움말 | 18-ai |
| e2e52 | AI 노드 확장(프로젝트 워크스페이스) | 선택 노드 확장 — 맥락에 루트 지침+직계 조상 경로(옆가지 제외)·@소스 노드 참고·cache_control 마킹·답변 하위 노드 삽입·전달범위 도움말 | ai-project-workspace |

### 2.10 서버 연결 (백엔드)

| ID | 대상 | 핵심 검증 | 문서 |
|---|---|---|---|
| smoke(api) | 백엔드 맵·노드·autosave·문서 | CI backend 잡에서 임시 Postgres로 매 PR 실행 — 맵 CRUD·노드 CRUD·ltree 이동·순환 차단·autosave(버전·멱등)·문서 스냅샷 손실 없는 왕복·소유권 격리·404 | backend-phase1 |
| e2e-cloud | 클라우드 저장/열기(풀스택) | 프론트 ☁ 메뉴 → 루트 편집→저장(토스트)→새로고침 리셋→목록→열기→마커 복원(실제 백엔드+DB 왕복)·JS 오류 0 | backend-phase1 |
| e2e-cloud2 | 클라우드 사용성(풀스택) | 자동 저장이 수동 저장 없이 서버 반영(디바운스)·목록 이름변경 반영·삭제 후 목록 비움·JS 오류 0 | backend-phase1 |
| e2e354 | **첨부 내용 덮어쓰기 `PUT /v1/attachments/:id/content`** (2026-10-31 요청: 노드에 붙인 .md 를 웹 마크다운 편집기에서 고쳐 같은 첨부에 저장) | 구성: **브라우저 없이** 진짜 Nest HTTP 서버(컨트롤러 + 실제 `AttachmentsService` + `AuthGuard` dev 모드)에 가짜 DB·메모리 저장소, `main.ts` 와 같은 json 파서(25mb)·`corsOptions()`. `npm run test:attachment-content`(CI 백엔드 잡). 순수 판정 4(편집 대상 확장자/mime · 요청 `text/*` · If-Match 해석 · mime 보정) + HTTP: **200** 주인·If-Match 일치 → 응답 `{id,name,mime,sizeBytes,sha256}` · 같은 storage_key 에 바이트 · size/mime 갱신, 편집 참가자·If-Match 없음 덮어쓰기 · **409** `{error:"conflict",currentSha256}` 이고 덮어쓰지 않음 · **400** If-Match 형식 · **403** 읽기만(파일 그대로) · **404** 볼 수 없음·없음 · **415** .pdf 첨부 · `application/json` 본문 · `application/octet-stream` · **413** 늘어난 만큼 쿼터 초과(딱 맞으면 200, 줄면 검사 안 함) · ATTACHMENT_MAX_MB 초과(정확히 1MB 는 200) · **CORS preflight** PUT + `authorization,content-type,if-match` → 204·출처·자격 증명. **검증하지 못한 것** — 판정 SQL 자체(`can_write`)는 가짜 DB 가 흉내 낸다. 로컬 세션은 npm 레지스트리가 막혀 CI 에서만 돌렸다 | attachment-storage.md §14 · api-spec.md 19a |

### 2.11 서버 저장·문서함·세션

> 백엔드(로컬 PG + API)와 함께 도는 프런트 E2E — 서버 저장·히스토리·
> 문서함·로그인/세션·편집 잠금 계열 (e2e79~e2e94).

| ID | 대상 | 핵심 검증 | 문서 |
|---|---|---|---|
| e2e79 | B7 맵 닫기 + 서버 맵 불러오기 | 구성: 로컬 PG16 + API :3000(dev 모드) + vite :5199. ①'☁ 서버 맵 불러오기'가 활성(disabled·"서버 연결 후" 배지 없음) ②저장된 맵에서 **상단 툴바 ✕ 맵 닫기**(2026-08-02 좌측 패널에서 이동) → 캔버스가 '문서 없음' 1노드로 비고 문서 목록 모달 자동 표시 + 서버에 저장됨(목록 1건) ③목록에서 다시 열면 닫기 직전 내용 복원(중심 주제 표식) ④**새 페이지 격리** — 아직 저장한 적 없는 맵도 **확인 대화상자 없이** 저장하고 닫힘(목록 2건) ⑤닫기 후 Ctrl+Z 로 노드 수 완전 복구(30=30). 함정: 맵 제목(map.title)은 중심 주제와 별개라 목록에서 표식으로 못 찾는다 → 열어서 내용으로 검증 · 모달/패널이 캔버스 클릭을 가로막아 시나리오는 새 페이지로 분리 | backlog B7, user-guide 08 |
| e2e80 | B8 히스토리(저장 버전 이력) | 구성: 로컬 PG16(map_document_versions) + API :3000 + vite :5199. ①클라우드 미연결 → 히스토리 패널이 안내만(목록 없음) ②☁ 저장 → v1 1건(저장일시·제목·KB 표시) ③내용 변경 후 재저장 → 2건, **최신이 맨 위** ④**편집만 하고 자동저장 대기(3s) → 버전 안 늘어남**(용량 정책 검증) ⑤v1 '**새 탭으로**' → `제목_history_YYMMDD_HHMM` 새 맵이 만들어져 **브라우저 새 탭(`?map=<id>`)** 에서 열리고 내용이 v1 시점, **현재 탭의 맵은 최신 그대로**, 목록에 원본+복원본 2건 (2026-08-02 탭 모델로 갱신 — 안내 문구는 3초 뒤 사라지므로 새 탭 로딩 **전에** 읽어야 한다). 별도 **API 7단언**(version-api-test.mjs): keepVersion 없으면 0건 · 있으면 version 1→2 · 목록은 doc 미포함 메타만 · 버전별 doc 정확 · 현재 문서는 마지막 저장분 · 없는 버전 404 · 타 사용자 접근 404 | 13-version-history §0, backlog B8 |
| e2e81 | 로그인 UI 정리(게이트·계정 메뉴·탭 모델) | 구성: 로컬 PG16 + API :3000(dev, `CORS_ORIGIN=http://localhost:5199`) + vite **:5199(인증 꺼짐)** / **:5198(`VITE_SUPABASE_URL` 주입 = 인증 켜짐)**. ①미로그인 → 소개(슬로건)+로그인만, `map-save`·캔버스 **없음**(완전 차단) ②SNS 제공자 자리 3종(준비 중) ③개발 모드는 게이트 없이 에디터 ④상단 = ☁ 저장 + ✕ 맵 닫기, 옛 `cloud-menu` 제거 ⑤아바타 메뉴(개인설정·프로필·구독) ⑥좌측 '서버 맵 불러오기' 하나(`cloud-open` 중복 제거) ⑦맵 닫기 = 저장 후 '문서 없음' + 내 문서 목록 ⑧빈 상태에서는 **현재 탭**에 열림 ⑨히스토리 복원 = 새 탭 ⑩편집 중 다른 맵 = **새 탭(`?map=<id>`)**, 현재 탭 유지 ⑪`?map=` 탭이 그 문서를 로드 ⑫이미 이 탭에서 편집 중인 맵은 새 탭 안 만듦. 함정: `window.open(...,'noopener')` 는 **항상 null** 을 돌려줘 팝업 차단으로 오인 → noopener 없이 열고 `w.opener=null` · `CORS_ORIGIN` 은 **콤마 목록을 못 받는다**(단일 출처만) | auth-session-ui.md, user-guide 01·08 |
| e2e82 | 문서함(폴더·저장 규칙·문서 브라우저·맵 유형) | 구성: 로컬 PG16(map_folders + maps.folder_id/kind) + API :3000(dev) + vite :5199. ①새 맵은 제목 입력칸 없이 '새 맵'으로 시작 ②첫 ☁ 저장 → **폴더·이름·유형 대화상자** ③대화상자에서 새 폴더 생성 + 협업맵으로 저장 ④같은 폴더 같은 이름 재시도 → **"이미 있습니다" 안내 + 저장 안 됨**(서버 409 메시지 그대로) ⑤목록은 팝업이 아니라 **편집 영역 문서함**(옛 `cloud-list-modal` 없음) ⑥폴더 진입 시 그 폴더 맵만 + breadcrumb · **이름/수정일 오름·내림 정렬**(같은 열 재클릭) ⑦유형 배지 👤/👥 표시·토글 ⑧서버 맵을 열어 중심 주제를 바꾼 뒤 저장 → **대화상자 없이 열었던 이름 그대로**(중심 주제 변경이 맵 이름을 바꾸지 않음) ⑨미저장 맵 닫기 → **"저장되지 않았습니다" 경고** → 저장 없이 닫기 ⑩저장된 맵 닫기 → 경고 없이 저장 후 문서함. 함정: **새 맵·파일 불러오기가 서버 링크를 끊지 않으면** 새 문서의 자동저장이 직전 서버 맵을 덮어쓴다(실측 → `detachFromServer()`) · 편집 중인 탭에서는 다른 맵이 새 탭으로 열리므로 이 탭 검증 전에 먼저 닫아야 한다 | document-library.md, user-guide 02·08 |
| e2e83 | 스키마 미적용 배포의 진단 가능성 | 구성: **문서함 도입 이전 스키마** DB(oldschema — schema 적용 후 map_folders DROP + maps.folder_id/kind DROP 로 재현) + API :3010 + vite :5197. ①`/v1/health` 가 `missingTables:[map_folders]`·`missingColumns:[maps.folder_id,maps.kind]` 로 원인을 짚는다 ②`/v1/folders` 가 500 "Internal server error" 가 아니라 **503 + `npm run db:apply` 안내** ③문서함 화면 상단에 그 안내가 **빨간 배너**로 그대로 보인다. 배경: 2026-08-02 dev 배포에서 스키마 적용을 빠뜨려 화면에 "Internal server error" 만 떴다 — 코드는 자동 배포·스키마는 수동인 구조의 대표 사고 | document-library.md, dev-server-runbook §0 |
| e2e84 | 로그인 후 빈 화면 + 폴더 이동 선택창 | 구성: API :3000(dev) + vite :5199(인증 꺼짐) / :5198(인증 켜짐, `emm.auth` 에 가짜 세션 주입해 게이트 통과). ①인증 켜진 배포에서 로그인 상태로 부팅 → **캔버스 노드 0개**(샘플 맵 없음) + 문서함 자동 표시 ②그 상태에서 '새 맵 만들기' → 문서함 닫히고 편집 화면 ③문서함 📂 = `window.prompt` 가 **아니라** 폴더 선택 창(클릭 가능한 목록, dialog 이벤트 발생 없음) ④폴더를 골라 '여기로 옮기기' → 홈에서 사라지고 그 폴더에 나타남. 배경: 로그인하면 샘플 맵이 떠 헷갈린다 · 폴더 이동이 번호 입력이라 고를 수 없다(2026-08-02 사용자 지적) | document-library.md §5·5-1 |
| e2e85 | dev 실사용 보고 4건(빈 상태·유형 제거·레이아웃 왕복·재로그인 리셋) | 구성: API :3000(dev, **CORS_ORIGIN 콤마 목록** `5199,5198`) + vite :5198(가짜 세션). ①빈 상태 ☁ 저장 → 대화상자 없이 "열려 있는 맵이 없습니다" ①b저장 대화상자에 **맵 유형 선택 없음**(협업맵은 초대·승인으로 전환) ②맵 닫기로 undo 이력이 남은 **빈 문서**에서 새 맵 → "'문서 없음'을 닫을까요?" 확인 없음 ③**레이아웃 왕복** — 레일 '레이아웃' 탭에서 트리·아래로 바꿔 저장 → 재부팅 → 서버에서 열면 복원(스냅샷 v2 editor. 옛 't' Tweaks 패널은 삭제됨) ④로그아웃→재로그인 → 문서함 '편집 중' 배지 없음 + 맵 정상 열림(세션 전환 리셋: 문서·링크·undo) ④b편집 중 맵 클릭 = 거부가 아니라 편집 화면 복귀 ⑤유형 배지 SPAN(표시 전용). 함정: v1 스냅샷은 editor 가 없어 레이아웃을 복원할 수 없다(현재 값 유지) · CORS_ORIGIN 이 단일 출처면 두 번째 프런트가 전부 차단된다(이 테스트에서 실측 → 콤마 목록 지원 추가) | document-library.md §3·5-0·6 |
| e2e86 | UI 4건 + 에디터-뷰어 링크/첨부 파리티 | ①**Tweaks 시안 패널 삭제** — 어느 빌드에서도 t 키에 반응 없음(코드째 제거) ②문서함 맵 행 아이콘 = 앱 SVG(🗺 이모지는 윈도에서 깨져 교체) ③접힌 레일에서 **나브·속성 아이콘 어느 쪽을 눌러도** 패널 자동 펼침(이중 토글 버그 수정 — 펼침은 store 의 setNavTab/setInspectorTab 이 담당) ④뷰어 파리티: 마커 호버 툴팁 = 에디터와 동일(복수 = `링크/첨부파일/멀티미디어 N개`, 단수 = 이름/URL), 복수 링크·첨부·미디어 클릭 = 우상단 상세 패널이 아니라 **마커 옆 선택 팝업**(#mm-chooser — 호버 강조·Esc/바깥 클릭 닫기). 루트 노드의 링크·첨부를 써서 **루트 콘텐츠가 뷰어 DATA 에서 통째로 빠지던 버그**와 **루트 첨부가 ZIP files/ 에 패키징되지 않던 버그**도 함께 검증. 함정: 전역 커스텀 툴팁이 **호버 중인 요소의 title 속성을 떼어** 둔다 — title 로 상태를 판정하려면 먼저 마우스를 치워야 한다 · 첨부가 있으면 내보내기는 ZIP(unzip 후 안의 .html 검사) | 20-export.md·10-canvas.md §29 |
| e2e87 | 첨부 원본 생존성 + 내보내기 안내 (dev 보고: ZIP이 아닌 html만 생성) | 원인 = 첨부가 blob: URL(브라우저 세션 한정) → 저장 후 다시 연 맵은 원본 사망 → 내보내기 fetch 전부 실패 → **묵묵히 html 폴백**. ①≤2MB 첨부는 data URL 내장(attachmentFile.ts) — 저장→**새로고침**→다시 열기 후 내보내기 = ZIP + files/ 내용 원본 일치 ②그 뷰어의 첨부 마커 tip = 파일명 ③>2MB(3MB로 실측)는 **로그인 안 한 시안 빌드(:5199)에서** 같은 세션 = ZIP, 재열기 후 = HTML + 툴바 토스트 '원본을 찾을 수 없어 HTML만' (로그인 상태는 서버 업로드로 유지 — e2e88) ④그 HTML 뷰어에서 첨부 = 죽은 blob 링크가 아니라 '(파일 없음)' 비활성 행. 함정: 새 맵을 만들기 전에 열려 있는 맵을 먼저 닫아야 확인 게이트에 안 걸린다 · file:// 로 열 파일은 .html 확장자여야 한다(.bin은 다운로드됨) | 20-export.md 첨부 원본 생존성 |
| e2e88 | B9 첨부 저장소 (방식 A: 로컬 디스크 드라이버) + 쿼터 | 구성: API :3000 에 `STORAGE_LOCAL_DIR` 지정 + :5198(가짜 세션 — dev API 는 토큰 무시). ①로그인 상태 3MB 첨부 = **서버 업로드** (스토리지 `u/<uid>/<id>` 파일 + attachments 행 + 인디케이터) ②저장→새로고침→다시 열기→내보내기 = ZIP 에 3MB 원본 포함(서버 저장소라 세션 종료에도 생존) ③계정 메뉴에 저장 용량(문서+첨부 합산/한도) 표시 ④psql 로 quota_bytes 축소 → 업로드 413 거부 + 첨부 탭 '저장 용량 한도를 초과' 안내 + 파일 수 불변 ⑤첨부 ✕ 삭제 = attachments 행 + 스토리지 파일 동시 삭제 ⑥**맵당 내장 합계 상한 10MB** — 1.9MB×6 첨부 시 5개 내장 + 6번째부터 서버(DB 행 1·스토리지 1) ⑦단수 첨부 클릭 = 토큰 부착 blob 새 탭(직행 URL 401 방지). 함정: 다시 연 맵은 기본 탭이 '스타일'이라 첨부 입력이 없다(노드 선택 + 링크·첨부 탭 재진입 필요) · 잔재 첨부가 쿼터 표시 검증을 흔든다(시작 시 attachments 비우기) | document-library.md 델타 SQL·dev-server-runbook §1.5 |
| e2e89 | UI·히스토리 5건 (2026-08-03) | ①새 맵 패널 '새 맵 만들기' **단일 버튼**(이중 트리 제거) — 클릭 즉시 시작+템플릿 선택 ②로그인 상태 좌측 '서버 맵 불러오기' 없음 + 상단 breadcrumb **'내 문서' 클릭 = 문서함**(crumb-docs) ③**다른 이름으로 저장**(map-save-as) — 기본값 '<이름> 사본', 원본 유지+새 맵 생성+탭 전환, 같은 폴더 같은 이름 409 안내 ④히스토리 버전 상세(history-detail) = 레이아웃·노드수·문서/첨부 크기. 함정: SaveMapDialog 는 Esc 로 닫히지 않는다(취소 버튼 클릭) | 13-version-history.md·document-library.md |
| e2e90 | 템플릿 선택 중 메뉴 숨김 + 무변경 저장 스킵 + 첨부 개수 표시 (2026-08-03 2차) | ①템플릿 선택 카드(tpl-choose)가 떠 있는 동안 아래 메뉴('새 맵 만들기'·'Local 파일 불러오기') **전부 숨김**, 건너뛰기 후 복귀 ②서버맵을 **조회만 하고 맵 닫기** → 히스토리 버전 생성 없음 + `maps.updated_at` 도 그대로(문서함 정렬 불변) ③편집(Tab 자식 추가) 후 닫기 = 버전 +1 ④무변경 상태 명시적 ☁ 저장 = 토스트 "변경된 내용이 없어 그대로 두었습니다" + 버전 그대로 ⑤히스토리 상세에 **첨부 N개 · 크기**(내장 data URL 환산 + 서버 합). 근본 원인: 새 맵은 edgeType·children 기본값 없이 저장 → 재열기(로드 정규화) 후 같은 내용인데 jsonb 가 달라짐 → buildSnapshot 이 로드와 같은 정규화를 거치도록 수정. 함정: 서버 비교는 **마지막 버전과도** 해야 한다(레거시 맵은 버전 0개 → 첫 버전은 남김) | 13-version-history.md §무변경 저장 |
| e2e91 | 웹 AI 클립보드 왕복 (방법 A, 2026-08-03) | 구성: vite :5199 + Playwright `grantPermissions(clipboard-read/write)`. ①키 미등록 = **웹 AI 모드 기본**(모드 스위치 web/api) ①b새 맵 템플릿 카드 "AI로 초안 만들기" → AI 탭 웹 모드 ②[① 프롬프트 복사] = mmd 규칙+주제+"코드블록 하나로만" 지시 + 복사됨 플래시 ③잡담+```emm 코드블록``` 답변 paste → **즉시 맵 생성**(코드펜스 추출, 4노드·notice) ④잡담만 paste = 실패 안내 + 재요청 문구 복사 ③b**~~~ 물결 펜스**(안에 ``` 코드 펜스 포함 — Copilot GPT 형식) 정상 추출 ③c바깥 ``` 가 안쪽 ``` 에 조기 잘리는 답변 = 펜스 제거 폴백(answerFromPaste)으로 복구 ⑤선택 노드 확장 프롬프트 복사([확장할 노드] 포함) + 답변 [선택 노드에 삽입] = 하위 +2 ⑤c**실사용 재현(2026-08-04)**: 렌더 드래그 복사 답변(전체 맵 펜스 없음 + 작은 ```text 예시 블록만 펜스 → 최장 블록 추출이 예시 조각을 집음) = 삽입도 후보 체인(mapSourceCandidates)으로 성공 ⑥API 키 모드 회귀. 출력 지시는 **~~~ 물결 펜스 강제**(렌더돼 나오는 답변 방지). ③d**템플릿 v4(2026-08-04)**: ###### 6레벨 헤딩 = 깊이 6 맵 + `>` 인용문 = **노드 본문 블록으로 캔버스 표시**(AI 경로 blockPlacement 'node' — 코드 블록은 자식 노드로 분리돼 [3b] 기대 노드 수 3→4 현행화). 함정: 답변 paste 는 합성 이벤트(값 주입 native setter+input 이벤트, 그 뒤 ClipboardEvent) — Ctrl+V 는 headless 포커스에 따라 흔들린다 · 캔버스 텍스트 검사는 `svg g[data-node-id]` 로(첫 svg 는 툴바 아이콘) · AI 레일 아이콘 title 은 'AI 생성'이 아니라 **'AI'** · strict:false 라 유니언 내로잉은 `'reason' in res` 방식 | web-ai-clipboard.md·18-ai.md |
| e2e92 | 로그인 UX 4건 + Guest 체험 (2026-08-04) | 구성: :5198, **깨끗한 컨텍스트(=시크릿창)** 와 가짜 세션 컨텍스트 2개. ①SNS = **카카오→네이버→Google**(Apple 없음) + Guest 버튼 ②Guest 진입 = 에디터(샘플 맵)+좌측 **새 맵 패널**+'서버 맵 불러오기' 없음 ③'내 문서' = **GuestBrowserNotice 안내 화면**(빈 목록 X)+가입 유도+계속 체험 ④☁ 저장 = "가입 후 가능" 토스트 ⑤첨부 = 안내만(파일 입력 없음) ⑥AI = 웹 AI 전용(모드 스위치·AI 설정 없음) ⑦계정 메뉴 'Guest 체험 중'+[가입하고 시작하기]→로그인 화면 ⑧**로그인 첫 화면 = 문서함+좌측 새 맵 패널**(스타일 탭 아님 — 시크릿창 재현). 로고: 초기 화면 72px+워드마크 40px, Mark/Down 글자 14(세 도안 공통) | auth-session-ui.md §8·9 |
| e2e93 | 맵 단일 세션 편집 잠금 (2026-08-04) | 구성: :5198 가짜 세션 컨텍스트 2개(A·B — dev API 는 토큰 무시라 같은 사용자). ①A 저장 = map_edit_locks 1행 ②B 같은 맵 열기 = **🔒 읽기 전용**(readonly-badge 배너 상시 + 토스트 + 서버 링크 없음 → saveAs 숨김) ③읽기 전용 ☁ 저장 = 새 맵(사본) 저장 대화상자 ④다른 세션 키의 직접 PUT = **409** "다른 세션(브라우저)에서 편집 중" ⑤a읽기 전용 맵 닫기 = 저장 없이 닫힘 안내 ⑤A 닫기(잠금 해제, 0행) → B 재열기 = 편집권 획득(배너 없음·saveAs 표시). 함정: B 탭에 읽기 전용 문서가 열려 있으면 canReuseThisTab 이 거짓 → 재열기가 **새 탭 경로**로 빠진다(먼저 map-close) · 하트비트 25s/TTL 60s 는 시간상 e2e 미검증(수동·코드 리뷰) | auth-session-ui.md §10 |
| e2e94 | 기본 기능 5건 (2026-08-04 실사용 보고) | :5199. ①새 맵 기본 골격 = **11노드**(주제1·2: 하위주제+내용2, 주제3: 하위주제 — 사용자 지정 이미지, documentStore.newMap·트리-진행트리·진행트리-트리 3곳 축소) ②**노드 복사**(Ctrl+C, 신규 nodeClipboard 내부 클립보드·시스템에는 토큰만) → 다른 노드 선택 → Ctrl+V = 서브트리가 그 노드의 **하위로**(15노드·토큰 텍스트 미유출 — 이전엔 복사 미구현이라 텍스트 경로로 잡탕이 붙었다) ③칸반 **컬럼 헤더 클릭 = 선택**(신규 — 선택 불가라 Del 도 불가했다) → Del = 컬럼 삭제 ④칸반 우상단 **보기 도구**(CanvasFloatingToolbar kanban 모드: 선택 카드 스크롤·보드 처음·전체화면 / Pan·접기 숨김) ⑤Kanban 템플릿 = **주제1~4 × (하위주제+내용2)**(구 백로그→완료). ⑥**칸반 모드에서도** 카드 복사(Ctrl+C) → 컬럼 선택 → 붙여넣기 = 서브트리가 하위로(+3 카드, 2026-08-04 2차 — KanbanBoard 에 같은 내부 클립보드 배선). 함정: 노드가 선택돼 있으면 레이아웃 패널이 서브트리 모드라 Kanban(맵 전용) 클릭이 무시된다 — Esc 로 선택 해제 후 전환 · Ctrl+C/V 는 Playwright 실키(clipboard 권한) | 10-canvas.md·nodeClipboard.ts |
| e2e123 | 실사용 9건 — 로그인 문구·문서함 머리글/검색·상태바·템플릿 이름·시간배치(중앙노드) (2026-08-07) | 구성: PG(TCP)+API :3000, vite :5198(로그인 게이트)/:5199. ①로그인 화면에서 "계정별로 분리" 안내가 사라졌다(당연한 말은 안 쓴다) ④좌하단 상태바에 **가짜 노드수·depth·좌표가 없다** — 예전 값은 하드코딩이라 화면이 바뀌어도 그대로였다("정보가 반영되지 않음" 보고의 진짜 원인) ⑤"Supabase 동기화됨"도 없다(저장 상태는 상단 배지가 사실대로 말한다) ⑥대신 **이 맵의 무게**(문서 크기·첨부 수·첨부 용량) ⑥b**편집하면 문서 크기가 따라 움직인다**(가짜 값이 아님을 실증 — 4000자 붙이면 3.0KB→6.9KB) ⑦새 맵 템플릿 카드에 'AI로 초안 만들기'가 없다(AI 진입점은 AI 탭 한 곳) ⑧템플릿 이름 = **방사형 양쪽 / 시간배치 (타임라인) / 계층형 오른쪽** ⑧b시간배치 템플릿은 **레이아웃도 `timeline`** ⑨`timeline-center` = 주제가 루트 **좌·우로 갈리고** 시간축이 관통한다(실좌표) ②머리글 = `폴더/파일명` + **같은 줄 오른쪽**에 맵/폴더 수량 ②b숫자 합계 4종은 **열 이름 위** ②c제목 열은 1줄(nowrap) ③검색창 = 이름 포함만 남는다 ③b합계·수량도 검색 결과 기준으로 다시 센다. 함정: 템플릿 카드에 가려면 **왼쪽 레일 `새 맵` 탭 → `새 맵 만들기` → `현재 맵 닫고 계속`** 3단계를 실제로 밟아야 한다(한 번에 뜨지 않는다) · 템플릿 버튼에는 testid 가 없어 `[data-testid="tpl-choose"] button b` 로 읽는다 · **뒷정리 필수** — 이 테스트가 만든 맵을 남기면 e2e96 의 노드수 정렬 데이터셋이 흔들린다 | 08-layout.md §22.1·08-내보내기-불러오기.md |
| e2e221 | **링크 카드·검색이 읽는 `<head>` — 크롤러가 받는 원본 HTML** (2026-09-06, [27-publish-share.md](../04-extensions/publish/27-publish-share.md) §5.6) | 구성이 특별하다 — **진짜 nginx**(:8082) 가 빌드된 `dist` 를 내보내면서 SSI 로 API(:3010) 의 `og.html` 을 끼워 넣는다. 배포와 **같은 길**이라야 "크롤러가 무엇을 받나" 를 잴 수 있다(vite dev 에는 이 길이 없다). `apps/frontend/nginx.conf` 를 그대로 쓰고 `${API_ORIGIN}` 만 치환한다. **23 + 4항목**. **A. 원본 HTML 10항목** ②★**제목이 맵 이름이다** — 고치기 전에는 어느 맵이든 `EasyMindMap · Editor` 하나였다(실측: `curl https://pro-dev.mindmap.ai.kr/`) ③소개가 중심 주제와 첫 가지들을 말한다 ④⑤⑥⑦og:title·og:description·og:url·canonical·og:type·og:site_name ⑧★**noindex** — 링크 카드는 robots 와 무관하게 뜨고, 검색 노출만 막는다(저자가 진열대를 고를 칸이 아직 없다) ⑨★**맵 속내용은 카드에 안 실린다**(가지 이름까지만 — 손자 노드에 심어 둔 대외비 문구가 HTML 에 없다) ⑩미리보기가 없으면 `summary`. **B. 그림 카드 4항목** ⑪`summary_large_image` ⑫og:image 가 비인증 실루엣 주소 ⑬그 주소가 실제로 200 ⑭1200×630 을 알려 준다. **C. 새면 안 되는 것 6항목** ⑮★★**보관(비공개)이면 아무것도 내지 않는다**(이름도 소개도) ⑯오류 글자가 박히지 않는다 ⑰API 도 직접 물으면 404 ⑱없는 링크·⑲모양 아닌 슬러그도 조용히 지나간다 ⑳★**편집기(`/`)는 손대지 않는다**(SSI 를 그 경로에서만 켠다). **D. 사람 화면 3항목** ㉑공개 화면이 그대로 뜬다 ㉒브라우저 탭 제목이 맵 이름(제목 요소가 둘일 때 **처음 것**을 쓴다는 것을 크로미움으로 확인) ㉓콘솔 오류 0. **짝 스크립트 4항목(API 를 내리고)** ★★**502 페이지가 머리말에 박히지 않는다**. **실측으로 잡은 것** — `ssi_silent_errors` 는 nginx **자기** 오류 문구만 지운다. API 가 죽자 nginx 는 **자기 502 페이지(완전한 HTML 문서)** 를 조각으로 삼아 `<head>` 안에 통째로 넣었고, 카드 제목이 `502 Bad Gateway` 가 됐다 → `proxy_intercept_errors on` + `error_page … = @og_none`(204) 으로 막았다. **되돌려 깨뜨리기** — `index.html` 의 SSI 한 줄을 빼면 **10항목 FAIL**, 되살리면 23/23. 함정 3가지 — ⑴**nginx 설정에서 정규식의 `{6,20}` 은 따옴표로 감싸야 한다** — 중괄호를 블록 시작으로 읽어 "rewrite is not terminated by ;" 로 죽는다 ⑵**SSI 안의 `$uri` 는 서브요청 기준**이라 `/frag/index.html` 이 된다 — 원래 주소는 `$request_uri` 다 ⑶**주석에 태그 모양(꺾쇠)을 쓰면 안 된다** — 주석 안의 `<title>` 글자까지 세어 제목이 4개로 보였다. 크롤러가 주석을 못 걷어내면 그 글자를 집을 수 있다 | 27-publish-share.md §5.6 · api-spec §8 · og-tags.ts · nginx.conf |
| e2e225 | **`.mcp.json` 에 설명을 적는다 — 토큰이 없을 때 무엇이 벌어지는지** (2026-09-07 사용자 요청, e2e223 의 짝) | 구성: 진짜 `claude` CLI 2.1.263 + 빌드본 API(`AUTH_MODE=supabase`, :3401) + PG16. **7항목**. **무엇이 문제였나** — 파일에는 `Bearer ${EMM_MCP_TOKEN}` 한 줄뿐이라, 그 변수가 없는 환경에서 붙였다가 401 을 만난 사람은 **파일만 봐서는 원인을 알 수 없다**(서버 문장은 e2e223 이 고쳤지만, 그건 서버에 닿은 뒤의 이야기다). JSON 은 주석을 못 쓰므로 **`"//"` 키에 배열로** 적었다 — 무슨 일이 생기는지 · `claude mcp list` 가 뭐라고 말해 주는지 · 고치는 세 단계. **재는 것은 '설명을 넣어도 아무것도 안 망가지나' 다** ①JSON 유효 ②`claude mcp get` 의 파싱 결과가 주석 전후로 **똑같다**(URL·헤더 그대로) ③주석을 넣어도 새 경고가 없다 ④★토큰 없으면 CLI 가 `Missing environment variables: EMM_MCP_TOKEN` 경고 ⑤★토큰을 주면 그 경고가 **사라진다**(자리표시가 실제로 펼쳐졌다) ⑥★★**주석 단 파일로 진짜 연결이 된다** — 비대화형 `claude -p --allowedTools mcp__easymindmap__list_maps` 가 `is_error:false`·3턴으로 맵 개수를 답했다 ⑦최종본으로 ⑥을 한 번 더. **검증용 PAT 은 로컬 DB 에 직접 심었다**(sha256 해시만 저장하는 구조라 원문을 만들어 넣을 수 있다) — 끝나고 폐기했다. 함정 2가지 — ⑴**JSON 에는 주석이 없다.** `//` 줄을 쓰면 파일이 깨진다 — 키 이름을 `"//"` 로 두고 값에 적는다 ⑵**설명이 늘면 파싱이 달라질 수 있다**는 것을 눈으로 믿지 않는다. `claude mcp get` 으로 **주석 전후 파싱 결과를 대조**하고, 실제 도구 호출까지 한 번 태워 본다 | mcp-connector.md §9.2 · 12-AI-커넥터-MCP.md · e2e223 · e2e217 |
| e2e227 | **MCP 토큰 화면 — 폐기된 토큰 [삭제] + 안내문 현행화** (2026-09-07 사용자 요청, [mcp-connector](../04-extensions/ai/mcp-connector.md) §9.2 · user-guide 12) | 구성: **API 11**(로컬 PG16 + API `AUTH_MODE=supabase` + 진짜 JWT — 주인 A · 남 D) + **화면 5**(인증 켜진 vite + 가짜 세션 + 진짜 Chromium). **API** ①발급 201 ②★ 살아 있는 토큰의 기록 삭제 → **409 "먼저 폐기한 뒤 지워 주세요"** ③그 토큰으로 MCP 본선은 여전히 산다 ④폐기 → revokedAt(행은 남는다) ⑤목록에 폐기됨으로 ⑥남(D)이 지우면 404 ⑦★ 폐기된 토큰의 기록 삭제 → **204** ⑧★ 목록·DB 행 사라짐 ⑨다시 지우면 404 ⑩지운 토큰 원문으로 본선 → 401 ⑪없는 id 404. **화면** ①발급 → 행에 [폐기]만 있고 [삭제]는 없다 ②★ 폐기하면 그 행에 **[삭제]** 가 생기고 [폐기]는 사라진다 ③[삭제] → 그 자리 [정말 삭제] ④★ 행이 목록에서 사라진다("아직 발급한 토큰이 없습니다") ⑤안내문이 "새 맵 만들기 하나" 가 아니라 **읽기(목록·내용·열어 둔 맵) · 새 맵 · 가지 덧붙이기**, 지우기·이름 바꾸기·계정은 안 된다, 폐기 기록은 [삭제]로 — 실제 도구 다섯(`list_maps`·`get_map`·`get_open_map`·`create_map`·`append_to_map`)에 맞췄다 | api-spec 40e · mcp-connector §9.2 · user-guide 12 |
| e2e228 | **문서함 행의 [공유]·[퍼블리싱] + 상단 막대 분리(문서함용 / 편집용)** (2026-09-07 사용자 요청 — "소유권을 넘기려고 꼭 맵을 열어야 하나") | 구성: 로컬 PG16 + API(dev) + vite + 진짜 Chromium(1500·1700), **공개판 스텁**(`ProShareDialog` 가 '유료 기능' 을 말한다 — 유료판에서는 같은 자리에 참가자·소유권 넘기기 화면). **화면 14**. ①맵을 열기 전: 툴바에 공유·퍼블리싱 ②★ 문서함이 열리면 상단이 **문서함용 막대**(`docs-toolbar`)로 바뀐다 — 공유·퍼블리싱·저장·맵 닫기·되돌리기·저장 배지 전부 없음 ③문서함용 막대는 로고 · 내 문서 · 다크 토글 · 계정 메뉴만 ④내 맵 행의 관리 칸에 **[공유]**(`browser-map-share`) ⑤아직 대화상자 없음 ⑥★ [공유] → 공유 대화상자가 **문서함 위에**(맵을 열지 않았다) ⑦★ 화면 한가운데 맨 위 요소가 대화상자(z 300 으로 감쌌다) ⑧스텁 문구 ⑨닫으면 **목록을 다시 읽는다**(초대로 유형이 바뀌었거나 제안이 걸렸을 수 있다) ⑩단독맵 행에 **[퍼블리싱]**(`browser-map-publish`) ⑪★ 퍼블리싱 창이 문서함 위에 ⑫닫힘 ⑬★ 협업맵 행: [공유]는 있고 [퍼블리싱]은 **없다**(단독맵만 게시, e2e202) ⑭★ 맵을 열면 편집용 막대로 돌아온다(공유·퍼블리싱·저장·맵 닫기). **분리** — `TopToolbar` 는 편집 전용으로 남기고 `DocsToolbar` 를 새로 만들어 `EditorPage` 가 `browserOpen` 으로 골라 단다. 공통 부품(다크 토글·`UserMenu`·토스트)은 같은 것. 함정 — 테스트에서 대화상자를 닫으려고 **Esc 를 누르면 문서함 자체가 닫힌다**(Esc = 문서함 닫기) → 배경 클릭·[닫기]로 닫아야 한다. 첫 실행에서 "목록을 다시 읽지 않는다"·"[퍼블리싱] 이 없다" 로 보였던 것은 전부 이 때문이었다 | user-guide 01·08 · ui-ux-spec · collaboration/29 §5 · publish/27 §5 |
| e2e230 | **문서함 검색 범위 — 퍼블리싱·공유받은 맵까지** (2026-09-07 사용자 요청, [document-library.md](../04-extensions/document-library.md) §8.6 · api-spec `GET /maps/shared?q=`) | 구성: 로컬 PG16 + API(dev, `x-user-id`) + vite + 진짜 Chromium. **서버 15 + 화면 15**. **서버** ①퍼블리싱 등록(비공개) ②저장 트리거가 6맵의 `search_text` 를 만든다 ③★`GET /maps/shared?q=` 가 **맵 안의 글**(노드·노트)로 맞은 공유 맵을 준다 — 제목에는 없는 말 ④제목으로 맞은 공유 맵도 ⑤★공유받지 않은 주인의 다른 맵은 없다 ⑥★남의 맵은 내용이 같아도 없다 ⑦내 맵은 공유 목록에 안 섞인다 ⑧★`matchCount` 내용 2건(노드+노트) · 제목만 맞으면 0 ⑨`shared:true`·`role`·`ownerEmail` 그대로 ⑩노트 안의 글로도 ⑪안 맞으면 빈 목록 200 ⑫★`_` 는 글자 그대로(와일드카드 아님) ⑬q 없으면 전부 · `matchCount` 없음 ⑭★`GET /maps?q=` 에 퍼블리싱 맵이 `publishId` 와 함께 — **퍼블리싱은 원래부터 검색 범위**였다(화면이 자리만 나눈다) ⑮내 목록에 공유·남의 맵 없음. **화면** ①검색 전 트리 1·퍼블리싱 1·공유 2 ②★공유받은 맵이 맵 안의 글로 검색된다 ③★공유 행에도 `맵(2건)` 배지 ④제목으로 맞은 공유 맵(배지 없음) ⑤★퍼블리싱 맵이 제 자리에 ⑥트리도 그대로 ⑦★서버에 `GET /maps/shared?q=` 를 물었다 ⑧머리글 건수 ⑨★노트 안의 글 → 공유 맵 하나만, 나머지 자리는 빈다 ⑩배지 `맵(1건)` ⑪아무 데도 없으면 "이름에도 맵 내용에도 없습니다" ⑫검색어를 지우면 전부 복귀 ⑬★공유 검색 500 → 공유 맵은 받아 둔 목록에서 **이름**으로 물러서고 내 검색은 산다 ⑭그때 "내용 검색 실패" 배너는 없다(내 검색이 살아 있다) ⑮콘솔 오류 0. **되돌려 깨뜨리기** — 서버 `listShared` 를 옛것(이름만)으로 되돌리면 서버 ③⑧⑨⑩ **4항목 FAIL**(11/15), 되살리면 15/15. 함정 — 루트 노드가 제목을 그대로 담으므로 "제목만 맞는" 맵을 만들려면 **루트 글을 제목과 다르게** 넣어야 `matchCount` 0 이 나온다(처음엔 1 이 나와 헷갈렸다) | document-library.md §8.6 · api-spec · e2e132 |
| e2e229 | **새 맵은 문서함에서 — 도구줄 [＋ 새 맵 ▾] · 문서함에서 왼쪽 레일 숨김 · 편집 레일에서 '새 맵' 제거** (2026-09-07 사용자 결정, user-guide 02 · ui-ux-spec) | 구성: 로컬 PG16 + API(dev) + vite + 진짜 Chromium(1600). **화면 11 + Guest 1**. ①★ 편집 화면 레일에 [새 맵] 없음 · 검색·템플릿·히스토리·맵 설정은 있음 ②★ 문서함이 열리면 왼쪽 레일이 통째로 사라진다(펼치기/접기 버튼도) ③문서함 도구줄에 [＋ 새 맵 ▾](`browser-new-map`, 새 폴더 옆) ④팝오버(`browser-new-map-menu`)에 새 맵 만들기 · Local 파일 불러오기, **서버 맵 불러오기는 없다**(이미 문서함) ⑤Esc 는 팝오버만 닫는다(문서함은 그대로) ⑥★ 열린 맵이 있으면 팝오버 안에서 "현재 맵을 닫고 진행할까요?" — 레일 패널과 같은 확인(`NewMapPanel` 재사용) ⑦템플릿 선택 단계도 팝오버 안 ⑧★ 기본 골격 → 팝오버·문서함이 닫히고 편집 화면(레일·편집 툴바 복귀) ⑨제목 '새 맵' ⑩★ 닫을 맵이 없으면 묻지 않고 바로 템플릿 단계 ⑪취소하면 메뉴로 돌아온다. **Guest**(인증 켜진 vite + `guest:true` 세션): 문서함이 없으니 레일에 [새 맵]이 남는다 — 그 화면(GuestBrowserNotice)에는 닫는 문이 없어 레일도 숨기지 않는다. 함정 — 문서함의 Esc 처리기가 `newMapAt` 을 의존성에 안 넣어 **옛 클로저**로 문서함을 닫아 버렸다(⑤ FAIL) → 의존성에 넣었다. 취소 뒤 "새 맵 만들기를 취소했습니다" 안내가 같은 문구를 한 번 더 만들어 정확히 1개를 세면 틀린다 | user-guide 01·02·08 · ui-ux-spec · e2e228 |
| e2e219 | **못 연 맵 id 는 주소에서 지운다 — 새로고침할 때마다 같은 오류가 뜨던 것** (2026-09-06 사용자 보고) | 구성: 진짜 Chromium + vite dev + 진짜 API·PG. **15항목**. **증상** — `?map=<id>` 로 연 탭에서 그 맵을 지우면, 새로고침할 때마다 "이 맵을 열 수 없습니다 — 맵을 찾을 수 없거나 권한이 없습니다. 목록에서 다시 선택해 주세요" 가 떴다. **탭을 닫기 전에는 벗어날 길이 없었다** — 죽은 id 가 주소에 그대로 남아 부팅 때마다 같은 요청을 했기 때문이다. **A. 서버가 아는 만큼만 말한다 6항목** ①지운 맵 조회 404 그대로 ②★이유가 "이미 삭제한 맵입니다" ③★★**되살릴 수 있다고 거짓말하지 않는다** — soft-delete 지만 **휴지통 화면도 복원 API 도 없다**(실측). 있지도 않은 곳을 가리키면 사용자가 그것을 찾느라 한 번 더 헤맨다 ④★남의 맵은 그대로 뭉뚱그린다 ⑤★**남이 물으면 지운 맵도 뭉뚱그린다**(주인에게만 말한다 — 존재 여부가 새면 안 된다) ⑥없는 id 도 같은 문장. **B. 화면 9항목** ⑦안내가 뜬다 ⑧서버의 이유를 그대로 전한다 ⑨★"목록에서 다시 선택" 을 **붙이지 않는다**(목록에 없는 맵에 그 말은 틀린 안내다 — 서버가 이유를 말했으면 그 말로 끝낸다) ⑩★★**주소에서 `?map=` 이 사라졌다** ⑪문서함이 열린다(갈 곳을 준다) ⑫★★**새로고침하면 더 이상 뜨지 않는다**(이 보고의 증상) ⑬★**잘 열리는 맵의 `?map=` 은 그대로 둔다** ⑭새로고침해도 그 맵이 열려 있다 ⑮콘솔 오류 0. **원인** — 화면 잘못이 아니라 **주소가 낡은 것**이었다. `initialMapId` 는 모듈 로드 때 1회 확정되므로 `forgetUrlMapId()` 가 지금 화면을 바꾸지는 않는다(안내는 그대로 보여야 한다) — **다음 새로고침부터** 깨끗해진다. 함정 2가지 — ⑴**"휴지통에서 되살리세요" 라고 쓸 뻔했다.** `deleted_at` 이 있으니 휴지통이 있으려니 했는데 찾아보니 화면도 API 도 없었다 — **코드에 있는 것만 안내한다** ⑵**주인에게만 말한다.** 지운 맵의 사실을 아무에게나 말하면 남의 맵 id 가 존재하는지 알려 주는 셈이라, `owner_id = 나` 일 때만 문장을 바꾼다 | api-spec.md 6·7 · EditorPage · mapSession.ts |
| e2e214 | **문서함의 퍼블리싱 자리 — 등록은 비공개로, 취소는 비공개를 거쳐서** (2026-09-05 사용자 결정, [27-publish-share.md](../04-extensions/publish/27-publish-share.md) §5.5·§6.5·§6.6) | 구성: 진짜 Chromium + vite dev + 진짜 API·PG. 새 스크립트 **13항목** + 기존 14벌 재검 — **총 247항목 PASS · 0 FAIL**. **새 스크립트** ①폴더 하나에 맵 둘 ②하나를 비공개로 등록 ③목록이 `publishId`+`publishVisibility` 를 함께 준다 ④★**서버는 맵을 옮기지 않았다** — `folderId` 그대로(자리만 화면이 나눈다) ⑤★문서함에 [퍼블리싱] 자리가 생겼다 ⑥★전부 비공개면 그렇게 말한다 ⑦두 맵 모두 화면에 있다 ⑧★등록한 맵이 **폴더 밖(아래)** 에 있다 ⑧b★★**한 번만 나온다**(폴더에서 빠졌다) ⑨★공개가 생기면 **몇 개가 열려 있는지** 말한다 ⑩★취소하면 자리가 사라진다 ⑪★★**맵은 원래 폴더에 그대로**(옮긴 적이 없으니 되돌릴 것도 없다) ⑫콘솔 오류 0. **왜 진짜 폴더로 만들지 않았나** — 사용자는 "'퍼블리싱' 폴더를 만들어 자동으로 옮기자" 고 했고, 보이는 것은 그대로 만들되 **데이터는 옮기지 않았다**. 진짜 폴더면 ⑴사용자가 이미 같은 이름 폴더를 가질 수 있고 **폴더 안 제목 중복 검사**에 걸려 퍼블리싱이 409 로 실패할 수 있다 ⑵사용자가 끌어내거나 끌어넣으면 **폴더가 거짓말한다** ⑶취소 때 돌아갈 자리를 기억할 칸(`prev_folder_id`)이 필요하고 어긋나면 맵이 엉뚱한 데로 간다. 판정을 `publishId != null` 하나로 두면 **어긋날 수가 없고**, 취소하면 원래 폴더에 그대로 다시 나타난다(⑪). **함께 바뀐 규칙 둘** — ⓐ**등록은 비공개로 시작**한다(화면이 명시적으로 보낸다. API 기본값은 하위호환으로 `public` 유지 — 칸 없는 서버에서 등록이 막히지 않게) ⓑ**공개 중에는 취소 못 한다**(409). 취소는 주소를 영구히 죽이는 일이라 **한 단계를 먼저 지나게** 한다 — 비공개로 바꾸는 순간 이미 남에게는 닫히므로 급한 일은 그 한 걸음으로 해결된다. 화면도 **누르기 전에** 버튼을 잠근다(e2e206 ㉜㉝㉞). **되돌려 깨뜨리기 2** — ⑴서버의 취소 잠금을 빼면 e2e-publish ⑫b FAIL(공개 중인데 204) ⑵폴더에서 빼는 한 줄을 빼면 ⑧b FAIL(**같은 맵이 폴더와 퍼블리싱 자리에 두 번** 그려진다). **고친 것 하나** — 대화상자 미리보기가 **보관 중에 깨졌다**(실측). 비인증 주소는 무료공개일 때만 열리는데 `<img src>` 가 그 주소를 쓰고 있었다. **주인 경로**(`GET /maps/{id}/publish/preview`, 인증·상태 무관)를 만들고 화면은 **blob 으로 받아** 그린다(`<img>` 는 인증 헤더를 못 붙인다). **재검 14벌**: publish 31 · anon 10 · nodelta 8 · novis 12 · ui-nodelta 6 · ui 13 · browser-published 12 · public-page 19 · preview-api 16 · preview-ui 11 · silhouette 10 · collab-no-publish 16 · editlock 14 · visibility 35. 함정 3가지 — ⑴**규칙을 바꾸면 옛 스크립트가 조용히 뜻을 잃는다** — `DELETE` 하던 자리 8곳이 409 가 됐다. 고칠 때 "409 를 피해 가게" 만 하면 새 규칙을 아무도 안 재게 되므로, **e2e-publish 에 ⑫b(공개 중 취소 409)를 새로 넣었다** ⑵**`includes` 로 제목을 찾으면 안 된다** — "비공개맵 X" 안에 "공개맵 X" 가 들어 있어, 행 순서가 바뀐 순간 엉뚱한 행을 집었다(`startsWith` 로 고쳤다) ⑶**시험 DB 에 남은 등록이 머리글 숫자를 흐린다** — 퍼블리싱 자리는 **전부**를 세므로, 이번 맵만 보려면 앞선 등록을 먼저 닫아야 한다 | 27-publish-share.md §5.5·§6.5·§6.6 · api-spec §8 · e2e206 |
| e2e206 | **퍼블리싱 문서함 — 등록과 노출을 나눈다 (비공개·무료공개·유료공개)** (2026-09-05 사용자 결정, [27-publish-share.md](../04-extensions/publish/27-publish-share.md) §6.4 · [27a](../04-extensions/publish/27a-paid-publish.md) §0.2) | 구성: 진짜 Chromium + vite dev + 진짜 API·PG **3벌**(:3010 정상 · :3012 **표 없음** → 같은 포트를 **칸만 없는 서버**로 바꿔 한 번 더). 새 스크립트 **32 + 12항목** + 기존 12벌 재검 — **총 207항목 PASS · 0 FAIL**. **A. 상태 셋 (32항목)** ①비공개(보관)로 등록된다 ②서버가 `canSetVisibility:true` 로 알려 준다 ③★보관 중인 주소는 남에게 **404**(없는 링크와 같은 문장) ④★★**보관 중에는 고칠 수 있다 200** ⑤★공개로 바꿔도 **주소가 그대로다** ⑥그 주소가 열린다 ⑦★공개 중에는 저장이 403 ⑧안내가 "비공개(보관)로 바꿔" 를 가리킨다 ⑨⑩⑪되돌려도 같은 주소·다시 404·다시 편집 가능 ⑫★★**한 바퀴 돌아도 주소는 처음 그것이다**(홈페이지 링크가 안 죽는다) ⑬⑭공개 중에는 사진·미리보기가 열린다 ⑮⑯★보관으로 돌리면 **사진도 미리보기도 함께** 닫힌다(한쪽만 닫으면 주소를 아는 사람이 사진으로 내용을 짐작한다) ⑰★유료공개는 **400 + 준비 중이라고 말한다** ⑱거절해도 상태는 안 바뀐다 ⑲모르는 값 400 ⑳㉑㉒등록 취소 204 → 다시 등록하면 **새 주소** · 옛 주소는 그대로 죽어 있다 ㉓★**보관 중이어도 협업맵 전환은 403**(상품은 저자 한 사람의 것) ㉔취소하면 전환된다 ㉕~㉜**화면**: [비공개(보관)로 등록만 하기] 가 있다 · 보관 등록해도 주소가 나온다 · ★보관이라 **읽기 전용이 아니다** · 지금 상태가 눌려 있다(`aria-pressed`) · ★공개로 바꾸면 **그 순간** 읽기 전용 배지 · ★주소는 화면에서도 그대로 · ★비공개로 되돌리면 자물쇠가 풀린다 · 콘솔 오류 0. **B. 칸만 없는 서버 (12항목)** — 2026-09-04 델타는 적용, 2026-09-05 델타는 아직인 상태를 **실제로 만들어** 본다. ①health `missingColumns` 에 `published_maps.visibility` ②맵 저장 정상 ③★상태 조회 200·`available:true` ④★`canSetVisibility:false` 로 **미리** 말한다 ⑤★퍼블리싱은 그대로 된다 ⑥상태는 무료공개로 본다(지금까지의 동작) ⑦주소가 열린다 ⑧★칸이 없어도 **편집 금지 규칙은 산다**(403) ⑨★비공개 전환은 **503 + 이유**(500 이 아니다) ⑩어느 칸인지 말한다 ⑪비공개로 **등록**하려 해도 같은 503(**조용히 공개로 넘어가지 않는다**) ⑫등록 취소는 된다. **왜 규칙을 바꿨나** — 하루 전 e2e205 는 "중단하면 주소가 영구히 죽는다" 를 못 박았고, 근거는 **"중단이 '잠시 고치려고' 인지 '이제 그만' 인지 시스템은 알 수 없다"** 였다. 상태를 셋으로 나눈 지금은 **사용자가 직접 말해 준다**(잠시 = 비공개, 그만 = 등록 취소) — 알 수 없던 것이 알 수 있게 됐으므로 규칙을 바꿨다. 얻은 것: 홈페이지에 걸어 둔 링크가 **오탈자 하나 고치는 동안 죽지 않는다**. **되돌려 깨뜨리기** — 편집 금지 기준을 옛것(`isRegistered` = 등록 여부)으로 되돌리면 **④⑪ 두 항목 FAIL**(보관 중에도 못 고친다), 되살리면 32/32. **재검 12벌**: publish 30 · anon 10 · nodelta 8 · ui-nodelta 6 · ui 13 · browser-published 12 · public-page 19 · preview-api 16 · preview-ui 10 · silhouette 10 · collab-no-publish 16 · editlock 13. 함정 3가지 — ⑴**없는 칸을 `SELECT` 하면 503 이다** — 칸 유무에 따라 **질의문 자체를 바꿔야** 한다(`columnReady`, `table-ready.ts` 에 나란히 뒀다). 오류를 잡아 판단하면 표 없음·칸 없음·함수 없음이 모두 같은 503 이라 구분이 안 된다 ⑵**칸을 추가·삭제한 뒤에는 API 재기동**이 필요하다 — `columnReady` 도 "있다"를 영구히 기억한다 ⑶**화면의 자물쇠와 서버의 판정 기준이 같아야 한다** — 서버는 `visibility='public'` 으로 막는데 화면이 등록 여부로 잠그면, 보관 중인데 고칠 수 없어 보이거나 그 반대가 된다 | 27-publish-share.md §6.2·§6.3·§6.4 · 27a §0 · api-spec §8 · e2e205 · db-schema.md |
| e2e205 | **퍼블리싱한 맵은 완성본이다 — 편집 금지 · 중단하면 주소는 영구히 죽는다 · 용어를 퍼블리싱으로** (2026-09-05 사용자 결정, [27-publish-share.md](../04-extensions/publish/27-publish-share.md) §6.0~§6.4) | 구성: 진짜 Chromium + vite dev + 진짜 API·PG. 새 스크립트 **13항목** + 기존 11벌 재검(**총 163항목 PASS·0 FAIL**). **새 스크립트** ②퍼블리싱 전에는 읽기 전용이 아니다 ③링크가 나온다 ④★**퍼블리싱한 순간 이 탭도 읽기 전용**(배지 문구 '🔒 읽기 전용 — 퍼블리싱 중인 맵입니다') ⑤★★**읽기 전용이 되어도 `[퍼블리싱]` 버튼은 살아 있다** ⑥★서버가 저장을 막는다 **403** ⑦안내가 '먼저 퍼블리싱을 중단' 을 가리킨다 ⑧중단하면 읽기 전용이 풀린다 ⑧b콘솔 오류 0 ⑧c/⑨퍼블리싱 중 저장 403 → 중단 뒤 저장 200 ⑩★**다시 퍼블리싱하면 새 주소** ⑪옛 주소는 죽어 있다 404. **⑤가 이 회귀를 못 박는다** — 퍼블리싱하면 `cloudMapId` 가 비워지는데, 툴바가 그 값만 보고 버튼을 잠그면 **켤 수는 있고 끌 수는 없는 스위치**가 된다(중단할 문이 사라진다). 실제로 그렇게 만들었다가 e2e-publish-ui/preview-ui 가 'publish-url 이 안 뜬다'로 먼저 잡았다 — 대화상자가 퍼블리싱 직후 **통째로 언마운트**되고 있었다. `TopToolbar.publishMapId = cloudMapId ?? (내 맵인 readOnlyInfo.mapId)` 로 고쳤다. **왜 이 규칙인가** — 퍼블리싱은 '보여 주기' 가 아니라 **내 홈페이지에 완성된 콘텐츠를 올리는 일**이다(사용자). 거기서 셋이 따라 나온다: 완성본이니 못 고친다(§6.2) · 퍼블리싱맵 ↔ 협업맵 상호 배제(§6.3, e2e202) · **중단하면 주소는 영구히 죽는다**(§6.4). 마지막 것은 같은 주소로 되살리는 안을 만들었다가 사용자가 되돌린 것이다 — **중단이 '잠시 고치려고' 인지 '이제 그만' 인지 시스템은 알 수 없다.** **용어** — 화면·서버 문장·문서에서 행위·상태를 전부 **퍼블리싱**으로 바꿨다(공개 → 퍼블리싱). 결과물의 성질을 가리키는 '공개 URL·공개 뷰' 는 그대로 뒀다. **재검 11벌**: publish 30 · anon 10 · nodelta 8 · ui-nodelta 6 · ui 13 · browser-published 12 · public-page 19 · preview-api 16 · preview-ui 10 · silhouette 10 · collab-no-publish 16. 함정 3가지 — ⑴**e2e 가 편집 잠금을 쥔 채로 '중단 뒤 저장'을 재면 409 가 나온다**(TTL 60초) — 탭을 닫아도 안 풀린다. 재는 것을 하나로 두려고 **다른 맵**으로 그 항목을 옮겼다 ⑵**표 없는 서버(:3012) 시험은 표를 DROP 한 뒤 API 를 반드시 재기동해야 한다** — `table-ready` 캐시가 '있다'를 들고 있어 503 이 나온다(404 가 아니라) ⑶`published_maps` 가 시험용 `emm_nopub` DB 에 어느새 생겨 있었다 — '없는 서버' 시험은 **매번 실제로 없는지 확인**하고 시작한다 | 27-publish-share.md §6 · 27a §0·§4.3 · api-spec §8 · e2e202 · e2e199 |
| e2e201 | **표 존재 판정을 한 자리로 — "없다"를 얼마나 기억할지 부르는 쪽이 정한다** (2026-09-05, e2e196 후속) | 구성: 단위(가짜 DB, 시간을 인자로 흘린다) **17항목** + 물러남 테스트 **17항목**(진짜 PostgreSQL 16 + 빌드본 API) + 진짜 DB 수동 확인. **단위**(`npm run test:table-ready`) ①없으면 false, 30초·59.999초까지 다시 묻지 않고 ②1분이 지나면 다시 묻는다 ③★ `ALWAYS_RECHECK` 면 네 번 부르면 네 번 묻는다 ④★★ **도는 중에 델타를 적용하면 바로 다음 호출에서 true** — 재기동도, 1분 대기도 없다 ⑤같은 상황을 기본값으로 하면 **1분 안에는 여전히 false**(두 정책이 정말 다른지) ⑥있는 표는 하루가 지나도, `ALWAYS_RECHECK` 를 줘도 다시 묻지 않는다 ⑦표마다 따로 기억하고 `resetTableReadyCache('a')` 가 a 만 지운다. **물러남**(`test:schema-degrade`) — 치우는 표에 `login_events`·`deleted_accounts` 를 더해 ⑧로그인 기록이 500 이 아니라 200 + `available:false` ⑨탈퇴 확인 화면도 200 ⑩맵·폴더는 그대로 200. **진짜 DB 수동 확인** — ⑪공유받은 맵이 `/maps/shared` 에 뜨고 그 맵이 열린다(`map_members` 판정을 `maps.service` 자체 질의에서 `map-access` 와 **같은 한 곳**으로 옮긴 자리) ⑫회원탈퇴가 묘비를 세우고 `auth.users` 에서 지운다, "묘비를 남기지 못했다" 경고 0(`deleted_accounts` 전용 캐시를 걷어낸 자리). **왜 만들었나** — 같은 질문("이 표 있나?")을 하는 방식이 저장소에 **다섯 가지**였다: `table-ready`·`deleted-accounts` 전용 캐시·`login-events` 무캐시·`maps.service` 인라인 질의·`admin-settings` 인라인 질의. 방식이 여럿이면 새 기능이 여섯 번째를 만들고, 실제로 그렇게 만든 것이 **죽은 코드**였다(e2e196). 전부 `common/table-ready.ts` 로 모으되, **캐시 정책만은 부르는 쪽이 고르게** 했다 — 그래야 합치면서 동작이 바뀌지 않는다. **되돌려 깨지는 것까지 확인** — `missTtlMs` 를 무시하도록 되돌리니 **③④ 두 항목 FAIL**, 되살리니 17/17. **회귀**: 스모크 40/40 · MCP 41 · 키 암호화 9/9 · vault 전부 통과. 함정 — **"합치면 같아진다"가 아니다.** `login_events` 는 일부러 캐시하지 않았고(관리자가 델타를 넣고 곧바로 확인하는 화면), 기본값으로 합쳤다면 "적용했는데 1분간 그대로"가 됐을 것이다. 합치기 전에 **왜 다른지**를 먼저 읽어야 한다 | table-ready.ts · e2e196 · database.service.ts `translate` |
| e2e200 | **소유권 이전 P0 — 탈퇴가 내 첨부 파일만 지운다 + 자리 셋(받은함·[공유 설정]·[나가기])** (2026-09-05, [collaboration/29](../04-extensions/collaboration/29-invite-and-ownership-transfer.md) §3.4 B·§8.3) | 구성: 로컬 PG16 + API(dev) + **vite(인증 켜짐 + 가짜 세션)** + 진짜 Chromium(뷰포트 1700 — 1280 에서는 아바타가 툴바 밖이라 클릭이 안 된다) · 유료 UI 를 `packages/pro-ui` 에 놓고 코어를 한 번 더 빌드. **API 8 + 화면 10 항목 + 깨뜨리기 1**. **API** ①`u/X/` 아래 파일 2개(a1: X 소유, a2: 소유권 이전을 흉내내 Y 소유로 바꿈) + `tmp/X` 조각 ②미리보기가 X 의 첨부를 1개로 센다(자기 행만) ③X 탈퇴 200 ④★ a1 은 지워졌다 ⑤★ **a2 는 남았다** — 키가 `u/X/` 아래여도 행이 Y 것이면 건드리지 않는다 ⑥a2 행도 남았다 ⑦`tmp/X` 는 접두사째 지워졌다 ⑧Y 가 a2 를 내려받는다(200). **깨뜨리기** — 빌드된 JS 에 옛 `deletePrefix('u/X')` 를 되살리면 ⑤ FAIL(파일 사라짐)·⑧ 503. **화면(공개판 스텁)** ①탈퇴 대화상자에 차단 목록이 뜬다 ②협업맵 제목 + 참여자 1명 ③확인 문구를 쳐도 탈퇴 버튼이 잠겨 있다 ④버튼 문구가 이유를 말한다('협업맵을 먼저 정리해 주세요') ⑤[공유 설정] → 공유 대화상자(스텁) ⑥★ 겹치는 자리에서 맨 위 요소가 공유 대화상자다(탈퇴 대화상자 z 245 위에 z 300 으로 감쌌다) ⑦스텁이 서버 문장 그대로 '유료 기능입니다…'를 말한다 ⑧닫으면 탈퇴 대화상자로 돌아온다 ⑨문서함이 열린다(받은함 자리가 비어 있어도 오류 없음) ⑩받은함 요소 없음. **합체 빌드**: 유료 `ui/index.tsx` 가 `ProInbox`·`ProSharedMapActions` 를 내보내야 코어 빌드가 산다 — 유료 쪽 PR 로 빈 자리를 먼저 냈다(pro #64). 함정 3가지 — ⑴탈퇴 항목은 `authEnabled && session` 일 때만 메뉴에 있다 — dev(인증 꺼짐) vite 로는 시험이 안 되고 `VITE_SUPABASE_URL` + `emm.auth` 가짜 세션이 필요하다 ⑵같은 포트의 옛 vite 가 죽지 않고 남아 `--strictPort` 새 인스턴스가 조용히 실패한다 — 정지 스크립트는 `^node .*vite` 로 앵커해 **자기 셸을 죽이지 않게** 한다(pkill -f 로 두 번 셸이 죽었다) ⑶API 에 `CORS_ORIGIN` 이 없으면 미리보기 요청이 preflight 에서 막힌다 | collaboration/29 §3.4·§8.3 · api-spec 19f · open-core-boundary §5.3 |
| e2e203 | **dev shim 에 GoTrue 감사 로그 — 로그인 기록 화면을 로컬에서 시험할 수 있게** (2026-09-05, e2e201 이 남긴 한계 해소) | 구성: 진짜 PostgreSQL 16 + 빌드본 API + 진짜 Chromium. `GOTRUE_DATABASE_URL` 을 **앱 DB 그대로** 가리킨다(로컬엔 GoTrue 가 없다). 물러남 테스트 **21항목**(+4) + 화면 확인. ①shim 이 `auth.audit_log_entries` 를 만든다(GoTrue 마이그레이션 모양: instance_id·id·payload json·created_at·ip_address varchar(64) NOT NULL DEFAULT '') ②시드 5줄이 들어가고 **두 번 돌려도 5줄**(`WHERE NOT EXISTS`) ③shim 도 두 번 실행해 오류 0 ④★ `GET /account/logins` 가 `available:true` + 4건 — 그전에는 로컬에서 **늘 `available:false`** 라 그 아래가 통째로 시험되지 않았다 ⑤`token_refreshed` 는 걸러진다(시드에 일부러 넣었다) ⑥`ipSource:'no-table'` — **"표가 없다"와 "기록이 없다"가 갈린다** ⑦★★ **API 를 그대로 둔 채 `login_events` 델타를 적용하면 곧바로 `no-records` 로 바뀐다** — 재기동도, 1분 대기도 없다 ⑧화면: 아바타 ▸ [🕘 로그인 기록] 에 `최근 30일 2회 · 전체 2회 · 마지막 2026.09.03`, 목록 4건, `token_refreshed` 없음, "볼 수 없다" 안내 **뜨지 않음**, 접속 IP 는 `—` 와 그 이유 안내. **왜 만들었나** — e2e201 에서 **"호출 지점의 정책 선택은 주석으로만 지켜진다"**고 한계를 적었다. `login_events` 에 `ALWAYS_RECHECK` 를 실제로 걸었는지는 그 화면이 도는 서버에서만 드러나는데, 감사 로그 표가 없어 코드가 그 앞에서 끝났다. 표를 shim 에 넣어 그 한계를 없앴다. **되돌려 깨지는 것까지 확인** — `ALWAYS_RECHECK` 를 떼고 기본값(1분)으로 되돌리니 **⑦ 두 항목 FAIL**, 되살리니 21/21. **회귀**: 스모크 40/40 · table-ready 17 · MCP 41 · 키 암호화 9/9 · vault 전부 통과. ⑨★ **dev 서버의 진짜 GoTrue DB 와 대조했다**(2026-09-05, 사용자가 서버에서 실행 — runbook §1.7): 컬럼 다섯이 이름·타입·NULL·기본값까지 같고 인덱스 두 개도 이름까지 같다. **다른 것은 둘** — `id` 의 DEFAULT(shim 편의, 의도한 것)와 **RLS**(진짜는 켜짐+정책 없음, 우리는 빠뜨렸다 → 맞췄다). RLS 를 켠 뒤에도 읽기가 되는지 확인했다(주인 계정이라 통과 — `available:true` · 4건). 이로써 e2e144 가 남긴 *"실제 모양은 못 봤다"* 한계도 함께 풀렸다 | admin-console.md §3.1 · e2e201 · e2e144 · .env.example |
| e2e202 | **단독맵만 퍼블리싱한다 — 퍼블리싱맵 ↔ 협업맵 상호 배제** (2026-09-05 사용자 결정, 2026-09-05 양방향으로 확장) | 구성: 진짜 Chromium + vite dev + 진짜 API·PG. **16항목**. ②★협업맵 퍼블리싱 → **403** ③이유가 **완성도**를 말한다("아직 완성된 문서가 아닙니다") ④단독맵은 그대로 퍼블리싱된다 ⑤⑥상태가 `publishable:false` + `blockedReason` 을 **미리** 준다 ⑦단독맵은 `publishable:true` ⑧★**퍼블리싱 중인 맵 → 협업맵 전환은 403**(2026-09-05 사용자 결정으로 **양방향 배제**가 됐다 — 처음엔 전환을 허용하고 재퍼블리싱만 막았는데, 그러면 "퍼블리싱해 두고 초대" 우회로가 남는다) ⑨안내가 "먼저 퍼블리싱을 중단해 주세요" 로 끝난다 ⑩막힌 뒤에도 유형은 그대로 단독맵이라 링크도 상태도 멀쩡하다 ⑪퍼블리싱 중단 204 ⑪b★**중단한 뒤에는 협업맵으로 바꿀 수 있다** — 되돌릴 길은 열려 있다 ⑫★대화상자가 **누르기 전에** 이유를 말한다 ⑬만들기 버튼을 아예 주지 않는다 ⑭오류 상자가 아니다(실패가 아니라 안내) ⑮콘솔 오류 0. **왜 이 규칙인가** — ⑴**완성도**: 협업 중이라는 것은 아직 완료되지 않은 맵이다. 여럿이 고쳐 가는 문서를 걸어 두면 보는 사람은 완성된 글로 읽는데 실제로는 매 순간 달라진다 ⑵**유료 퍼블리싱의 수익 배분**: 협업맵을 팔 수 있게 두면 지분·기여도·탈퇴자 처리부터 정해야 한다. 단독맵만 파는 한 그 문제가 아예 생기지 않는다(27a §5.0). 함정 2가지 — ⑴**규칙을 화면에도 두면 언젠가 서버와 다른 말을 한다** — `publishable`·`blockedReason` 을 서버가 주고 화면은 그대로 보여만 준다 ⑵**막을 것과 막지 말 것을 갈라야 한다** — 퍼블리싱은 막고 **중단·미리보기는 막지 않는다**. 셋을 같이 막으면 닫을 방법이 사라진다 | 27-publish-share.md §6 · 27a §5.0 |
| e2e204 | **받은함 `onOpenMap` — 목록에 없는 맵은 다시 읽고 나서 연다** (2026-09-05, 소유권 이전·초대 **P2** 의 코어 몫, [collaboration/29](../04-extensions/collaboration/29-invite-and-ownership-transfer.md) §9) | 구성: 로컬 PG16 + API(`AUTH_MODE=supabase`, 진짜 HS256 JWT 로 사용자 구분) + vite(인증 켜짐) + 진짜 Chromium(뷰포트 1700) + 유료 화면을 `packages/pro-ui` 에 놓은 합체 빌드. 항목은 **유료 pro-e2e20 화면 14 중 [9]** 가 이 코어 변경을 본다. **무엇이 문제였나** — 초대 링크(`/?invite=<token>`)로 들어온 사람은 문서함이 열리는 순간 초대를 받아들이고 `onOpenMap(mapId)` 을 부르는데, 코어 문서함은 **자기 목록(`maps`·`shared`)에서만 찾고 없으면 `load()` 만 했다** — 방금 참여한 맵은 그 목록에 아직 없어서 "맵을 엽니다" 안내만 보이고 문서함에 남았다. **고침** — 없으면 `listMaps`·`listSharedMaps` 를 다시 받아 상태에 넣고 **그 결과에서 찾아 연다**(그래도 없으면 예전처럼 `load()`). **실측** ①링크로 들어온 N: 문서함이 닫히고 편집 화면 제목이 그 맵('팀 회고') ②주소에서 토큰이 지워졌다 ③DB 초대장 accepted·accepted_by=N ④N 이 editor 참가자. **깨뜨리기** — 이 변경만 `git stash` 하고 같은 스크립트를 돌리면 ① FAIL(편집 화면이 '문서 없음', 문서함 열린 채) · 나머지 13 PASS, 되돌리면 14/14. 함정 — **dev 모드 API 는 Bearer 토큰을 무시한다**(모든 요청이 DEV_USER) — 사용자 둘 이상이 필요한 화면 시험은 `AUTH_MODE=supabase` + `SUPABASE_JWT_SECRET` 로 띄우고 `jsonwebtoken` 으로 서명한 세션을 `emm.auth` 에 넣어야 한다 | collaboration/29 §9 · 유료 pro-e2e20 · e2e200 |
| e2e207 | **협업맵 참가자 첨부의 주인 = 맵 주인** (2026-09-05, [collaboration/29](../04-extensions/collaboration/29-invite-and-ownership-transfer.md) §3.4 후속 **P3** · [attachment-storage](../04-extensions/attachment-storage.md) §8.3) | 구성: 로컬 PG16(코어 schema + dev shim) + API(`AUTH_MODE=supabase`, 진짜 HS256 JWT 로 사용자 넷 — 주인 A · 편집 참가자 B · 읽기만 C · 남 D) + 로컬 저장소 디렉터리를 직접 본다. **31항목 + 깨뜨리기 1**. **주인 6** ①B·C·D 가 `public.users` 에 생긴다(트리거) ②★ 편집 참가자 B 가 `mapId` 로 올리면 201 ③★ `owner_id` = A ④★ 저장 키 `u/<A>/…` ⑤파일이 그 키에 있다 ⑥★ 용량은 A +3000 · B +0. **권한 4** ⑦읽기만 C → **403** "읽기만 권한으로는" ⑧남 D 가 남의 맵 id → **404** ⑨맵 없이 올리면 예전처럼 B 것 ⑩자기 단독맵이면 자기 것. **개설자 한도 3** ⑪★ A 한도를 1B 로 → B 에게 **413 + "개설자의 저장 용량 한도"** ⑫같은 순간 B 자기 것은 올라간다 ⑬조각 업로드 시작도 같은 413. **조각 3** ⑭시작 201 ⑮완료 201 ⑯★ 주인 A · 키 `u/<A>/`. **저장 시 이관 3** ⑰B 가 data URL 사진을 넣어 저장(editor) 200 ⑱★ 이관된 `img-…` 첨부의 주인 = A ⑲A 가 같은 사진으로 저장해도 한 벌(맵 기준 재사용). **열기·지우기 8** ⑳B 연다 ㉑C(읽기만)도 연다 ㉒D 404 ㉓C 지우기 404 ㉔D 지우기 404 ㉕★ B 가 맵의 첨부(A 것)를 지운다 204 · 행·파일 삭제 ㉖A 가 조각 첨부를 지운다 ㉗B 는 A 의 단독 첨부는 못 지운다 404. **구멍 4** ㉘B 회원탈퇴 200(참가자는 막히지 않는다) ㉙B 의 단독 첨부는 지워졌다 ㉚★ **B 가 사라져도 이 맵의 첨부는 그대로**(1→1) ㉛A 가 그 사진을 연다. **깨뜨리기** — 이 변경만 `git stash` 하고 빌드하면 **13 FAIL**(18/31): 주인이 B, 키 `u/<B>/`, C·D 도 201, 개설자 한도가 안 걸리고, ★ ㉚에서 **B 탈퇴에 맵의 첨부가 6→3** — 29 §1.1 의 구멍 그대로. 함정 — 참가자 삭제를 `DELETE FROM users` 로 흉내내면 `map_document_versions.created_by` FK(RESTRICT)에 걸린다. **진짜 탈퇴 API**(`DELETE /account {confirm:'회원탈퇴'}`)로 해야 옛 CASCADE 경로가 그대로 재현된다 | collaboration/29 §3.4 · attachment-storage §8.3 · api-spec 16·19 |
| e2e208 | **MCP 1단계 — 진짜 MCP 클라이언트(Claude Code)로 붙여 맵이 생긴다** (2026-09-05, e2e194 의 "마지막 한 칸") | 구성: 진짜 PostgreSQL 16 + 빌드본 API(`AUTH_MODE=supabase`, :3401) + **Claude Code 2.1.261 의 MCP 클라이언트**(e2e194 는 `curl` 이었다). **6항목**. ①시험 JWT 로 `POST /mcp-tokens` → `emm_…` 원문 1회 ②`claude mcp add --transport http … --header "Authorization: Bearer emm_…"` 등록 ③★ `claude mcp list` → **✓ Connected** — 클라이언트가 보내는 `initialize`·`notifications/initialized`(202)·`Accept: application/json, text/event-stream` 을 서버가 그대로 받았고, GET SSE 시도에 405 를 줘도 끊지 않았다 ④★★ 헤드리스 대화 `claude -p --allowedTools mcp__emm-local__create_map "…맵을 만들어 줘"` → 도구가 불려 답에 *"맵을 만들었습니다 (가지 3개 · 노드 9개) · 맵 id b28f6153…"* ⑤DB `maps` 에 그 id·제목('주간 회의 정리') 행 1 ⑥`api_tokens.last_used_at` 찍힘. **왜 만들었나** — e2e194 는 규격을 읽고 `curl` 로 흉내낸 것이라 "진짜 클라이언트가 붙는가" 는 남아 있었다(mcp-connector.md §7 "마지막 한 칸"). **알게 된 것** — claude.ai 웹·데스크톱의 [커스텀 커넥터 추가] 는 헤더 칸이 없어 **PAT 로는 붙지 않는다**(OAuth 만). 1단계 시험은 **Claude Code** 로 한다 — 설계서 §9.2 ②-A/B/C 로 갈라 적었다. **확인하지 못한 것** — Claude Desktop 의 `mcp-remote` 다리(②-B)는 규격만 보고 적었다. 로컬 DB 는 다른 표가 뒤처져 health 가 `degraded` 였지만 MCP 경로(`api_tokens`·`maps`·`map_documents`)와는 무관하다 | mcp-connector.md §7 · §9.2 · e2e194 |
| e2e209 | **MCP 2단계 — `list_maps` · `get_map` (기존 맵을 대화에서 읽는다)** (2026-09-05, e2e208 다음) | 구성: 진짜 PostgreSQL 16 + 빌드본 API(`AUTH_MODE=supabase`, :3401) + Claude Code 2.1.261 클라이언트. **단위 19 + 서버 25 + 잠금 1 + 대화 1 = 46항목**. **단위**(`test/doc-to-emm.test.mjs`) ①create_map 스냅샷 → get_map 본문 → 되읽기: 견출 가지 트리 그대로 · 표 행·인용문 글이 남는다(**모양은 아니다** — 표만 있는 노드는 `#### 표` 층이 생긴다, §9.5) ②메타 주석(`easymindmap:v`)·HTML 주석 없음 ③앱이 못 여는 문서(`map` 없음·null·root 없음)는 **앱과 같은 문장**으로 거절 ④data URL 사진은 `files/img-1.png` 경로로, base64 는 본문에 없음. **서버**(PAT 로 JSON-RPC) ⑤`tools/list` → 셋 ⑥`list_maps` 에 내 맵 둘(홈·'기획' 폴더)이 **폴더 이름**과 함께, 남의 맵은 없음, 줄마다 id, 노드 수는 DB `node_count`(루트 포함 10) ⑦`query:'회의'` 이름 일치 · `query:'결정 사항'` **본문 일치** · 없는 말 → "맞는 맵이 없습니다"(isError 아님) ⑧`folder:'기획'`/`'home'` 이 갈리고 없는 폴더는 **있는 폴더 이름을 나열해** isError ⑨`limit:1` → 한 줄 + "더 있습니다" ⑩`get_map`: 머리줄(이름·id·수정·노드 10개) + `# 주간 회의 정리` 로 시작하는 본문, `## ` 셋, 메타 주석 없음 ⑪id 모양 아님 → isError(UUID 안내) · 없는 id → isError · ★**남의 맵 → isError, 본문 한 줄도 안 샘** · 문서 저장 전 맵 → "스냅샷" 문장 ⑫★왕복: get_map 본문을 create_map 에 되넣어 "가지 3개 · 노드 10개" 새 맵 ⑦b★ get_map 뒤 `map_edit_locks` **0행**(읽기가 잠금을 만들지 않는다). **대화**(Claude Code `claude -p`, allowedTools 둘) ⑬"내 맵 목록 보여 주고 '주간 회의 정리' 가지 이름 셋" → `list_maps` 1회 → `get_map(map_id=b28f…)` 1회 → **결정 사항·할 일·다음 회의** 정확. **함께 고친 것** — `create_map` 안내의 노드 수가 루트를 빼고 세어(9) 문서함(10)과 달랐다 → 루트 포함으로 통일(e2e194 ⑤ 의 "노드 8" 은 이제 9 로 나온다). **되돌려 깨지는 것까지** — 테스트 헬퍼가 문자열을 spread 해 글자 단위로 쪼개던 버그를 먼저 잡았다(잘못된 테스트가 PASS 를 못 만들게). **회귀**: `test:mcp` 63 PASS · `sync:emm --check` 통과 · API tsc 통과. **확인하지 못한 것** — 공유받은 맵 줄(⑥의 "공유받음(이메일)")은 로컬에 `map_members` 표가 없어 **빈 목록 경로만** 확인했다. 12만 자 자르기는 단위로만(경계값) 보지 않았다 — 실제 대용량 맵으로는 미확인 | mcp-connector.md §9.5 · api-spec.md 40a · e2e208 · e2e194 |
| e2e210 | **MCP `append_to_map` + `create_map` 템플릿 — 기존 맵의 노드 아래에 덧붙이기 · 맵 모양 고르기** (2026-09-05, e2e209 다음) | 구성: 진짜 PostgreSQL 16 + 빌드본 API(`AUTH_MODE=supabase`, :3401) + Claude Code 2.1.261 클라이언트 + **진짜 Chromium(vite :5199, Guest 진입 뒤 문서를 직접 로드)**. **단위 41+32 · 서버 29+15 · 대화 2 · 렌더링 2 = 121항목**. **단위 append**(`test/append-to-map.test.mjs`) ①경로 찾기 — 빈 값·root·`# 제목` = 루트, 이름 하나로 어느 깊이든, `"가지 > 하위"` 경로, 공백, 대소문자, 정확히 없으면 포함, **포함이 둘이면 고르지 않고 후보 경로 나열**, 없으면 최상위 가지 나열 ②조각 — 목록·들여쓰기·`##`/`#` 견출·견출 아래 목록, 빈 조각·줄글 거절 ③모양 — 부모 맨 뒤, 부모 색 상속(손자까지), 루트 아래는 l1D/l1E 순환 + left/right 홀짝, `settings.levelLayouts` 있으면 깊이별 layoutType+edgeType, 없으면 같은 깊이 첫 노드, 아무것도 없으면 안 넣음, id `mcp-` 접두 + 전부 유일, **원본 불변** ④깊이 50 상한. **단위 template**(`test/map-template.test.mjs`) ⑤이름 → 어휘(라이브러리 이름·선언 어휘·레이아웃 이름·흔한 말·대소문자, 모르면 나열) ⑥`resolveDeclaration` — 프런트 `emmDeclaration.test.ts` 와 같은 기대값(progtree-tree/tree-progtree 패턴 · 단일 레이아웃 · levels 우선 · 속성별 상속 · 2레벨 kanban 건너뜀) ⑦`applyLevelLayouts` — 선언한 레벨만, 마지막 칸은 그 이상 전부 ⑧`templateFor` — 인자 우선, 없으면 ```emm 선언. **서버 append** ⑨"할 일" 아래 3개 → 성공 문장(노드 3개·바로 아래 2개·버전 2), DB 노드 9→12, 버전 +1, **잠금 0행**, get_map 에 보임, id `mcp-` 3개 유일 ⑩root → 새 최상위 가지(3→4) ⑪없는 부모·모호한 이름·줄글 → isError, **실패 뒤 잠금 0행**, 문서 불변 ⑫★ **앱이 편집 중**(살아 있는 잠금) → isError "편집 중", 문서·앱 잠금 그대로 ⑬죽은 잠금(2분 조용) → 넘겨받아 붙이고 풀림 ⑭★ 공개 중 → isError, 잠금 0행; 보관(비공개)으로 바꾸면 붙는다 ⑮남의 맵·없는 맵 → isError ⑯성공 4회 = 버전 5. **서버 template** ⑰`template:'진행트리-트리맵'` → editor `process-tree-right` + levelLayouts `[null,tree-right×4]` + 2·3레벨 노드에 박힘 ⑱그 맵에 append(`parent:'## 배포'` **아웃라인 줄 그대로**) → 붙인 노드도 tree-right, `parent:'# 제목'` = 루트 ⑲```emm `template: tree-progtree` → 2레벨 진행트리·3레벨 트리, 선언 블록은 남는다 ⑳`칸반` → 맵 전체만, 노드 스탬프 없음 ㉑모르는 이름 → isError + 이름 나열, **맵 안 생김**. **대화**(Claude Code `claude -p`) ㉒"'다음 회의 > 안건' 아래에 둘 붙여 줘" → `list_maps`→`get_map`→`append_to_map` (5턴) 정확 ㉓"…진행트리-트리맵 템플릿으로 만들어 줘" → `create_map(template)` 1회, DB editor=process-tree-right. **렌더링**(Guest 진입 → `loadMap(doc.map)`) ㉔붙인 맵: 노드 18개 전부 그려짐(mcp 9개 130×36), 붙인 가지는 부모 색·새 최상위는 순환색/왼쪽(스크린샷) ㉕템플릿 맵: 상태바 "진행트리 · 오른쪽 (직각선) · 11 노드", 콘솔 오류 0. **함께 정한 것** — `create_map` 노드 셈 통일에 이어 `append` 도 루트 포함 셈. **확인하지 못한 것** — 협업맵(`kind='collab'`, 잠금 없음)에서의 append 는 로컬에 `map_members` 표가 없어 미확인 · levels 의 `shape`/`font` 는 단위로만(렌더링은 안 봄) | mcp-connector.md §9.6 · §9.7 · api-spec.md 40a · e2e209 · #374 |
| e2e211 | **열어 둔 맵에 AI 가 붙인다 — 잠금 대신 덮어쓰기 방지(STALE) + 하트비트 갱신 + 편집 중 합치기** (2026-09-05, e2e210 다음 · 사용자 요구 "보고만 있는 동안에도 노드 추가") | 구성: 진짜 PostgreSQL 16 + 빌드본 API(`AUTH_MODE=supabase`) + **진짜 Chromium(vite, 시험 JWT 를 `emm.auth` 에 심어 로그인 상태로 `?map=` 열기)**. **서버 12 · 브라우저 22 · 프런트 단위 8 = 42항목**. **서버** ①앱 탭이 연다(editLock acquired) ②하트비트가 `updatedAt` 을 준다 ③★ **앱이 열어 둔 채(같은 사용자 잠금 살아 있음) → `append_to_map` 성공** ④앱의 잠금 행은 그대로(session_key 유지) ⑤하트비트 `updatedAt` 이 앞서 나가고 `lastPlatform:"MCP"` ⑥★ 옛 `baseUpdatedAt` 로 저장 → **409 `STALE`**, AI 노드 살아 있음 ⑦base 없이 저장 → 통과(옛 클라이언트 호환) ⑧같은 내용 + 옛 base → `unchanged` 통과 ⑨다시 읽고 새 base → 200 ⑩다른 사용자의 살아 있는 잠금 → MCP 거절. **브라우저 A(보기만)** ⑪확대 130·이동 77·가지 선택 뒤 MCP append → **4.6초 안에 화면에 AI 노드 2개** ⑫확대·이동·선택 그대로 ⑬연결 유지·저장됨·오류 없음 ⑭토스트 "AI 대화에서 이 맵을 갱신했습니다" ⑮`lastSavedAt` 앞으로. **브라우저 B(편집 중)** ⑯노드 추가 → dirty ⑰MCP append → **4.6초 안에 AI 노드가 화면에 합쳐지고** 내 "새 노드" 그대로·여전히 dirty·연결 유지 ⑱토스트 "붙인 가지 1개를 화면에 합쳤습니다" ⑲★ ☁ 저장 → **통과**(새 base) ⑳서버에 AI 노드 3개 + "새 노드" 모두. **브라우저 C(덧붙이기 아닌 변경)** ㉑다른 곳이 노드 이름을 바꿔 저장 → 편집 중인 탭은 합치지 않는다(이름 그대로·dirty) ㉒★ ☁ 저장 → STALE → **편집분 초안 보관 + 연결 끊김 + "AI 대화가 이 맵을 먼저 바꿔서…" 안내**, 서버엔 이름 바꿈만 ㉓다시 열기: 서버 내용 + **초안 복구 배너**. 콘솔 오류 0. **프런트 단위**(`mergeAppends.test.ts`, CI `test:unit` 에 추가) ㉔같은 부모 맨 뒤·서브트리째·내 편집 그대로·원본 불변·새 노드 아래 새 노드·덧붙인 것 없으면 null·최상위 가지·여러 자리 동시. **되돌려 깨지는 것까지** — STALE 검사에 0.5초 여유를 두었더니 열기 직후 붙인 경우(⑥)가 통과해 버렸다 → 여유 없이 "더 새로우면" 으로 고쳐 잡았다. **확인하지 못한 것** — 협업맵(잠금 없음·소켓 동기화)에서의 흐름은 유료 모듈이라 로컬에 없다 · 하트비트 5초가 실제 트래픽에서 문제인지는 배포 뒤 본다 | mcp-connector.md §9.8 · 14-save.md §5.3.1 · api-spec.md 6·8 · e2e210 |
| e2e212 | **버전 정리 워커 `version-prune` — 보관 기간·밀도 규칙으로 솎되 영구보관·최신·소급 이전은 절대 안 지운다** (2026-09-06, [13a](../03-editor-core/history/13a-version-retention.md) §2.2-1 · schema-overhaul-plan §3) | 구성: **단위 8**(`npm run test:version-prune`, DB 없이 — 계획 함수가 순수) + **서버 e2e 16 + 칸 없는 서버 3 + 꺼짐 2**(로컬 PG16 + API dev 모드, 디바운스 500ms·훑기 3.6초·`VERSION_PRUNE_SINCE=2020` 으로 띄움) + **깨뜨리기 1**. **단위** ①24시간 안 26개 → 최신 + 20 남고 5 솎임 ②1~7일 시간마다 24개 → 8시간 칸 3개, 각 칸 **가장 새것**(48·56·64h) ③7~30일 하루 하나 · 30일 뒤 7일 칸 하나(40~60일은 칸 5·6·7·8 넷) ④보관 7+유예 7: 15일 전 만료 · 10일 전 유예(`deleteAt`) · 5일 전 그대로 ⑤★ 최신 버전은 400일 됐어도 남는다 ⑥★ since 이전은 만료됐어도 안 건드린다 ⑦유예 중인 것도 밀도 규칙은 받는다 ⑧빈 입력. **서버** — Free(7일) 주인의 맵에 과거 시각 버전을 심는다(20일 전 · 10일 전 · 10일 전 **pinned** · 3일 전 같은 8h 칸 둘 · 최근 24h 22개): ①health `versionPrune.enabled` ②`plan_quotas.free.version_days=7` ③미리보기 200·ready·7/7 ④★ 만료 = 20일 전 ⑤★ 유예 중 = 10일 전 + deleteAt, **pinned 는 없다** ⑥★ 솎음 = 같은 칸의 옛것 + 24h 초과 2개 ⑦미리보기는 지우지 않는다 ⑧저장(새 버전) 200 ⑨★ 0.5초 뒤 만료·솎은 것이 사라졌다(최신이 바뀌어 하나 더 솎인다) ⑩★ pinned 는 10일 지났어도 남는다 ⑪유예 중·최신·옛 최신은 남는다 ⑫개수 30→25 ⑬★ **전체 훑기**: 저장 없이 방치된 맵의 만료 둘이 사라지고 pinned 최신은 남는다 ⑭health `lastSweepAt` + `deletedTotal`=7 ⑮★ since 이전 버전은 만료·솎음 어디에도 없다 ⑯없는 맵 404. **칸 없는 서버**(`pinned` 를 DROP 한 DB): 미리보기 `ready:false` 빈 응답 · health `ready:false` · ★ 저장은 되고 아무것도 안 지운다. **꺼짐**(`VERSION_PRUNE_ENABLED=false`): health false · 40일 된 버전도 남는다. **깨뜨리기** — 빌드 산출물에서 `AND pinned = FALSE` 를 지우면 **5 FAIL**: pinned 가 유예 목록에 오르고 같은 칸의 다른 버전이 대신 솎인다(개수 30→24). 함정 3가지 — ⑴**기본 `VERSION_PRUNE_SINCE`(2026-09-04) 가 '20일 전' 시드를 보호한다** — 워커 결함이 아니라 소급 금지가 작동한 것. 시험은 since 를 2020 으로 ⑵훑기를 시험하려면 **저장이 부른 정리(디바운스)가 지나간 뒤에** 옛 버전을 심어야 훑기가 지운 것이 된다 ⑶맵의 **최신 버전 번호**를 시드에 주면 만료돼도 남는다(설계) — 시드의 최신은 pinned 로 | 13a §2 · api-spec 10b · 20 · selfhost-docker env |
| e2e215 | **"지금 열려 있는 맵의 선택한 노드 아래에" — `get_open_map` · `map_id:"current"` · `parent:"selected"`** (2026-09-05, e2e211 다음) | 구성: 진짜 PostgreSQL 16 + 빌드본 API(`AUTH_MODE=supabase`) + 진짜 Chromium(로그인 상태로 `?map=` 열기) + Claude Code 2.1.261. **서버 15 · 브라우저 4 · 대화 1 · 단위 +4 = 24항목**. **서버** ①열린 맵 없음 → `get_open_map` 안내(isError 아님), `current` → isError ②하트비트에 `focusNodeId`·`focusPath` → 200 ③`get_open_map` 이 맵 이름·id·"할 일 > 문서 정리" ④★ `map_id:"current"` + `parent:"selected"` → 그 노드 아래에 2개 ⑤`get_map(current)` ⑥한글 말("현재 맵"·"선택한 노드") ⑦선택 없음 → 안내, `selected` 는 isError, 이름으로는 붙는다 ⑧루트 선택 + selected → 새 최상위 가지 ⑨다른 맵 id + selected → isError("열린 맵은 다른 맵") ⑩`edit-release` 뒤 열린 맵 없음 ⑪선택 노드가 맵에 없으면 "다시 고르라". **브라우저** ⑫열자마자 서버가 그 맵을 안다 ⑬★ 노드를 고르면 **0.54초** 안에 서버가 경로를 안다(선택 변경 → 0.4초 디바운스 하트비트) ⑭current+selected → "할 일 > 배포 점검" 아래에 2개 ⑮화면에 나타나고 선택은 그대로. **대화**(Claude Code) ⑯"지금 앱에 열려 있는 맵에서 내가 선택한 노드 아래에 '검토 요청'·'승인 대기' 붙여 줘" → `get_open_map` → `append_to_map(current, selected)`, 대화에는 한 줄. **단위**(`append-to-map.test.mjs` +3, `mcp-jsonrpc.test.mjs` +1) `id:` 접두 정확 매칭·`id:root`·없는 id 안내·도구 다섯. **알아 둘 것** — 서버 메모리(단일 인스턴스) · TTL 60초 · 탭이 여럿이면 최근 것 | mcp-connector.md §9.9 · api-spec.md 8·40a · e2e211 |
| e2e216 | **"코드는 노트코드로 첨부해줘" · "긴 문장은 노트 문단으로" — 종류별 노트 배치 + 조각 파서의 가짜 부모** (2026-09-05, e2e215 다음) | 구성: 단위(빌드본 파서·API) + 진짜 PostgreSQL 16 + 빌드본 API + Claude Code 2.1.261. **단위 23 · 서버 7 · 대화 1 = 31항목**. **단위 emm-to-doc**(9) ①기본(말 없음): 코드·짧은 문단·긴 문단 전부 자식 노드, 노트 없음 ②`codeToNote`: 코드가 견출 노드의 코드 노트(lang) ③`longParagraphToNote:300`: 320자 문단만 문단 노트, 짧은 문단·코드는 자식 ④둘 다 ⑤1000 이면 320자는 노드 ⑥문자열 `'node'` 호출 호환. **단위 append-to-map**(14) ⑦견출 두 단계 내림(`## x` 아래 `### x1`) ⑧★ 코드만 있는 조각 → 코드 노드(예전엔 버려짐) ⑨펜스 안 `#` 은 견출 아님 ⑩`codeToNote`: 부모 바로 아래 코드 → `parentNotes`, 불릿 뒤 코드 → 그 불릿의 노트 ⑪long: 불릿 뒤 긴 문단 → 그 불릿의 문단 노트 ⑫노트만 있는 조각 허용 ⑬`appendSubtree`: 부모 노드에 코드 노트, 노트 id `mcp-`, `notesAdded`, 루트면 루트 노트, 원본 불변. **서버** ⑭기본 → 자식 3 · 노트 0 ⑮`code_to_note` → "설치" 의 코드 노트(bash), 자식 2 ⑯`long_text_to_note:300` → 문단 노트, 자식 2 ⑰둘 다(`true`=300) → 노트 둘, 자식 1 ⑱append 에 같은 인자 → 불릿 "배포 스크립트" 의 노트(코드·문단), 자식 안 늘음 ⑲append 기본 → 코드가 자식 노드. **대화** ⑳"코드는 노트코드로 첨부해 주고, 300자 이상 긴 문장은 노트 문단으로" → `create_map(code_to_note:true, long_text_to_note:300)` 1회, DB 에 "설치" 코드 노트 + 문단 노트. **되돌려 깨지는 것까지** — 가짜 부모 아래 견출을 한 단계만 내리니 `# x`/`## x1` 이 형제가 됐다(FAIL) → 두 단계로. **확인하지 못한 것** — 앱 노트 뷰어 렌더링은 파서의 'note' 배치와 같은 NoteBlock 이라 따로 보지 않았다 | mcp-connector.md §9.10 · api-spec.md 40a · e2e210 |
| e2e217 | **Claude Code 웹용 `.mcp.json` — 저장소 파일 + 환경 변수로 MCP 붙이기** (2026-09-06, e2e216 다음 · 사용자 질문 "Claude 웹세션에서도 되나") | 구성: 진짜 PostgreSQL 16 + 빌드본 API(`AUTH_MODE=supabase`, :3401) + Claude Code 2.1.261, **저장소 루트에서 `.mcp.json` 만으로**(user 범위 등록 없음). **로컬 4 + 실제 클라우드 세션 3 = 7항목**. ①`.mcp.json` 이 유효한 JSON 이고 `url`·`headers` 에 `${EMM_MCP_URL:-…}`·`${EMM_MCP_TOKEN}` ②환경 변수 없이 `claude mcp list` → 서버가 보이고 **`Missing environment variables: EMM_MCP_TOKEN`** 경고(파일은 읽혔다) ③★ `EMM_MCP_URL=http://localhost:3401/v1/mcp EMM_MCP_TOKEN=<PAT>` 로 비대화형 `claude -p --allowedTools mcp__easymindmap__list_maps` → **`list_maps` 호출 성공**(맵 18개 · 3턴 · `is_error:false`) — `${VAR:-default}` 가 덮이고 헤더의 `${VAR}` 가 펼쳐졌다 ④`claude mcp get` 의 URL 이 기본값 문자열을 품는다(펼침은 연결 때). **실제 claude.ai/code**(사용자 실측, 2026-09-06 10:29) ⑤★ 새 환경 `easymindmap-mcp`(사용자 지정 네트워크 + `api-dev.mindmap.ai.kr` · `EMM_MCP_TOKEN`) 에서 저장소 `easymindmap`/`main` 세션을 열자 **승인 프롬프트 없이 붙었고 도구 5개**(list_maps·get_map·get_open_map·create_map·append_to_map) ⑥★ 첫 메시지 "연결 확인하고 list_maps" → **맵 10개**(내 맵 9 + 공유받은 1) 이름·폴더·수정 시각·노드 수 표 + id 목록 ⑦토큰 없는 환경(이 작업 세션)에서는 같은 파일로 api-dev 까지 가서 `AUTH_HEADER_REJECTED` 401 — 파일 읽기·네트워크는 됐고 토큰만 빠진 것. **함정** — 세션 밖 첫 화면에서 `/mcp` 를 치면 claude.ai 커넥터 디렉터리가 열린다(우리 서버 없음) → 첫 메시지를 보내 세션을 만든 뒤 쓴다. **확인하지 못한 것** — PC 터미널의 승인 프롬프트(`⏸ Pending approval`)는 비대화형에선 안 뜨고 대화형에서만 뜬다는 것을 `claude mcp list` 로만 봤다. 함정 — 같은 이름의 프로젝트 범위가 **user 범위를 가린다**(§9.2 ②-D 알아 둘 것) | mcp-connector.md §9.2 ②-D · e2e208 |
| e2e224 | **OAuth 동의 화면 — GoTrue 에 없는 것을 우리가 만들었다** (2026-09-06 · MCP 4단계, e2e223 다음) | 구성: **가짜 GoTrue**(:9977 — `/token` · `/oauth/authorizations/{id}` · `…/consent`) + **빌드본 프런트엔드**(:5199, SPA 폴백) + **claude.ai 인 척하는 콜백 서버**(:5198) + 진짜 Chromium. **31항목 PASS**. **왜 만들었나** — e2e220(3단계)까지 끝내고 실제로 재 보니 `/oauth/authorize` 가 `oauth authorization path not configured` 로 되돌려 보냈다. GoTrue 에는 **로그인·동의 화면이 들어 있지 않다**(`authorize.go:169~171` — `SiteURL + AUTHORIZATION_PATH` 로 넘길 뿐이다). 그 자리가 비면 사용자는 404 를 만난다. ①로그인 안 했으면 **로그인부터**(에디터를 띄우지 않는다) ②왜 로그인해야 하는지 적혀 있다 ③로그인하면 곧바로 동의 화면 — 어느 앱·어느 계정인지 밝힌다 ④`openid`·`email` 을 **사람 말로** 옮긴다 ⑤요청하지 않은 범위는 나오지 않는다 ⑥★**맵 접근을 글로 밝힌다** — GoTrue 범위는 5가지로 고정이라(§10.3) "맵을 읽고 쓴다"를 범위로 쓸 수 없다. 목록만 보고 *맵은 못 보는구나* 로 읽히면 안 된다 ⑦[허용] → **콜백이 실제로 뜬다** + `code`·`state` 를 달고 간다 ⑧GoTrue 에 `approve` 로 전달됐다 ⑨★[거부]도 **그냥 끝내지 않는다** — `error=access_denied` 로 돌려보낸다(RFC 6749 §4.1.2.1), 코드는 주지 않는다 ⑩★**전에 허락한 적이 있으면 다시 묻지 않는다** — GoTrue 가 조회 단계에서 자동 승인해 `redirect_url` 만 주는 갈래가 있다(`authorize.go:249~271`) ⑪10분이 지난 요청은 **10분이라는 이유와 할 일**까지 적는다 ⑫모르는 범위는 **이름 그대로 + "모르는 항목"** 으로 보여 준다(감추지 않는다) ⑬앱 이름이 없으면 그렇다고 적는다 ⑭주소로 직접 들어오면 "연결 요청이 없습니다" + 어디서 시작하는지 ⑮★모양이 아닌 `authorization_id`(`../../admin`)는 **서버에 묻지도 않는다** ⑯에디터 주소에서는 동의 화면이 뜨지 않는다. **단위 33항목**(`oauthConsentRules`) — 경로 판정 7 · id 모양 10 · 범위 옮기기 8 · 이동 주소 8(`javascript:`·`data:`·상대 경로를 막는다). **되돌려 깨지는 것까지 확인** — 자동 승인 갈래를 빼면 **e2e ⑩ 2항목 FAIL**, id 모양 검사를 빼면 **e2e ⑮ 가 죽고 단위 4항목 FAIL**. **함정 1가지** — 콜백을 바깥 도메인(`claude.example`)으로 두었더니 컨테이너에서 이름이 풀리지 않아 이동이 실패했고, 그런데도 화면은 그대로라 **"이동했는가"를 시험할 수 없었다**(첫 실행 6 FAIL). 콜백을 **진짜로 뜨는 로컬 서버**로 바꿔서야 도착을 확인할 수 있었다. **회귀**: 프런트 단위 전부 통과 · 타입체크 · 프로덕션 빌드 통과 | mcp-connector.md §10.6 · dev-server-runbook.md §1.9 · e2e220 |
| e2e231 | **배포본으로 확인한 OAuth 동의 화면 — "브라우저가 그 서버에 못 닿을 때" 확인하는 법** (2026-09-07 · MCP 4단계 마무리) | 구성: **dev 에 실제로 배포된 자산**(index.html · js · css)을 그대로 내려받아 로컬(:5299)에서 띄우고, 진짜 GoTrue(`auth-dev`)로 나가는 요청만 Playwright `route` 로 가로채 대신 답한다 + 콜백 서버(:5298) + 진짜 Chromium. **11항목 PASS**. **왜 이렇게 하나** — 이 컨테이너의 브라우저는 프록시 때문에 dev 호스트에 **직접 닿지 못한다**(`ERR_CONNECTION_RESET`). 그렇다고 번들에서 문자열만 세고 끝내면 *화면이 실제로 그려지는지* 는 못 본 것이다. 자산을 옮겨 오면 **검사 대상은 배포된 그 파일 그대로**이면서 브라우저로 돌려 볼 수 있다. ①배포본이 동의 화면을 그린다(에디터가 아니다) ②진짜 인가 요청 모양(`authorize` 가 실제로 준 32자)으로 들어오면 로그인 화면이 먼저 ③로그인하면 동의 카드 — 어느 앱(`Claude`)·어느 계정·`openid`/`email` 을 사람 말로 ④맵 접근을 글로 밝힌다 ⑤[허용] → **콜백에 실제로 도착**하고 `code` 를 달고 간다 ⑥GoTrue 에 `approve` 로 전달됐다. **함께 잰 서버 쪽**(curl) — `/oauth/authorize` 302 의 목적지가 `dev.mindmap.ai.kr`(404) 에서 **`pro-dev.mindmap.ai.kr`** 로 바뀌었다 · 배포본 번들의 동의 화면 문자열 4개가 **0→1** · 메타데이터 `issuer` 절대 주소 · PRM 200 · 무토큰 401 의 `WWW-Authenticate`. **확정하지 못한 것** — 오리진 검사(`validateRequestOrigin`)는 **직접 재지 못했다**. 그 검사에 닿으려면 유효한 사용자 토큰이 필요하고 진짜 로그인을 지나야 한다. 다만 302 목적지가 곧 `SiteURL` 이라는 증거이고 그 함수는 `SiteURL` 과 스킴·호스트·포트가 같으면 통과시키므로(`utilities/request.go:109~112`) 통과한다고 본다 — **추론이지 측정이 아니다**. | mcp-connector.md §10.8 · dev-server-runbook.md §1.9 · e2e224 |
| e2e232 | **★ 연결이 끊긴 진짜 원인 — 내가 광고한 `openid`** (2026-09-07 · claude.ai 커넥터가 실제로 겪었다) | 구성: e2e220 과 같음(단위 + HTTP, 서버 세 벌) + **dev 의 진짜 GoTrue 로 인가 코드를 받아 토큰 교환을 직접 때려 본 실측**. **무엇이 잘못됐나** — 사용자가 claude.ai 에서 [허용] 을 누르면 `error_code=mcp_token_exchange_failed` 로 끝났다. 시험용 클라이언트로 진짜 코드를 받아 교환해 보니 **`500 {"msg":"Error generating ID token"}`**. GoTrue 는 scope 에 `openid` 가 있을 때만 ID 토큰을 만드는데(`handlers.go:443`) **HS256 으로는 못 만든다**(`tokens/service.go:778`). 우리 GoTrue 는 대칭키 하나로 HS256 서명을 한다 — 그러니 `openid` 를 요구하면 **반드시** 실패한다. 그 `openid` 는 **우리 PRM 이 광고한 것**이고 claude.ai 는 그대로 따랐을 뿐이다. **내가 만든 문제다.** **고친 것** — `MCP_SCOPES` 를 `['email']` 로. 이 상수 하나가 PRM 의 `scopes_supported` 와 401 의 `WWW-Authenticate` scope 를 둘 다 정한다. MCP 에 ID 토큰은 필요 없다(우리가 쓰는 것은 액세스 토큰의 `sub`·`email`·`client_id` 뿐이고 scope 와 무관하게 늘 들어 있다). GoTrue 를 비대칭키로 바꾸는 길은 **택하지 않았다** — 액세스 토큰 서명까지 RS256 이 되어 우리 두 가드와 **살아 있는 로그인 전부**가 끊긴다. **단위** ①`scopes_supported` 가 `['email']` ②★`openid` 를 광고하지 않는다 ③`offline_access` 도 아니다 ④상수와 문자열이 일치. **HTTP** ⑤401 의 `scope="email"` ⑥★그 안내에 `openid` 가 없다 ⑦OAuth 토큰으로 여전히 200·맵 생성. **되돌려 깨지는 것까지 확인** — `openid` 를 다시 넣으면 **단위 2 + HTTP 2 FAIL**. **회귀**: MCP OAuth 단위 39 · HTTP 38 · mcp-jsonrpc 32 · table-ready 17 · schema-degrade 21 전부 통과. **★ 이 항목의 진짜 교훈 — 나는 틀린 답을 두 번 했다.** ⓐ"인증 방식이 어긋났다"(실제로는 claude.ai 가 `client_secret_post` 로 등록돼 있었고 GoTrue 도 그대로 받았다) ⓑ"인가 행이 지워졌으니 교환은 성공했다"(행은 커밋 **뒤** ID 토큰 단계에서 500 이 나므로 성공의 증거가 아니었다 — `tx.Destroy` 다음 줄을 안 읽었다). **원인을 짚은 것은 추론이 아니라 실측 하나였다** — 진짜 토큰 교환을 때려 본 그 500 한 줄이 다섯 번의 추측보다 빨랐다 | mcp-connector.md §10.9 · e2e220 · e2e231 |
| e2e260 | **배포 중 안내 배너 — "버전 업그레이드 배포 중입니다" (B20 ⑧ⓑ, 2026-09-13)** (운영 배포는 API 가 5~15초 빈다 — ci-cd §11.4. 자동저장은 끝까지 재시도하고 편집은 초안에 남아 잃는 것은 없는데, 사용자에게는 "요청 실패 (502)" 만 보였다) | 구성: 프런트 단위(tsx, CI `test:unit`). **단위 11항목** — `utils/outageNotice.ts` `outageNoticeFor(err)`: ①`code:MAINTENANCE`(NPM 점검 응답) → maintenance ②status 0(fetch 실패) → unreachable ③502 ④503 ⑤504 → unreachable ⑥500 은 서버가 대답한 것 → null ⑦401·409 STALE → null ⑧CloudError 아닌 값 → null ⑨maintenance 문구는 "배포 중"이라고 말한다 ⑩unreachable 은 "배포 중일 수 있다"까지만 ⑪설명(편집 보관·자동 저장)은 둘 다 같다. **배선** — `useCloudAutosave` catch 에서 판정이 나오면 `autosaveStore.outageNotice` 에 두고, 다음 저장 성공·맵 전환(`suppressCloudAutosave`)에 비운다. `components/cloud/OutageBanner.tsx`(`outage-banner` · `data-kind` · `outage-banner-ok`)가 `EditorPage` 의 DraftRecoveryBanner 옆에서 그린다. [알겠습니다] 는 이 장애가 끝날 때까지만 숨긴다(비울 때 dismissed 도 푼다). 재시도·초안·배지('retrying'/'error')는 그대로다. **한계(정직하게)** — 브라우저 검증(진짜 502 를 받아 띠가 뜨고 서버가 돌아오면 사라지는 것)은 이 환경에서 `npm ci` 가 정책(403)으로 막혀 돌리지 못했다. CI 의 type-check·단위·build 가 검사하고, 실물은 dev 재배포 때 에디터를 열어 둔 채로 본다. 협업맵은 REST 저장을 하지 않으므로 이 띠가 뜨지 않는다(유료 클라이언트가 재접속을 담당) | ci-cd-github-actions.md §11.4-A ⓑ · backlog B20 ⑧ · 14-save.md |
| e2e259 | **홈페이지(`www.easymindmap.org`) — 한 도메인 안에 두 앱이 산다** (2026-09-13 사용자 결정: 퍼블리싱맵 목록을 홈페이지 메뉴로 · `/p/{id}` 도 같은 도메인(B안)) | 구성: **진짜 nginx** 가 배포 `nginx.conf` 그대로(`${APP_ORIGIN}` 만 치환) **진짜 빌드본 dist** 를 내보내고, 상류(앱)는 `/p/{id}`·`/assets/` 를 주는 스텁. 화면은 **진짜 크로미움**. **23항목**. **A. 두 앱 공존 11** ①홈이 홈페이지다 ②`/maps` 도(SPA) ③번들 주소가 `/site-assets/` ④⑤그 JS·CSS 가 **200** ⑥내용이 진짜 번들 ⑦`/p/{id}` 는 **앱이 그린 HTML** ⑧★`og:url` 이 **손님 도메인**(`www.easymindmap.org/p/…`) ⑨앱 번들(`/assets/`)도 같은 도메인에서 열린다 ⑩없는 번들은 **404**(index 로 안 샌다) ⑪캐시 머리말. **B. 화면 12**(크로미움) ①홈 제목 ②메뉴 ③새로고침 없이 `/maps` ④**비었을 때 안내** ⑤빈 격자를 안 그린다 ⑥카드 2장 ⑦제목 ⑧노드 수 ⑨**노드 수 없으면 안 쓴다** ⑩미리보기 없으면 빈 칸 문구 ⑪★카드가 **같은 도메인 `/p/`** 로 간다 ⑫실패하면 이유 + [다시 시도]. **콘솔 오류 0**. **★ 뷰어를 복제하지 않았다** — `/p/` 를 nginx 가 앱으로 프록시한다. 뷰어는 내보내기 HTML 생성기와 레이아웃 엔진을 통째로 쓰는데, 복제하면 두 벌이 갈라지고 그것이 곧 e2e255(표가 뷰어에서만 깨진 일) 같은 사고다. **함정 둘 — 둘 다 실측이 잡았다** ⒜두 앱이 다 `/assets/` 를 쓰면 한쪽이 가린다 → vite `base:'/site-assets/'` 로 **주소만** 옮겼다 ⒝vite 는 파일을 dist **뿌리**에 낸다(`assetsDir:'.'`) — `root` 로 두면 404 라 `alias` 여야 하고, `alias` 와 `try_files` 를 함께 쓰면 `$uri` 를 root 기준으로 푸는 판이 있어 **`try_files` 를 뺐다**. **내 기대값이 틀린 것도 하나** — 첫 판정에서 제목을 `grep -c` 로 세어 1을 기대했는데 `<title>`·`og:title` 두 줄이라 2가 나왔다. 지표를 `<div id="root">` 로 바꿨다. **시험 하네스 결함 하나** — `alias` 경로를 치환하지 않아 404 가 났는데 **제품이 아니라 하네스 문제**였다(치환을 더해 해결). CI 에 `홈페이지 빌드 · 타입체크` 잡을 더했다 | dev-server-coolify.md §5.3-A · 27a-paid-publish.md §0.4 ⑵ · apps/site |
| e2e258 | **진열대 — `listed` 칸과 목록 API. 재는 것은 "안 새는가" 다** (2026-09-12 사용자 결정: 퍼블리싱맵 목록을 `www.easymindmap.org` 홈페이지 메뉴로) | 구성: **진짜 PostgreSQL 16**(임시 클러스터 · schema.sql 정본 적재) + **빌드본 API** 3벌(칸 있음 3457 · 칸 없음 3456 · 일부러 깨뜨린 것 3458). **23항목**. **A. 안 새는가 4** — 다섯 경우를 심고(진열+공개 · 진열+비공개 · 진열안함+공개 · 등록취소 · 휴지통 맵) **오직 첫째만** 목록에 뜬다 · 본문(`doc`)을 안 준다 · 노드 수를 준다. **B. robots 3** — 진열 맵 `index, follow` · 진열 안 한 맵 `noindex, nofollow` · 비공개 맵은 조각 자체가 404. **C. 켜고 끄기 10** — 처음엔 꺼짐 · `canSetListed` · 켜면 즉시 목록에 · ★**비공개 맵도 켤 수는 있으나 목록엔 안 뜬다** · 끄면 즉시 빠짐 · `listed` 없으면 400 · 글자로 주면 400. **D. 커서 3** — `limit=3` 으로 8건을 3쪽에 걸쳐 받아 **중복 0 · 누락 0**. ★`published_at` 을 **일부러 같게** 심은 쌍(`pg3`·`pg4`)이 각각 한 번씩 나온다 — 커서에 `publish_id` 를 두 번째 열쇠로 두지 않으면 그 경계의 한 줄이 영영 안 나온다. **E. 칸 없는 서버 3** — `listed` 칸을 **떼고** 다시 띄워서: 목록이 **빈 배열 200**(500 아님) · 공개 맵 본문은 여전히 200 · robots 는 안전하게 `noindex`. **델타 2** — 실제로 적용하고 **한 번 더 적용**해도 오류 없음(멱등), 검증 출력이 **11건 전부 `listed=f`** 를 보여 준다(칸을 더해도 저절로 진열되는 것이 없다). **되돌려 깨뜨리기** — 쿼리에서 `AND p.listed` 한 줄을 빼면 **9건이 샌다**("진열안함+공개" 맵이 목록에 뜬다). **검증에서 겪은 것** — `pkill -f "dist/main.js"` 가 **자기 셸까지 죽였다**(명령줄에 같은 글자가 들어가 exit 144). 패턴을 바꿔야 한다. **내가 만든 문제가 아닌 것** — 이 환경에서 `test:mcp` 의 `스텁: PRO_INSTALLED=false` 1건이 실패하는데, **내 변경을 stash 하고 깨끗이 재빌드해도 같다**(#462 의 시험). CI 에서는 초록이므로 환경 차이로 보고 이 PR 에서 건드리지 않았다 | 27a-paid-publish.md §0.4 ⑶ · api-spec `GET /published`·`PATCH …/publish/listed` · vision.md 도메인 표 |
| e2e257 | **multer 취약점 4건 — 올리는 것만으로는 안 막힌다** (2026-09-12 Dependabot 이 `main` 에서 4건(high 3 · low 1)을 알림) | 구성: **권고의 고친 코드를 직접 읽고**(multer 2.2.0 / 2.3.0 타르볼 diff) 시험을 짰다 — ① multer 단독 4항목 ② **빌드본 + 진짜 NestJS `FileInterceptor`** 4항목. **무엇이었나** — 4건 전부 `multer` 하나다(`@nestjs/platform-express` 가 끌고 온다). 우리 노출은 그중 **2건**: `FileInterceptor('file')` 에 옵션이 없어 **메모리 저장 · `fileFilter` 없음**이라, 디스크 fd 누수(GHSA-qfvm)와 비동기 `fileFilter` 경쟁(GHSA-qvfw)은 해당 없고, **필드 이름**으로 때리는 둘(GHSA-wc9g · GHSA-535w)만 닿는다. **★ 가장 중요한 발견 — 버전만 올리면 안 막힌다.** 2.3.0 은 `fieldArrayIndexLimit` 라는 **손잡이를 주기만 하고 기본값은 `Infinity`** 다. 실제로 쟀다: **2.3.0 + 한도 없음 → ③④ 둘 다 그냥 통과**(2 FAIL). 그래서 `src/common/upload-limits.ts` 를 함께 넣었다. **공격이 진짜인 것도 눈으로 봤다** — 2.2.0 에 `a[99999999]=x` 한 줄(수십 바이트)을 보내니 `req.body` 에 **길이 100,000,000 짜리 배열**이 생겼다(`arrayLen: 100000000`). **잰 것** ①보통 파일 업로드 그대로 ②`tags[2]` 같은 평범한 배열 필드도 그대로 ③거대 첨자 → `LIMIT_FIELD_ARRAY_INDEX` ④깊은 중첩(`a[b]`×40) → `LIMIT_FIELD_NESTING`. **NestJS 를 통과해서도** ①보통 업로드 201 ②**한글 파일명이 그대로**(`회의 정리 자료.txt` 의 latin1 바이트가 UTF-8 원본과 **hex 로 일치** — `attachments.service.ts:170` 의 복원이 2.3.0 에서도 같다) ③거대 첨자는 400 이상. **되돌려 깨지나** — 한도를 빼면 2 FAIL, 2.2.0 으로 내리면 1 FAIL. **함정 2가지** ⑴`npm audit fix` 는 **`@nestjs/core@7.5.5` 로 내리라**고 한다(주버전 강등) — 따르면 안 된다. `@nestjs/platform-express` 는 **최신 12.0.1 도 `multer: 2.2.0` 을 고정**하므로 NestJS 를 올려도 안 바뀐다. `overrides` 뿐이다 ⑵`overrides` 안에 `"//"` 주석 키를 넣으면 npm 이 **`Override without name: //` 로 거부**한다. 설명은 소스에 적었다. **확인하지 못한 것(정직하게)** — 이 컨테이너에 DB 가 없어 `test:schema-degrade` 와 진짜 첨부 업로드 API(`POST /v1/attachments`)는 못 돌렸다. 업로드 미들웨어 자체는 위 ②에서 빌드본으로 태웠고, 나머지는 CI 의 DB 가 덮는다. **남긴 판단** — 거대 첨자 요청이 **500** 으로 나간다(400 이 낫지만 `MulterError` 예외 필터를 새로 두는 것은 이 PR 의 범위를 넓힌다). 막는 것이 목적이고, 정상 사용자는 만나지 않는 경로다 | `apps/api/src/common/upload-limits.ts` · attachments.controller.ts · publish.controller.ts · GHSA-wc9g-mqfw-jrwm 외 3건 |
| e2e256 | **소개가 맵의 목차가 아니라 첫 가지의 본문이었다 — 그리고 카카오톡은 소개를 아예 안 보여 준다** (2026-09-12 사용자가 네이버 블로그에 붙여 본 캡처에서 드러남) | 구성: 빌드본 단위(`test:og`, CI) **26항목**(기존 17 + 8 추가, 3 이동) + **사용자의 진짜 퍼블리싱 맵**으로 결과 확인. **무엇이었나** — 카드에 소개가 뜨긴 떴는데(네이버) **내용이 제목의 되풀이 + 첫 가지의 본문**이었다. 최상위 가지가 **13개**인 맵인데 **한 개도 제대로 안 보였다**. 결함 둘 — ⑴가지의 **본문 전체**를 이어 붙였다(첫 가지에 314자 설명이 딸려 그 하나가 180자를 다 먹었다) ⑵중심 주제를 맵 이름과 **정확히 같을 때만** 뺐는데 맵 이름이 `…가이드)-01` 이라 "다르다"고 판정돼 **제목이 되풀이**됐다. **고친 것** — `headLine()`(가지에서 **이름 한 줄만**, 코드블록을 **먼저** 걷어내 여는 울타리 줄이 이름이 되지 않게) · `echoesTitle()`(한쪽이 다른 쪽으로 **시작하면** 같은 말). **결과** — 같은 맵이 143자 목차가 됐다: `기여 개요와 전체 흐름 · 1단계 — 사전 준비 · 2단계 — 저장소 검토 · 3단계 — 이슈로 제안하기 · 4단계 — 코드로 기여하기 · 5단계 — 브랜치 만들고 수정하기`. **추가 8항목** 가지 본문 안 실림 · 뒤 가지들이 보임 · 울타리 줄이 이름 안 됨 · 코드 뒤의 글이 이름 됨 · 사진 줄 건너뜀 · 꼬리(-01) 붙은 이름 · 반대 방향 · 정말 다르면 그대로. **되돌리면 5개 FAIL**. **시험 3개를 옮겼다** — 줄바꿈·기호 처리를 **가지**로 재던 항목들인데 가지가 이제 한 줄만 쓰므로 뜻이 부딪힌다. 같은 것을 **중심 주제**로 잰다(중심 주제는 여전히 글 전체를 한 줄로 접는다). **★ 코드로 못 고치는 것을 확정했다** — 압축·다듬기를 다 고친 뒤에도 **카카오톡 카드에는 소개가 안 뜬다.** 같은 주소를 **네이버 블로그**에 붙이니 제목·소개·그림이 전부 떴다. **같은 `og:description` 을 네이버는 보여 주고 카카오톡은 안 보여 준다** → 카카오톡의 큰 그림 카드 레이아웃 문제다. **제목이 길어서일 것이라 의심해 `· EasyMindMap` 접미를 떼려다 하지 않았다** — 네이버가 같은 제목으로 소개를 보여 주므로 길이가 원인이 아니다. **재 보기 전에는 고치지 않는다** | 27-publish-share.md §5.6.3·§5.6.4 · og-tags.ts · e2e254 |
| e2e255 | **★ 표가 노드 밖으로 삐져나왔다 — 뷰어와 에디터가 셀을 다르게 쟀다** (2026-09-12 사용자 보고 + 캡처: "URL 을 클릭해 보면 표가 노드 밖으로 뛰어나왔다, edit 화면에서는 정상") | 구성: **진짜 크로미움**(playwright)으로 하네스 페이지를 열고, 그 안에서 `buildStandaloneHtml` 이 만든 뷰어를 iframe 에 띄워 **SVG `getBBox()` 로 잰다**. 데이터는 **사용자가 퍼블리싱한 진짜 맵**에서 표 노드 3개만 뽑아 썼다. **12항목**. **⑴ 열 폭 대조 3** — 같은 브라우저에서 에디터 `layoutMdTable(text, 13)` 의 `colWs` 와 뷰어 격자의 세로선 간격을 **셋 다 정확히 일치**시켰다(`152 208 82` · `119 275 108` · `183 66 246`). **⑵ 박스 넘침 3** — 표 오른쪽이 노드 상자 안쪽 **-15px**(= `PAD_X`). **⑶ 셀 글자 넘침 3** — 셀 글자가 격자를 안 넘는다(-5~-7). **⑷ 마커가 글자로 안 보인다 3** — 백틱·별표를 그리는 셀 **0개**. **되돌려 깨뜨리기** — 사용자가 캡처한 바로 그 표(`대상 | 흔한 위치/파일 예 | 비고`)가 **+44px 넘치고** 마커 보이는 셀이 **5개**로 되돌아온다. **원인** — 표는 **상자 폭을 에디터가 굽고(`pos.w`) 격자는 뷰어가 그린다.** 에디터는 `measureTextApprox(stripInlineMarks(셀))` 로 재는데 뷰어는 `measureText(셀 원문)` 으로 쟀다 — ⒜백틱·별표까지 세고 ⒝노드 본문용 근사라 숫자·대문자 계수가 다르다(0.56 단일 vs 0.62·0.72). **내보낸 HTML 파일도 같은 코드라 똑같이 깨져 있었다**(사용자 질문 "html 내보내기는 이상 없나" — 있었다. 한 수정이 양쪽을 고친다). **검증하며 내가 세 번 틀렸고 셋 다 실측이 잡았다** ⒜뷰어 스크립트 주석에 **백틱**을 써서 템플릿 리터럴이 끊겼다(빌드 실패) ⒝정규식에 `\u3000` 을 썼더니 뷰어에는 **백슬래시가 한 겹 더** 실려 한글이 CJK 로 안 잡혔고 열이 **45%쯤 좁아졌다** → 코드포인트 비교(`isCjkCell`)로 바꿨다 ⒞코드 구간에 **고정폭 글꼴**을 입혔는데 에디터는 그러지 않는다 → 뺐다. **측정 지표도 한 번 틀렸다** — 셀 글자를 고를 때 y 만 보고 x 를 안 봐서 **노드 본문 글줄까지 세고 있었다**(고치기 전후가 똑같이 나와 들켰다). **에디터 기준값도 한 번 틀렸다** — 글자 크기를 12.5 로 넣었는데 실제는 13 이다 | 20-export.md "표가 노드 밖으로 삐져나왔던 일" · exportHtml.ts · mdTable.ts |
| e2e254 | **카드는 떴는데 소개가 안 보였다 — `og:description` 에 줄바꿈·마크다운 기호가 그대로** (2026-09-12 사용자가 카카오톡 실물 확인 중 드러남, e2e253 의 뒷이야기) | 구성: 빌드본 `dist/publish/og-tags.js` 단위 (`test:og`, **CI 에 넣었다**). **17항목**. **무엇이었나** — 압축을 고치자 카드는 떴는데 **소개 줄이 없었다**. 조각을 보니 `og:description` 안에 **줄바꿈이 그대로** 있고 `**코드를 건드리지 않는 기여**` 처럼 **별표까지 실려** 있었다. 노드 글은 사용자가 쓴 **마크다운**인데 다듬지 않고 넣고 있었다. **고친 것** — `oneLine()`: 코드블록 통째 제거 · 사진(`data:` URL) 제거 · 링크는 글자만 · 견출/불릿/인용 기호 제거 · `**굵게**`·인라인 코드 해제 · **모든 공백(줄바꿈 포함)을 하나로**. **①줄바꿈 2** 줄바꿈이 안 남는다 · 줄이 한 칸으로 이어진다. **②기호 8** 별표 없음 · 글자는 남음 · 링크 주소 안 실림 · 견출·불릿·인용 기호 없음 · 그 글자는 남음 · 코드블록 속 안 실림 · 앞뒤 글자는 남음 · 사진 base64 안 실림. **③되돌림 방지 5** 중심 주제가 맵 이름과 같으면 빼고 가지만 · 다르면 앞에 붙임 · 가지 여섯까지 · 빈 문서면 기본 문장 · 180자에서 말줄임. **④조각 전체 2** `og:description` 속성 안에 줄바꿈 없음 · 따옴표 이스케이프 유지. **되돌려 깨뜨리기 — 9개 FAIL**. **일부러 안 한 것** — 기울임(`*글자*`)은 건드리지 않았다. 곱셈 기호나 그냥 별표를 잘못 지울 위험이 얻는 것보다 크다. **단정하지 않은 것** — 카카오톡이 **줄바꿈 때문에** 소개를 감췄는지는 그쪽 파서를 볼 수 없어 모른다. 줄바꿈·기호가 카드 소개로 부적절한 것은 그와 무관하게 참이라 고쳤다 | 27-publish-share.md §5.6.2 · og-tags.ts · e2e253 |
| e2e253 | **★ 링크 카드가 통째로 깨져 있었다 — 조각이 `gzip` 인 채로 `<head>` 에 박혔다** (2026-09-11 사용자가 퍼블리싱 주소를 주어 실측하다 발견) | 구성: **진짜 nginx**(배포 `nginx.conf` 의 `/p/`·`/__og/p/`·`@og_none` 블록을 그대로 · `${API_ORIGIN}` 만 치환) + 배포와 같은 `index.html` + **`Accept-Encoding` 을 존중해 실제로 gzip 하는 스텁 API**. **운영 실측 3 + 로컬 8 = 11항목**. **운영**(사용자의 진짜 퍼블리싱 주소) ①★ `curl --compressed` 로 받아 풀어 보니 `<head>` 안에 **gzip 바이너리 23줄**, `og:title` **0개**, 제목은 `EasyMindMap · Editor` 하나 — **카드가 뜨지 않는다** ②`Accept-Encoding` 없이 받으면 정상(`og:title` 1 · 제목이 맵 이름) ③API 의 `og.html` 을 직접 물으면 `gzip` 요청에 `Content-Encoding: gzip`(659B), 안 주면 평문(2288B) — **API 는 규격대로 행동한다**. **로컬 8항목**(고친 뒤 4 · 되돌린 뒤 4) — `Accept-Encoding` 을 ①없음 ②`identity` ③`gzip` ④`gzip, deflate, br` 로 주며 잰다. **고친 뒤 4/4 정상**, **되돌리면 ③④가 FAIL**(`og:title` 0 · 제목 1개) — 운영 증상과 같다. **원인** — nginx 는 클라이언트의 `Accept-Encoding` 을 **SSI 서브요청에도 그대로** 넘기고, 받은 바이트를 **풀지 않고** 끼워 넣는다. 크롤러는 거의 전부 `gzip` 을 보낸다. **고친 것** — `proxy_set_header Accept-Encoding "";` 한 줄(조각은 2KB 남짓이라 압축 이득도 없다). **왜 e2e221 이 못 잡았나** — 그 시험은 `curl` 로 쟀는데 **`curl` 은 `--compressed` 없이는 `Accept-Encoding` 을 아예 보내지 않는다.** ①②만 재고 ③④를 못 쟀다. **시험이 크롤러처럼 굴지 않으면 크롤러가 겪는 것을 못 본다** — runbook 의 확인 명령에도 `--compressed` 를 박고, 증상별 판정 표를 붙였다. **함정 2가지** ⑴시험용 nginx 설정을 **줄 번호로** 떼어 냈더니 블록이 잘려 `nginx -s reload` 가 실패했고, **nginx 는 옛 설정을 그대로 돌려** "되돌려도 통과" 라는 **가짜 결과**가 나왔다 → 표식으로 범위를 잡고 **중괄호 균형까지 검사**해 멈추게 했다 ⑵nginx 워커가 scratchpad 경로를 못 읽어 `stat() … Permission denied` — `user root;`. **덤으로 확정된 것** — 깨진 채로나마 조각이 들어왔다는 것은 **`API_ORIGIN` 이 제대로 들어가 있다**는 뜻이다(그동안 "정황상" 이라고만 적어 둔 항목) | 27-publish-share.md §5.6.1 · dev-server-runbook §1.5-B-1 · nginx.conf · e2e221 |
| e2e252 | **경로 D 재확인 + 401 이 원인을 세 갈래로 갈라 준다 — 그리고 C·D 차이를 사용자 말로 적었다** (2026-09-11 사용자 질문: "내가 해야 할 ACTION이 정확히 무엇인지 모르겠다 · C·D 차이를 초보자 수준으로") | 구성: **진짜 api-dev 에 직접 POST**(`/v1/mcp` `tools/list`) + 사용자의 실제 claude.ai/code 세션. 시험 코드가 아니라 **운영 서버 실측**이다. **서버 4항목** ①★ 자리표시 `${EMM_MCP_TOKEN}` 을 그대로 보내면 → **"토큰 형식이 아닙니다 … 자리표시(`${...}`)가 그대로"** ②`emm_` 모양이지만 없는 토큰 → **"토큰이 유효하지 않거나 폐기되었습니다"** ③Authorization 헤더 자체가 없음 → **"EasyMindMap 인증이 필요합니다"** — **세 문장이 전부 다르다**(e2e223 이 고친 갈라 주기가 배포본에서 실제로 산다). ④PRM 이 `scopes_supported:["email"]` — `openid` 가 없다(#440 배포 확인, `/v1/health` `commit:8e6f1ec36b4e`). **사용자 실측 1항목** ⑤★ 클라우드 환경에 `EMM_MCP_TOKEN` 을 넣고 **새 세션**을 열자 맵 목록이 정상으로 나왔다 — e2e217 이후 두 번째 확인. **도구 개수 현행화** — `mcp-tools.ts` 는 **6개**를 내보내는데(09-09 `check_items` 추가) 문서 두 곳이 아직 5개였다. 지시문만 고치고 **과거 실측 기록(e2e217·e2e248 의 "도구 5개")은 그대로 두었다** — 그날에는 맞는 수였다. **문서가 산출물이다** — ⑴사용자 가이드에 **§어느 방법을 고르나**(C·D 비교표 + 장단점 + "사원증 게이트 vs 열쇠 복사본" 비유) ⑵2-B 에 **세 조각 그림**(설정 파일·환경 변수·세션)과 위 **401 문장별 원인 표** ⑶mcp-connector §9.2.1 에 개발자용 요약. **여기서 바로잡은 내 말** — 앞서 "C 와 D 중 하나를 고르면 된다" 고 답했는데 **틀린 안내**다: 클라이언트가 정한다(채팅창엔 헤더 칸이 없어 C 뿐, Claude Code 엔 OAuth 흐름이 없어 A·D 뿐). 그리고 "`PUBLIC_APP_URL` 을 넣으세요" 도 **불필요했다** — `publish.controller.ts` 가 `X-Forwarded-Host` 로 대체한다. **확인하지 않은 것** — 이 세션에 붙어 있던 커넥터가 09-08 에 등록한 그것인지. 6개가 잡히는 것은 보았으나, 그 사실만으로 "재등록이 필요 없다" 를 단정하지는 않았다 | user-guide 12 §어느 방법을 고르나·§2-B · mcp-connector.md §9.2.1 · e2e223 · e2e217 · e2e248 |
| e2e249 | **협업 방이 살아 있으면 MCP 쓰기를 거절한다 — B안** (2026-09-09 사용자 결정, [mcp-connector.md](../04-extensions/ai/mcp-connector.md) §9.13) | 구성: 도구 계층 단위(`test/check-items-tool.test.mjs`, 가짜 MapsService + 가짜 `PRO` 계약). **6항목**(기존 24 + 6 = 30). **겪은 일** — 협업맵 "easymindmap 할일" 을 앱에 열어 둔 채 `check_items` 로 12개를 체크했다 → 히스토리 v10 생김 → **4분 뒤 정본에서 사라졌다**. 방(Y.Doc)이 정본을 다시 읽지 않고 자기 상태로 물질화해 덮었다. ①★방 살아 있음 → `check_items` 거절(isError) + "협업 방이 열려 있어 체크할 수 없습니다 … 맵을 닫고 1분쯤 뒤에" ②★저장 0회 · 문서 불변 ③맵 id 로 물었다 ④★`append_to_map` 도 같은 거절("붙일 수 없습니다") ⑤방 없음(비동기 false) → 체크·저장 1회(거절이 영구가 아니다) ⑥계약에 `collabRoomLive` 없음(스텁·옛 유료판) → 진행 ⑦묻다 예외 → 경고 로그 + 진행(협업 판정이 죽었다고 MCP 까지 죽지 않는다). **되돌려 깨뜨리기** — `openForWrite` 의 거절 조건을 `false` 로 바꾸면 **4 FAIL**(①②④ + 저장 수), 되살리면 30/30. 유료 쪽(`CollabRuntime.roomLive` = `rooms.peek(mapId) !== null`)은 타입체크만 — **dev 에서 사용자가 맵을 열어 둔 채 `check_items` 를 불러 거절 문장을 보는 것**이 실물 검증이다. 함정 — 방은 사람이 나간 뒤 60초(idle) 동안도 메모리에 남고 **다시 붙으면 낡은 상태가 살아난다** — 그래서 "연결 0" 이 아니라 "방 존재" 로 판정한다 | mcp-connector.md §9.13 · open-core-boundary.md §4 · e2e245 |
| e2e248 | **★ 경로 C 가 열렸다 — claude.ai 커스텀 커넥터가 실제로 붙었다** (2026-09-08 · MCP 1~4단계 마무리) | 구성: **dev 의 진짜 GoTrue + 진짜 api-dev + 사용자의 진짜 claude.ai 계정**. 흉내가 아니라 **운영 흐름 그대로**다. **결과** — 커넥터가 `연결됨` 이 되고 도구 **5개**가 전부 잡혔다: 문서함의 맵 목록(`list_maps`) · 맵 한 개를 마크다운으로 읽기(`get_map`) · 지금 열어 둔 맵과 선택한 노드(`get_open_map`) · 새 마인드맵 만들기(`create_map`) · 기존 맵의 노드 아래에 가지 붙이기(`append_to_map`). ★ **이 세션에서도 그 커넥터로 `list_maps` 를 실제로 불러 문서함(내 맵 11개 · 공유받은 맵 1개)을 읽었다** — 도구 목록만 본 것이 아니다. **§10.9 가 남긴 "남은 위험"이 사라졌다** — claude.ai 가 스스로 `openid` 를 덧붙이는 클라이언트인가가 마지막 미지수였는데, 동의 화면의 "앱이 요청한 것"이 **`이메일 주소` 하나**였다(`회원 식별` 줄 없음). 우리 PRM 의 `scopes_supported` 를 그대로 따른다. **누르기 전에 토큰까지 직접 때려서 확인했다**(추측으로 두 번 틀린 뒤라 순서를 그렇게 잡았다) — 시험용 공개 클라이언트 + PKCE 로 진짜 인가 코드를 받아 ①교환 **HTTP 200**(어제는 500) ②`id_token` 없음 ③클레임에 `iss` 절대주소 · `aud=authenticated` · **`client_id` 있음**(§10.3 의 audience 대용) · `scope=email` ④그 토큰으로 우리 `/v1/mcp` **200 + 도구 5개**. **판단 하나를 바로잡았다** — "옛 동의 기록 때문에 같은 500 이 재현된다" 고 했는데 **틀렸다**: `oauth_clients` 에는 scope 컬럼이 없고(`oauth_client.go:32~45`), 옛 동의는 `consentCoversScopes` 에서 **자동 승인만** 시키며(`authorize.go:561`), 교환이 보는 scope 는 그 요청의 `authorization.scope` 다(`handlers.go:442`). 삭제 후 재추가가 필요한 **진짜 이유는 claude.ai 가 PRM 을 다시 읽게 하는 것**이다. **함정 2가지 — 둘 다 내 안내가 부정확해서다** ⓐ`URL=…&state=…` 를 따옴표 없이 실행하면 셸이 `&` 에서 잘라 인가 코드가 소모된다 → 진단기를 **URL 을 표준입력으로 받는 스크립트**로 바꿨다 ⓑ인가 주소를 **셸에** 붙여넣으셨다 — 내가 "브라우저 주소창에" 라고 쓰지 않았다. **지시에는 어디에 넣는지까지 적어야 한다** | mcp-connector.md §10.10 · §9.2 ②-C · user-guide 12 §2-C · e2e232 · e2e231 |
| e2e223 | **틀린 진단 고치기 — 자리표시 토큰에 "서버가 OAuth 를 안 열었다" 라고 답했다** (2026-09-06, 이 세션의 커넥터가 실제로 겪었다) | 구성: e2e220 과 같음(단위 + HTTP, 서버 세 벌). 단위 **10항목** + HTTP **14항목** 추가. **무엇이 잘못됐나** — 저장소의 `.mcp.json` 은 `Bearer ${EMM_MCP_TOKEN}` 을 쓴다. 그 환경 변수가 없는 세션에서는 **자리표시 글자가 그대로 전송된다.** e2e220 의 가드는 `emm_` 로 시작하지 않으면 곧바로 OAuth 경로로 보냈고, 그 배포에 `GOTRUE_PUBLIC_URL` 이 없으니 **"이 서버는 OAuth 커넥터가 설정되지 않았습니다"** 라고 답했다 — 사용자가 할 일은 **환경 변수 한 줄**인데 **서버 설정을 보라고** 가리키는 안내다. **고친 것** — `looksLikeJwt()` 로 모양부터 가른다: `emm_` 도 아니고 JWT(점 두 개로 갈린 세 조각)도 아니면 그것은 OAuth 이야기가 아니라 토큰이 잘못 들어온 것이다. **단위** ①진짜 JWT 모양을 가린다 ②★자리표시 `${…}` ③`Bearer ${…}` ④점 없음 ⑤조각 둘·⑥넷 ⑦빈 조각 ⑧base64url 밖 글자 ⑨공백 ⑩빈 문자열. **HTTP**(자리표시·`emm`·`paste-your-token-here` 셋으로) ⑪401 이다 ⑫★**"OAuth 커넥터가 설정되지" 라고 말하지 않는다** ⑬★"토큰 형식이 아닙니다" 로 짚는다 ⑭자리표시를 의심하라고 말한다 ⑮★**JWT 인데 OAuth 를 안 켠 경우에는 "서버 탓" 이 맞다**(그 진단은 그대로 둔다). **되돌려 깨지는 것까지 확인** — 갈라 주기를 빼면 **HTTP 7항목 FAIL**. **회귀**: 스모크 40/40 · MCP 단위 188 · OAuth HTTP 37 · 물러남 21 · table-ready 17 · 키 9/9 · vault 통과. **왜 이 항목이 따로 있나** — 같은 부류를 이 세션에서 세 번째 고쳤다(e2e196 죽은 `42P01`, e2e220 401→500, 이번). **오류를 주는 것과 옳은 원인을 짚는 것은 다른 일이다** | mcp-connector.md §10 · e2e220 · e2e196 |
| e2e222 | **"emm 으로 작성해 줘" · 템플릿 ID(TP·PT…) · 오류 → 절차 노드 아래 해결 + 내장 사진(data URL)** (2026-09-06, e2e217 다음 · 사용자 시나리오 "wordpress 설치 절차 → 3단계 오류 → 해결 방법을 그 노드 아래에") | 구성: 단위(파서 tsx · 빌드본 API · 프런트 tsx) + 진짜 PostgreSQL 16 + 빌드본 API(:3401) + Claude Code 2.1.261(`claude -p`, sonnet, stream-json 으로 도구 호출 확인) + 진짜 Chromium(vite :5199, Guest 진입 뒤 `loadMap`). **단위 +50 · 대화 3 · 렌더링 1 = 54항목**(단위 합계: 파서 `inline-images` 10 · `declaration` +9 · API `test:mcp` 188 PASS(+28) · 프런트 `emmDeclaration` 28(+5)). **단위** ①`expandTemplateId`: TP/pt/공백/긴 이름 그대로/모르는 값 그대로/undefined · ID 전부 두 글자 대문자 · 값 유일 · 파서는 ID 를 해석하지 않고 문자열 그대로 ②API `resolveTemplateName` ID(TP·pt·HR·KB·TM·rb) · 모르는 ID 거절 문장에 **한글명 (ID · 영문명)** 과 ID 목록 · 선언 `template: PT` · `levels layout: hr` · `templateFor` 인자/선언 ID ③프런트 `resolveDeclaration` ID 5(API 와 같은 기대값) ④파서 `![](data:image/*)` → 노드 사진(http 와 같은 규칙) · `data:text/*` 는 아님 · 상대 경로는 예전대로 아님 · 대체 텍스트 없으면 이름 "사진" ⑤API `image-size`: 진짜 1×1 PNG · PNG 1920×1080 · GIF · JPEG(SOF) · 깨진 것 null · **폭 640 상한 비율 유지**(1920×1080→640×360) · `node` 배치에서 사진 문단은 **자식 노드**(이름=대체 텍스트) · 2.5MB 초과 거절 · http 사진은 자리표시 그대로. **대화** ⑥★ "wordpress 설치 절차를 **PT 템플릿으로 emm으로** 작성해줘" → `create_map(template:"PT")` 1회(2턴), DB editor `process-tree-right` + levelLayouts `[null, tree-right×4]`, 5단계 견출 + 코드블록 자식 ⑦★ 오류 원문(코드블록) + "emm 맵의 3단계 절차 노드 아래에" → `list_maps` → `get_map` → **`append_to_map(parent:"3단계 MySQL 설치")`**(5턴), 오류·원인·해결 가지, 노드 13, v2 ⑧★ 4KB 캡처 파일 경로 + "사진도 넣어 줘" → `base64 -w0` → `append_to_map(parent:"3단계 MySQL 설치 > 오류: …", markdown 5.6K자 data URL)`(6턴), 사진 노드 "오류 화면 캡처" id `mcp-…`, **w×h 240×48 실측**(자리표시 아님), v3 — AI 가 "원인·해결은 이미 있어 사진만 보강" 이라고 스스로 판단. **렌더링** ⑨Guest 진입 → `loadMap` → SVG `<image href="data:image/png…">` 142×28(비율 5:1 유지) 이 `mcp-…` 노드 안에 그려짐, 노드 26. **되돌려 깨지는 것까지** — JPEG 크기 반환의 키 순서(h,w)가 기대(w,h)와 달라 FAIL → 고침. **실측 한계 2** — ⑴38KB(51K 자)·22KB(30K 자) 캡처는 AI 가 base64 를 **다시 써 넣는 데** 900초를 넘겨 끝내지 못했다(도구 인자는 모델이 글자로 출력한다) → 지시문에 "수십 KB 넘는 캡처는 앱에서 Ctrl+V 로 붙여 넣으라 안내" 를 넣고 매뉴얼에 제약으로 적었다 ⑵첫 시험은 엉뚱한 사진(다른 맵 화면)을 줬더니 AI 가 "MySQL 오류 화면이 아니다" 며 되물었다(옳은 행동) — 진짜 오류 화면을 Chromium 으로 그려 다시 했다. 함정 — `claude -p --allowedTools "a,b" "프롬프트"` 는 프롬프트가 allowedTools 에 먹힌다 → stdin 으로 넘긴다 · `pgrep -f` 패턴이 같은 줄의 다른 명령(`node dist/main.js`)과 맞아 **자기 셸을 죽였다**(두 번째) → 종료와 시작을 다른 호출로 · 콘솔 오류 1 은 샌드박스 프록시(`ERR_TUNNEL_CONNECTION_FAILED`, 외부 폰트)로 우리 것 아님 · **번호** — 리베이스해 보니 main 에 e2e220 행이 둘(OAuth · 링크 카드)이고 152차도 둘이라 CI 가 빨간불이었다 → 나중에 병합된 링크 카드를 e2e221·153차로, 이 열은 e2e222·154차로 | mcp-connector.md §9.7 · §9.11 · emm-spec §3.4·§3.7 · api-spec 40a · user-guide 12 · e2e216 |
| e2e226 | **닫지 않은 ```emm 블록 — 첫 견출 앞에서 닫힌 것으로 본다** (2026-09-07, 사용자 보고: `test.md`·`test1.md` 불러오기가 "구조를 찾지 못했습니다" / 루트 하나 + 코드 노트) | 구성: 파서 단위(tsx) + 적합성 코퍼스 + API 빌드본 `test:mcp` + 프런트 type-check·unit. **단위 11 · 코퍼스 13 · 회귀 2벌**. **재현** — 보고된 두 파일은 바이트가 같았다(105B, CRLF): ```` ```emm ```` 을 열고 **닫지 않은 채** `template: PT` 다음에 `# 시험`·`## 가지…` 가 이어진다. CommonMark 대로면 닫지 않은 펜스는 문서 끝까지 코드 → 견출 0 → 맵 null("구조를 찾지 못했습니다", 보고 B). `# 시험` 이 펜스 **앞**에 있던 변형은 루트 하나 + 나머지 전부 코드 노트(보고 A, 화면의 1 노드·CODE 노트가 그것). 둘 다 사용자 실수지만 결과가 조용히 이상해서 파서를 너그럽게 했다. **단위**(`declaration.test.ts` ⑤) ①A 선언은 읽힌다(PT) ②★ A 맵이 만들어진다 — 루트 `시험`, 가지 `가지 하나(2)`·`가지 둘(1)` ③선언은 루트 코드 노트에 `template: PT` 만 ④★ B(`# 시험` 먼저 + 닫지 않음) 가지가 살아난다 ⑤B 코드 노트에 선언만(견출 앞 빈 줄은 뺀다) ⑥CRLF 도 같다 ⑦**bash 펜스 안 `# 주석` 은 견출이 아니다**(닫힌 펜스 → 루트 코드 노트, 가지는 펜스 뒤 하나) ⑧닫지 않은 bash 펜스는 예전대로 끝까지 코드(가지 0, 견출이 코드 노트 안) — 규칙은 `emm` 정보 문자열에만. `readDeclaration` 도 같은 자리에서 끊는다(`## 가지: 값` 을 키로 오인하지 않게). **코퍼스** 13/13 · API `test:mcp` 188 · 프런트 type-check·unit 통과 · 파서 나머지 5벌 통과 | emm-spec §3.7 규칙 · user-guide 12(바른 형식) · e2e222 |
| e2e233 | **문서함 표 — 관리 열이 넘쳐 첨부 용량과 붙고, 협업맵 줄의 아이콘이 어긋난다** (2026-09-07 사용자 보고, 화면 캡처 2장) | 구성: 진짜 PostgreSQL 16 + 빌드본 API(`AUTH_MODE=supabase`) + vite + 진짜 Chromium(시험 JWT 로 로그인, 맵 18개 중 1개를 `kind=collab` 으로). **원인** — 관리 열 106px 에 버튼 6개(28×6 + 4×5 = 188px)가 들어가 **가운데 정렬로 양쪽에 삐져나와** 첨부 용량 숫자와 붙었고, 협업맵 줄은 퍼블리싱 버튼이 없어 5개(160px)라 가운데가 14px 달랐다. 생성일·수정일은 원래 같은 오른쪽 선이었다(넘친 버튼 때문에 어긋나 **보였다**). **고침** — 열을 196px 로(왼쪽 여백 8 포함), 협업맵 줄에는 퍼블리싱 자리(28px)를 빈 칸으로 둔다. pro `MembersTip` 감싸개 span 을 inline-flex 로(인라인 span 의 줄 상자가 협업맵 줄만 높이던 것). **측정 8**(`browser-align.mjs`, 18줄 전부) ①ⓘ 버튼 x 가 모든 줄에서 **1801 하나**(협업맵 5개 줄 포함) ②✏ x 1897 하나 ③첨부 용량 오른쪽 선 1785 → ⓘ 왼쪽 1801, **간격 16px**(예전엔 겹침) ④생성일 오른쪽 선 1363 하나 ⑤수정일 1479 하나 ⑥줄 높이 42 하나 ⑦마지막 버튼 오른쪽 1989 ≤ 뷰포트 2000 ⑧콘솔 오류는 샌드박스 프록시(`ERR_TUNNEL_CONNECTION_FAILED`) 2건뿐. 캡처 `browser-align.png`. 프런트 type-check 통과. **확인하지 못한 것** — pro 감싸개(inline-flex)는 공개판 stub 이 children 을 그대로 돌려줘 로컬에서 그려지지 않는다 → pro-dev 배포 뒤 협업맵 줄 높이를 눈으로 | MapBrowser.tsx · pro ui/MembersTip.tsx |
| e2e234 | **다중 선택 뒤 크기 핸들 하나로 선택된 노드 전부를 같은 크기로** (2026-09-08 사용자 요청: 드래그로 여럿을 고르고 우하단 모서리를 끌면 하나만 바뀌었다) | 구성: vite + 진짜 Chromium(Guest 진입 → `loadMap`), 스토어로 `multiSelectedIds=[a,a1,b]` 를 두고 `a` 의 핸들에 pointerdown/move/up. **7항목** ①핸들은 선택된 a·a1·b 에만 보이고 c 에는 없다 ②★ a 의 핸들을 끌자 **a·a1·b 셋 다 270×76**(같은 값) ③선택 안 한 a2·c 는 그대로(null) ④★ 되돌리기 **한 단계**에 셋 다 자동 크기로(`updateNodesSize` 가 set 한 번) ⑤핸들 더블클릭 → 셋 다 자동 크기 ⑥단일 선택 때는 예전과 같이 그 노드만(`resizeTargets` 가 `[n.id]`) ⑦프런트 type-check. **구현** — `documentStore.updateNodesSize(ids, size)`(공통 `withManualSize`), `NodeRenderer` 의 핸들이 `multiSelectedIds.includes(n.id) && length>1` 이면 전부에 적용. **함정** — 합성 PointerEvent 로는 `setPointerCapture` 가 "활성 포인터 없음" 을 던진다(실제 마우스에서는 안 남) → 시험의 pageerror 2건은 그것이고 상태 갱신은 그 앞줄에서 끝나 결과에 영향 없음 | 03-노드-편집 "노드 크기 조절" |
| e2e235 | **다중 노드 추가(Ctrl+Space) — 스페이스·Tab 들여쓰기가 하위 노드** (2026-09-08 사용자 요청: 발표 목차 33줄을 붙여 넣으면 전부 같은 층으로 들어갔다) | 구성: 프런트 단위(tsx) + vite + 진짜 Chromium(Guest 진입 → `loadMap` → 스토어로 `새 노드` 선택 + 창 열기 → textarea 에 붙여 넣기 → Tab → Ctrl+Enter). **단위 11 · 브라우저 5 = 16항목**. **단위**(`outlineLines.test.ts`, CI `test:unit`) ①사용자 목차(2칸 + `- `) → 최상위 셋, 들여쓴 줄은 바로 위의 자식, **번호는 남기고 불릿만 뗀다**, 전체 8 ②들여쓰기 폭은 상대적 — 4칸·탭(4)·8칸·2칸 섞여도 `[a,[b,[c,[d]],e]],f` ③첫 줄이 들여쓰여도 최상위 · 빈 줄 무시 · `•`·`+`·`*` 불릿 · 불릿만 있는 줄은 버림 · 빈 글 ④들여쓰기 없는 예전 입력은 전부 형제(호환). **브라우저** ⑤창 아래 "8개 노드"(하위까지 셈) ⑥★ Tab 을 누르면 포커스가 안 빠지고 그 줄 앞에 두 칸(`"  31. …"`) ⑦★ Ctrl+Enter → `새 노드` 아래에 `I/II/III` 셋, 각각 아래에 `10·11`·`20·21`·`30·31` ⑧창이 닫힌다 ⑨콘솔 오류 0. **구현** — `utils/outlineLines.ts`(`parseOutlineLines`·`countOutline`) + `documentStore.addChildOutlineBulk`(트리를 만들어 `appendChildren` 규칙 — 색·스타일·층별 레이아웃 — 을 그대로 탄다) + 대화상자 안내문·자리표시·Tab/Shift+Tab. 예전 `addChildNodesBulk` 는 남겨 둠(다른 호출 없음). **되돌려 깨지는 것까지** — 불릿 뒤 공백을 필수로 하니 `-` 만 있는 줄이 노드가 됐다(FAIL) → `(?:\s+\|$)` | 03-노드-편집 "여러 노드 한 번에 추가" · e2e234 |
| e2e236 | **다중 선택 드래그 이동 — 고른 노드 전부를 같은 자리로 · 상위(부모)로 붙이기는 1개만** (2026-09-08 사용자 요청: 여러 노드를 골라 하위/형제 자리에 끌어 놓으면 하나만 옮겨졌다) | 구성: 프런트 단위(tsx) + vite + 진짜 Chromium(Guest 진입 → `loadMap` → 스토어로 다중 선택 → **진짜 PointerEvent** 로 노드를 끌어 놓기). **단위 18 · 브라우저 7 = 25항목**. **단위**(`stores/moveNodesRelative.test.ts`, CI `test:unit`) ①`topLevelSelection` — 다른 고른 노드의 자손·루트·중복·없는 id 제거, 문서 순서 ②하위로 셋 다 순서대로(`C1,A1,A2(A2a),B1`), 원래 자리는 비고, **undo 1단계**로 원상 ③형제 앞/뒤 순서 유지, 루트 직계 옆이면 새 브랜치 + 대상 side 상속 ④상위로 붙이기 — 여럿이면 `parent-multi` 거부·맵 그대로·히스토리 0, 한 개면 됨, 부모+자손을 같이 골라도 최상위 하나면 허용 ⑤대상이 고른 노드의 자손이면 `into-self`, 빈 목록 `none`, 단일 `moveNodeRelative` 회귀(child · 자기 자손 거부). **브라우저** ⑥a1·a2·b1 을 골라 c 안쪽에 놓기 → `c(c1,a1,a2(a2a),b1)`, 끌 때 배지 "3개 이동", 되돌리기 한 번에 원상 ⑦a1·a2 를 b1 위쪽(앞 형제)에 → `b(a1,a2(a2a),b1)` ⑧★ a1·b1 을 c1 의 상위 존(루트 쪽 바깥)에 → 호버 중 주황 배지 "상위로 붙이기는 1개만 가능", 놓으면 안내 메시지(`canvas-notice` "한 개의 노드만 가능합니다 — 지금 2개") + 맵 그대로 + 히스토리 0 ⑨단일 선택은 상위로 붙이기 그대로(`c(a1(c1))`) ⑩부모+자손(a2·a2a)+b1 함께 → 한 번에 `c(c1,a2(a2a),b1)` ⑪옮긴 뒤 다중 선택 유지. **구현** — `documentStore`: `moveNodeRelative` 본체를 순수 `applyMoveRelative` 로 뽑고 `moveNodesRelative(ids, target, position)` 추가(한 set = undo 1단계, `after` 는 뒤집어 넣어 순서 유지, 하나라도 실패하면 전부 안 옮김) · `Canvas`: `dragIdsFor` — 다중 선택 중 하나를 끌면 전부, `findDropZone` 이 고른 노드 전부의 서브트리를 제외, 고스트 "N개 이동" 배지, 상위 존은 경고색 바 + 배지, 놓으면 `notifyPaste` 안내. **주의(검증 중 배운 것)** — 방사형·양쪽에서 브랜치가 왼쪽에 놓이면 상위 존은 노드 **오른쪽**(루트 쪽)이다 · vite 를 띄운 채 파일을 고치면 `import('/src/…')` 가 HMR 인스턴스와 갈라져 스토어를 바꿔도 화면이 안 바뀐다 → vite 재시작 | 03-노드-편집 "여러 노드를 한꺼번에 옮기기" · e2e234 |
| e2e237 | **협업 중 글자가 두 번 들어간다(`III. III. 해결방안` · `해결방안방안`) — 하트비트의 통째 다시 읽기가 원인** (2026-09-08 실사용 보고: 협업맵에서 참가자가 노드 글자를 치면 가끔 앞말이나 뒷말이 겹쳐 들어갔다. 화면에는 "다른 곳(Windows 11)에서 이 맵을 갱신했습니다 — 화면을 새로 읽었습니다" 가 떠 있었다) | 구성: **두 클라이언트 재현 하네스**(node + 진짜 유료 `ui/client.ts`·`ydoc-browser.ts`·`emm-flat.ts` + 메모리 방(Y.Doc 중계, `makeSocket` 이음매) + 코어 `loadMap` 을 흉내 낸 "스토어 통째 갈아 끼우기") + 프런트 단위(tsx). **재현 2 시나리오 · 단위 9 = 11항목**. **원인** — 코어 하트비트(2026-09-05, MCP 덧붙임을 보여 주려고 추가)는 서버 `updatedAt` 이 앞서면 `refreshFromServer` 로 화면을 통째 다시 읽는다. 협업맵은 방이 **5초마다 정본을 물질화**해 `updated_at=NOW()` 를 찍으므로 그 조건이 계속 참 → 모든 참가자가 5초마다 **낡은 정본**을 스토어에 갈아 끼운다 → 협업 클라이언트 `fromScreen` 이 정본과 `base` 의 차이를 **내 편집**으로 CRDT 에 밀어 넣는다: 확정 직전 정본이면 방금 확정한 글자를 **지우고**, 두 화면이 같은 물질화를 거의 동시에 읽으면(각자 base 가 "" 인 채) 같은 삽입이 **두 번 합쳐진다**. **재현** — 노드 x 에 A 가 `III. `→`해결`→`방안` 을 한 마디씩 확정할 때마다 ⓐ B 가 확정 직전 정본으로 다시 읽기 → 방·두 화면 모두 그 말이 **지워진다** ⓑ A·B 가 물질화 ① 을 거의 동시에 다시 읽기 → **두 번 들어간다**. 결과 `III. III. 해결해결방안방안` — 사용자가 본 두 모양(`III. III. …`·`…방안방안`)이 그대로 나온다. 다시 읽기를 없애면 `III. 해결방안`. **고침** — `services/cloud/heartbeatRefresh.ts` `heartbeatRefreshPlan(r, known, collabDriving)`: 협업이 몰고 있으면 `'follow'`(시각만 `link`), 아니면 예전대로 `'refresh'`. `refreshFromServer` 에도 `isCollabDriving` guard. **단위 9** — ①새롭고 협업 아님 refresh ②새롭고 협업 중 follow ③같은 시각 none ④서버가 더 오래됨 none ⑤held=false 면 새로워도 none ⑥아는 시각 없음 none ⑦응답 없음 none ⑧updatedAt 없음 none ⑨held=true 는 평소와 같다. **한계(정직하게)** — 브라우저 두 대 + 진짜 협업 서버로는 보지 못했다(유료 모듈을 로컬에 심는 비용). 재현은 클라이언트 코드 그대로에 방만 메모리로 바꾼 것이라 원인·고침의 논리는 같지만, 실물 확인은 pro-dev 에서 사용자가 해야 한다. 하네스 `scratchpad/collab-repro/repro.mts`(커밋하지 않음) | 14-save.md · mcp-connector.md §9.8 ③ · 27-sync-model.md §6 · e2e211 |
| e2e238 | **아바타 글자 = 이름 첫 자 · 계정 프로필 창(이름·이메일·휴대폰, 이름 수정)** (2026-09-08 사용자 요청: 아바타가 이메일 첫 글자였고 '계정 프로필' 은 준비 중이었다) | 구성: 프런트 단위(tsx) + 로컬 PG16 + 진짜 API(:3401, `AUTH_MODE=supabase`, HS256 JWT 를 직접 서명) + vite + 진짜 Chromium(`emm.auth` 를 심어 로그인 상태로 진입). 프로필은 `PUT /account/profile` 로 미리 `김영수 · +82 01012345678` 을 넣었다. **단위 13 · 브라우저 14 = 27항목**. **단위**(`utils/profileName.test.ts`, CI `test:unit`) — `displayNameOf` 이름>이메일>'나' · `avatarInitialOf` 한글 성명은 성, 로마자는 첫 자 대문자, 없으면 이메일 첫 글자, 그것도 없으면 `·` · `formatPhone` +82 11자리 3-4-4 · 앞 0 빠진 값 · 10자리 3-3-4 · 다른 나라 `+1 …` · 없으면 null · 하이픈 섞여도. **브라우저** ①아바타 글자 `김` ②아바타 title `김영수 — e2e@local.test — 010-1234-5678 — 계정 메뉴` ③메뉴 머리에 이름(굵게) + 이메일·휴대폰 줄, 머리 hover title 에 이메일·휴대폰 ④계정 프로필 창: 이름 입력값 `김영수` · 이메일 · 휴대폰 `010-1234-5678` · 안 바꿨으면 [이름 저장] 비활성 ⑤빈 이름 저장 → "이름을 입력해 주세요." ⑥`박민준` 저장 → 아바타가 곧바로 `박`, 버튼 다시 비활성 ⑦새로고침 뒤에도 `박`(서버 `users.full_name`) ⑧콘솔 오류 0. **구현** — `stores/profileStore.ts`(로그인 뒤 `/account/profile` 한 번 읽음, 멱등 `load`, 계정 바뀌면 비움, 실패해도 `loaded=true`) · `components/account/AccountProfileForm.tsx`(이름만 수정 — 서버가 성명·휴대폰을 함께 받으므로 지금 휴대폰을 그대로 실어 보낸다) · `UserMenu` 아바타·title·머리·창 · 가입 직후 `setProfile` 로 스토어 갱신. **협업 이름표(유료 `@pro`)** 는 이 스토어를 읽어 이메일 대신 이름을 쓴다 — 그쪽 검증은 pro 카탈로그 | 01-시작하기 "계정 프로필" |
| e2e239 | **드롭존을 실제 배치 기하로 — 레이아웃 7종 × 네 변** (2026-09-08 사용자 보고: 트리·오른쪽 맵의 진행트리 줄 아래 2단 노드 왼쪽에 놓으면 형제가 아니라 하위로 붙고, 하위/상위 존이 안 보였다) | 구성: 프런트 단위(tsx) + vite + 진짜 Chromium(Guest 진입 → `loadMap` → **진짜 PointerEvent** 로 끌어 놓고 결과 트리로 관계 판정 + 표시된 바의 변). **단위 16 · 브라우저 68 = 84항목**. **단위**(`editor/canvas/dropGeometry.test.ts`, CI `test:unit`) — 방사형 오른쪽/왼쪽 · 트리 아래 · 진행트리 · 계층형 · 개요형(형제 있음/외동) · **사용자 맵 구조**(진행트리 줄 아래 개요형 — 목차(정)·그 자식·목차(김)의 외동) · 시간배치 위 스택 · 루트는 어디든 하위 · 가장 많이 벗어난 변 하나. **브라우저** — ①~⑧ 사용자 맵 구조: 목차(정) 왼=이전·오른=다음·위=상위·아래=하위, 그 자식(배경) 왼=상위·오른=하위·위=이전·아래=다음, 바도 그 변에 ⑨~ 순수 레이아웃 6종(`radial-right`·`radial-bidirectional`(왼쪽 가지는 좌우 반전)·`hierarchy-right`·`tree-down`·`process-tree-right`·`tree-right`·`timeline`(위 축·위 스택·아래 축)) × 대상 2~3 × 네 변 = 60. **68/68**. **되돌려 깨뜨리기** — 옛 `Canvas.tsx` 로 같은 68 → **61/68**: 목차(정) 네 방향(왼→상위, 오른→하위, 위/아래→다음)이 사용자 보고 그대로, 시간배치 스택 3. **구현** — `dropGeometry.ts` `zoneAxesFor`(같은 쪽 형제로 형제 축 · 자식 무게중심 · 겹치면 수직 축) · `zoneAt`(가장 벗어난 변) — 판정과 바 그리기가 같은 함수. **검증에서 배운 것** — 형제 사이 틈이 10px 남짓이라 12px 밖에 놓으면 옆 형제 박스 **안**이 된다(하위로 판정) → 6px 로 놓았다. 방사형·양쪽은 두 번째 가지가 왼쪽으로 가고, 시간배치는 첫 가지가 **위**로 간다 — 기대값을 실제 배치로 맞췄다 | 03-노드-편집 "노드 이동" 레이아웃 표 · 02-node-editing.md "드롭존은 실제 배치 기하로" · e2e236 |
| e2e240 | **계정 프로필 — 휴대폰도 수정 · 읽기 실패 안내 · 가입 대기 프로필** (2026-09-08 사용자 보고: 가입 때 넣은 이름·휴대폰이 계정 프로필에 비어 있었다) | 구성: e2e238 과 같다(로컬 PG + 진짜 API + JWT + Chromium). **11항목**. **원인 추정** — 메일 확인이 켜진 서버는 가입 직후 세션을 주지 않아 `saveProfile` 차례가 오지 않았다(SignupForm: `!signedIn` 이면 return). ①★ `emm.pendingProfile`(가입 때 적어 둔 성명·휴대폰, 이메일 대소문자 무시)이 있고 서버 성명이 비어 있으면 **첫 로그인에 저장** → 아바타 `가` ②대기 항목은 지워진다 ③서버 값 `가입자·+82·01099998888` ④창에 이름·국가번호·휴대폰(`010-9999-8888`) ⑤안 바꾸면 저장 비활성 ⑥휴대폰만 바꿔도 저장 가능 ⑦저장 오류 없음 ⑧서버 휴대폰 갱신 ⑨아바타 title 에 새 번호 ⑩★ `GET /account/profile` 이 500 이면 "등록되지 않음"이 아니라 **⚠ 읽지 못했습니다 — 이유** ⑪그때 아바타는 이메일 첫 글자. **한계(정직하게)** — 사용자의 dev 계정이 왜 비었는지는 데이터를 못 봐 확정하지 못했다. 이 고침은 ⑴앞으로의 가입은 잃지 않게 ⑵비어 있는 계정은 스스로 채울 수 있게 ⑶읽기 실패면 이유를 보이게 — 세 길을 다 연다 | 01-시작하기 "계정 프로필" · e2e238 |
| e2e241 | **협업맵은 409 STALE 에 연결을 끊지 않는다 · 성명 규칙(한글·영문 2자 이상)** (2026-09-08 사용자 보고: 협업맵을 고치다 [저장]을 누르니 새 이름을 묻고, [맵 닫기]는 "서버에 저장한 적 없음" — 저장 없이 닫고 다시 열면 맵은 살아 있었다. 서버 재배포 직후였다) | 구성: vite + Chromium 안에서 `handleStaleConflict` 를 **직접 호출**(모듈 그래프를 한 번에 import 해 스토어를 심는다 — `import.meta.env` 때문에 node 로는 못 돈다) + 로컬 API(성명 규칙) + 프런트 단위(tsx). **직접 호출 10 · UI 3 · API 5 · 단위 7 = 25항목**. **원인** — 재배포로 협업 소켓이 끊기면 `setCollabDriving(null)` 로 자동저장이 되살아나고, 끊긴 사이 친 편집을 REST 로 올리다 방의 물질화에 밀려 409 STALE → `handleStaleConflict` 가 **연결을 끊었다**(MCP 덧붙임용 규칙). 방이 정본이라 다시 열면 맵이 살아 있던 것. **고침** — 협업맵(`cloudKind==='collab'`)이면 초안만 적고 REST 저장을 **보류**(`staleCollabHold`), 다시 붙으면(`setCollabDriving(mapId)`) 해제. **직접 호출** ①협업맵: `cloudMapId` 유지 ②문서 출처 유지 ③"다시 연결되면 자동으로 합쳐집니다" 안내 ④오류 배너 없음 ⑤배지 dirty ⑥단독맵(대조군): 연결 끊음 ⑦출처 비움 ⑧"먼저 바꿔서" 오류 ⑨unsaved ⑩다른 맵 id 는 무시. **UI**(문서 응답의 `kind` 를 `collab` 으로 바꿔 열고 PUT 을 409 STALE 로 고정) ⑪첫 저장 시도 PUT 1 ⑫보류 중 두 번째 편집·저장 시도에 PUT 0 ⑬[저장]을 눌러도 "맵 저장"(새 이름) 창이 뜨지 않는다. **성명 규칙**(사용자 결정: 한글 또는 영문 대소문자 2자 이상, 글자 사이 공백만) — API `PUT /account/profile` `홍`→400 · `홍길동1`→400 · `ㅎㄱ`→400 · `홍 길동`→200 · `John Doe`→200; 단위 `nameProblem` 7(한글 2자·영문 공백·한 글자·숫자·빈 값·공백은 안 셈·자모). 가입 폼·계정 프로필 창도 같은 규칙. **한계** — 진짜 협업 소켓 끊김·재접속으로는 보지 않았다(재접속 뒤 resync 는 pro-e2e14·15 가 덮는다) | 14-save.md "협업맵은 409 STALE" · 01-시작하기 "성명 규칙" · e2e237 |
| e2e242 | **서브트리 오버라이드 뒤 다음 가지가 수천 px 밀린다 — 크기 변화를 레벨마다 길목 서브트리로 민다** (2026-09-08 사용자 보고: 트리·오른쪽 맵의 발표순서(진행트리) 밑 목차 여섯이 개요형인데 발표 슬라이드가 한참 아래에. "맵 배치 버튼을 두면?" 제안 — 자동 배치는 그릴 때마다 새로 계산하므로 버튼은 같은 답을 낼 뿐, 계산을 고쳤다) | 구성: vite + 진짜 Chromium(Guest 진입 → `loadMap` → 모든 노드 박스를 재어 **겹침 수**와 **다음/이전 가지까지의 틈**). **재현 2 + 조합 10 × 2(옛/새) = 22항목**. **원인** — `propagateDelta` 가 오버라이드 노드 **하나의** bbox 변화를 조상 체인 **모든 레벨**에 그대로 적용했다. 형제가 가로로 나란한 부모(진행트리) 밑에 개요형 자식이 셋이면 셋이 각각 자란 만큼이 루트 레벨 다음 형제에 **세 번 더해진다**. **재현** ①순수 개요형: 다음 가지까지 18px ②발표순서=진행트리 + 목차 3개=개요형: **622px**(옛) → **18px**(새). **조합 10**(루트 × 가지 오버라이드 × 안쪽 오버라이드: 트리오른쪽·방사형·방사형양쪽·진행트리·계층형·트리아래 × 진행트리·개요형·방사형·계층형·시간배치) — 새 코드 **겹침 0 · 틈 = 그 레이아웃 기본 간격**(트리오른쪽 18 · 방사형 62 · 계층형 12 · 진행트리 x28 · 트리아래 x172). 옛 코드 같은 조합: 겹침 0 이지만 안쪽 오버라이드가 있는 셋에서 **622·666·616px**. **구현** — `SubtreeStrategy`: `ChainLevel.pathNode`(그 레벨의 길목 노드) · `propagateByLevels` — 바꾸기 전에 레벨마다 길목 서브트리 bbox 를 재 두고, 바꾼 뒤 **깊은 레벨부터** 다시 재어 정말 커진(줄어든) 만큼만 민다. **한계** — 겹침은 박스 기준(연결선은 안 봤다) | 08-layout.md "서브트리 오버라이드의 크기 변화" · 04-레이아웃과-보기 "가지마다 다른 레이아웃" |
| e2e243 | **선택 노드 하위 모두 펼치기/접기 — 도구 `⊞`/`⊟` + `Alt+=`/`Alt+-`** (2026-09-08 사용자 요청: 큰 맵에서 보던 가지만 펼치고 접기) | 구성: 프런트 단위(tsx) + vite + 진짜 Chromium(Guest 진입 → `loadMap` → 노드 클릭·도구 버튼·키보드). **단위 7 · 브라우저 8 = 15항목**. **단위**(`stores/subtreeCollapse.test.ts`, CI `test:unit`) ⓪시작은 자식 있는 노드 전부 접힘 ①A 하위 펼치기 — B 그대로 ②A 하위 접기 — **A 자체는 편 채** 자손만 접힘(직계 자식은 보인다) ※ **2026-09-21 뒤집힘** — 지금은 A 자신까지 접는다(e2e289). 이 줄은 그때의 기록이다 ③여러 노드 한 번에 ④루트·빈 목록 무시 ⑤잎을 골라도 오류 없음 ⑥보기 전용이라 되돌리기 이력 0. **브라우저** ⓪접힌 맵은 A·B 만 ①선택 없음 → 두 버튼 비활성 ②A 선택 → 활성 ③`⊞` → A 하위 전부, B 그대로 ④`⊟` → A 직계만 남고 접힘 ⑤`Alt+=` → 다시 전부 ⑥`Alt+-` → 다시 접힘 ⑦접힌 A2(자식 있음) 선택 시 활성 ⑧콘솔 오류 0. **구현** — `documentStore.expandSubtree/collapseSubtree(nodeIds)`(`asViewOnly`), `CanvasFloatingToolbar` 버튼 둘(다중 선택이면 전부, 자식 있는 노드가 하나라도 있어야 활성), `Canvas` 키 처리. **검증에서 잡은 것** — 확대/축소의 `=`/`-` 처리가 Alt 를 안 가려 `Alt+=` 가 확대로 먹혔다(⑤⑥ FAIL) → 확대/축소는 `!e.altKey` 일 때만. 노드 로케이터가 접기 토글(`data-node-id` 같음)까지 잡아 strict 위반 → `:not([data-testid="collapse-toggle"])` | 04-레이아웃과-보기 "접기/펼치기" · 09-단축키 · e2e242 |
| e2e244 | **프로필 사진·아바타 · 회원탈퇴를 계정 프로필 창으로 · 팝업 오른쪽 위 ×** (2026-09-08 사용자 요청) | 구성: 로컬 PG16(`db:apply` 로 최신) + 진짜 API(:3401, HS256 JWT) + vite + Chromium(`emm.auth` 심기, 시험용 PNG 는 canvas 로 만들어 `setInputFiles`). **API 9 · 브라우저 14 = 23항목**. **API — 열 있음 5** ①`emoji:🦊` 저장 200 → GET 에 `avatar`·`avatarReady:true` ②data URL 저장 200 ③`avatar` 생략이면 그대로 ④`javascript:…` 400(DTO `@Matches`) ⑤`null` 이면 지움. **API — 열 없음(델타 전) 4** — `DROP COLUMN avatar` 로 흉내: ⑥GET 200 · `avatar:null` · `avatarReady:false` ⑦이름만 저장 200 ⑧사진 저장 400 "델타 SQL(users.avatar) 적용 필요 — 이름·휴대폰은 저장됐습니다" ⑨열을 다시 만들면 **재기동 없이** 사진 저장 200(저장은 매번 묻는다). **브라우저** ⑩처음 아바타 = 이름 첫 자 ⑪계정 메뉴에 회원탈퇴 항목 없음 ⑫계정 프로필 창에 "⚠ 회원탈퇴…" 링크와 × ⑬사진 고르면 미리보기가 사진, [저장] 활성 ⑭저장 오류 없음 ⑮우상단 아바타가 사진 ⑯서버 값 `data:image/jpeg` **860바이트**(96×96 JPEG) ⑰이모지 🦊 → 아바타에 이모지 ⑱[기본으로] → 이름 첫 자 `가` ⑲× 로 닫힘 ⑳회원탈퇴 링크 → 확인 창(× 있음) ㉑× 로 확인 창 닫힘 ㉒㉓비밀번호·MCP 창의 × · 콘솔 오류 0. **함정(검증이 먼저 틀렸다)** — 처음엔 열 없음을 `catch (e) { e.code === '42703' }` 로 잡으려 했는데 **한 번도 실행되지 않았다**: `DatabaseService.query` 가 42703 을 503 으로 바꿔 올린다(table-ready.ts 머리말이 경고한 바로 그 덫, 세 번째). `columnReady` 로 존재를 직접 묻도록 고쳤고 ⑥~⑨가 그것을 본다. **스키마** — `users.avatar TEXT` 더하는 델타(`deltas/2026-09-08-user-avatar.sql`, 멱등·지우는 것 없음) | 01-시작하기 "계정 프로필" · db-schema.md 변경 이력 · e2e238·e2e240 |
| e2e245 | **MCP `check_items` — "현재 맵에서 완료된 항목은 완료 체크에 체크해 줘"** (2026-09-09 사용자 요청: 할 일 맵의 노드마다 `☐ 완료` 가 달려 있는데, 대화로 체크하게) | 구성: 빌드본 API 단위(`test:mcp`) — 순수 `test/check-items.test.mjs` + 도구 계층 `test/check-items-tool.test.mjs`(McpToolsService 를 **가짜 MapsService·FocusService** 로 직접 생성). **순수 44 · 도구 24 = 68항목**. **순수** ①`- [ ]`→`- [x]` · 셈(바뀜/이미/대상/전체) · 이미 체크면 같은 문자열 객체 ②`[X]` 도 체크 · 해제는 `[ ]` ③`*`·`+` 마커 · 들여쓴 줄 ④★ 코드 펜스 안의 `- [ ]` 는 세지 않는다 ⑤체크 줄 아닌 줄은 한 글자도 안 바뀐다(`본문 [ ] 대괄호` · `- 불릿 [x]`) ⑥★ 정규식이 프런트 `mdCheck.ts` `CHECK_LINE_RE` 와 문자열로 같다 ⑦체크리스트 노트 둘 다 · 문단 노트는 같은 객체 · 원본 불변 ⑧`item` 좁히기(들어간 줄만 · 대소문자 무시 · 노트도) ⑨맵에서 두 노드 → 둘만 바뀜 · 안 부른 노드 그대로 · 원본 맵 불변 · outcome 경로 · 구조 그대로 ⑩없는 이름 → error, "1단계" 처럼 둘에 걸리면 모호 error, **나머지는 진행** ⑪경로 `"3단계 · 퍼블리싱 > 1단계 범위"` 로 해소 ⑫체크박스 없는 노드 → total 0 · 바뀐 것 없으면 **맵 객체 그대로** ⑬같은 노드 두 번 → 두 번째는 이미 ⑭`id:` ⑮빈 nodes 거절 ⑯루트 본문·노트 ⑰해제 ⑱`listCheckable`. **도구** ⑲이름 둘 → "체크박스 2개를 체크했습니다 (히스토리 버전 4)" · 노드별 줄 · **저장 1회 = keepVersion·MCP·same-user-ok**(append 와 같다) · 스냅샷 껍데기 유지 ⑳★ 체크박스 없는 노드 → isError · **저장 0** · 체크박스 있는 노드 목록 ㉑이미 체크 → isError · 저장은 첫 1회뿐 ㉒`map_id:"current"` + `nodes:["selected"]` → 앱이 알려 준 노드 · 열린 맵 없음 · 선택 없음 ㉓공개 중 · 읽기 권한(`viewer`) → isError, 저장 0 ㉔`checked:false` 해제 · nodes 문자열 하나 · 빈 nodes · UUID 아님 · 못 찾은 것 건너뛰고 나머지 진행 ㉕**append_to_map 회귀**(공통 함수로 옮긴 뒤) — 성공 문장 · 저장 인자 · 공개 중 · 읽기 권한 문장 그대로 · 붙인 노드의 체크 줄도 체크. **되돌려 깨지나** — 빌드본의 `[x]`→`[X]` 또는 펜스 무시로 바꾸면 11 FAIL. **확인하지 못한 것(정직하게)** — 이 컨테이너에 Docker/PG 가 없어 진짜 DB·앱·Claude 대화로는 재 보지 않았다. 서버 판정은 append 와 같은 `openForWrite`·`saveVersion` 을 타므로 e2e210 이 덮는다고 보고, **dev 에서 "완료된 항목은 체크해 줘" 한 번**이 남았다 | mcp-connector.md §9.12 · api-spec.md 40a · 12-AI-커넥터-MCP "완료 체크" · e2e210 |
| e2e251 | **유료 모듈이 꽂혀도 `PRO` 가 밖으로 안 나가던 것 — 협업 방 거절이 dev 에서 조용히 꺼져 있었다** (2026-09-11, [mcp-connector.md](../04-extensions/ai/mcp-connector.md) §9.13 함정) | 구성: `test/pro-module-di.test.mjs` — **실제 Nest 컨테이너**(`NestFactory.createApplicationContext`)로 `ProModule.register()` 를 두 번 띄운다: ①공개판 그대로 ②`Module._load` 를 가로채 `require('@easymindmap/pro')` 에 가짜 유료 모듈(`'PRO_CONTRACT'` 제공)을 준다. 소비자는 MCP 서비스와 같은 모양(`@Optional() @Inject(PRO)`, 데코레이터를 손으로 건다). **5항목**. ①스텁: `PRO_INSTALLED=false` ②스텁: 소비자가 스텁을 받는다(`features` 있음 · `collabRoomLive` 없음) ③유료: `PRO_INSTALLED=true` ④★유료: 소비자가 **유료 구현**을 받는다 ⑤★`collabRoomLive` 가 실제로 유료 쪽으로 간다. **겪은 일** — e2e249 를 dev 에 올리고 맵을 열어 둔 채 `check_items` 를 불렀는데 거절 없이 저장됐다(v12). 유료 분기가 `exports: [PRO_INSTALLED]` 만 내보내 `PRO` 가 MCP 모듈에 닿지 않았다 — **전역 모듈이어도 export 하지 않은 것은 나가지 않는다**. 고치기 전 빌드로 이 시험을 돌리면 **④⑤ 2 FAIL**, `exports: [PRO_INSTALLED, impl]` 로 고치면 5/5. `test:mcp` 에 넣어 CI 가 돈다. 함정 — 도구 계층 시험(e2e249)은 가짜 계약을 **생성자에 직접** 넣어 DI 를 건너뛰므로 이런 배선 구멍을 못 본다. 배선은 컨테이너로 돌려야 보인다 | mcp-connector.md §9.13 · e2e249 |
| e2e250 | **노트 문단 리치 붙여넣기 — 평문은 줄바꿈째, 글을 고쳐도 사진은 남는다** (2026-09-11 사용자 보고: "노트문단으로 붙여 넣기를 하면 사진도 안 들어가고 한 줄로 길게 붙는다") | 구성: vite(5199) 게스트 + Playwright **실제 클립보드**(`navigator.clipboard.write` text/html+text/plain → `Ctrl+V`). **15항목**. ①기사 html(h3·p·figure/img/figcaption·p·table) 붙여넣기 → `text` 가 5줄(제목·문단·캡션·문단·`항목\t값`) ②`html` + 사진 1 + 미리보기에 사진 ③끝에서 **Enter 만** → `html` 그대로(서식·사진 유지) ④글자를 더 치면 사진 남고 문단 6개로 다시 짜임 ⑤사진 자리 = 둘째 줄 뒤(캡션 앞) 그대로 ⑥고친 뒤 미리보기에 사진 ⑦노트 뷰어 팝업이 사진+문단 6 으로 그림 ⑧사진 없는 서식(`<b>`)을 고치면 `undefined`(평문) ⑨글이 같으면(줄 끝만) html 동일 객체 ⑩사진 둘의 앵커(둘째 줄 뒤·셋째 줄 뒤 — 새로 붙인 넷째 줄은 그 뒤) ⑪내장 뒤 주소 재매핑이 고친 html 에도 적용 ⑫사진 수가 다르면 건드리지 않음 ⑬다른 탭 노드 붙여넣기(`takeStashed` JSON 경로): 문단 `html` 유지 · `<script>` 제거 ⑭html 없는 400자 문단이 뷰어에서 `pre-wrap` 으로 접힘 ⑮콘솔 오류 0. **원인(정직하게)** — 코드 어느 경로(붙여넣기·저장·다시 열기·applyRemoteMap·협업 두 클라이언트 왕복)도 `html` 을 지우지 않았다(모두 재현 시험). 유일하게 지우는 곳이 "입력창에 글자를 치면 html 을 버린다"는 설계였고, 입력창의 평문이 줄바꿈 없는 한 줄이라 사용자가 Enter 를 치게 만들었다. 사용자의 실제 키 입력은 재현하지 못했으므로 그 추정을 적어 둔다 | 04-node-content §15 · 02-node-editing(복사) · user-guide 05·03 · e2e247 |
| e2e247 | **팝업 공통 틀 `DialogFrame` — 제목·× 고정, 본문만 스크롤** (2026-09-08 사용자 요청: AI 설정처럼 긴 팝업을 스크롤해도 제목 "AI 설정" 은 움직이지 않게 · 오른쪽 위 × 와 함께 코딩 규칙으로) | 구성: 로컬 PG16 + 빌드본 API(3401) + vite(5199), Playwright 로 `emm.auth` 심어 로그인. **12항목**. ①AI 설정 창을 `-body` 로 끝까지 스크롤(scrollTop 622) → **`-head`·`-x`·`-foot` 의 rect 가 그대로**(제목 고정) ②패널 높이 ≤ 88vh ③× 로 닫힘 ④~⑦ MCP 커넥터·로그인 이력·비밀번호·계정 프로필 창마다 `-head`/`-x`/`-body` 가 있고 × 로 닫힘 ⑧회원탈퇴 창(계정 프로필 안)에도 제목·× ⑨바깥 클릭으로 닫힘 ⑩~⑫ 콘솔 오류 0 · `type-check` 통과 · 여섯 창이 모두 `DialogFrame` 하나를 쓴다(`grep -c DialogFrame UserMenu.tsx`). **규칙** — coding-conventions.md §5-1-7 (새 팝업은 `DialogFrame` 로, 제목·× 고정·본문만 스크롤·발에 닫기) | coding-conventions.md §5-1-7 · user-guide 01 · e2e243 |
| e2e246 | **델타 SQL 은 "붙여넣기 한 번" — 컨테이너 자동 탐색 → psql → 검증** (2026-09-08 사용자 결정: SQL 만 주지 말고 docker 진입·DB 접속·실행까지 한 블록으로) | 구성: 로컬 PG16 + **가짜 `docker`**(PATH 앞에 둔 셸 — `ps` 는 컨테이너 셋을, `exec … printenv DATABASE_URL` 은 앱 컨테이너에서만 URL 을, `exec … psql` 은 로컬 PG 로 보낸다). **3항목**. ①`apply-delta.sh <파일>` — 앱 컨테이너의 DATABASE_URL 로 DB 컨테이너·계정·DB 이름을 찾아 델타를 적용하고 검증 SELECT 한 줄(`avatar | text`) ②같은 파일 두 번째 실행도 오류 없음(IF NOT EXISTS) ③보고서에 넣는 **붙여넣기 블록**(`bash <<'SCRIPT' … find_emm_db … psql <<'SQL'`)을 그대로 실행 → `✅ DB=emm-db 계정=emm DB이름=easymindmap` · ALTER · COMMENT · 검증 한 줄. **규칙** — CLAUDE.md §3.2 · runbook §1.5-0 표준 블록. 앞으로 델타는 `deltas/<날짜>-<이름>.sql` + 보고서의 붙여넣기 블록 두 벌로 준다 | runbook §1.5-0 · e2e244 |
| e2e220 | **MCP 3단계 — OAuth 2.1 자원 서버** (2026-09-06, 사용자 요청) | 구성: 진짜 PostgreSQL 16 + 빌드본 API 를 **세 벌**(OAuth 켬 / 끔 / `AUTH_MODE=dev`) 띄운다. 단위 **27항목**(`test:mcp`) + HTTP **23항목**(`test:mcp-http`). **단위** — ①정규 자원 URI 는 끝의 `/` 를 붙이지 않는다(규격 권고) ②RFC 9728 문서에 `authorization_servers` 가 비지 않는다 ③★ `offline_access` 를 `scopes_supported` 에 **넣지 않는다**(규격: 자원의 요구가 아니다) ④`WWW-Authenticate` 에 `resource_metadata` 가 들어 있다 ⑤토큰이 **없을 때는 `error` 를 붙이지 않는다**(RFC 6750 §3.1) ⑥★★ **헤더에 못 쓰는 글자 6종**(한글·따옴표·역슬래시·개행·이모지·탭)을 넣어도 헤더가 안전하다 ⑦자기 주소는 요청에서 알아내되 `PUBLIC_API_URL` 이 이긴다. **HTTP** — ⑧★ well-known 두 자리가 **`/v1` 밖에서** 열린다(프리픽스 예외를 빼먹으면 404) ⑨메타데이터는 **무인증**으로 읽힌다(닭과 달걀) ⑩무토큰 401 에 `resource_metadata`·`scope` 가 실린다 ⑪★★ **틀린 토큰이 500 이 아니라 401** ⑫헤더에 비 ASCII 가 없다 ⑬★ **`client_id` 없는 로그인 세션 토큰은 401** ⑭OAuth 토큰은 200 + 도구 목록 ⑮OAuth 토큰으로 **맵이 생긴다** ⑯만료·⑰남의 비밀로 서명한 토큰은 401 ⑱OAuth 를 안 켠 배포는 메타데이터 404 + OAuth 토큰도 401 ⑲★ `AUTH_MODE=dev` 에서는 OAuth 토큰도 403. **착수 전 규격 확인**(§8 이 요구한 것) — MCP 인증 최신 released 판 **2026-07-28** 을 읽고, 우리는 **자원 서버**이며 요구받는 것이 셋뿐(RFC 9728 **MUST** · 401 헤더 · 토큰 검증)이고 **DCR 은 MAY 이며 deprecated** 임을 확인했다. 그리고 **전제 하나가 뒤집혔다**: §3 이 "가장 큰 덩어리" 라던 인가 서버가 **GoTrue 에 이미 들어 있었다**(`feature_disabled` — 꺼져 있을 뿐). **되돌려 깨지는 것까지 확인** — 헤더 정화를 빼면 단위 6 + HTTP 4 FAIL(401→500), `client_id` 검사를 빼면 HTTP 1 FAIL. **회귀**: 스모크 40/40 · 물러남 21 · table-ready 17 · MCP 단위 161 · 키 암호화 9/9 · vault 통과. 함정 2가지 — ⑴**HTTP 헤더에 한글을 넣으면 서버가 500 으로 죽는다**(Node `setHeader` → `ERR_INVALID_CHAR`). 401 을 주려던 자리가 500 이 되면 클라이언트는 **인증하라는 말 대신 서버 오류**를 본다. 사람이 읽을 한국어는 **본문**으로 보낸다 ⑵**함수만 시험했으면 못 잡았다** — 헤더는 실제 HTTP 응답까지 가 봐야 드러난다. **아직 못 한 것** — claude.ai 커넥터 화면이 실제로 붙는지는 **사람이 눌러 봐야** 안다(§10.4) | mcp-connector.md §10 · api-spec 41a·41b · runbook §1.8 |
| e2e218 | **영구보관 UI + 별표 API — 이름을 붙이는 것이 곧 보관하는 것** (2026-09-06, [13a](../03-editor-core/history/13a-version-retention.md) §3·§4.3 · user-guide 11.5~11.7) | 구성: **API e2e 23**(로컬 PG16 + API `AUTH_MODE=supabase` + 진짜 JWT — 개설자 A(free: 상한 3·7일) · 편집 B · 읽기만 C · 남 D) + **칸 없는 서버 3**(`pinned`·`label`·`pinned_by`·`pinned_at` DROP) + **화면 20**(dev 모드 + vite + 진짜 Chromium 1700, 정리 워커는 디바운스 10분·훑기 0 으로 재워 둔다) + 깨뜨리기 1. **API** ①목록 `pin{ready,limit 3,count,versionDays 7,canPin,isOwner}` ②항목 `pinned/label/pinnedByMe/pinnedAt` ③★ 편집 B 가 v2 보관(이름 = 보관) ④B 목록 `pinnedByMe` · A 목록은 false ⑤B `isOwner:false` ⑥읽기만 C 403 ⑦C 목록 `canPin:false` ⑧남 D 404 ⑨이름 없이 보관 → label null ⑩★ 네 번째 → **409 "3개로 가득 찼습니다 — 하나를 해제하고"** ⑪상한은 별표만 막는다(저장 200) ⑫개설자가 남의 이름을 바꾼다 ⑬★ 참가자는 남의 이름 못 바꿈 403 ⑭자기 것은 바꾼다 ⑮★ 참가자는 남의 것 해제 못 함 403 ⑯자기 것 해제 → label·pinned_by 비움 ⑰개설자는 남이 붙인 것도 해제 ⑱해제된 것 해제 200(멱등) ⑲없는 버전 404 ⑳읽기만 해제 403 ㉑★ 정리 미리보기가 별표를 존중(40일 된 둘 중 보관한 것은 어디에도 없다) ㉒최종 count ㉓120자 초과 400. **칸 없는 서버** 목록 200 + `ready:false` · 보관/해제 503 + 델타 안내. **화면** — 10일·5일·오늘 버전을 심은 free 맵: ①행마다 ☆ ②"★ 보관 0 / 3 · 자동 버전은 7일 보관" ③★ 맨 위 **"곧 정리되는 버전이 있습니다"** 카드(7일 지난 1개 · 정리 날짜) ④★ 체크 + [남길 항목 보관] → ★ + 기본 이름 · 카드 사라짐 ⑤1/3 ⑥☆ → 이름 입력창, 기본값 "2026-09-05 오후 11:51 버전" ⑦"제출본" Enter → ★ + 행 위에 이름 ⑧3/3 ⑨★ 네 번째 → 같은 창이 **"가득 찼습니다 … 하나를 해제하고"** + 고르기 ⑩[교체하여 보관] ⑪★ 고른 것 해제·새것 보관·여전히 3/3 ⑫★ 7일 지난 버전의 ★ → 경고 + **"이미 지난 버전이므로 다음 정리에서 삭제됩니다"** ⑬해제 → 2/3 ⑭최근 버전의 해제 경고에는 그 줄이 없다 ⑮이름을 누르면 "이름 바꾸기"(현재 이름) ⑯"최종본" ⑰저장 전 툴바에 링크 없음 ⑱★ ☁ 저장 → **[☆ 이 버전 보관]** ⑲누르면 히스토리 탭 + 방금 저장한 버전의 이름 입력창 ⑳★ 보관 · 링크 내려감. **깨뜨리기** — 패널이 `lastSavedAt` 에 다시 읽지 않던 첫 구현에서 ⑲ FAIL(17/18): 방금 저장한 버전이 목록에 없어 입력창이 못 열렸다 → 저장에 다시 읽고, 대상이 목록에 올 때까지 기다리게 고쳤다. 함정 2가지 — ⑴`getByTitle('히스토리')` 는 **부분 일치**라 ☁ 저장 버튼(툴팁에 '히스토리'가 든다)을 먼저 눌러 버전이 하나 생겼다 → `exact:true` ⑵저장이 새 버전을 만들려면 화면과 서버 문서가 달라야 한다 — 서버 쪽 `map_documents.doc` 의 제목을 SQL 로 바꿔 두면 된다 | 13a §3·§4.3 · api-spec 10·10c·10d · user-guide 11.5~11.7 · e2e212 |
| e2e199 | **문서함 '유형' 이 퍼블리싱맵을 말하고 링크를 다시 준다** (2026-09-05 사용자 요청·결정) | 구성: 진짜 Chromium(클립보드 권한) + vite dev + 진짜 API·PG. **12항목**. ②목록 API 응답에 `publishId` 가 실린다 ③공개하지 않은 맵은 `null` ③b행마다 제목과 유형이 하나씩 짝을 이룬다 ④★**퍼블리싱한 맵의 유형이 `🌐 퍼블리싱맵`** (`단독맵` 이 아니다) ⑤★같은 화면의 퍼블리싱 안 한 맵은 그대로 `👤 단독맵` ⑤b유형 배지가 **하나뿐이다**(제목 옆 중복 없음) ⑤c퍼블리싱맵 배지만 누를 수 있다 ⑥★**눌러서 퍼블리싱 링크를 다시 가져간다** — 클립보드 값이 `/p/{slug}` 와 정확히 같다 ⑦그 링크가 실제로 열린다(공개 화면 프레임이 뜬다) ⑧★**퍼블리싱을 중단하면 유형이 `단독맵` 으로 돌아온다** ⑨콘솔 오류 0. **유형은 한 칸에 한 값**이다 — 단독맵 · 협업맵 · 퍼블리싱맵 · 대시보드맵(예정). 판정은 `mapType()` 한 곳에 있고 목록과 상세 카드가 같은 함수를 쓴다. **왜 만들었나** — 공개 링크는 만들고 나면 **대화상자를 닫는 순간 사라져서**, 무엇을 공개해 뒀는지도 그 주소가 무엇이었는지도 알 길이 없었다. 이 기능에서 가장 나쁜 실패는 **잊고 공개해 두는 것**이라, 문서함이 늘 말해 주게 했다. 서버 쪽은 `lastJoin` 과 같은 LATERAL 방식으로 **페이지에 실린 맵만** 1행씩 집는다. 함정 3가지 — ⑴`published_maps` 표가 없는 서버에서는 조인을 **통째로 뺀다** — 게시가 안 되는 것과 **문서함이 죽는 것**은 전혀 다른 일이다 ⑵배지 클릭이 **행 클릭(맵 열기)과 겹친다** — `stopPropagation` 이 없으면 링크를 복사하려다 맵이 열린다 ⑶**제목과 유형 배지는 그리드 형제라 `parentElement` 로 같은 행을 못 찾는다** — 첫 행의 제목만 계속 잡혔다(2026-09-05 실측). 둘 다 행마다 하나씩 문서 순서로 나오므로 **순서로 짝짓는다** | 27-publish-share.md · document-library.md |
| e2e198 | **게시 미리보기 실루엣 — 글자를 한 글자도 그리지 않는다** (2026-09-05, 27a §2) | 구성: 진짜 Chromium + vite dev 가 내주는 모듈을 그대로 `import('/src/export/silhouette.ts')` + 진짜 API·PG. **총 36항목**. **A. 글자 없음 10항목** ①1200×630 PNG 가 만들어진다 ③★**`fillText`·`strokeText` 호출 0회** — `CanvasRenderingContext2D.prototype` 을 감싸 세었다 ④★**그 감시가 헛돌지 않는다** — 일부러 한 번 그려서 잡히는지 확인(검사가 공허하지 않다는 증거) ⑤PNG 바이트에 원문 없음 ⑥배경 아닌 픽셀이 있다(빈 그림 아님) ⑧★**긴 맵이 실오라기가 되지 않는다** — 가로 44%·세로 93%(**고치기 전 가로 5%**) ⑨긴 맵은 세로를 가득 쓰고 아래를 자른다 ⑩작은 맵을 억지로 키우지 않는다 **B. 서버 왕복 16항목** ②게시 전 업로드 404(올릴 자리가 없다) ④게시 직후 `hasPreview:false` ⑤없는 미리보기 404 ⑥⑦**비인증으로 받아진다** ⑧`image/png` ⑨바이트 일치 ⑩★**PNG 시그니처가 아니면 400** — 확장자·Content-Type 을 믿지 않는다 ⑪빈 파일 400 ⑫남의 맵 업로드 404 ⑭★게시 취소 → 미리보기도 404 ⑯재게시(새 링크)에는 미리보기가 없다 **C. 화면 10항목** ②[공개 링크 만들기] 한 번에 실루엣까지 올라간다(PUT 관측) ③대화상자에 1200×630 이 실제로 그려진다 ④주소가 `/v1/published/{slug}/preview.png` ⑦★**받아 온 이미지 바이트에 맵 원문이 없다** ⑧[미리보기 다시 만들기]가 새로 올린다 ⑩공개 중단 뒤 미리보기 404. **왜 이렇게** — ⑴**흐리게·작게는 복원된다.** 마인드맵은 폰트가 균일하고 배경이 단색이라 업스케일·디블러·OCR 이 잘 먹고, 한 번 나간 이미지는 회수할 수 없다. 그래서 렌더링 단계에서 글자를 뺀다 — 복원할 원본이 없으면 복원되지 않는다. ⑵그림은 **저자의 브라우저**가 만든다. 서버에 헤드리스 브라우저·이미지 라이브러리·큐가 없고, 이미지 한 장 때문에 그 인프라를 들이지 않는다. 함정 3가지 — ⑴**잉크 양으로 규모를 잴 수 없다** — 큰 맵은 화면에 맞추느라 축소돼 칠해진 픽셀이 오히려 줄어든다(가지2 80,848px · 가지12 22,232px). 척도를 '프레임을 얼마나 쓰나'로 바꿔서야 진짜 문제가 드러났다 ⑵**그 진짜 문제**: 통째로 맞추면 세로로 긴 맵이 가로 5% 짜리 실오라기가 된다 → 가로를 절반도 못 쓰면 가로에 맞추고 세로를 자른다(2배까지만 확대 — 더 키우면 노드 몇 개가 화면을 채워 오히려 작은 맵처럼 보인다) ⑶`fillText` 를 안 부른다는 것은 **코드를 읽어서는 증명이 안 된다** — 감시를 걸고 세되, 그 감시가 살아 있는지도 함께 확인해야 한다 | 27a-paid-publish.md §2 · api-spec.md §8 |
| e2e197 | **스키마 정비 A·B·C — `maps.owner_id` RESTRICT + 협업맵 개설자 탈퇴 차단 + 버전 보관 컬럼 + 소유권 이전 표** (2026-09-04, [schema-overhaul-plan.md](../90-architecture/schema-overhaul-plan.md)) | 구성: 로컬 PG16 세 벌(**새 schema.sql** · **구 스키마 = main 의 schema.sql, 델타 미적용** · 새 스키마에서 `map_members` 만 DROP) + API(dev 모드, `x-user-id` 로 사용자 4명 A·B·C·D). **30 + 21 + 23 항목 + 깨뜨리기 4 + smoke 40**. 새 스키마 ①A 협업맵(참여 B·D)+단독맵, B·C 단독맵 ②`delete-preview` 가 `blocked:true`·`collabMaps` 1·`memberTotal` 2 ③★ A `DELETE /account` → **409 `OWNS_COLLAB_MAPS`**(500 아님) + `message` 에 제목·"참여자 2명" ④A 계정·맵 그대로, 참여자 D 는 여전히 연다 ⑤★ C(단독맵만) 탈퇴 200 · 맵·계정 사라짐 ⑥★ B(참여자) 탈퇴 200 · `map_members` 에서 빠지고 A 협업맵은 그대로 ⑦★ 앱과 같은 선정리(created_by NULL) 뒤 DB 에서 직접 `DELETE FROM users` → **23503, 막은 제약 = `maps_owner_id_fkey`** ⑧새 버전 `pinned` 기본 false ⑨`pinned_by` 사용자를 지워도 버전이 남고 NULL(SET NULL) ⑩같은 맵 두 번째 pending 제안 → 23505(부분 유니크), 거절 뒤에는 열린다, status CHECK 23514 ⑪A 가 협업맵을 휴지통에 넣으면 `blocked:false` → 탈퇴 200(맵 2개 하드 삭제) · 그 맵의 제안도 CASCADE ⑫health `schema:ok` ⑬★ **kind 를 solo 로 되돌렸지만 참여자가 남은 맵**도 막는다(409 · 목록에 뜬다) — map-access 는 kind 를 보지 않으므로 kind 만 믿으면 편집 중인 참여자의 문서를 지운다(Codex 리뷰 P1 에서 잡음) ⑭★ 관리자가 `version_days·max_pinned` 를 NULL(무제한)로 둔 뒤 델타를 다시 돌려도 **NULL 그대로**(씨앗은 컬럼을 처음 만들 때만 — Codex 리뷰 P2). **구 스키마(CASCADE·새 컬럼 없음)** — 같은 흐름이 그대로 돌고(탈퇴 200, 맵 열기 정상) health 가 `outdated` + `outdatedConstraints:["maps_owner_id_fkey: CASCADE (기대 RESTRICT)"]` + `missingTables/Columns` 를 짚는다. **`map_members` 없음** — `memberCount/memberTotal` 이 null 이어도 **막기는 막는다**. **깨뜨리기(빌드된 JS 를 한 줄씩 빼고)** — ② 단독맵 선삭제를 빼면 단독맵 사용자도 409 `MAPS_REMAIN`(RESTRICT) · 23503→409 변환까지 빼면 **500** · ① 협업맵 검사를 빼면 409 `MAPS_REMAIN` 으로 협업맵이 살아남는다 · ①을 빼고 ②를 `owner_id` 전체 삭제로 넓히면 **200 과 함께 협업맵이 사라진다** — ②를 좁혀야 DB 가 방벽이 되는 이유. **델타 두 번 실행** 오류 0 · 검증 SELECT 10행 기대값 일치 · **빈 DB 에 schema.sql** apply-schema.mjs 145건 / CI 방식 psql 통과. 함정 3가지 — ⑴**`DELETE FROM users` 가 23503 이라고 RESTRICT 가 막은 것이 아니다** — `map_document_versions.created_by`(NO ACTION)가 먼저 걸린다. 앱이 하는 선정리를 똑같이 한 뒤 `e.constraint` 를 봐야 한다 ⑵**단독맵 선삭제를 `owner_id = 나` 로 쓰면 안 된다** — 검사가 빠진 날 협업맵을 앱이 지운다 ⑶smoke 는 같은 DB 에 두 번 못 돈다(`p_smoke_1` 패치 id·제목 중복) — 새 DB 에 한 번만 | schema-overhaul-plan.md §2·§7 · db-schema.md · api-spec 19e·19f |
| e2e196 | **델타 SQL 미적용 서버에서 어떻게 물러나는가 — 죽은 `42P01` 검사 제거** (2026-09-04, MCP 1단계 중 발견) | 구성: 진짜 PostgreSQL 16 + 빌드본 API. 테스트가 **표 셋(`user_ai_keys`·`user_ai_settings`·`api_tokens`)을 rename 으로 치운 뒤** API 를 띄우고 응답을 본다(끝나면 반드시 되돌린다 — 지우지 않는다). **14항목**. ①health 는 200 이되 `degraded`+`schema:"outdated"` ②`missingTables` 가 없는 표 이름을 준다 ③★ `GET /account/ai-keys` 가 **503 이 아니라 200 + `{enabled:false, reason:'schema'}`** ④★ `GET /account/ai-settings` → 200 + `available:false` ⑤`GET /mcp-tokens` → 200 + `ready:false` ⑥★ **쓰기는 물러나지 않는다** — `PUT /account/ai-keys`·`/ai-settings` 는 503 이되 **어느 표인지 이름을 준다**(조용히 실패하면 안 된다) ⑦맵 목록·폴더는 그대로 200(물러남의 목적이 이것이다). **왜 만들었나** — `account.service.ts` 가 `catch (e) { if (e.code === '42P01') … }` 로 물러나려 했는데 그 분기는 **한 번도 실행되지 않았다**: `DatabaseService.query` 가 스키마 오류를 **이미 503 예외로 바꿔서** 올려 준다(`translate`). 타입도 맞고 테스트도 없어 아무도 몰랐고, 델타 미적용 서버는 화면에 "서버 스키마가 아직 적용되지 않아" 대신 **"서버가 응답하지 않아"** 라는 **틀린 진단**을 냈다. 판정을 `common/table-ready.ts`(`to_regclass` 로 직접 묻는다)로 옮겼다. **되돌려 깨지는 것까지 확인** — 고친 것을 `git stash` 로 되돌리니 **6항목 FAIL**, 되살리니 14/14 PASS. **회귀**: 스모크 40/40 · 키 암호화 왕복(등록→복호화 조회→삭제) 그대로. 함정 — **코드를 읽어서는 못 잡는다.** `catch` 안의 분기가 죽었는지는 타입·린트·리뷰가 알려 주지 않는다. 실제로 표를 치워 보고 응답을 봐야 잡힌다 | api-spec.md 19e·19f·40b · table-ready.ts · database.service.ts `translate` |
| e2e195 | **무료 게시 — 링크를 가진 사람이 로그인 없이 읽는다** (2026-09-04, PUBL-01~04) | 구성: 진짜 Chromium + vite dev 2개(:5177 정상 · :5178 델타 미적용) + 진짜 API·PostgreSQL **3인스턴스**(:3010 dev · :3011 **AUTH_MODE=supabase** · :3012 `published_maps` 없는 DB). **총 81항목**. **A. API 25항목** ①~③게시 전 상태 `available:true·publishId:null` ④게시 → 소문자·숫자 12자 ⑤★**두 번 눌러도 같은 링크**(멱등 — 이미 보낸 링크가 죽지 않는다) ⑥⑦비인증 조회 200 + 제목·문서 그대로 ⑧없는 링크 404 ⑨슬러그 모양 아니면 **400**(DB 에 묻지 않는다) ⑩⑪남의 맵 게시·취소 시도 → **404**(없는 맵과 구분하지 않는다) ⑬⑭취소 204 → **즉시** 404 ⑯재게시는 **새 링크**, ⑰옛 링크는 되살아나지 않는다 ⑱~㉒첨부: 남에게는 404 · 공개 주소는 200 · 바이트 일치 · 취소된 링크로는 404 ㉓~㉕★**휴지통에 넣으면 공개가 닫힌다**(soft-delete 는 CASCADE 가 안 돈다 — 조인으로 직접 막았다) **B. 진짜 비인증 10항목**(:3011) ★dev 모드는 헤더가 없으면 `DEV_USER_ID` 로 인증해 주므로 비인증 시험이 되지 않는다 → **인증이 켜진 인스턴스**로 확인: 토큰 없이 `/maps` 401 · `/attachments/{id}` 401 인데 **`/published/{slug}` 200 · 공개 사진 200**, 취소 뒤 둘 다 404 **C. 델타 미적용 API 8항목**(:3012) 맵 생성·저장·열기 정상 · 상태는 **오류가 아니라 값**(`available:false`) · 게시 시도 **503 + 이유**(500 아님) · 공개 조회/첨부 404 **D. 공개 화면 19항목**(브라우저) 프레임이 뜬다 · 탭 제목 = 맵 이름 · **툴바·저장 버튼이 아예 없다** · 중심·가지·손자 노드가 그려진다 · **사진 주소가 공개 주소로 바뀌었고 실제로 200 으로 받아 왔다** · 콘솔 오류 0 · 더블클릭해도 **노드 편집칸이 안 열린다**(뷰어의 입력칸은 `#mm-search`·`#mm-zoom-input` 둘뿐) · 취소하면 같은 주소가 안내 화면 · 없는 링크도 같은 화면 · **`/` 는 여전히 에디터** **E. 공유 UI 13항목** 툴바 [공개] → 대화상자 → 링크 생성 → 화면의 링크가 서버 상태와 같다 → [링크 복사]가 클립보드에 넣는다 → **그 링크가 실제로 열린다** → [공개 중단] → 서버도 미게시 → 그 링크는 안 열린다 → 다시 열어도 상태가 어긋나지 않는다 **F. 델타 미적용 UI 6항목** 에디터 정상 · 대화상자가 **미리** "아직 준비되지 않았습니다" 를 말한다 · 만들기 버튼을 아예 안 준다 · 오류 상자 아님 · 콘솔 오류 0. **왜 이렇게** — ⑴공개 화면은 **Standalone HTML 내보내기 뷰어**(`buildStandaloneHtml`)를 그대로 쓴다. `Canvas` 를 읽기 전용으로 재사용하지 않은 이유는 저장·자동저장·잠금 경로가 하나라도 남으면 남의 맵이 고쳐지기 때문이다 — **애초에 그 코드가 실려 있지 않은 것**이 안전하다. ⑵`sandbox` 에 `allow-same-origin` 을 주지 않는다. 함정 3가지 — ⑴**dev 인증 스텁은 '헤더 없음' 을 비인증으로 보지 않는다** — 비인증 검증은 `AUTH_MODE=supabase` 인스턴스가 필요하다 ⑵**공개 사진 문을 안 내면 맵이 사진마다 깨진 채로 열린다**(사진은 이제 서버 저장소에 있다) ⑶맵 이름이 고정이면 두 번째 실행이 **409**(같은 폴더 같은 이름) — 스크립트에 실행마다 다른 꼬리표를 붙였다 ⑷**샌드박스 iframe 안의 네트워크 요청은 `page.on('response')` 가 놓칠 때가 있다**(2026-09-05, 3번에 1번쯤 '요청 없음'). 사진이 실제로 받아지는지는 이벤트를 기다리지 말고 그 주소를 **직접 받아** 확인한다 | 27-publish-share.md · api-spec.md §8 · db-schema.md §5 |
| e2e194 | **MCP 커넥터 1단계 — AI 대화에서 맵이 하나 생긴다 (PAT + `create_map`)** (2026-09-04 사용자 결정: 경계=공개, 1단계 착수) | 구성: 진짜 API(빌드본) + 진짜 PostgreSQL 16 + 진짜 Chromium(vite dev). API 를 **두 벌** 띄운다 — `AUTH_MODE=supabase`(:3399, MCP 열림)와 `AUTH_MODE=dev`(:3398, 열리지 않아야 함). **서버 14항목 + 화면 6항목 + 단위 41항목**. **서버** ①발급 → 원문이 응답에만 있고 DB 는 sha256 64자 hex, 로그에도 원문 없음 ②`initialize` 가 요청한 버전(`2025-06-18`)으로 답하고 능력은 `tools` 뿐 ③`notifications/initialized` 는 **202 + 본문 0바이트**(통지에는 응답하지 않는다) ④`tools/list` → `create_map` 하나 ⑤★ `tools/call` 로 **맵이 실제로 생긴다**(가지 2 · 노드 8) ⑤b `GET /maps` 에 보이고 `nodeCount 9 · docBytes 900`(=쿼터를 그대로 쓴다) ⑤c `GET /maps/:id/document` 가 `v:2` + `editor{radial-bidirectional,1,1}` — **프런트 `buildSnapshot()` 과 같은 모양** ⑥무토큰 → 401 + `WWW-Authenticate` ⑦엉뚱한 토큰 → 401 ⑧`GET /v1/mcp` → **405 + `Allow: POST`** ⑨견출 없는 글 → JSON-RPC 오류가 아니라 **`isError:true` 결과**(AI 가 읽고 고쳐 다시 부를 수 있게) ⑨b 이름 중복도 같은 방식 ⑨c 없는 도구도 같은 방식 ⑨d 없는 **메서드**는 `-32601` ⑩폐기 → 그 토큰이 **즉시 401** ⑩b `last_used_at` 이 남아 있다 ⑪★ 남의 JWT 로 폐기 → **404**, 목록에도 안 보인다 ⑫★★ **`AUTH_MODE=dev` 에서는 토큰 없이도, `x-user-id` 로도 403** ⑬같은 배포의 토큰 화면은 `available:false` ⑬b★ **델타 SQL 미적용을 흉내내면**(`api_tokens` 를 rename) 목록이 `ready:false` 로 답하고 발급은 이유가 든 503, **맵 목록은 200**(다른 기능 무영향), MCP 본선은 500 이 아니라 **401**, health 는 `degraded`+`missingTables:[api_tokens]`. **화면**(아바타 ▸ 🔌 AI 커넥터(MCP)) ⑭메뉴 항목·대화상자 ⑮dev 배포에서 **발급 전에** 이유를 보여 준다 ⑯발급하면 원문 상자 + "다시 볼 수 없습니다" 가 **상자 위에** ⑰목록에 줄이 생긴다 ⑱[폐기] 는 **한 번 더 묻는다** ⑲폐기 뒤 취소선 + [폐기] 버튼이 사라진다. **단위**(`npm run test:mcp`) — mmd→스냅샷 16항목(껍데기 모양·견출 없으면 거절·블록 배치 두 갈래·제목 규칙) + JSON-RPC 25항목(버전 협상·통지 판정·봉투 판정·응답 모양·**도구가 하나뿐인지**). **회귀**: 스모크 40/40 그대로. **왜 이렇게** — `create_map` 이 만드는 것은 사용자 문서함에 남는 맵이라, 스냅샷 모양이 프런트와 어긋나면 "저장했는데 안 열린다" 로 겪는다(⑤c 가 그 자리). 함정 3가지 — ⑴**`editor.spacing` 은 픽셀이 아니라 배율**(0.9~2)이다 — 260 을 넣으면 앱이 2 로 잘라 간격 최대인 맵이 열린다 ⑵**dev 모드 차단은 "아무도 안 부르겠지"에 기대면 안 된다** — 헤더 하나로 남이 되는 모드라 가드에서 막는다(⑫) ⑶**도구 실패를 JSON-RPC 오류로 올리면 AI 가 고쳐 부를 수 없다** — `isError` 결과여야 그 문장이 대화로 돌아온다(⑨) | mcp-connector.md §9 · api-spec.md 40a~40d · open-core-boundary.md §3.1 ④ |
| e2e193 | **'AI 설정' 이 아바타 메뉴로 옮겨 갔다 + 우선순위·모델·프롬프트 템플릿이 계정을 따라온다** (2026-09-04 사용자 요청) | 구성: 진짜 Chromium + vite dev(가짜 GoTrue) + 진짜 API·PG, 브라우저 컨텍스트 2개. **11항목**. ①아바타 메뉴 항목이 'AI 설정' 이고 대화상자가 열린다 ①b~d 대화상자에 사용 우선순위 3행 · 키 입력 3칸 · 모델 선택 3개 · 키 발급 방법 3개 · mmd 프롬프트 템플릿 편집칸 ②★ 우선순위(▲ 두 번)·모델(직접 입력)·프롬프트를 바꾸면 1.5초 안에 **계정(`/account/ai-settings`)에 저장된다** ③**AI 생성 패널에 생성/설정 전환 탭이 없다** ③b★ 키 없이 "API 키를 등록하세요" 를 누르면 **AI 설정 대화상자**가 열린다(API 키 모드로 바꿔야 그 버튼이 보인다 — 키가 없으면 기본이 웹 AI 모드) ④★ 다른 브라우저에서 로그인만 하면 **우선순위 gemini 첫째 · 직접 입력 모델 · 프롬프트 템플릿**이 그대로 ⑤'기본 템플릿 복원'(confirm) 도 계정에 반영된다. **왜 이렇게** — 프로필의 'AI 설정' 인데 브라우저마다 다르면 반쪽이라, 키(암호화)와 같은 규칙으로 설정(평문 JSON)도 계정에 붙였다. 함정 2가지 — ⑴**서버 값을 반영하는 동안 구독이 되돌려 보내면 안 된다**(`applyingRemote`) ⑵Playwright 는 `window.confirm` 을 기본으로 **취소**한다 — 복원 버튼 검증은 `dialog` 를 받아 accept 해야 한다 | 18-ai.md §키 보관 · api-spec 19g·19h · auth-session-ui §2 |
| e2e192 | **AI API 키를 계정에 암호화 보관 — 브라우저·PC 를 바꿔도 따라온다** (2026-09-04 사용자 결정, A안) | 구성: 진짜 Chromium(브라우저 컨텍스트 3개 = 서로 다른 PC) + vite dev(가짜 GoTrue) + 진짜 API(`AI_KEY_SECRET` 설정)·PostgreSQL(`user_ai_keys`). **11 + 3 항목**. ①계정 메뉴 → 'AI API 키' 대화상자, 안내가 "계정에 암호화 보관" ②★ 입력 1.5초 뒤 배지 "계정에 저장됨 …ABCD" ②b★ 서버 행은 `v1:…` 암호문, API 가 본인에게만 복호화 ③★ **다른 브라우저(빈 localStorage)에서 로그인만 하면 키가 채워져 있다** ④★ 칸을 비우면 계정에서도 지워진다 ④b배지 사라짐 ⑤★ **예전부터 브라우저에만 있던 키**(addInitScript 로 심음)가 로그인 시 계정으로 올라간다 ⑤b배지 ⑥★ 로그아웃하면 계정에서 받아 온 키가 브라우저에서 지워진다(공용 PC) ⑥b계정에는 남는다 ⑦★ **다른 곳에서 지운 키가 되살아나지 않는다** — 처음 구현에서는 옛 값을 쥔 브라우저가 로그인하며 "브라우저 전용 키" 로 오인해 다시 올렸다(FAIL) → `synced` 표시로 구분해 고쳤다. **보관 꺼짐(e2e192b, `AI_KEY_SECRET` 없이 기동)** ⑧★ 안내가 이유(`AI_KEY_SECRET`)와 "이 브라우저에만" 을 말한다 ⑨★ 그래도 키는 브라우저에 등록되고 배지 "이 브라우저에 등록됨", 오류 없음 ⑨b localStorage 에 남는다. **단위 9항목**(`npm run test:ai-keys`): 형식·평문 미노출·왕복·iv 무작위·비밀 불일치 null·손상 null·형식 아님 null·긴 키·힌트. **스모크**: enabled 왕복(등록→복호화 조회→남의 것 격리→알 수 없는 회사 400→빈 키 삭제) / 꺼짐이면 503. **왜 만들었나** — 키가 브라우저에만 있어 주소가 바뀐 날(dev→pro-dev) 사라진 것처럼 보였다. 함정 2가지 — ⑴**"브라우저에만 있던 키는 계정으로" 규칙은 "계정에서 지운 키" 와 구분해야 한다** — 같은 모양(계정에 없음·브라우저에 있음)이라 표시가 필요하다 ⑵**비밀이 바뀌면 못 푸는 행은 예외가 아니라 "없음"** 으로 준다 — 한 회사 때문에 다른 회사 키까지 잃지 않는다 | 18-ai.md §키 보관 · api-spec.md 19e·19f · dev-server-coolify.md(AI_KEY_SECRET) · dev-server-runbook.md §1.5-0 |
| e2e191 | **레벨별로 쓸 수 없는 레이아웃은 걸러 내고 알린다** (2026-09-03 사용자 보고) | 구성: 진짜 Chromium 이 dev 서버의 실제 모듈을 불러 호출 + `resolveDeclaration` 단위 **23항목**(9항목 신규). **8항목**. ①`levels: 2: {layout: kanban}` 은 **건너뛴다** — `settings.levelLayouts` 가 아예 안 생기고 노드 `layoutType` 도 null ②건너뛴 것을 `skipped: ["2레벨의 'kanban'"]` 로 돌려주고 불러오기 안내에 붙는다 ③**1레벨 칸반은 그대로 통과** — `editor.layoutType`=kanban 으로 가고 맵 전체가 칸반 보드로 그려진다(사용자 화면으로 확인) ④**그 값을 2레벨 이하로 물려주지 않는다** — 예전에는 1레벨 값이 cascade 로 노드까지 박혀 엔진이 무시하는 쓰레기 값이 남았다 ⑤건너뛴 레벨 다음은 제 몫을 한다(`2:kanban, 3:tree-right` → 3레벨부터 정상) ⑥정규화 뒤에 판정한다(`tree` → `tree-right` 로 보고 통과) ⑦`levels: 1+2` (진행트리/계층형)와 ⑧`template: progtree-tree` 는 **회귀 없음**. **왜 고쳤나** — 엔진의 `SUBTREE_SUPPORTED` 에 없는 레이아웃(칸반·프리폼 등)은 노드에 박혀도 `walk` 이 조용히 지나간다. 그런데 선언 해석의 `LAYOUTS` 집합은 그것들까지 받아들여, 문서에 적으면 **아무 말 없이 사라졌다**. 1레벨은 되고 2레벨은 안 되는데 문서만 봐서는 구분이 안 갔다. 함정 2가지 — ⑴**판정을 두 벌로 만들면 안 된다.** `SUBTREE_SUPPORTED` 를 export 해 선언 해석이 그대로 읽는다 — 따로 적어 두면 "패널에서는 못 고르는데 문서로는 적히는" 값이 다시 생긴다 ⑵**1레벨 값을 상속시키면 안 된다.** 1레벨은 맵 전체라 칸반도 되지만, 그 값을 더 깊은 레벨로 물려주면 못 쓰는 값이 노드에 박힌다 — `lastLayout` 은 쓸 수 있을 때만 세운다 | emm-spec.md · 08-layout.md |
| e2e189 | **새 노드·AI 삽입 노드의 서브트리 레이아웃이 같은 레벨의 형제와 같다** (2026-09-04 사용자 보고) | 구성: 진짜 Chromium + vite dev(가짜 GoTrue) — 스토어를 dev 서버 모듈로 직접 부른다. 맵 3벌. **10항목**. MAP1(설정 없음 · 템플릿 노드에만 `layoutType`): ①★ 2레벨에 새 자식 → 형제와 같은 `tree-right`(+`edgeType`) ②★ 2레벨 형제 추가 → `tree-right` ③★ **손으로 만든 승인 노드에 AI 삽입 → 그 노드가 `tree-right` 가 된다**(사용자 보고 그 자리) ③b삽입된 3레벨은 정해진 것이 없어 미지정 ④1레벨 새 가지 → `process-tree-right` ⑤삽입 노드의 기존 `layoutType` 은 그대로 ⑥회귀 — 되돌리기 1단계. MAP2(`settings.levelLayouts` 있음): ⑦★ 설정이 이긴다(2레벨 `timeline`) ⑧★ 삽입은 층마다(받는 노드 `timeline` · 3레벨 `tree-down` · 4레벨 없음). MAP3(어디에도 없음): ⑨회귀 — 새 노드도 미지정(부모·맵 상속 그대로). **왜 고쳤나** — 새 노드는 `layoutType` 미지정이 원칙(08-layout §6.2)인데, 템플릿 맵은 레벨마다 값이 박혀 있어 손으로 만든 노드만 다른 모양으로 펼쳐졌다. 함정 1가지 — **설정이 있으면 형제를 보지 않는다**: 형제 스캔은 설정이 없던 옛 저장본을 위한 보조 규칙이라, 둘이 다르면 설정(사용자가 고른 것)이 이긴다 | 08-layout.md §6.1·§6.2 |
| e2e188 | **맵을 열면 캔버스가 비어 보인다 — 뷰포트는 문서 경계를 넘지 않는다** (2026-09-04 사용자 보고) | 구성: 진짜 Chromium + vite dev(가짜 GoTrue) + 진짜 API·PostgreSQL. 진행트리 맵 A · 방사형 맵 B 를 서버에 만들어 둔다. **7항목**. ①로그인 직후 A 열기 = 100%·원위치·중심 노드가 보인다 ②(준비) 180% 로 pan(−2600,−900) → 중심 노드가 화면 밖 ③★ **닫고 B 를 열면 100%·원위치로 돌아와 중심 노드가 보인다** — 수정 전에는 180%·pan 그대로라 **빈 화면**(스크린샷으로 확인, 사용자 보고와 같다) ④같은 문서의 편집·되돌리기는 뷰포트를 건드리지 않는다(150%·pan 유지) ⑤★ 새 맵(문서 교체)도 100%·원위치 ⑥**회귀** — 아웃라인 전체 모드에 다녀와도 뷰포트 유지(Canvas 재마운트는 문서 교체가 아니다) ⑦`?map=` 새 탭도 100%·원위치. **왜 고쳤나** — 뷰포트(`viewportStore`)와 문서(`documentStore`)가 따로라 문서를 바꿔도 카메라가 옛 자리를 봤다. 되돌리기 스택을 끊는 `asDocumentSwap` 에서 `viewport.reset()` 을 함께 부른다 — 문서 경계 한 곳에 규칙을 둔다. 함정 1가지 — **fit 이 아니라 100%** 다: 큰 맵을 fit 하면 읽을 수 없는 배율이 되고, 새로고침·새 탭과도 어긋난다 | 10-canvas.md(문서 교체 행 · 마지막 절) |
| e2e187 | **HTML 뷰어 — 접힌 채 내보낸 진행트리 맵을 펼치면 맵이 사라졌다** (2026-09-04 사용자 보고) | 구성: 진짜 Chromium 이 dev 서버 모듈 `buildStandaloneHtml` 로 **1단계 11개가 접힌 진행트리 맵**(총 95노드 · 코드·표·체크 포함)을 내보내 `file://` 로 연다. **8항목**. ①초기 화면 1단계 12개 · NaN 없음 ①b**숨은 노드까지 전부 `pos` 가 있다** ②★ 모두 펼치기 → **95개 전부** 그려진다 ②b★ NaN 좌표 없음 ②c콘솔 오류 없음 ③모두 접기 → 12개 ③b★ 1단계 +N 칩 하나를 누르면 그 아래만 펼쳐지고 NaN 없음 ④★ **숨은 노드 83개의 `pos` 를 지운 채(옛 파일 모양) 펼쳐도** 뷰어가 스스로 재서 95개를 그린다. **되돌려 깨뜨리기** — 수정 전 같은 스크립트에서 모두 펼치기 뒤 **노드 2개만 남고** `path d` 에 `V NaN H NaN`, `rect x` 에 `NaN` 콘솔 오류 — 사용자 화면(백지)과 같은 모양. **왜 고쳤나** — 레이아웃 엔진이 접힌 노드의 자식을 배치에서 빼서 그 아래 노드에 `pos` 가 없었고, 뷰어 `reflowFixed.prep` 이 `pos` 있는 자식만 따라 들어가 크기 없는 블록을 더했다. 내보내기는 전부 펼친 사본을 한 번 더 배치해 빠진 크기를 채우고, 뷰어는 `pos` 없는 자식을 `measure` 로 스스로 잰다. 함정 1가지 — **위치가 아니라 크기가 전부다**: 숨은 노드의 x·y 는 뷰어가 다시 계산하므로 펼친 사본의 좌표를 그대로 써도 화면이 어긋나지 않는다 | 20-export.md(내보내기 방식 표) |
| e2e186 | **HTML 뷰어 아웃라인 양방향 동기 — 맵 노드 선택 → 아웃라인 행으로 이동** (2026-09-04 사용자 보고) | 구성: 진짜 Chromium 이 dev 서버 모듈 `buildStandaloneHtml` 로 **가지 60개 맵**(아웃라인이 넘치도록)을 내보내 `file://` 로 연다. **11항목**. ①아웃라인이 넘친다 ②아래쪽 행(b50)은 처음엔 안 보인다 ③맵의 '가지 50' 노드 클릭 ④★ 그 행이 `sel` 로 강조된다 ⑤★ 아웃라인이 그 행으로 스크롤돼 보인다(scrollTop 2131) ⑥다른 노드(가지 3)를 고르면 위로 돌아온다 ⑥b이전 행 강조는 지워진다 ⑦★ **선택이 그대로면 접기/펴기로 다시 그려져도 스크롤을 끌고 가지 않는다**(0 → 0) ⑧아웃라인 행 클릭 = `on`+`sel` 한 행만 ⑨맵에서 그 노드가 노란 강조(반대 방향 유지) ⑩빈 캔버스 클릭으로 선택을 풀면 아웃라인 강조도 사라진다. **왜 고쳤나** — 뷰어 `buildOutline` 이 검색 강조(`SEARCHHIT`)만 보고 맵 선택(`SEL`)은 보지 않았고, 스크롤은 아예 없었다. `render()` 끝의 `syncOutline` 에서 선택 행을 표시하고, 선택 id 가 바뀐 때만 `scrollIntoView` 한다. 함정 2가지 — ⑴**매 재구축마다 스크롤하면 안 된다**(접기 한 번에 화면이 튄다) — 마지막으로 스크롤한 id 를 기억한다 ⑵Playwright 의 `click()` 은 대상을 화면에 보이게 **먼저 스크롤**하므로 ⑦ 같은 검사에서는 DOM 이벤트로 눌러야 한다(테스트 함정) | 20-export.md(아웃라인 분할) |
| e2e185 | **HTML 뷰어 아웃라인이 코드·표·체크를 에디터와 같이 그린다 + `?map=` 안내 자동 해제** (2026-09-04 사용자 보고) | 구성: 진짜 Chromium 이 dev 서버 모듈 `buildStandaloneHtml` 을 불러 **실제 내보내기 HTML** 을 만들고 `file://` 로 연다 + 가짜 GoTrue + 진짜 API·PG(⑬). **15항목**. ①HTML 생성(233KB) ②◫ 아웃라인 페인 ③★ 코드가 '⧉코드' 칩이 아니라 **실제 코드 줄**로 보인다 ④★ 코드 패널 = 언어 라벨(`bash`) + ⧉ 복사 + 모노 줄 2개(`.mm-ol-code`) ⑤★ 표가 '⊞표' 칩이 아니라 **격자 표**(th 2·td 4) ⑥셀 내용이 원문 그대로 ⑦★ `- [x]`/`- [ ]` = 체크 글리프 2개(완료 1) + `**굵게**` 마커 숨김 ⑧굵게가 `font-weight:700` ⑨코드 앞·뒤 텍스트가 **원문 순서** ⑩행 클릭 = 노드 강조(기존 동작 유지) ⑪전체 아웃라인 모드에서도 표 ⑫**검색 결과 한 줄 요약은 여전히 ⧉코드 로 접힌다**(그 규칙의 자리는 거기다) ⑬a·b·c★ 없는 id 로 `?map=` 을 열어 안내+문서함이 뜬 뒤 **문서함에서 맵을 열면 안내가 사라지고** 맵이 캔버스에 보인다. **왜 고쳤나** — 뷰어 `buildOutline` 이 검색 결과용 `flattenText`(접기)로 행 본문을 그려, 에디터 아웃라인(`NodeRichText`)과 달랐다. 뷰어에 있던 노트 패널 DOM(`.mm-code`·`.mm-table`)과 `parseMdCode`/`parseMdTable`/`parseInlineSegs` 를 그대로 써서 `richTextEl` 을 만들었다(`parseMdCode` 에 `after` 추가). 안내는 `urlMapErr` 상태가 한 번 서면 지워지는 길이 없었다 → 문서가 비어 있지 않게 되면 거둔다. 함정 2가지 — ⑴**VIEWER_JS 는 `String.raw` 템플릿이라 주석에도 백틱 3개를 쓸 수 없다**(템플릿이 끝난다 — tsc 가 잡았다) ⑵Playwright 의 `innerText` 는 코드 줄의 NBSP 를 그대로 주고 SVG `<text>` 에는 아예 없다(`textContent` 로 읽어야 한다) — 테스트 쪽 함정이지 제품 함정이 아니다 | 20-export.md(아웃라인 분할) · 14-save.md §7.12 |
| e2e184 | **토큰 갱신이 열린 문서를 지웠다 — 로그인 전환은 계정으로 판정 + 빈 자리표시 저장 거절 + `?map=` 탈출** (2026-09-04 사용자 보고) | 구성: 진짜 Chromium + vite dev :5199(`VITE_SUPABASE_URL`=**가짜 GoTrue :54321**, `expires_in=30` 이라 만료 60초 전 규칙에 걸려 **모든 API 호출 직전에 토큰 갱신**이 일어난다 — 실사용의 "로그인 1시간 뒤" 를 매 호출로 압축) + 진짜 API :3001(`AUTH_MODE=dev`) + 진짜 PostgreSQL 16 :5433. **23항목**. ①로그인 → 문서함 ②새 맵 11노드 ③a☁ 저장 대화상자를 여는 사이(폴더 조회) **갱신이 실제로 일어났다**(가짜 GoTrue 카운터) ③b★ 그래도 캔버스가 '문서 없음' 으로 안 바뀐다 ③c★ 문서함이 멋대로 안 열린다 ④a·b·c★ 저장된 서버 문서에 **가지 3개**·중심 주제가 '문서 없음' 이 아니다 ⑤a·b★ 연결된 맵의 재저장(갱신 동반) 뒤에도 문서·`cloudMapId` 가 그대로(다른 이름 저장 버튼 유지) ⑥a~f★ 없는 id 로 `?map=` 을 열면 **서버가 말한 이유**가 붙은 안내 + **문서함이 곧바로 열린다** · 빈 문서에서 '맵 닫기' 도 문서함으로 · 안내 ✕ 로 닫힘 ⑦a·b★ '문서 없음' 자리표시에서 `saveNewMap` 은 거절되고 서버에 맵이 안 생긴다 ⑧a·b·c `PUT …/document` 를 한 번 끊으면(`page.route`) `saveNewMap` 이 실패로 끝나고 **유령 맵(문서 없는 맵)이 문서함에 남지 않으며** 화면 문서는 그대로 ⑨회귀 — 로그아웃 → 재로그인 뒤에는 이전 문서가 남지 않는다. **되돌려 깨뜨리기** — 수정 전 같은 스크립트에서 ③b·③c·④b·④c·⑤a·⑤b·⑥b·⑥c **8항목 FAIL**(캔버스 '문서 없음' · 서버 문서 `branches=0, root='문서 없음'` · 문서함이 뒤에서 열림 · 연결 끊김) — 사용자 보고와 같은 모양이다. **왜 고쳤나** — `EditorPage` 의 로그인 전환 리셋이 `[session, guest]` 를 의존성으로 써서, `getFreshAccessToken` 이 만드는 **새 세션 객체**를 계정 전환으로 오인했다(`clearCurrentMap`). 함정 2가지 — ⑴**`session` 객체를 의존성으로 쓰지 않는다** — `userId` 가 계정의 정체다. 로그아웃(`null`)은 그대로 잡힌다 ⑵**서버의 빈 문서 가드(§7.2)는 새 맵을 못 막는다** — 덮을 것이 없기 때문이다. 그래서 `saveNewMap` 이 보내기 직전에 자리표시를 본다 | 14-save.md §7.12 · auth-session-ui.md §4-1 · document-library.md §5-0 |
| e2e183 | **`emm` 선언의 레벨별 레이아웃이 그림에 반영된다 + levelLayouts 색인 통일** (2026-09-03 사용자 조사) | 구성: 진짜 Chromium 이 **dev 서버가 서빙하는 실제 모듈**을 `import('/src/utils/…')` 로 불러 호출한다(번들이 아니라 소스 경로 그대로라 `import.meta.env` 가 살아 있다) + `resolveDeclaration` 단위 14항목. **9항목**. ①`template: progtree-tree` 를 불러오면 **맵 전체 `process-tree-right` + depth 1~4 노드 전부 `tree-right`** ②`levels: {2: {layout: kanban}}` 도 같다 ③**선언 없는 .md 는 그대로** — `settings` null · 노드 `layoutType` 전부 null ④`settings.levelLayouts` 의 `[1]` 이 "2레벨"이다(설정 패널 `MapSettingsPanel:272` 가 읽는 칸) ⑤`applyLevelLayout(4, …)` 이 **depth 4 와 5 둘 다** 바꾼다("그 이상 전부") ⑥`radial` 이면 `edgeType`=`curve-line`, 아니면 `tree-line` ⑦`null` 이면 `layoutType`·`edgeType` 이 함께 해제된다 ⑧**선언에 없는 레벨의 기존 오버라이드는 남는다** — depth 2 의 `timeline` 이 2레벨만 선언한 뒤에도 그대로다(빈 칸은 "지워라"가 아니라 "말한 적 없다") ⑨단위 14항목 전부 통과, `levelShapes[2]`·`levelLayouts[2]` 가 **같은 레벨을 가리킨다**. **되돌려 깨뜨리기** — 수정 전에는 같은 파일에서 노드 `layoutType` 이 **전부 null**(그림에 아무 반영 없음)이고 `settings.levelLayouts` 가 `[null,null,'tree-right',…]` 로 **한 칸 밀려** 있었다. **왜 고쳤나** — 레이아웃 엔진은 `settings` 를 읽지 않는다(`apps/frontend/src/layout/` 전체에서 참조 0건). 노드 `layoutType` 이 단일 진실인데 불러오기는 `settings` 만 합치고 있었다. 함정 2가지 — ⑴**엔진이 `settings` 를 읽게 만들면 안 된다.** 그러면 노드와 `settings` 중 어느 쪽이 이기는지 또 정해야 한다 ⑵**순회 규칙을 두 벌로 만들면 안 된다.** 설정 패널과 불러오기가 각자 순회하면 "4레벨=그 이상 전부"·`edgeType` 같은 세부가 언젠가 어긋난다 — `utils/levelLayouts.ts` 한 벌로 모았다 | 13-version-history.md 아님 · emm-spec.md · markdown-export.md |
| e2e182 | **에디터 실사용 3건 — 새 노드 점·좁은 툴바·'저장 안 됨' 문구** (2026-09-02 사용자 보고) | 구성: 진짜 Chromium + 진짜 dev 서버(:5199) 를 **되돌려 깨뜨리는 것까지** 확인. **11항목**. ①**새 형제 노드에 '•' 가 안 붙는다** — `Shift+Space` 로 1레벨 형제를 만들고 SVG 텍스트에서 `'•'` 개수를 센다(0개). **되돌리면 1개가 다시 생긴다**(수정 전 실측) ②**사용자가 넣은 아이콘은 그대로다** — 샘플 맵의 🧱·✨·👥·🚀·📊·⚠️ 6개가 살아 있다(일괄 제거를 하지 않았다는 증거) ③~⑥**창 폭 1400·1100·900·700px 에서 배지가 세로로 안 쌓인다** — 배지 실측 높이 25·25·14·14px, `white-space: nowrap`. **되돌리면 900·700px 에서 배지 높이가 240px** 이 된다(52px 툴바 안에서 글자가 한 줄에 하나씩 쌓인 것) ⑦**같은 폭에서 'AI 생성'·'공유' 버튼도 안 쌓인다** — 수정 전 47~65px·52px 였다 ⑧**툴바 높이는 어느 폭에서나 52px** (캔버스 레이아웃 전제를 안 건드렸다) ⑨**1100px 에서 배지 문구가 짧아진다**('새 문서') ⑩**900px 이하에서는 점만 남고 버튼은 아이콘만** — 저장·맵 닫기·공유·AI 네 버튼이 **모두 그대로 있고 title 도 살아 있다**(숨긴 것은 라벨 텍스트뿐) ⑪**새 맵 배지가 중립색** — `rgb(107,99,88)` = `t.textMuted`. **되돌리면 `rgb(202,138,4)`**(경고색)이다. **왜 고쳤나** — ⓐ `makeBranch` 가 `icon: node.icon ?? '•'` 로 정규화 기본값을 채워, 사용자가 지정한 적 없는 점이 화면에 나왔다 ⓑ 툴바에 `white-space` 지정이 없어 좁히면 글자가 세로로 쌓였다 ⓒ `unsaved` 는 실패가 아니라 '아직 서버에 없다' 는 **정상 초기 상태**인데(툴팁이 처음부터 그렇게 적고 있었다) 경고색 '저장 안 됨' 이라, 새 맵을 만들자마자 뭔가 실패한 것처럼 보였다. 함정 2가지 — ⑴**기존 맵의 '•' 는 데이터로 박혀 있어 코드로는 안 사라진다.** 사용자가 일부러 넣은 '•' 와 구분할 수 없어 **일괄 제거 마이그레이션을 만들지 않았다** ⑵**폭 판정 기준을 둘로 두면 안 된다** — 미디어쿼리(뷰포트)와 ResizeObserver(요소)를 섞으면 분할 보기에서 어긋난다. 툴바 자신의 폭 하나만 잰다 | 13-version-history.md · ui-ux-spec.md |
| e2e190 | **AI 지시문이 점검표를 체크리스트로 만들게 한다** (2026-09-04 사용자 보고) | 구성: `packages/emm-parser` 직접 호출(진짜 파서) + 프런트엔드 타입체크·빌드. **파서 5 + 프롬프트 5**. **증상** — AI 로 만든 맵의 '최종 점검표'가 **표**로 나오고 확인 열에 `□` 글자만 있어 **누를 수 없었다**. **원인은 지시문이었다** — `emmSystemPrompt.ts` 규칙 14 가 `→ 최종 점검표(표)` 라고 못 박고 있었다. **파서 실측 5** — ①표 셀에 `- [ ]` 를 넣으면 `table` 블록의 **본문 텍스트**로만 남는다(체크 정규식 `/^[ \t]*[-*+]\s+\[([ xX])\]/` 가 **줄 시작**을 요구한다 — 셀은 `\|` 로 시작한다) ②`☐` 문자도 마찬가지 ③`- [ ]` 로 쓰면 `checklist` 블록 + `checked` 플래그 ④**★ 노드 배치(`blockPlacement:'node'` — AI 생성이 실제로 쓰는 값)에서도** 노드 본문에 `- [ ]` 줄이 남아 `mdCheck.ts` 가 체크박스 글리프로 그리고 **클릭 토글된다** ⑤표는 노드 배치에서도 그냥 텍스트다. **즉 체크리스트로 쓰면 노트·노드 두 배치 모두 눌린다.** **프롬프트 5** — ⑥규칙 8-1(체크리스트) 신설 ⑦규칙 7 에 '체크 목록은 표로 쓰지 마라' ⑧규칙 14 를 `최종 점검표(- [ ] 체크리스트)` 로 ⑨`tech`·`wbs` 유형별 지시에도 보강 ⑩**★ 마이그레이션** — 직전 기본값(v4.2)을 `EMM_SYSTEM_PROMPT_PREVIOUS` 에 넣었다. 빠뜨리면 **기본값을 쓰던 사용자가 옛 지시문에 갇힌다**(`aiSettingsStore.ts` 의 migrate 가 PREVIOUS 와 일치할 때만 갱신한다). 현행이 PREVIOUS 에 없는 것도 확인했다(무한 갱신 방지). 함정 1가지 — **PREVIOUS 안의 옛 보관본은 고치면 안 된다.** `최종 점검표(표)` 가 5건 남아 있는데 그것이 옛 기본값을 알아보는 지문이다 — 고치면 마이그레이션이 아무도 못 알아본다 **★ 실사용 확인 (2026-09-04, 사용자)** — 지시문을 고친 뒤 AI 생성으로 **체크리스트가 실제로 나오는 것**을 확인했다. 고치기 전에는 같은 자리가 표 + `□` 글자였다. 지시문 한 줄(`최종 점검표(표)`)이 결과를 정하고 있었다는 뜻이다. | emm-prompt-templates.md · easymindmap-copilot-gpt.md |
| e2e181 | **헬스체크가 배포 반영을 말한다 — 커밋 SHA + 런타임 버전** (2026-09-02 사용자 요청) | 구성: 진짜 PostgreSQL 16 + 빌드 산출물 `dist/main.js` 를 환경변수만 바꿔 **네 번** 기동. **6항목**. ①`SOURCE_COMMIT` 을 주면 `commit`(12자)과 `runtime{node,nestjs,express}` 가 실려 온다 ②**커밋 환경변수가 하나도 없으면 `commit` 필드가 통째로 빠진다**(빈 문자열이 아니다 — 없는 것과 모르는 것을 섞지 않는다) ③폴백 이름 `GIT_SHA` 도 읽는다 ④**40자 SHA 가 12자로 잘린다**(사람이 눈으로 대조하는 값이다) ⑤`SOURCE_COMMIT` 이 `GIT_SHA` 를 이긴다(우선순위) ⑥**회귀** — 스모크 33/33, CI 가 쓰는 `grep '"schema":"ok"'` 도 그대로 통과(필드를 더해도 기존 검사가 안 깨진다). **왜 만들었나** — 그전 응답은 `{status,db,schema,time}` 뿐이라 **옛 코드가 돌고 있어도 똑같았다**. NestJS 11 이관(#347) 뒤 헬스체크만 보고 '서버에 반영됐다'고 판단했는데, 그것이 근거가 못 된다는 것을 사용자 지적으로 알았다(`schema:ok` 는 DB 이야기다). 이제 `runtime` 만 봐도 새 빌드인지 알 수 있다. **다만 `commit` 은 빌드한 저장소의 SHA 다** — 개발 서버는 유료판 private 저장소에서 빌드되므로 공개 저장소의 `git log` 와 대조하면 언제나 어긋난다(2026-09-02 실측: 서버가 `44d642ca5537` 을 보고했고 공개 저장소에 없는 커밋이었다). 런북에 그렇게 적었다. 함정 1가지 — **버전을 정적 import 로 읽으면 안 된다**: 패키지가 `exports` 로 `package.json` 을 막아 두면(`file-type` 이 실제로 그렇다) 헬스체크가 통째로 죽는다. `require` 를 `try/catch` 로 감싸 **모르면 그 필드만 뺀다** | api-spec.md §20 · dev-server-runbook.md §0 ①b |
| e2e180 | **NestJS 10 → 11 · Express 4 → 5 이관** (2026-09-02) | 구성: **진짜 PostgreSQL 16**(로컬 초기화 후 스키마 4벌 로드, 28표) + 빌드 산출물 `dist/main.js` 직접 기동 + 진짜 HTTP·multipart. **부팅 2** — ①`AUTH_MODE=dev` 로 기동해 `/v1/health` 가 `{db:up, schema:ok}` ②**★ `AUTH_MODE=supabase` + `--no-experimental-require-module`** 로 기동해 토큰 없는 `/v1/maps` 가 401. **스모크 33/33** — 맵 CRUD · 노드 이동(ltree) · 순환 차단 · autosave 3종(신규·중복 patchId 409·버전 충돌 409) · 문서 스냅샷 왕복 · from-url 차단 9종 · cascade 삭제 · 사용자 격리. **vault 단위 전부 통과**. **레이트리밋 3** — `RATE_LIMIT_MAX=5` 로 띄워 ③5회까지 200 ④6회째부터 429 ⑤**커스텀 한국어 메시지와 `retryAfterSec` 이 살아 있다**(`RateLimitGuard extends ThrottlerGuard` 가 11 에서도 동작). **첨부 5** — ⑥한글 파일명 업로드 후 DB `name` 이 `한글 파일명 테스트.txt` (multer 2.2.0 도 `originalname` 을 latin1 로 넘긴다 — `attachments.service.ts:124` 의 복원 전제 유지) ⑦다운로드 200 + RFC5987 파일명 + 내용 일치 ⑧**★ 청크 업로드 3단(start → part PUT → complete)이 112바이트를 무손실 왕복** — `application/octet-stream` 본문을 body-parser 2 가 삼키지 않는다(삼켰으면 **0바이트 조각이 조용히 쌓인다**). **★ 잡은 회귀 1가지** — `@nestjs/config@12` 는 `"type": "module"` 인 **ESM 전용**이라 CJS 빌드가 `require()` 로 못 읽는다(`ERR_REQUIRE_ESM`). **dev 모드 기동과 스모크는 전부 통과했고 supabase 모드 부팅 스모크만 잡았다** — Node 22 는 기본값이 `require(ESM)` 을 허용하지만 컨테이너의 Node 20 은 아니라, 그대로 배포하면 터진다. `^4.0.4`(CJS, lodash 4.18.1 이라 취약하지도 않다)로 되돌려 해결. 함정 2가지 — ⑴**스모크는 멱등하지 않다.** 연달아 두 번 돌리면 '같은 이름 맵이 이미 있습니다'(409)로 6건이 깨진다 — DB 를 새로 만들고 한 번만 돌려야 한다 ⑵**`@nestjs/throttler` 6.5.0 이 NestJS 12 를 peer 로 선언하지 않는다**(`^11.0.0` 까지). 그래서 12 로 가면 `npm ci` 가 ERESOLVE 로 막힌다 — 11.2.3 이 취약점(`@nestjs/core <=11.1.17`)을 이미 해소하므로 11 로 멈췄다 **★ 브라우저 실사용 확인 (2026-09-04, 사용자)** — dev 서버에 배포된 상태에서 ①맵을 저장하고 ②노드에 **한글 이름 파일**(`[2025]서버구성-Hnglife.md`)을 첨부해 **파일명이 화면에 온전히 표시되는 것**까지 봤다. multer 2.2.0 의 latin1 전제와 Express 5 라우팅이 실제 화면에서 도는 것을 확인한 것이라, 이 이관에서 **로컬 검증만으로는 덮지 못하던 마지막 자리**가 닫혔다. 같은 날 `/v1/health` 가 `runtime{nestjs:11.2.3, express:5.2.1}` 을 보고해 **서버 반영도 함께 확정**됐다(e2e181). | backend-architecture.md · rate-limit.md · attachment-storage.md |
| e2e179 | **vault 미러가 실제로 파일을 만든다** (2026-08-23, vault 미러 슬라이스 3) | 구성: **진짜 PostgreSQL + 진짜 파일시스템 + 진짜 mmd 직렬화기**(퍼블리시 전이라 타르볼을 `--no-save` 로 넣어 검증) + 순수 단위. **경로 계획 22 + 실물 30 = 52항목**. **경로 계획 22** — 폴더 트리가 그대로 경로가 된다 · 홈은 루트 · **폴더 이름도 겹친다**(`map_folders` 에 unique 가 없다. 먼저 만든 것이 이름을 지키고 나중 것이 id 를 단다) · 부모가 다르면 같은 이름 그대로 · **대소문자만 달라도 가른다** · **부모가 없어져도 맵을 버리지 않는다**(홈으로 올린다) · **폴더가 고리를 이뤄도 멈춘다** · **★ 서로 다른 유령 폴더에서 둘 다 홈으로 올라와도 안 겹친다**(마지막 판정을 `folderId` 가 아니라 **디렉터리 경로**로 해야 잡힌다) · **★ 입력 순서가 달라도 같은 답**. **실물 30** — ①직렬화기를 안 꽂으면 **꺼져 있고 폴더조차 안 건드린다** ②꽂으면 `연구/RAG 증분 인덱싱.md` 가 폴더 트리 그대로 생기고 내용이 **진짜 mmd**(`# 중심 주제` · `## 가지 하나` · 메타 주석) ③`vault_files` 에 경로와 64자 해시가 기록된다 ④**안 바뀌었으면 `mtime` 도 안 건드린다**(다시 쓰면 Obsidian·Git 이 '바뀐 파일' 로 본다) ⑤**제목을 바꾸면 옛 파일을 휴지통으로 보내고** 새 자리에 쓴다(유령 파일이 안 쌓인다) ⑥**★ 사용자가 고친 파일은 덮지 않고** `.conflict.md` 로 비킨다 ⑦**★ 충돌 때는 `vault_files` 를 갱신하지 않는다** — 갱신하면 다음 번에 '우리가 쓴 그대로' 로 보여 **그 편집을 덮는다** ⑧그래서 다시 돌려도 또 비켜 쓴다(`.conflict-1.md`) ⑨**맵을 지우면 파일도 휴지통으로**(지우지 않는다) ⑩남의 맵·없는 맵은 안 건드린다. **디바운스 6 (§6)** — 같은 맵을 세 번 예약해도 **대기가 하나로 합쳐진다** · 다른 맵은 따로 · 아직 아무것도 안 썼다 · 종료하면 정리된다 · **`VAULT_DIR` 이 없으면 예약조차 안 한다** · 기동 로그가 '꺼짐/대기/켜짐' 을 말한다. **회귀** — API 를 `VAULT_DIR` 을 켠 채 띄워 저장해도 **아무것도 안 쓰고**(직렬화기 미연결) 저장은 200, 백엔드 스모크 전체 통과. 함정 2가지 — ⑴**큐가 없다.** 설계 §6 이 '`export`·`ai-generate` 큐 옆에 붙인다' 고 했지만 BullMQ·Redis·워커가 저장소에 하나도 없다. vault 는 셀프호스트 전용이라 API 가 한 벌만 돌아 **맵 id 별 타이머 하나**로 갈음했다 ⑵**충돌 때 기록을 갱신하면 안 된다.** 무심코 갱신하면 다음 저장에서 사용자의 편집을 조용히 덮는다 — 전용 항목(⑦)으로 박았다 | vault-mirror.md §3 · §6 · §8 |
| e2e177 | **vault 에 안전하게 쓴다 — 남의 파일을 덮지 않는다** (2026-08-21, vault 미러 슬라이스 2) | 구성: `apps/api` 빌드 산출물 직접 호출(`npm run test:vault`) + **진짜 파일시스템**(tmpdir 에 vault 를 만들고 심볼릭 링크까지 건다). **49항목**. **마커 10 (§7 ①)** — 마커 없는 폴더는 **쓰기도 휴지통도 거절** · 마커와 README 를 만든다 · 지워진 README 를 되살린다(안내가 사라지면 첫 겹이 무력해진다) · **★ 비어 있지 않은 폴더는 vault 로 안 받는다**(그 폴더의 파일은 그대로, 마커도 안 만든다 — 잘못 지정한 경로는 되돌릴 수 없다). **★ 경로 탈출 9** (설계에 없던 위험) — `..` · 중간에 섞인 `..` · 절대 경로 · 빈 경로를 거절하고, **폴더가 vault 밖을 가리키는 심볼릭 링크면 거절**한다(경로 문자열만 봐서는 절대 못 잡는다). 링크 너머에 파일이 안 생긴 것까지 확인. **쓰기 7** — 새로 쓰기 · 하위 폴더 생성 · 해시 반환 · **내용이 같으면 아예 안 건드린다**(다시 쓰면 `mtime` 이 바뀌어 Obsidian·Git 이 '바뀐 파일' 로 본다) · 우리가 쓴 그대로면 다시 쓴다 · **임시 파일이 안 남는다**(원자적 쓰기). **★ 충돌 8 (§7 ③)** — 사용자가 Obsidian 으로 고친 파일은 **덮지 않고** `.conflict.md` 로 비켜 쓴다 · **사용자가 고친 내용이 그대로 남는다** · **지난 충돌본도 안 덮고** `.conflict-1.md` 로 번호를 올린다 · **우리가 쓴 적 없는 자리(`prevHash=null`)에 남의 파일이 있으면 그것도 안 덮는다**. **휴지통 6 (§3.3)** — 지우지 않고 `.trash/` 로 옮긴다 · 내용이 살아 있다 · **휴지통 안의 같은 이름도 안 덮는다** · 없는 파일은 `null`. **이동 9 (§3.2)** — 새 자리에 쓰고 옛 파일은 휴지통으로 · **대소문자만 바뀌어도 된다**(`rename` 이었으면 일부 파일시스템에서 실패한다) · **★ 새 자리가 충돌이면 옛 파일을 건드리지 않는다**(옛 자리까지 치우면 사용자의 편집을 찾을 길이 없다). 함정 2가지 — ⑴**심볼릭 링크는 `path.resolve` 로 못 잡는다.** 이미 있는 조상 디렉터리를 `realpath` 로 풀어야 보인다 ⑵**원자적 쓰기를 안 하면 없는 충돌이 생긴다** — 반쯤 쓰인 `.md` 가 남으면 다음 해시 비교가 그것을 '사용자가 고쳤다' 로 읽는다 | vault-mirror.md §7 · §3.2 · §3.3 |
| e2e176 | **vault 파일 이름 규칙 — 디스크에 쓰기 전에** (2026-08-21, vault 미러 슬라이스 1) | 구성: `apps/api` 빌드 산출물을 직접 호출(`npm run test:vault`) + **진짜 ext4 에 파일 생성**. **56항목 + 실파일 12/12**. 순수 함수만이라 서버·DB·브라우저가 필요 없다. **금지문자 4** — `/ \ : * ? " < > |` 전부 `-` 로 · **경로 구분자가 남으면 하위 폴더가 생겨 버린다** · 줄바꿈·탭은 공백으로(붙여넣은 제목에 실제로 들어온다) · 연속 공백은 하나로. **Windows 예약어 6** — `CON`·소문자 `con`·`COM1`·`LPT9` 는 뒤에 `_`, **`COM0`·`CONSOLE` 은 예약이 아니다**. **앞뒤 다듬기 4** — 앞뒤 공백·끝의 점·점과 공백이 섞여 끝날 때·**가운데 점은 그대로**(`v1.2.3`). **★ 앞의 점 5** (설계에 없던 위험) — 폴더가 `.attachments`·`.trash` 가 되면 **vault 가 자기 폴더를 사용자 폴더로 덮어쓴다**. 앞의 점을 `_` 로 바꾸고, 우리가 쓰는 이름 셋 중 어느 것도 정규화 결과로 나올 수 없음을 확인. **255바이트 6** — **글자 수가 아니라 바이트다**(한글 3바이트, 84자면 상한) · `.md` 를 포함해 딱 255 · 몸통 252 · 3바이트 한글이 안 깨진다 · 이모지를 반으로 안 자른다 · **자른 끝이 공백이면 다시 다듬는다**(Windows 거부). **빈 제목 6** — 빈 문자열·공백만·점만 → `Untitled-<id 8자>` · 금지문자만이면 이름이 남는다(`---`). **NFC 3** — macOS 가 주는 NFD(`ㄱ`+`ㅏ`, 6바이트)가 NFC(`가`, 3바이트)와 **같은 파일 이름**이 된다. **중복 8** — 먼저 만든 맵이 원래 이름을 지키고 나중 것이 `-<id 8자>` · **★ 입력 순서가 달라도 답이 같다**(안 그러면 자동저장마다 두 파일이 이름을 바꿔 가며 지워졌다 다시 쓰인다) · 시각이 같으면 id 순 · **★ 대소문자만 다른 제목도 겹치는 것으로 본다**(macOS·Windows 에서만 덮어쓰기가 나면 못 잡는다). **첨부 해시 8** — `<sha256 앞 16자>.<확장자>` · 소문자 · 확장자 없으면 `bin` · **★ 경로가 섞인 이름(`../../etc/passwd.png`)에서 확장자만** · 이중 확장자는 마지막만 · 같은 사진은 같은 이름 · **해시가 모자라면 던진다**(조용히 뭉개지 않는다). **상대 경로 4** — 폴더 트리 그대로 · 홈은 루트 · **구분자는 항상 `/`**(DB 에 들어가는 값이라 서버 OS 가 바뀌어도 같아야 한다). **끝으로 실제 ext4 에 12개 이름을 전부 파일로 만들어 봤다** — 규칙이 맞는지는 파일시스템이 답한다. 함정 2가지 — ⑴**`unhide` 를 끝점 제거보다 먼저 돌리면 `...` 이 `___.md` 가 된다**(빈 제목으로 안 떨어져 `Untitled-<id>` 를 못 만든다). 순서를 뒤집어 고쳤다 ⑵**255바이트를 몸통에만 적용하면 안 된다** — `.md` 까지 합쳐 255다. 처음 기대값을 252로 잡았다가 시험에서 잡혔다 | vault-mirror.md §3.1 · §4 |
| e2e175 | **노트 HTML 속 사진도 문서 밖으로** (2026-08-20, B16 ② 슬라이스 6 · 28번 §3.5 셋째 예외 제거) | 구성: 로컬 PG(:5433) + API :3001 + vite :5173 + Playwright + **CORS 헤더를 주지 않는 남의 사이트**(192.0.2.2:8099) + emm-parser 직접 호출. **파서 33 + 브라우저 13 + 서버 8 = 54항목**(요약표에는 굵은 것 21). **쓰는 쪽 3** — ①`embedRichHtmlImages` 가 노트 HTML 에 **서버 주소**를 넣는다(base64 아님) ②본문·`alt`·`loading` 은 그대로 ③**우리 저장소 사진은 다시 안 받는다**(안 거르면 붙일 때마다 한 벌씩 쌓인다). **화면 3** — ④노트 주소에 토큰이 붙는다 ⑤그 주소로 200 ⑥**토큰 없이는 못 그린다**(인증이 실제로 걸려 있다는 확인). **게스트 1** — ⑦서버가 없으면 노트 HTML 을 손대지 않는다(동작 변화 없음). **내보내기 6** — ⑧HTML 결과물에 서버 주소 없음 ⑨노트 사진이 data URL 로 들어갔다 ⑩못 받은 사진 0(MD·HTML) ⑪**API 를 정말 죽이고**(health 실패 확인) ⑫**외부 요청을 전부 막은 채** `file://` 로 열어 노트 사진이 **120×80 으로 그려진다** ⑬결과물에 서버 주소 없음. **서버 8** — ⑭저장하면 노트 HTML 속 data URL 이 `/v1/attachments/` 로 바뀐다 ⑮본문·`alt` 보존 ⑯첨부 1개 ⑰이름이 내용 해시 꼴 ⑱다시 저장해도 안 늘어난다 ⑲**★ 하루 지난 사진도 노트가 쓰면 GC 가 안 지운다** ⑳노트에서 빼면 그때 지워진다. **파서 단위 33** (`test/note-images.test.ts`, `npm run test:unit`) — 따옴표 3종·대문자·자기닫음·여러 장·중복·엔티티 왕복·못 바꾼 것 보존·참조 보존. 함정 3가지 — ⑴**정규식 `\\bsrc\\s*=` 는 `data-src=` 에도 걸린다**(`-`와 `s` 사이가 단어 경계) — 지연 로딩 자리표시자를 진짜 사진으로 착각한다 ⑵**`<img[^>]*?src=` 는 속성값 안의 `>` 에서 끊긴다**(`<img alt="a>b" src="x">`; 직렬화는 속성값의 `>` 를 이스케이프하지 않는다) — 둘 다 **조용히 안 바뀐다**로 끝나 파일은 정상 생성되고 그 사진만 깨진다. 그래서 정규식을 버리고 따옴표를 지키는 **속성 스캐너**를 썼다 ⑶**GC 참조 세기를 빠뜨리면 데이터가 없어진다** — 노트 HTML 은 주소가 **여럿**이라 첫 하나만 보는 `take()` 에 넘기면 두 번째부터 안 세고, 하루 뒤 **보이는 사진이 지워진다** | content-permanence.md §7.1 · 28-sync-prework-plan.md §3.5 |
| e2e174 | **문서에 사진 바이트가 남지 않는다 — 메타 주석·불러오기·작은 스크린샷** (2026-08-20, B16 ② D-5·D-6) | 구성: 로컬 PG(:5433) + API :3000(AUTH_MODE=dev) + vite 2벌(**게스트 빌드**와 **로그인 빌드**=가짜 세션 주입) + Playwright(Chromium) + emm-parser 직접 호출. **게스트 20 + 로그인 21 + 파서 10 = 51항목**. **메타 주석 6 (D-5)** — ①본문이 `files/img-1.png` ②**메타를 디코드해도 `data:image` 가 없다** ③메타가 본문과 **같은 경로**를 가리킨다 ④**같은 사진은 한 벌만** 담긴다(예전엔 노드마다 한 벌) ⑤서로 다른 사진은 2벌(`img-1.png`·`img-2.gif`) ⑥외부 https URL 은 그대로. **불러오기 6 (D-6)** — ⑦게스트는 지금처럼 data URL(동작 변화 없음) ⑧**로그인은 서버 첨부 주소로 되올라간다** ⑨문서에 `data:` 없음 ⑩`files/` 경로가 문서에 남지 않는다 ⑪되이은 사진 수 ⑫폴백으로 떨어진 사진 0장. **뒷문 3** — ⑬`resolveRemoteImages` 가 **우리 저장소 사진을 건드리지 않는다**(그것도 `http` 라 거르지 않으면 불러올 때마다 data URL 로 도로 넣는다) ⑭내장 카운트 0 ⑮`relinkImages` 단독 동작. **작은 스크린샷 3** — ⑯**2MB 미만 스크린샷도 `/v1/attachments/` 로 들어간다**(`preferServer`) ⑰토큰이 문서에 저장되지 않는다 ⑱크기 실측. **첨부 회귀 2** — ⑲첨부(≤2MB)는 **여전히 문서에 내장** ⑳첨부(>2MB, 로그인)는 **여전히 서버로**. **의도된 예외 4** — ㉑HTML 은 **파일 하나**(폴더가 되지 않았다) ㉒**서버 사진이 HTML 안에 인라인**(서버 꺼도 보인다) ㉓HTML 에 서버 주소 없음 ㉔게스트 HTML 도 인라인. **서버 4** — ㉕`from-url` 성공(9,208바이트 PNG) ㉖**리다이렉트를 따라간다** ㉗차단 9항목 여전히 400 ㉘**연결까지 가는가**(아래 함정 ⑵). 함정 3가지 — ⑴**`.md` 를 눈으로 보고 판정하면 안 된다.** 메타 주석 자체가 base64 라 안에 든 data URL 이 `base64` 라는 글자로 **보이지 않는다** — D-5 를 되돌려도 텍스트 검사는 통과한다. **디코드해서** 봐야 한다 ⑵**`from-url` 성공 경로가 전부 죽어 있었다**(#316 병합분) — `pinnedLookup` 이 Node 규약을 어겨(`net` 은 `{all:true}` 로 부르고 **배열**을 기대한다) 모든 다운로드가 `Invalid IP address: undefined`. **차단 시험으로는 안 걸린다**(막는 길은 연결 전에 끝난다) — 스모크에 한 줄 박았다 ⑶**작은 스크린샷은 `attachmentUrlForFile` 을 그냥 부르면 문서에 남는다**(≤2MB 내장 규칙). 그건 첨부에 맞는 규칙이라, 판정을 두 벌로 만들지 않고 **`preferServer` 옵션**으로 갈랐다 | content-permanence.md §7.1 · 28-sync-prework-plan.md §3.4~3.6 |
| e2e173 | **붙여넣은 사진이 문서 밖으로 나간다 — 쓰는 쪽** (2026-08-20, B16 ② 슬라이스 5 · 28번 §3.4 D-1~D-4) | 구성: 진짜 PostgreSQL 16 + API :3001 + vite :5173 + Playwright + **CORS 헤더를 주지 않는 남의 사이트**(192.0.2.2:8099) + 진짜 PNG 2종(124B · **5.6MB 노이즈**). **전 76항목** — SSRF 35 · 브라우저 26 · 오프라인 8 · 노트/기사 7. **SSRF 35** — 과제가 지정한 다섯(`127.0.0.1:3000` · `localhost:5432` · `169.254.169.254` · `file:///etc/passwd` · **공개 200 → 302 → `http://10.0.0.1/`**)이 전부 거절되고, 덤으로 gopher·data·ftp·10/8·172.16/12·192.168/16·`::1`·`fd00::/7`·`0.0.0.0/8`·CGNAT·**`::ffff:127.0.0.1`**·**DNS 가 127.0.0.1 을 주는 공개 도메인**(A 레코드 우회)·리다이렉트 3회 상한·`text/html`·`image/svg+xml`·404·**Content-Length 없이 흘리는 대량 응답**·선언 크기 초과·잘린 응답·**끝나지 않는 응답(8초 컷)**. **브라우저 26** — ①작은 스크린샷은 **첨부와 같은 판정으로 data URL**(기준을 바꾸지 않았다) ②**5.6MB 스크린샷은 `/v1/attachments/`** ③`blob:` 이 아니다 ④브라우저 fetch 가 **실제로 CORS 로 막히는** 것을 확인한 뒤 ⑤같은 사진이 **서버 경유로 성공** ⑥원본 URL 이 문서에 안 남는다 ⑦크기 실측(1400×1400 · 120×80) ⑧새로 올린 사진을 **붙인 직후 200 으로 받아 `<img>` 로 그린다** ⑨MD·HTML 내보내기에 **서버 주소가 없다** ⑩남의 사이트 URL 은 그대로 ⑪못 받은 것 0 ⑫옛 data URL 문서는 그대로 ⑬게스트는 **data URL·서버 요청 0건** ⑭게스트 CORS 차단 시 원본 URL 폴백 ⑮**SSRF 로 거절당해도 노드에 빈 자리가 안 남고 이유까지 알린다**. **오프라인 8** — 사진 두 장을 서버로 올린 맵을 HTML 로 내보낸 뒤 **API 를 정말 죽이고**(health 실패 확인) `file://` 로 열되 **모든 외부 요청을 route.abort 로 막고** ⑯사진 2/2 가 `naturalWidth > 0` 으로 **실제로 그려졌다**(스크린샷 확인) — content-permanence.md §7.1 의 핵심 약속. **노트/기사 7** — ⑰리치 노트 HTML 은 서버가 받아 오되 **data URL 로 둔다**(서버 주소를 넣으면 내보내기가 노트를 안 훑어 깨진다) ⑱기사 붙여넣기의 노드 사진은 서버 주소 + 원문 위치 유지. **첨부 무회귀** — 백엔드 스모크 전체 통과 + 업로드/다운로드/Range 206/쿼터/삭제 204/삭제 후 404/청크 세션 시작. 함정 3가지 — ⑴`192.0.0.0/24` 를 두 옥텟만 보고 막으면 **192.0.0.0/16 이 통째로** 막힌다(멀쩡한 공개 대역) ⑵URL 파서가 `[::ffff:127.0.0.1]` 을 **`::ffff:7f00:1` 로 정규화**하므로 점 표기만 보고 벗기면 IPv4 검사를 통째로 건너뛴다 ⑶전체 시간 상한을 **플래그로만** 두면 아무것도 안 끊긴다 — 열린 요청을 들고 있다가 `destroy` 해야 한다 | content-permanence.md §7.1 · collaboration/28-sync-prework-plan.md §3 |
| e2e172 | **배포 준비 — 파서를 밖에서 쓸 수 있게, 종료 때 편집을 잃지 않게** (2026-08-18) | 구성: **진짜 npm 설치**(`npm pack` → 타르볼 설치)로 유료 모듈을 코어 API 에 심고, 진짜 PostgreSQL + 진짜 WebSocket 클라이언트. **파서 패키징 8** — 빈 디렉터리에 `npm install` 한 뒤 ①**CJS `require` 로 28개 내보내기** ②**ESM `import`** ③하위 경로 `@easymindmap/emm-parser/tree-rules` (CJS·ESM 둘 다) ④타입 파일 존재 ⑤`parseEmm` → `serializeEmm` 왕복이 제목·가지를 지킨다 ⑥적합성 12/12 ⑦프런트엔드 빌드 회귀 없음(여전히 `@emm` 소스 별칭을 본다) ⑧`dist/cjs/package.json` 이 `{"type":"commonjs"}`. **종료 3** — 협업 편집을 보낸 **0.6초 뒤** SIGTERM 을 줘도 ①**마지막 편집이 DB 에 저장되고** ②프로세스가 **2.1초** 만에 끝나며 ③클라이언트는 닫힘코드 **1001** 을 받아 재접속 백오프로 돌아온다. **되돌려 깨뜨리기 3** — ⑴`enableShutdownHooks()` 가 없으면 종료 훅이 **한 번도 안 불린다** ⑵훅을 `onApplicationShutdown` 단계에 두면 **20초를 기다려도 저장이 시작되지 않는다**(열린 WebSocket 이 HTTP 서버 close 를 붙잡는다 — 컨테이너는 보통 10초 뒤 SIGKILL 이므로 **재배포마다 조용히 유실**) ⑶`--no-save` 로 따로 설치하면 다음 `npm install` 이 **앞서 심은 패키지를 지운다**(한 번에 설치해야 한다). **검증이 설계를 고쳤다** — 파서 `main` 이 TS 소스라 Node 가 못 읽었고, ESM 산출물은 상대 경로에 확장자가 없어 `ERR_MODULE_NOT_FOUND` 였다(번들러가 가려 주던 것이 밖에서 드러났다) | open-core-boundary.md §7 |
| e2e171 | **초대 화면과 “공유받은 맵” 목록** (2026-08-18, 협업 6단계) | 구성: **진짜 API :3000(유료 모듈 심음) + 진짜 PostgreSQL + vite :5199 + Playwright 2탭**(주인 A · 초대받는 B). **유료 21항목 + 공개판 7항목**. **공유 버튼 3** — 버튼이 있고, 맵이 열려 있으면 눌리고, **대화상자가 실제로 열린다**(예전에는 `onClick` 이 없어 **눌러도 아무 일도 없었다**). **초대 6** — 처음엔 아무도 없고 · **가입 안 한 주소는 이유를 그대로 말하고**(“먼저 가입한 뒤 다시 초대해 주세요”) · 초대되면 목록에 뜨고 · DB 에 참가자가 생기고 · **단독맵이 협업맵으로 올라간다**(이게 없으면 초대는 됐는데 둘이 열면 한쪽이 읽기 전용이 된다). **권한 2** — **주인이 아닌 사람의 초대는 404** 이고 그 시도로 참가자가 늘지 않는다(참가자가 참가자를 늘리면 한 번 공유한 맵이 주인 모르게 퍼진다). **받는 쪽 5** — 문서함에 **“공유받은 맵” 구역**이 생기고 · 그 맵이 목록에 있고 · **주인이 누구인지** 알 수 있고 · **주인만 할 수 있는 버튼(이름 변경·이동·삭제)은 보이지 않고** · 상세 정보는 되고 · **열려서 편집까지 된다**. **내보내기 3** — 목록에서 사라지고 · DB 에서도 빠지고 · **맵은 협업맵으로 남는다**(되돌리면 열려 있던 사람이 갑자기 읽기 전용이 된다). **공개판 7** — 공유 버튼은 살아 있고 대화상자도 열리지만 **초대 입력이 없다**(행을 만들 길이 없다) · 왜 못 쓰는지 서버 문장 그대로 · JS 오류 0. **되돌려 깨뜨리기 2** — 주인 확인을 빼면 **남의 맵에 초대가 201 로 성공**하고, 공유 맵의 버튼 숨김을 빼면 **지울 수 없는 버튼이 다시 보인다**. **검증이 코드를 고쳤다** — 공유 목록이 늘 비어 있었다. `u.email` 로 읽었는데 이메일은 `auth.users` 에 있어 질의가 통째로 실패했고, **오류를 삼키는 catch** 가 그것을 “공유 없음”으로 보여 주고 있었다. `to_regclass` 로 **표만 확인**하고 나머지 오류는 드러나게 바꿨다. 함정 1가지 — 개발 모드에서 프런트는 `x-user-id` 를 보내지 않아 **모든 탭이 같은 사용자**가 된다(검증 하네스가 헤더를 붙여 두 사람을 갈랐다) | api-spec §13 · 27-sync-model.md §14.4 |
| e2e169 | **협업 프런트엔드 자리 — 저장은 하나가 책임진다** (2026-08-18) | 구성: **진짜 API :3000 + 진짜 PostgreSQL + vite :5199 + Playwright**, 그리고 **가짜 유료 UI**(`packages/pro-ui`, 커밋하지 않음)를 끼운 빌드와 **공개판(스텁)** 빌드를 각각 돌렸다. **유료 UI 18항목 + 공개판 13항목**. **단독맵 2** — 예전 그대로 "미저장 편집 N개". **협업맵 5** — 배지가 **협업 중 — 자동 반영** · 편집해도 그대로 · **통째 저장(PUT) 0건** · 여러 번 고쳐도 0건 · **탭 전환·창 닫기에도 0건**(평소 곧바로 올리는 안전 3시점인데도). **밖에서 온 변경 5** — 화면에 반영되고 · PUT 을 부르지 않고 · **Ctrl+Z 한 번에 남의 글자가 아니라 내 편집이 돌아온다**(원격 3회를 넣고 확인 — 한 번만 넣으면 한 칸 되돌려도 결과가 같아 보여 아무것도 증명하지 못한다). **자리 4** — 세션·접속자·커서가 뜨고 **커서 자리에 화면 기하가 그대로 넘어간다**. **공개판(스텁) 13** — 셋 다 **아무것도 그리지 않고**(정상 동작) **협업맵도 예전대로 미저장으로 세고 탭 전환에서 저장된다**(유료 모듈이 없다고 편집이 사라지면 안 된다). **되돌려 깨뜨리기 3** — ①자동저장 가드를 빼면 탭 전환에서 **PUT 2건**이 나가고 ②배지 파생을 빼면 **"저장됨"으로 덮이고**(맵 여는 경로가 뒤늦게 쓴다 — 이게 실제 버그였다) ③되돌리기 제외를 빼면 **Ctrl+Z 가 남의 글자 사이를 걷는다**. 함정 2가지 — **Enter 가 커밋, Escape 는 취소**다(Escape 로 검증해 "편집이 안 세어진다"는 잘못된 결론을 한 번 냈다) · 맵이 열려 있으면 문서함에서 여는 다른 맵은 **새 탭**으로 열리므로 검증은 `?map=<id>` 주소로 연다 | open-core-boundary.md §5.3·§5.4 |
| e2e168 | **참가자 표 델타 스크립트** (2026-08-18) | 구성: **가짜 `docker`** 를 PATH 에 심어 rbooster + easymindmap 이 같은 호스트인 상황을 재현 + 진짜 PostgreSQL. **4항목**. ①`bash -n` 문법 ②**남의 앱(rb-api-…)을 건너뛰고 우리 표가 있는 DB 를 고른다** ③**두 번 실행해도 같다**(멱등) ④검증 출력(표 이름·참가자 수). 적용 전에도 앱은 돈다 — **소유자만** 맵을 연다(예전과 같다) | runbook §1.5-0-G |
| e2e167 | **공유받은 사람이 맵을 연다 — 맵 참가자 권한** (2026-08-18, 협업 4단계) | 구성: **진짜 API :3000 + 진짜 PostgreSQL** + 실제 HTTP(소유자·참가자·제3자 3인). **34항목**. **참가자 전 3** — 남은 문서·맵 모두 404, 소유자는 200. **editor 5** — 문서·맵·버전 목록을 열고 **저장까지 되며** 그 내용이 실제로 들어간다. **viewer 4** — 열리지만 **저장은 403** + "읽기 권한만 있습니다" + **문서는 그대로**. **제3자 2** — 읽기·쓰기 모두 404(없는 맵과 구분하지 않는다 — 구분하면 남의 맵 id 존재를 알려 주는 셈이다). **소유자만 3** — 참가자는 이름 변경·삭제 불가, 맵은 살아 있다. **첨부 8** — **공유받은 맵의 그림이 실제로 열리고**(이게 없으면 맵은 보이는데 그림이 다 깨진 채로 열린다 — 사용자에겐 그냥 고장이다) 내용이 같고 제3자는 못 열고 **참가자는 남의 파일을 못 지우며**, **참가자가 올린 그림을 소유자가 본다**. **델타 미적용 서버 7** — 표를 지우고 ①**앱이 살아 있다** ②헬스가 `map_members` 를 이름으로 알려 준다 ③소유자는 읽기·쓰기 그대로 ④**참가자였던 사람은 못 연다**(안전한 쪽으로 물러난다) ⑤첨부도 같은 규칙. **뜨겁게 되살아나기 1** — 델타를 적용하자 **재기동 없이 50초 만에** 공유가 살아났다. **검증이 코드를 고쳤다** — 처음엔 `42P01` 오류 코드를 보고 물러나려 했는데, 코어의 `DatabaseService` 가 그 코드를 **503 으로 바꿔서** 올려 주기 때문에 아무것도 못 잡고 **델타 미적용 서버에서 맵 열기가 통째로 503** 이 됐다. `to_regclass` 로 **존재 여부를 직접 묻도록** 바꿨다 | 27-sync-model.md §14 |
| e2e166 | **런북이 남의 앱 DB 를 고르지 않는다** (2026-08-18 실사용에서 또 깨졌다) | 구성: **가짜 `docker`** 를 PATH 에 심어 이 서버 상황(rbooster + easymindmap 이 같은 호스트)을 재현. **3항목**. ①탐색 스크립트가 `bash -n` 문법 통과 ②`rb-api-…`(rbooster)를 **건너뛴다** ③`map_documents` 가 있는 앱을 고른다. **무슨 일이 있었나** — 사용자가 델타 SQL 을 돌렸는데 `grep -i api` 가 **rbooster 의 API** 를 물어 **남의 DB 에 `ALTER TABLE` 을 실행**했다. `relation "public.plan_quotas" does not exist` 로 끊겨 아무것도 바뀌지 않았지만, **표 이름이 겹쳤다면 남의 앱 DB 를 고쳤을 것**이다. 런북은 이미 "이미지 이름으로 찾지 마라"(§1.5-0-A, e2e151)를 적어 뒀는데 **어느 컨테이너의 `DATABASE_URL` 인지를 이름·포트로 고르는 구멍**이 남아 있었다 — 8곳이 `grep '3000/tcp'` 를 쓰고 있었고 이 서버에서는 rbooster 도 그 포트를 연다. **전부 "우리 표가 있는지 직접 확인"으로 바꿨다**(추측이 한 겹도 남지 않는다) | runbook §1.5-0-A |
| e2e165 | **요금제 구독 요금을 관리자 화면에서 정한다** (2026-08-18, 사용자 요청) | 구성: PG + API :3001(관리자 표를 직접 서명해 발급) + vite :5173 + Playwright. **35항목**. **설정 목록 4** — 요금 항목 4개 · 편집 열림 · 단위 `원/월` · **용량 항목도 그대로**(회귀 없음). **값 바꾸기 4** — 저장 · DB 반영 · 화면 반영 · **0(무료)도 된다**. **막아야 할 값 8** — **1~999 거절**(PG 최소 금액) · 거절된 값은 DB 미반영 · 음수 · 소수 · 없는 요금제 · 상한 초과 · **관리자 표 없이는 401** · 변경이 로그에 남는다. **델타 미적용 서버 7** — 컬럼을 지우고 ①**용량 편집이 그대로 살아 있다** ②요금은 '조회 실패' ③편집이 열리지 않는다 ④무엇을 하라고 알려 준다 ⑤저장은 503 + 안내 ⑥**헬스가 degraded 로 바뀌고 `plan_quotas.price_krw` 를 이름으로 알려 준다** ⑦적용하면 되돌아온다. **화면 9** — 입력칸 4개 · 용량 4개 유지 · 서버 값 표시 · **1~999 는 저장 버튼이 잠기고 왜 안 되는지 말한다** · 0 은 열리고 뜻을 알려 준다 · 저장 결과 표시 · JS 오류 없음. 검증에서 잡은 것 2가지 — ⑴처음엔 요금을 **용량과 같은 쿼리**로 읽었는데, 컬럼이 없는 서버에서 쿼리 전체가 실패해 **용량 편집까지 사라졌다**(새로 더한 것 때문에 되던 것이 사라지면 안 된다 — 쿼리를 나눴다) ⑵저장 실패 메시지가 "`/v1/health` 의 missingColumns 를 보라"고 안내하는데 **그 목록에 이 컬럼이 없었다** — 아무것도 알려주지 않는 곳을 가리키는 안내라 `REQUIRED_COLUMNS` 에 넣었다 | api-spec 22j |
| e2e164 | **밖에서 들어오는 결제 통지가 레이트 리밋에 막히지 않는다** (2026-08-18, PG 준비) | 구성: API :3001 을 `RATE_LIMIT_MAX=3` 으로 띄우고 임시 라우트 `/v1/pg/probe`(검증용, 커밋하지 않음)로 확인. **8항목**. ①form-urlencoded 본문이 들어온다 ②한글 값 온전 ③JSON 회귀 없음 ④일반 경로는 3번 뒤 429 ⑤**통지 경로는 12번을 쳐도 안 막힌다** ⑥헬스체크도 여전히 안 막힌다. **되돌려 깨뜨리기 2** — ⑦예외를 빼면 통지 경로도 429 로 막힌다(고침이 실제로 일한다) ⑧**파서를 빼도 폼 본문은 그대로 들어온다** ← 이것이 내 전제를 뒤집었다. PG 재전송이 429 를 받으면 PG 는 실패로 보고 재전송을 소진한다 — **돈은 빠져나갔는데 원장은 미결제**로 남는 조용한 사고다. 헬스체크와 같은 이유로 비켜 준다: **정작 중요할 때 막히면 안 되는 길** | 유료 저장소 pg-ciderpay.md §2 |
| e2e163 | **트리 모양 규칙 — 한 벌만 둔다** (2026-08-18, 협업 준비) | 구성: emm-parser 직접 호출(tsx). **11항목** + 적합성 **12/12 무회귀**. 같은 판정이 세 군데(정규화 SQL · 협업 CRDT · 화면 드래그)에서 필요해 **순수 함수로 공개 패키지에** 두었다 — 규칙이 두 벌이 되면 어느 쪽이 맞는지 아무도 모르게 된다. ①뿌리로 올리기는 안전 ②형제 밑은 안전 ③자기 밑은 막는다 ④**자손 밑은 막는다** ⑤제자리는 안전 ⑥모르는 노드에서 끊기면 통과 ⑦**이미 순환이 들어간 망가진 데이터에서도 멈춘다**(상한을 두고, 판정 못 하면 **막는 쪽**을 고른다) ⑧부모가 사라진 노드를 찾는다 ⑨**그 자손도 함께** ⑩멀쩡한 노드는 안 담는다 ⑪**순환에 갇혀 뿌리에 못 닿는 노드도 고아로 본다**(화면에서 사라지는 것은 부모가 없는 것과 같다). 고아는 **지우지 않고 뿌리로 올린다** — 사용자가 방금 쓴 것을 우리가 지우면 안 된다 | 27-sync-model.md §4 |
| e2e162 | **Yjs 실측 — 노드 1만 개에서 쓸 만한가** (2026-08-18, 협업 착수 전) | 구성: Node + yjs 13.6.32 단독 스크립트(앱 없이). 설계 문서(`27-sync-model.md` §12)가 **"구현 전에 재 봐야 한다"** 고 적어 둔 것을 잰 것이다. 노드 하나 = `Y.Map` + `Y.Text`. **잰 값** — 10,000노드에서 서버 메모리 **21.2MB** · 인코딩 1,495KB(우리 JSON 의 **1.28배**) · 물질화 **15ms** · 다시 열기 167ms · **한 글자 편집 전파 24바이트** · 1만 번 편집 뒤 **1.07배** · **노드 절반 삭제 시 0.56배로 줄어듦**(Yjs 기본 GC 가 실제로 돈다). 200/1,000노드도 함께 재 선형(노드당 **약 2.1KB**)임을 확인. **결론** — 설계를 바꿀 필요는 없다. 다만 **새 제약**이 드러났다: 서버 메모리가 사람 수가 아니라 **열려 있는 큰 맵 수**에 비례한다(1만 노드 맵 100개 ≈ 2GB). §5 의 "아무도 없으면 메모리에서 내린다"가 **선택이 아니라 필수**가 됐고, 인스턴스당 동시 맵 상한과 **거절 이유를 말하는 것**을 구현 항목으로 추가했다. **재지 않은 것을 적어 뒀다** — awareness 오버헤드, 브라우저 쪽 메모리, 접속자 20명 상한의 근거 | 27-sync-model.md §13 |
| e2e161 | **루트 노드 사진이 MD 로 나가고 돌아온다** (2026-08-18, B17) | 구성: emm-parser 직접 호출(tsx). **11항목** + 기존 적합성 **12/12 무회귀**. ①루트 사진(data URL)이 `files/img-1.png` 로 담긴다 ②본문에 사진 줄이 들어간다 ③**루트 노트로 새지 않는다** ④**가지가 늘지 않는다**(사진이 노드가 되지 않는다) ⑤메타데이터가 루트 사진을 들고 있다 ⑥외부 URL 은 ZIP 에 담지 않는다 ⑦⑧외부 URL 은 **본문으로 왕복**한다 ⑨루트 노트가 함께 있어도 섞이지 않는다 ⑩⑪사진이 없으면 아무것도 달라지지 않는다. **직렬화만 고치면 안 됐다** — 파서는 첫 견출 앞의 문단을 **루트 노트**로 담으므로, 내보내기만 고치면 돌아올 때 **사진 문법이 그대로 적힌 루트 노트**가 된다. 파서에 "첫 견출 전의 사진만 있는 문단 → 루트 사진" 갈래를 함께 넣었다. 함정 1가지 — `files/` 상대 경로는 **본문이 아니라 메타데이터·ZIP 이 복원한다**(가지 노드도 같은 규칙). 이걸 모르고 본문 왕복을 기대하면 **멀쩡한 동작을 실패로 읽는다** | emm-spec.md · markdown-export.md |
| e2e160 | **안 쓰는 사진만 지운다** (2026-08-18, B16 ② 슬라이스 4) | 구성: PG + API :3001. **20항목**. **유예기간 2** — ①방금 만든 사진은 **안 지운다**(사진을 지우고 자동저장이 돈 직후 Ctrl+Z 를 누르면 다시 필요해진다) ②로그도 안 찍힌다. **히스토리 보호 4** — ③하루가 지나도 **버전이 쓰는 사진은 살아 있다** ④그래서 아무것도 안 지운다 ⑤버전을 지우면 **그때 비로소 정리된다** ⑥남은 것은 문서가 쓰는 사진. **무변경 저장 3** — ⑦⑧⑨문서가 그대로인 저장에서도 정리한다(**바뀐 저장에서만 정리하면 정리할 기회가 영영 안 온다** — 사진을 지운 저장은 한 번뿐이고 그때는 유예기간 안이다) + 지운 개수·용량을 로그에 남긴다. **안전장치 4** — ⑩안 쓰는 **사용자 파일은 살아 있다**(우리 이름 꼴이 아니다) ⑪쓰는 사진은 **9일이 지나도** 남는다 ⑫사용자 파일도 남는다 ⑬**이름을 흉내 낸 파일(`img-0123456789abcdef.png`)은 지워진다 — 알려진 한계로 기록**. **되돌리기 시나리오 3** — ⑭사진 2장 ⑮**지운 직후에도 파일이 살아 있다** ⑯되돌리면 **다시 올리지 않고 같은 파일을 쓴다**(내용 해시). **버전 보호 재확인 4** — ⑰⑱⑲⑳. 함정 2가지 — ⑴`keepVersion:true` 로 저장한 픽스처는 **히스토리 버전이 사진을 붙들어** 안 지워진다. 처음엔 GC 버그로 오해했는데 **코드가 옳았다** ⑵옛 첨부 id 를 물고 있는 픽스처를 재사용하면 GC 가 "안 쓰는 사진"으로 판정한다 — **검증 문서는 매번 현재 DB 에서 떠야 한다** | content-permanence.md §7.1 |
| e2e159 | **저장하면 사진이 저장소로 옮겨간다** (2026-08-16, B16 ② 슬라이스 3) | 구성: PG + API :3001 + vite :5173 + Playwright. **22항목**. 24KB 짜리 진짜 PNG 를 만들어 data URL 로 넣은 문서(**65,941 바이트**)를 저장. **이관 7** — ①문서가 **741 바이트**로 줄었다 ②첨부는 **1개**(같은 사진을 두 노드가 써도 하나) ③이름이 내용 해시(`img-<16자>.png`) ④상대 경로로 바뀐다 ⑤두 노드가 **같은 주소**를 가리킨다 ⑥**8KB 아래 작은 사진은 그대로 data URL** ⑦**남의 사이트 URL 은 손대지 않는다**. **멱등 4** — ⑧같은 data URL 문서를 다시 저장해도 **첨부가 늘지 않는다**(화면은 저장 뒤에도 메모리에 data URL 을 들고 있어 자동저장마다 또 보낸다 — 알아보지 못하면 **저장할 때마다 사진이 하나씩 늘어 용량을 갉아먹는다**) ⑨로그가 `이미 있던 것 1장` ⑩⑪이미 옮겨진 문서를 다시 저장해도 그대로. **왕복 6** — ⑫서버가 상대 경로를 저장했다 ⑬내보내기가 그것을 되받아 담는다 ⑭**결과물에 서버 경로가 남지 않는다** ⑮못 담은 것 0 ⑯**화면이 API 절대 주소로 풀어서** 그린다(상대 경로를 그대로 두면 **프런트 주소로 풀려 404**) ⑰요청 200. **되돌려 깨뜨리기 5** — 문턱을 999MB 로 올려 이관을 끄면 ⑱문서가 그대로 크고 ⑲첨부가 안 생긴다. 되돌리고 나서 ⑳**옛 문서(data URL)를 그대로 읽어 준다** ㉑**다음 저장에서 옮겨진다**(일괄 마이그레이션 없이) ㉒그때 문서가 작아진다. 함정 1가지 — `POST /maps` 응답의 키는 `id` 가 아니라 **`mapId`** 다 | content-permanence.md §7.1 |
| e2e158 | **사진이 서버 저장소에 있어도 내보내기·화면이 온전한가** (2026-08-16, B16 ② 슬라이스 1·2) | 구성: PG + API :3001 + 진짜 1×1 PNG 를 첨부로 업로드 + vite :5173 + Playwright. **17항목**. **내보내기 10** — ①MD 가 ZIP 으로 나오고 사진 2장(서버1+data1)이 `files/` 에 담긴다 ②**서버 URL 이 결과물에 남지 않는다** ③**남의 사이트 URL 은 그대로 남는다**(우리 것만 손댄다) ④못 담은 것 0 ⑤HTML 은 첨부가 없으니 단일 `.html` ⑥**서버 URL 없음** ⑦사진이 data URL 로 들어 있다 ⑧못 담은 것 0 ⑨**없는 첨부 id 를 가리키는 사진은 지우지 않고 원래 URL 로 남는다** ⑩그 수를 `external` 로 알린다. **화면 3** — ⑪캔버스가 서버 사진을 그린다 ⑫사진 요청이 실제로 나갔다 ⑬200. **주소 판정 4** — ⑭우리 저장소 URL 을 알아본다 ⑮남의 사이트는 아니다 ⑯data URL 도 아니다 ⑰**토큰이 붙어 있어도 알아본다**. 함정 2가지 — ⑴HTML 내보내기는 **첨부가 없으면 일찍 반환**하는 길이 있어, 사진 되돌리기를 그 위에 두지 않으면 **사진만 있는 맵이 서버 URL 로 나간다** ⑵직렬화는 `png·jpg·gif·webp` 만 ZIP 에 담는다. 그 밖의 형식을 data URL 로 바꿔 놓으면 **알아보지도 못하고 http URL 도 아니라서 사진이 통째로 빠진다** — 못 담는 형식은 원래 URL 로 둔다 | content-permanence.md §7.1 |
| e2e157 | **협업맵은 편집 잠금을 비켜 간다** (2026-08-16, B16 ①) | 구성: PG + API :3001 + 같은 맵을 두 세션(A·B)으로. **18항목**. **단독맵 5**(지금 동작이 안 깨졌는지) — ①A 가 열면 `acquired` ②B 가 열면 `busy` ③**잠금 주인 A 의 저장은 통과** ④B 의 저장은 `편집 중인 맵` 409 ⑤B 하트비트 `held:false`. **협업맵 10** — ⑥⑦A·B 둘 다 `editLock` 을 **아예 받지 않는다**(`acquired` 라고 답하면 잠근 적 없이 잠갔다고 말하는 것이다) ⑧`kind` 는 알려 준다 ⑨⑩**A·B 저장이 둘 다 200** ⑪⑫**A·B 하트비트가 둘 다 `held:true`** — 이걸 빠뜨리면 25초마다 프런트가 편집권 상실로 읽어 **맵과의 연결을 끊고** 편집이 조용히 로컬 초안으로 빠진다 ⑬해제 ok ⑭**잠금 표에 행 자체가 없다** ⑮단독맵은 행이 있다. **되돌려 깨뜨리기 3** — `kind` 를 `solo` 로 바꾸면 ⑯`acquired` ⑰`busy` ⑱저장이 다시 막힌다. 함정 2가지 — ⑴`PUT /document` 는 `editSession` 을 **본문**으로 받는다(쿼리가 아니다). 쿼리에 넣으면 세션 없는 저장이 되어 잠금 주인마저 409 가 난다 ⑵두 맵에 **같은 제목**을 주면 제목 중복 409 가 나는데, 잠금 409 와 **상태 코드가 같아** 잠금이 깨진 것처럼 보인다 — 409 는 코드가 아니라 **문장으로** 판정해야 한다 | 27-sync-model.md §7 |
| e2e156 | **협업 자리 — 화면이 서버에 물어본다** (2026-08-16, B15) | 구성: PG + API :3001 + vite :5173 + Playwright. **17항목**. **꺼짐 11** — ①좌측 레일에 `협업` 자리가 있다 ②**가짜 배지가 붙은 옛 버튼이 사라졌다**(읽지 않은 메시지를 뜻하는 빨간 점이 붙어 있었는데 누르면 아무 일도 없었다 — **오지도 않은 메시지를 왔다고 말하는 표시**였다) ③**열기 전에는 서버를 부르지 않는다**(게으르게) ④누르면 `/v1/features` 를 부른다 ⑤기능 이름이 **서버 것**으로 나온다(`실시간 협업`) ⑥`준비 중` 배지 ⑦**서버가 준 이유가 그대로** 보인다 ⑧머리글 부제 ⑨**다시 열어도 또 부르지 않는다**(모듈 수준 캐시) ⑩자바스크립트 오류 없음 ⑪실패한 요청은 외부 폰트 CDN 뿐. **켜짐 3** — 진짜 유료 패키지에 협업만 산 라이선스를 넣고 ⑫**"준비 중"이라고 말하지 않는다** ⑬`이 화면 모듈이 설치돼 있지 않습니다` ⑭빌드 안내를 준다(서버는 켜졌는데 UI 가 없는 상태 — 조용히 빈 화면을 주면 배포에서 UI 를 빠뜨린 것을 아무도 못 찾는다). **서버가 죽었을 때 3** — API 를 내리고 ⑮**"유료라서 안 된다"고 하지 않는다**(백엔드가 잠깐 죽은 것을 "안 샀다"로 보여 주면 **있지도 않은 결제를 의심하게 된다**) ⑯`기능 정보를 불러오지 못했습니다` ⑰다음에 무엇을 할지 알려 준다. 함정 1가지 — 콘솔의 `Failed to load resource` 는 **주소를 담지 않는다.** 문자열로 거르면 무엇이 실패했는지 모른 채 통과시키게 되므로 `requestfailed` 로 **URL 을 모아** 판정해야 한다 | open-core-boundary.md §5 |
| e2e155 | **유료 확장점 일반화** — 이음매 하나로 갈리는가 (2026-08-16, B15) | 구성: PG + API :3001. **28항목**(드리프트 4항목은 68차 추가). **스텁 10** — ①기동 로그 `유료 모듈: 없음(스텁) — MVP 공개판입니다` ②**유료 모듈 없이도 헬스 ok** ③`GET /v1/features` 가 **로그인 없이 200** ④`installed:false` ⑤**목록이 비어 있지 않다(6개)** — 비면 화면이 "그런 기능이 원래 없다"로 읽고 자리조차 안 그린다 ⑥전부 꺼짐 ⑦전부 이유가 있다 ⑧이름이 온다(`실시간 협업`) ⑨**옛 `/v1/collab/status` 는 404**(이음매가 실제로 옮겨졌다) ⑩헬스가 유료 표를 요구하지 않는다. **구현 9** — `node_modules/@easymindmap/pro` 에 가짜 유료 패키지를 만들어 ⑪로그가 `설치됨 · 켜진 기능: collab, translate` ⑫`installed:true` ⑬구현이 준 목록 6개가 그대로 ⑭**켜진 것 2개**(라이선스 판정이 유료 쪽에서 돈다) ⑮켜진 것은 `reason:null` ⑯**안 산 기능은 다른 이유**를 준다(`이 계약에 포함되지 않은…`) ⑰**유료 모듈이 자기 경로를 가져왔다**(`/v1/collab/ping` → `from:@easymindmap/pro`) ⑱그 경로가 200 ⑲헬스 ok. **되돌리기 5** — 패키지를 지우면 ⑳로그가 다시 `없음(스텁)` ㉑`installed:false` ㉒**유료 모듈이 가져왔던 경로가 사라진다(404)** ㉓목록은 그대로 6개(자리는 남는다) ㉔헬스 ok. **드리프트 4** — 모듈 dist 를 손으로 고쳐 오래된 판을 흉내내 ㉕**모듈이 모르는 기능도 목록에 남고** ㉖그 이유가 다른 것과 구분되며(`모듈이 코어보다 오래된 판일 수 있습니다`) ㉗**코어가 모르는 id 도 감추지 않고 뒤에 붙고** ㉘총 7개가 된다. 함정 1가지 — 가짜 패키지는 **순수 JS** 라 데코레이터를 못 쓴다. `Module({...})(ProModule)` 처럼 **함수 호출로** 적용해야 한다(그냥 `@Module` 로 쓰면 `require` 가 문법 오류로 던지고, try/catch 가 그걸 삼켜 **"패키지가 없다"로 조용히 오인**된다) | open-core-boundary.md §4 |
| e2e154 | **협업 확장점** — 스텁과 구현이 자리를 바꾸는가 (2026-08-15, B15) | 구성: PG + API :3001. **15항목**. 스텁일 때 — ①기동 로그가 `협업 모듈: 없음(스텁)` ②**유료 모듈 없이도 헬스가 ok**(없는 것이 공개판의 정상 동작이다) ③`enabled:false` ④**왜 꺼졌는지 말한다**(유료 기능) ⑤기능 목록 비어 있음 ⑥`status` 는 **로그인 없이 200** ⑦참가는 **404 로 거절**(조용히 성공하지 않는다) ⑧같은 이유를 본문에 그대로 ⑨토큰 없이는 401(가드 살아 있음) ⑩**헬스체크가 협업 표를 요구하지 않는다**(공개판이 영원히 degraded 가 되지 않게). **구현을 꽂았을 때** — `node_modules/@easymindmap/collab` 에 가짜 유료 패키지를 만들어 ⑪로그가 `설치됨` 으로 바뀌고 ⑫`enabled:true` ⑬구현이 알린 기능 목록이 그대로 오고 ⑭참가가 **200 으로 성공**하며 ⑮구현이 만든 세션(endpoint·token)이 그대로 온다. 그리고 **패키지를 지우면 다시 스텁으로 돌아간다**(enabled:false · join 404 · 로그 `없음(스텁)`) — 양방향을 다 봤다. 함정 1가지 — NestJS 의 POST 기본 응답은 **201** 이다. 이 저장소 관례(`login/start` 등)대로 `@HttpCode(200)` 을 붙였다 | open-core-boundary.md §4 |
| e2e153 | **헬스체크 감시** — 나빠지면 메일 (2026-08-15 사용자 요청, B14 ⑤) | 구성: **상태를 마음대로 바꾸는 가짜 헬스 엔드포인트 :3999** + **가짜 SMTP :2525**(curl 이 실제로 보낸 것을 파일로 받는다). **18항목**. ①처음 도는데 정상이면 **메일을 보내지 않는다** ②상태는 기록한다 ③정상→degraded 에 보낸다 ④수신자 둘이 모두 RCPT 에 실린다 ⑤본문에 **원인**(`missingTables`)이 담긴다 ⑥제목이 MIME 인코딩(`=?UTF-8?B?`) ⑦해독하면 한글이 온전하다 ⑧⑨**같은 상태가 이어지면 몇 번을 돌려도 다시 보내지 않는다**(알림 피로) ⑩하루가 지나면 한 번 더 보내고 ⑪제목이 `계속됨` 으로 구분된다 ⑫degraded→down 은 곧바로 보낸다 ⑬down 으로 기록 ⑭안내가 "Coolify 배포 로그를 보라"로 바뀐다 ⑮**포트가 안 열린 주소도 down 으로 잡는다** ⑯복구도 알린다 ⑰제목이 `복구됨` ⑱복구 뒤 조용해진다. **실제로 잡은 버그** — 첫 실행에서 정상인데도 `복구됨` 메일을 보냈다(이전 상태가 없어 "바뀐 것"으로 봤다). 설치하자마자 뜬금없는 복구 메일이 온다. 첫 실행 + 정상이면 조용하도록 고쳤다. 함정 1가지 — 메일 헤더는 **CRLF** 라 `base64 -d` 앞에 `tr -d` 로 `\r` 을 빼지 않으면 제목 해독이 빈 문자열이 되고 **단언이 조용히 통과**한다 | runbook §2.2 |
| e2e152 | **접속한 곳 칸은 늘 있다 · 연이은 두 로그인** (2026-08-15 사용자 지적) | 구성: PG(앱+gotrue) + API :3001 + 가짜 GoTrue 로그인 :9999 + vite :5173. **8 + 서버 3**. ①**8초 간격으로 진짜 로그인 폼을 두 번 눌러** 2건이 각각 기록되는 것을 확인 (중복 방지 창을 60초 → 5초로 줄인 결과 — 60초일 때는 뒤엣것을 잃었다) ②기록이 있는 회원에 `접속한 곳` 칸 ③**기록이 없는 회원에도 칸이 있다** ④**두 표의 칸 구성이 완전히 같다**(`시각·사건·접속한 곳`) ⑤값이 있는 쪽엔 IP·기기 ⑥없는 쪽은 `—` ⑦없는 쪽은 이유를 함께 적는다 ⑧콘솔 오류 없음. 서버 — ⑨1회차 `recorded:true` ⑩**2초 뒤는 false**(같은 요청 중복은 여전히 막는다) ⑪**6초 뒤는 true**(진짜 두 번째 로그인은 기록된다). 고친 이유 — 값이 하나도 없으면 칸을 숨기던 것은 GoTrue 가 IP 를 **영원히** 안 주던 때의 판단이다. 이제 값이 채워지므로 숨기면 **회원마다 표의 칸 수가 달라져** 관리자가 두 회원을 나란히 볼 때 같은 화면을 다른 것으로 읽게 된다 | admin-console.md §3.1 |
| e2e151 | **런북 DB 탐색 · 사설 사슬 안내** (2026-08-14 실사용에서 깨졌다) | 구성: API :3001. **3항목**(서버 명령은 실사용 로그로 검증). `/v1/health/ip` 의 `hint` 를 세 가지 사슬로 확인 — ①사용자가 실제로 겪은 `192.168.0.1, 192.168.0.74`(전부 사설·2단계)에 **"TRUST_PROXY 를 바꿔도 달라지지 않는다 + 휴대폰 LTE 로 갈라 보라"** 가 나온다 ②공인 IP 가 섞이면 `OK — 공인 IP 입니다` ③사슬이 하나뿐인 사설은 기존 `lostUpstream` 판정이 그대로 산다. 고친 이유 — 전에는 사슬이 **하나일 때만** 원인을 짚고, 둘 이상이면 "TRUST_PROXY 조정이 필요합니다"라고만 말해 **고칠 수 없는 자리를 고치라고 안내**하고 있었다. 런북 쪽 — 델타 SQL 스크립트가 **이미지 이름으로** DB 컨테이너를 찾고 `-U postgres` 를 고정하던 것을, **API 의 `DATABASE_URL` 에서 컨테이너·계정·DB 를 읽도록** 전부 바꿨다(§1.5-0-A). 실사용에서 앱 DB 이미지가 **ID(`33f923b05f64`)로만 보여** 걸리지 않았고, 대신 다른 앱 DB 가 잡혀 `role "postgres" does not exist` 로 끊겼다 | runbook §1.5-0-A · §6.4 |
| e2e150 | **접속한 곳이 안 보일 때 무엇을 하면 되는지 말하는가** (2026-08-14 사용자 지적) | 구성: PG(앱+gotrue) + API :3001 + 가짜 GoTrue 로그인 :9999 + vite :5173. **14항목**. ①표를 **지우면** `ipSource:no-table` ②그래도 **목록은 그대로 보인다**(로그인 이력은 IP 와 무관하다) ③화면이 `data-why="no-table"` 로 갈라 말하고 ④**델타 SQL 위치(§1.5-0-F)까지 짚는다** ⑤표를 되살리면 `no-records` ⑥**재기동 없이** 알아본다(표 유무를 매번 확인한다 — 캐시하면 적용하고도 계속 "없다"고 답한다) ⑦⑧화면이 "다시 로그인하면 그때부터 보입니다"라고 말한다 ⑨**안내대로 진짜 로그인하니 기록이 생겼다**(안내가 거짓말이 아닌지 확인) ⑩`ipSource:ok` 로 바뀐다 ⑪접속한 곳 칸이 돌아온다 ⑫방금 줄에 `127.0.0.1 · Linux · HeadlessChrome 141` ⑬못 맺은 줄이 남으면 **그것만 따로** 설명한다 ⑭"표가 없다/다시 로그인하라" 안내는 사라진다. 함정 1가지 — **e2e 토큰을 파일에 남겨 쓰면 2시간 뒤 401 로 죽는다**(실제로 겪었다). 매 실행마다 새로 발급한다 | admin-console.md §3.1 |
| e2e149 | **로그인 접속 IP 를 우리가 남긴다** (2026-08-14 사용자 요청) | 구성: PG(앱+gotrue) + API :3001 + **가짜 GoTrue 로그인 서버 :9999**(진짜 로그인 흐름을 지나야 `authStore` 가 기록을 부르는지 볼 수 있다) + vite :5173. **서버 17 + 화면 12**. 서버 — ①기록했다고 답한다 ②**서버가 본 IP**(`X-Forwarded-For: 203.0.113.9`)가 들어간다 ③기기도 ④**본문에 `ip` 를 실으면 400 으로 거절**(전역 ValidationPipe) ⑤60초 안 두 번째는 `recorded:false` ⑥위조한 1.1.1.1 은 **한 줄도 안 들어갔다** ⑦줄이 늘지 않았다 ⑧토큰 없이 401 ⑨⑩**1분 간격 로그인 둘에 서로 다른 IP 가 정확히**(일대일 매칭) ⑪기기 정보도 함께 ⑫**로그아웃 줄에는 붙지 않는다** ⑬**기록 이전 로그인은 null** ⑭시각이 10분 어긋나면 붙지 않는다 ⑮관리자 조회에도 실린다 ⑯260건을 넣어도 **200건만 남는다** ⑰계정을 지우면 함께 사라진다(CASCADE). 화면 — ⑱로그인 전에는 기록이 없다 ⑲**진짜 로그인 폼으로 로그인하면 `POST /account/login-event` 가 딱 1회 나간다** ⑳DB 에 `127.0.0.1|Linux|HeadlessChrome 141` 한 줄 ㉑IP 는 본문이 아니라 서버가 본 값 ㉒브라우저도 알아냈다 ㉓**새로고침은 기록을 늘리지 않는다** ㉔이력에 `접속한 곳` 칸이 생긴다 ㉕방금 로그인 줄에 IP ㉖기기도 함께 ㉗**30일 전 로그인은 `—`** ㉘왜 비었는지 밝힌다 ㉙콘솔 오류 없음. 함정 3가지 — ⑴**`INET` 컬럼은 `::text` 가 `/32` 를 붙인다** — 화면에 `203.0.113.9/32` 로 새어 나갔다. 기존 `map_document_versions.client_ip` 와 같은 `VARCHAR(45)` 로 맞췄다 ⑵**가짜 GoTrue 의 경로는 `/auth/v1/token`** 이다(`/token` 으로 받으면 로그인이 조용히 실패한다) ⑶psql 에 여러 줄 SQL 을 `JSON.stringify` 로 넘기면 **`\n` 이 글자 그대로** 들어간다 — 공백으로 눌러야 한다 | admin-console.md §3.1 · runbook §1.5-0-F |
| e2e148 | **회원관리 가로 스크롤 · 이력 건수 규칙 · IP 없음** (2026-08-14 사용자 지적) | 구성: PG + **GoTrue DB 에 세 사람을 심었다** — IP 있는 사람(5건) · **IP 가 빈 문자열인 사람**(8건, 운영과 같은 상태) · **141건 쌓인 사람** + API :3001 + vite :5173. **17항목**. 가로 — ①②1920·1600px 에서 표가 그릇을 넘지 않는다(1522/1522) ③1280px 로 좁혀도 넘치지 않는다(1242/1242) — 표가 스스로 줄어든다. IP — ④IP 가 하나도 없으면 **칸(th)이 아예 없다** ⑤대신 "GoTrue 가 남기지 않는다"고 말한다 ⑥**줄줄이 `—` 가 보이지 않는다**(0개) ⑦IP 가 있는 사람은 **칸이 그대로 나오고** 값(203.0.113.9)이 보인다 ⑧그때는 "IP 없음" 안내가 뜨지 않는다. 건수 규칙 — ⑨8건뿐이면 `기록 전체 8건입니다` ⑩141건이면 목록은 50건이고 ⑪⑫`이 목록은 최근 50건까지만 보여 줍니다 (전체 로그인 141회)`. ⑬⑭사용자 창(아바타 → 로그인 기록)도 **같은 문구·같은 규칙**. ⑮콘솔 오류 없음. **되돌려 깨뜨리기** — 곁들이 정보를 **다시 같은 줄에 붙이면**(`display:inline` + `nowrap`) 표가 **1424px** 로 부풀어 1242px 그릇을 넘는다 = 사용자가 본 가로 스크롤바. 함정 2가지 — ⑴**측정 대상을 잘못 잡으면 늘 통과한다**: 처음에 `admin-members > div` 의 마지막 자식을 쟀는데 그건 표가 아니라 **표 아래 안내 문구**였다. `data-testid="admin-members-table-wrap"` 을 붙여 다시 쟀다 ⑵**폭을 넓힌 것이 고친 대목이 아니다**: 1280 → 1560 은 넓은 화면에서 덜 빽빽하려는 것이고, 좁은 창에서도 안 넘치는 이유는 **줄바꿈**이다 — 되돌려 깨뜨려 구분했다 | admin-console.md §3.1 |
| e2e147 | **관리자 콘솔이 스스로 구르는가** — 설정관리 아래가 잘렸다 (2026-08-14 사용자 지적) | 구성: PG + API :3001 + vite :5173, **1440×800**(사용자와 같은 노트북 높이대). **14항목**. ①내용이 3436px 로 화면(800px)보다 길다 — 잘릴 수 있는 상황이 맞다 ②콘솔 바깥이 `overflow-y: auto` ③처음엔 마지막 묶음(기능 스위치)이 화면 밖 ④실제로 굴러간다(`scrollTop=2636`) ⑤**끝까지 굴리면 마지막 묶음이 화면 안(y=514)** ⑥굴려도 탭 머리글이 붙어 있다(y=10, sticky) ⑦회원관리도 같은 그릇 ⑧낮은 창(1200×260)에서 로그인 카드가 화면보다 길다 ⑨**위쪽이 잘리지 않는다**(y=20 — `align-items:center` 를 쓰면 음수가 된다) ⑩굴리면 [다음] 버튼에 닿는다(y=153) ⑪⑫**에디터 쪽은 그대로** — `body` 가 여전히 `overflow:hidden` 이고 페이지가 통째로 구르지 않는다. **되돌려 깨뜨리기** — 고치기 전 모양(`minHeight:100vh` · overflow 지정 없음)으로 되돌려 **휠을 12번 굴려도** 마지막 묶음이 y=3150(화면 800px)에 남아 있는 것을 재현하고, 고친 뒤 같은 휠 동작으로 y=514 에 들어오는 것을 확인했다. 함정 1가지 — **`scrollTop` 을 프로그램으로 넣으면 재현되지 않는다**: `overflow:hidden` 인 body 도 스크립트로는 움직인다. 사용자가 겪은 것은 "휠이 안 먹는다"이므로 **실제 휠 이벤트**로 봐야 한다 | admin-console.md §1 |
| e2e146 | **설정관리 편집** — DB 값만 열고 나머지는 잠근다 (2026-08-14 사용자 결정) | 구성: PG + API :3001(supabase) + vite :5173. **서버 22 + 화면 24**. 서버 — ①요금제 항목에만 `editable` 이 실린다 ②basic 이 10240 MB ③범위(1~1048576)를 **서버가 준다** ④**환경변수·코드 항목에는 `editable` 이 하나도 없다** ⑤편집 가능한 것은 요금제 4개뿐 ⑥응답이 옛 값·새 값을 함께 준다 ⑦`usersUpdated:2, usersKept:1` ⑧표가 20 GB ⑨`updated_by` 에 관리자 이메일 ⑩**함수가 새 값을 준다** ⑪기존 회원 2명이 따라왔다 ⑫**특별 계약은 50 GB 그대로** ⑬요금제를 바꾼 회원이 트리거로 새 한도를 받는다 ⑭0·1048577·1.5·없는 요금제·문자열 **5가지 모두 400** ⑮관리자 표 없이 401 ⑯막힌 뒤에도 값은 그대로 ⑰**`schema.sql` 을 다시 적용해도 되돌아가지 않는다**. 화면 — ⑱편집 가능한 줄 4개 · 잠긴 줄 41개 ⑲입력칸도 4개뿐 ⑳`ADMIN_EMAILS` 줄에 입력칸 없음 ㉑`CODE_TTL_MIN` 줄에도 없음 ㉒안내가 "DB 값뿐"이라고 밝힌다 ㉓왜 환경변수를 막았는지도 적는다 ㉔10240 MB 옆에 `= 10 GB` ㉕안 바꿨으면 [저장] 잠김 ㉖0 도 잠김 ㉗범위를 알려 준다 ㉘너무 큰 값도 잠김 ㉙바꾸면 열린다 ㉚**한 번 묻는다**(`10 GB → 20 GB`) ㉛특별 계약을 그대로 둔다고 밝힌다 ㉜`회원 2명 반영` ㉝`1명은 특별 계약이라 그대로` ㉞입력칸이 새 값으로 남는다 ㉟DB 표·회원·특별 계약 3가지 확인 ㊱새로고침해도 20480 ㊲콘솔 오류 없음. **되돌려 깨뜨리기 3가지** — ⑴씨앗을 `ON CONFLICT DO UPDATE` 로 넣어 보니 **관리자 수정이 10 GB 로 되돌아갔다** (그래서 `DO NOTHING`) ⑵`UPDATE users … WHERE plan='basic'` 로 전원을 덮어 보니 **특별 계약 50 GB 가 20 GB 로 사라졌다**(그래서 옛 한도와 같은 사람만 옮긴다) ⑶**델타 적용 전 상태를 재현**해(옛 함수 + 표 삭제) 열어 보니 입력칸이 **0개**, 값은 그대로 10240 MB, 안내는 "델타 SQL 을 적용하면…", 저장 시도는 503, `/v1/health` 는 `degraded · missingTables:[plan_quotas]`. 함정 1가지 — **`where`·`note` 는 화면이 그대로 찍는다**: 마크다운 `**강조**` 를 넣었더니 별표가 그대로 보였다 | admin-console.md §3.3 · runbook §1.5-0-E |
| e2e145 | **관리자 도메인 분기 + 환경 배지** — 운영 `admin.easymindmap.org` (2026-08-14 사용자 결정) | 구성: vite :5173 **만**(API 불필요 — 로그인 화면까지는 서버를 부르지 않는다) + `/etc/hosts` 에 `admin.localhost`·`web.localhost` 를 심어 **진짜 호스트명으로** 연다. **주소 분기 10 + 배지 4 + 되돌려 깨뜨리기 1**. 주소 — ①`admin.localhost/` = 콘솔 ②에디터 문구(`내 문서`)가 없다 ③콘솔 오류 없음 ④`admin.localhost/anything/deep?x=1` 도 콘솔(**경로와 무관**) ⑤`admin.localhost/?map=abc` 로도 **에디터가 열리지 않는다**(IP 제한을 우회할 통로를 두지 않는다) ⑥`localhost/admin` 은 지금 그대로 콘솔 ⑦끝의 `/` 도 콘솔 ⑧`localhost/` = 에디터 ⑨**`/administrator` 는 콘솔이 아니다** ⑩**`web.localhost` 도 아니다**. 배지 — ⑪로그인 화면에도 있다 ⑫⑬⑭`VITE_API_URL` 을 바꿔 가며 세 번 띄워 `api-dev.mindmap.ai.kr`→**개발**(파랑 `rgb(227,240,255)`) · `api.easymindmap.org`→**운영**(빨강 `rgb(253,232,232)`) · 없음→**로컬**(회색)이고 툴팁이 `API: <호스트>` 인 것을 확인. **되돌려 깨뜨리기** — 같은 화면에 일부러 `운영`을 기대시켜 **FAIL 이 나는 것**까지 봤다(단언이 살아 있다는 증거). 함정 2가지 — ⑴**호스트명 검증은 `localhost` 로 못 한다**: `/etc/hosts` 에 심어 실제 이름으로 열어야 `startsWith('admin.')` 가 검증된다 ⑵`pgrep -f "vite --port"` 로 죽이면 **내 셸이 같이 죽는다**(exit 144) — PID 를 따로 얻어 죽인다 | admin-console.md §1 · §7 |
| e2e144 | **로그인 이력 전체** — 횟수·시각·IP 목록 (2026-08-14 사용자 요청) | 구성: 앱 PG + **GoTrue DB(`gotrue`) 를 따로 만들어 `auth.audit_log_entries` 에 6행을 심었다** + API :3001(`GOTRUE_DATABASE_URL` **있음**) + API :3002(**없음**) + vite :5173. **서버 7 + 화면 17**. 서버 — ①관리자가 아무 회원의 이력을 본다(`available:true` · 4건) ②`token_refreshed` 2행은 빠졌다 ③`최근 30일 2회 · 전체 3회` ④**다른 사용자의 토큰으로는 자기 것만** 나온다(가입 1건 · 전체 로그인 0회) — `/v1/account/logins` 는 **경로에 id 를 받지 않아** 남의 것을 넣을 자리가 없다 ⑤토큰 없이 401 ⑥관리자 경로도 표 없이 401 ⑦**설정이 없는 :3002 도 기동에 성공**하고 경고를 남긴 뒤 `available:false` 를 **HTTP 200** 으로 준다. 화면 — ⑧회원 행의 [이력] 버튼 ⑨처음엔 접혀 있다 ⑩누르면 펼쳐진다 ⑪**누구의 이력인지 밝힌다**(`ok@baro.pro 의 로그인 이력`) ⑫⑬같은 숫자(30일 2회 · 전체 3회) ⑭목록 4건 ⑮`token_refreshed` 행 없음 ⑯**시각이 초까지 + IP**(`2026.08.14 05:04:09 로그아웃 203.0.113.9`) ⑰다시 누르면 접힌다 ⑱아바타 메뉴에 [🕘 로그인 기록] ⑲준비 중 배지 없음 ⑳**비밀번호 변경 아래**(220 < 254) ㉑창이 열린다 ㉒내 이메일과 "모르는 접속이 있으면" 안내 ㉓같은 숫자 ㉔같은 4건. 함정 1가지 — **설정이 없을 때 빈 목록을 주면 안 된다**: "로그인한 적이 없다"로 읽힌다. `available:false` 를 따로 두고 화면이 *왜* 비었는지 말하게 했다(:3002 로 실제로 확인). 확인하지 못한 것 — **감사 로그 표의 실제 모양은 내가 만든 표로만 봤다.** dev 의 진짜 GoTrue DB 는 열어 보지 못했다 → **2026-09-05 대조 완료**(e2e203 ⑨ · runbook §1.7): 모양이 맞았고 RLS 하나만 달랐다 | admin-console.md §3.1 |
| e2e143 | **진짜 로그인 이력** — 마지막 로그인 시각 (2026-08-13 사용자 요청) | 구성: PG + API :3001 + **가짜 GoTrue 관리자 :9996**(GET /admin/users 로 last_sign_in_at·banned_until 을 준다) + vite :5173. **서버 4 + 화면 7**. 서버 — ①`loginHistoryAvailable: true` ②두 계정의 마지막 로그인·차단 값이 실려 온다 ③**GoTrue 를 죽이면** `loginHistoryAvailable: false` 가 되고 마지막 로그인 값이 0건이 된다 ④그래도 **회원 목록은 7명 그대로 나온다**(로그인 이력은 덤이지 목록이 열리지 않을 이유가 아니다). 화면 — ⑤콘솔 진입 ⑥⑦**마지막 로그인**과 **마지막 활동(저장)** 칸이 나뉘어 있다 ⑧로그인은 **분까지** 보인다(같은 날 여러 번을 가려야 한다) ⑨차단된 계정에 배지 ⑩안내가 로그인/저장을 구분해 설명한다 ⑪정상일 때는 실패 안내가 뜨지 않는다. 함정 1가지 — **GoTrue 관리자 API 는 마지막 시각만 준다.** 로그인 *횟수*·이력 목록은 감사 로그(`auth.audit_log_entries`)를 읽어야 하고 그 DB 연결이 따로 필요하다 — 만들지 않았고 문서에 그렇게 적었다 | admin-console.md §3.1 |
| e2e142 | **비밀번호 재설정** — 로그인하지 못하는 사람의 길 (2026-08-13 사용자 요청) | 구성: PG + API :3001(supabase) + 가짜 SMTP :2525 + **가짜 GoTrue 관리자 :9997** + vite :5173. **20항목** — ①②로그인 화면의 [비밀번호를 잊으셨나요?]가 **로그인 버튼 아래**(438 < 484) ③④누르면 재설정 화면으로 바뀌고 로그인 폼은 사라진다 ⑤⑥⑦**없는 계정도 같은 화면·같은 문구**(가입된 계정이라면…)로 넘어가되 **메일은 나가지 않는다**(계정 열거 방지) ⑧⑨있는 계정은 실제로 메일이 가고 본문이 `비밀번호 재설정 인증번호` ⑩⑪틀린 번호는 남은 횟수와 함께 거절되고 비밀번호 단계로 못 간다 ⑫맞으면 새 비밀번호 단계 ⑬⑭⑮6자 미만·서로 다름은 잠기고 맞으면 열린다 ⑯⑰로그인 화면으로 돌아가며 새 비밀번호로 로그인하라고 알린다 ⑱⑲**GoTrue 로 `PUT /admin/users/:id` 가 한 번만** 나갔고 `role=service_role` + 새 비밀번호가 실렸다 ⑳콘솔 오류 없음. **되돌려 깨뜨리기**: 표 회수를 넣기 전에는 **같은 재설정표로 두 번 바뀌었다**(HMAC 표는 DB 를 보지 않는다) — 인증번호 줄을 GoTrue 호출 **전에** 지우도록 고쳐 두 번째가 `이미 사용한 인증입니다`로 막히는 것을 확인했다 | auth-session-ui.md §11-B |
| e2e141 | **로그인 라벨 + 비밀번호 변경** (2026-08-13 사용자 지적·요청) | 구성: PG + API :3001(supabase) + 가짜 SMTP :2525 + vite :5173. **22항목** — ①②③일반 로그인에 **아이디 (이메일)·비밀번호** 라벨이 있고 **라벨을 누르면 그 칸으로 포커스가 간다**(`htmlFor` 연결까지 확인) ④⑤⑥⑦관리자 로그인도 같은 라벨 + 👁 토글이 실제로 `type=text` 로 바뀐다 ⑧**메일 제목을 MIME 해독해** `[EasyMindMap] Admin 로그인 인증번호`인지 본다 ⑨본문도 같은 문구 ⑩콘솔 진입 ⑪⑫비밀번호 변경 탭 + 별도 비밀번호가 없다는 안내 ⑬⑭⑮6자 미만/서로 다름은 잠기고 맞으면 열린다 ⑯**GoTrue 로 `PUT /user` 가 실제로 나갔다**(본문의 password 까지 확인) ⑰바꿨다고 알린다 ⑱⑲⑳아바타 메뉴의 항목이 **개인 설정 바로 아래**(186 < 220)이고 준비 중 배지가 없다 ㉑㉒창이 열리고 **일반 앱에서도 실제로 바뀐다**. 함정 2가지 — ⑴**placeholder 만으로는 라벨이 못 된다**: 브라우저 자동완성이 채우는 순간 사라져 그 칸이 무엇인지 알 수 없다 ⑵메일 제목을 **인코딩된 채로** 비교하면 무엇을 넣어도 통과한다 — 해독해서 봐야 한다(처음에 항상 통과하는 단언을 썼다가 고쳤다) | admin-console.md §3.4 |
| e2e140 | **관리자 콘솔** — 2단계 로그인·회원관리·설정관리 (2026-08-13 사용자 요청) | 구성: PG + API :3001(**AUTH_MODE=supabase**, ADMIN_EMAILS=ok@baro.pro) + **가짜 SMTP :2525**(받은 메일을 파일로 떨군다) + vite :5173. **23항목** — ①`/admin` 이 관리자 로그인 화면이고 ②에디터가 열리지 않는다 ③비밀번호 단계 통과 → 인증번호 화면 ④아직 콘솔 밖 ⑤**실제로 발송된 메일에서 인증번호를 읽는다**(심지 않는다 — 심으면 발송 경로가 검증에서 빠진다) ⑥보낸 사람이 `noreply@easymindmap.org` **+ 제목·본문이 `Admin 로그인 인증번호`**(가입 메일은 `가입 인증번호` 그대로 — 두 통을 실제로 보내 비교했다, 2026-08-13 사용자 지적) ⑦틀린 번호는 **남은 횟수**와 함께 거절 ⑧여전히 콘솔 밖 ⑨⑩맞는 번호로 진입 + 누구인지 표시 ⑪⑫회원 목록·요약 ⑬⑭⑮드롭다운으로 요금제 변경 → 화면이 알리고 **DB 에 team·20 GB 로 반영**(트리거 동기화까지) ⑯설정 그룹 11개(서버 7 + 화면 4) ⑰**서버 환경변수의 실제 값**(ADMIN_EMAILS) ⑱**화면 상수의 실제 값**(자동저장 5초) ⑲**비밀번호는 값이 아니라 '설정됨'만** ⑳결제관리는 준비 중 안내 ㉑㉒**일반 계정은 1단계에서 막히고 인증번호 화면도 안 나온다** ㉓콘솔 오류 없음. 함정 3가지 — ⑴인증번호를 **미리 심으면 안 된다**: `login/start` 가 새 번호로 덮어쓴다. 순서는 [다음] → 메일에서 읽기다 ⑵**`AUTH_MODE=dev` 로는 검증할 수 없다**: dev 가드는 토큰을 보지 않아 세션에 이메일이 없고, 그러면 관리자를 가릴 수 없다 ⑶`SMTP_FROM` 처럼 공백·`<>` 가 든 값은 셸 env 파일에서 **따옴표로 감싸야** 한다(감싸지 않아 API 가 기동하지 못했다) | admin-console.md |
| e2e139 | **가입 화면의 돌아가기가 버튼으로 보이는가** (2026-08-11 사용자 지적) | 구성: vite :5173 **만**. ①돌아가기 요소 존재 ②문구가 **'로그인 화면으로 돌아가기'**(상태 설명이 아니라 행동) ③진짜 `<button>` ④**테두리 1px** ⑤**배경이 투명하지 않다**(`rgb(251,248,243)`) ⑥글자가 흐리지 않다(weight 600, 본문색) ⑦**높이 38 ≥ 36**(누르기 좋은 크기) ⑧⑨**주된 행동이 더 강하다** — 가입하기 42 > 돌아가기 38, 배경색도 다르다(`rgb(217,119,6)` vs `rgb(251,248,243)`) ⑩누르면 가입 화면이 닫히고 ⑪로그인 화면이 보인다. **왜 계산된 스타일로 재나** — 요소는 이미 `<button>` 이었는데도 사용자에게 안내문으로 읽혔다. 'button 인가'로는 이 결함을 못 잡는다. **보이는 값**(테두리·배경·굵기·높이)을 재야 잡힌다 | auth-session-ui.md §11.1-1 |
| e2e138 | **회원탈퇴가 로그인 계정까지 지우는가** — e2e137 이 놓친 환경 차이 (2026-08-11) | 구성: PG + API :3001(supabase + `GOTRUE_URL`) + :3002(supabase, **주소 없음**) + :3000(dev) + **가짜 GoTrue :9998**(관리자 API 흉내). ①정상 응답이면 `loginAccountRemoved: true` ②가짜 GoTrue 가 받은 것이 **`DELETE /admin/users/<id>` · `role: service_role` · 서명 유효 · apikey 헤더**임을 로그로 확인 ③GoTrue 가 **500** 이면 `false` + 경고 로그, 그래도 **자료는 지워지고 묘비는 선다** ④⑤⑥`GOTRUE_URL` 이 없는 supabase 배포는 **기동 때 경고**하고 탈퇴 응답도 `false` — 지운 것이 껍데기일 수 있어 **"지웠다"고 답하지 않는다** ⑦⑧자료는 그래도 삭제 ⑨`AUTH_MODE=dev` 는 앱 DB 가 곧 계정이라 `true` ⑩그 경우 기동 경고 없음. 함정 1가지 — **로컬 검증 환경이 운영과 다르면 검증이 통과해도 소용없다**: e2e137 은 GoTrue 없이 shim 하나만 쓰는 DB 에서 돌아 이 결함을 잡지 못했다. 배포 문서(`dev-server-coolify.md`·`gotrue-deploy-walkthrough.md`)에서 **로그인 정보가 어느 DB 에 사는지**를 먼저 읽었어야 했다 추가 실측(2026-08-11 dev 서버) — api·GoTrue 는 같은 `coolify` 네트워크지만 **별칭이 배포 번호가 붙은 전체 이름 하나뿐**이라 짧은 UUID 는 `fetch failed`, 전체 이름은 닿지만 **재배포마다 바뀐다**. 그래서 `GOTRUE_URL` 은 **공개 주소**(`https://auth-dev.mindmap.ai.kr`)를 쓴다 — api 컨테이너 안에서 실제로 닿는 것을 확인했다 | auth-session-ui.md §12.5 |
| e2e137 | **회원탈퇴** — 가입의 반대편 (2026-08-11 사용자 요청) | 구성: PG + API :3000(dev) + API :3001(**AUTH_MODE=supabase**, 직접 서명한 JWT) + vite :5173. **서버 17** — ①미리보기가 맵·첨부·용량을 센다 ②③틀린/빈 확인 문구는 400 이고 **자료가 그대로 남는다** ④탈퇴 200 ⑤~⑦users·auth.users·maps·folders·tags·attachments·ai_jobs·edit_locks 가 **전부 0** ⑧묘비 1 ⑨**남의 맵과 그 히스토리는 남고 `created_by` 만 NULL** ⑩첨부 파일 원본과 업로드 조각이 디스크에서 사라진다 ⑪**탈퇴한 id 의 유효 토큰 → 401** ⑫**되살아나지 않는다**(auth.users 0) ⑬같은 이메일·새 id 는 정상 가입 ⑭**되돌려 깨뜨리기: 묘비를 지우면 되살아난다**(auth.users 1) — 이 장치가 실제로 일한다는 증거 ⑮~⑰표가 없는 서버에서도 탈퇴는 되고, 경고 로그 + `/health` 가 `missingTables` 로 알린다. **화면 15** — 메뉴에 항목 있음 · **로그아웃 아래**(299 < 333) · 다른 색(rgb(220,38,38)) · 대화상자에 맵 3개·첨부 3MB·이메일 표시 · **입력 전 잠김** · 틀린 문구도 잠김 · 정확해야 열림 · 취소하면 계정 유지(maps=3) · 실제 탈퇴 후 **세션이 사라지고** 같은 토큰이 401. 함정 3가지 — ⑴가짜 세션의 `expiresAt` 은 **ms** 다(초로 넣으면 만료로 보고 갱신하러 가서 토큰 없는 세션이 된다 — 화면은 멀쩡한데 API 만 전부 실패한다) ⑵검증 컨테이너는 외부망이 막혀 **폰트 CDN 이 항상 실패**한다(우리 오류가 아니다 — 콘솔 오류 검사에서 걸러야 한다) ⑶dev 모드 가드는 토큰을 보지 않아 **묘비 검사를 타지 않는다**: 되살아남 검사는 반드시 supabase 모드로 | auth-session-ui.md §12 |
| e2e136 | **회원가입** — 이메일 인증·성명·휴대폰·free (2026-08-09 사용자 요청) | 구성: PG + API :3000(AUTH_MODE=dev, **메일 미설정**) + vite :5198(인증 켜짐). **서버 16** — ⓐ인증번호 요청 200 ⓑ메일 미설정+개발이면 코드를 응답에 담는다 ⓒ**"보냈다"고 거짓말하지 않는다**(sent=false) ⓓ60초 재발송 제한 ⓔ틀리면 **남은 횟수**를 알려 준다 ⓕ맞으면 인증표 ⓖ이메일 대소문자를 같은 것으로 본다 ⓗ발송한 적 없는 이메일은 안내 ⓘ성명·휴대폰 저장(하이픈 제거) ⓙ**요금제 free** ⓚ이메일 인증 시각 기록 ⓛ휴대폰 인증은 null(준비 중) ⓜcomplete=true ⓝ**위조 인증표 거절** ⓞ성명 필수 ⓟ너무 짧은 번호 거절. **화면 19** — 가입 화면 전환 · **처음엔 가입 버튼이 잠겨 있다** · 발송 전에는 인증번호 칸이 없다 · 메일 미설정 사실을 화면에 밝힌다 · 틀린 횟수 표시 · 인증 후 이메일 잠금 · 비밀번호 불일치 시 잠김 · 국가번호를 **이름(일본)·번호(82)로** 찾아 고르기 · 한국 번호만 하이픈 · **가입 즉시 로그인되어 앱이 열린다** · **서버에 실제로 저장됐는지**까지 확인. 함정 4가지 — ⑴인증번호 두 호출은 **로그인 전**이라 토큰을 붙이면 안 된다(붙이면 인증 켜진 배포에서 401 → 가입 자체가 막힌다) ⑵`CORS_ORIGIN` 에 :5198 이 없으면 브라우저에서만 조용히 실패 ⑶GoTrue 는 로컬에 없다 — `page.route` 로 가입 응답만 가짜로 돌리고 프로필 저장은 진짜로 나가게 한다 ⑷가입 성공 후 **환영 화면이 사라지는 것이 정상**이다(로그인됨). 로그인 화면 복귀는 확인 메일을 요구하는 서버뿐 | auth-session-ui.md §11 |
| e2e135 | **체크리스트 표시 파리티** — 자리마다 달라 "엉망"이던 것 (2026-08-09 3차 보고) | 구성: vite :5199 **만**. ①**완료해도 취소선이 없다**(인스펙터 탭) ②체크 상자 안에 ✓ 가 그려진다 ③**✓ 가 상자의 60% 이상**(예전 9px 은 초록 칠에 묻혀 '녹색 네모'로만 보였다) ④노트 팝업 제목에 **원문 마커(`- [x]`)가 새지 않는다** ⑤마커를 접어 `☑/☐` 로 ⑥**종류 라벨('체크리스트')이 제목줄에 없다** ⑦여러 줄이 한 줄로 합쳐진다 ⑧팝업 항목에도 취소선 없음 ⑨**내보낸 뷰어 상세 제목**도 같은 규칙 ⑩⑪뷰어에서 체크해도 취소선 없음 + 토글은 여전히 된다. 함정 2가지 — ⑴뷰어 첫 항목은 에디터에서 이미 체크해 둔 것이라 누르면 **꺼진다**: '1 이 된다'가 아니라 **뒤집히는지**를 봐야 한다 ⑵팝업 제목줄은 닫기 버튼을 가진 조상까지 올라가 `innerText` 첫 줄로 읽는다(제목 전용 testid 가 없다). **규칙화**: coding-conventions.md **§5-1-6**(같은 개념은 어디서나 같은 모습) — 체크가 나타나는 네 자리와 합의된 표시 규칙 5개를 적어, 한 자리만 고쳐 규칙이 갈리는 일을 막는다 | 04-node-content.md §18·coding-conventions.md §5-1-6 |
| e2e134 | **저장한 자리** — 히스토리·문서함에 기기·브라우저·IP (2026-08-09 사용자 요청) | 구성: PG + API :3000(AUTH_MODE=dev) + vite :5199. **서버 9** — ⓐ클라이언트가 알려준 값 그대로(**Windows 11** 은 이 경로로만 온다) ⓑclient 없으면 서버가 UA 로 추정(Android 14/Chrome 125) ⓒiOS 17/Safari 17 ⓓ**파생 브라우저를 Chrome 으로 오독하지 않는다**(Edge) ⓔ**IP 는 서버가 정한다** — `X-Forwarded-For` 앞에 끼워 넣은 가짜(9.9.9.9)는 무시하고 프록시가 붙인 마지막 값(203.0.113.77)만 쓴다 ⓕ프록시 없는 요청은 접속 IP 그대로 ⓖ**본문으로 IP 를 보내면 400**(받지 않는 필드) ⓗ`GET /maps` 에도 마지막 저장 자리가 실린다 ⓘ이 기능 전 저장분은 null. **화면 11** — ⓙ브라우저가 스스로 플랫폼·브라우저를 알아낸다(Client Hints) ⓚ히스토리에 🖥 줄 ⓛ그 줄에 셋 다 있다 ⓜ**IP 가 말줄임으로 잘리지 않는다**(좁은 패널에서 접어 보여 준다) ⓝ파일명 호버 0.35초 → 상세 카드 ⓞ카드에 유형·생성·수정·노드·크기·첨부 ⓟ카드에 마지막 저장 자리 ⓠ마우스를 떼면 사라진다 ⓡ**ⓘ 를 누르면 고정**된다 ⓢ고정 카드는 마우스를 떼도 남는다(IP 복사) ⓣ**Esc 는 카드만** 닫는다(문서함 유지). 함정 4가지 — ⑴맵 저장 대화상자의 **이름 칸은 두 번째 input**(첫째는 새 폴더 이름)이고 `fill()` 이 조용히 튕긴다 → 실제 키 입력으로 ⑵제목이 겹치면 409 라 **실행마다 고유 이름** ⑶앞선 실행이 남긴 **복구 배너를 먼저 버려야** 저장 버튼이 눌린다 ⑷UA 만으로는 Windows 10/11 이 갈리지 않는다 — 서버 추정값은 'Windows 10/11' 로 두고 아는 척하지 않는다. **스키마 미적용 서버 실증**: 컬럼 3개를 실제로 지우고 재기동 → 목록·히스토리·저장 모두 **200**(값만 null), 다시 넣으면 **재기동 없이 1분 안에** 값이 쌓인다 | **[3] 2차 9** (실서버 보고 — 2026-08-09) — ⓐ`/health/ip` 진단 창구 ⓑ직접 접속을 그렇다고 알려 준다 ⓒ**프록시 2단계에서 진짜 접속자 IP**(예전 `trust proxy: 1` 은 여기서 nginx 내부 IP 를 집어, 히스토리 IP 가 PC·휴대폰 모두 192.168.x.x 였다) ⓓ**3단계로 늘어도 그대로 맞는다**(숫자로 세지 않고 '사설망은 전부 프록시'로 바꿨다) ⓔ앞에 끼워 넣은 가짜 공인 IP 무시 ⓕ**앞단이 원본 IP 를 버린 경우**(XFF 가 사설 1개)는 "서버 코드로 복구 불가"라고 정확히 말한다 — 예전 문구는 고칠 수 없는 TRUST_PROXY 를 고치라고 안내했다 ⓖ**위장(GREASE) 브랜드 4종**(`Not;A=Brand` `Not)A;Brand` `Not_A Brand` `Not/A(Brand`)에서 진짜 이름을 고른다 — 구두점이 실행마다 달라 나열식 필터가 `=` 조합에서 샜다(안드로이드에 `Not;A=Brand 8` 로 저장됨). 함정 ⑸카드 검사는 **방금 저장한 맵**을 짚어야 한다 — 목록 첫 줄은 이 기능 전 저장분이라 '기록 없음'이 맞다 ⑹`getClientInfo()` 는 세션당 한 번 캐시라 브랜드 조합마다 **새 컨텍스트**로 열어야 한다 | 13-version-history.md·document-library.md §9·rate-limit.md §4.3 |
| e2e133 | **체크박스가 안 눌린다** — 노트 체크 연속 입력 + 노드/노트/뷰어 토글 (2026-08-09 사용자 보고) | 구성: vite :5200 **만**(서버 불필요). **[1] 연속 입력 7** — ⓐ`+체크` 로 항목 1개 ⓑ새 항목에 커서 ⓒ**Enter = 다음 항목** ⓓ커서가 새 항목으로 ⓔ**Shift+Enter 도** ⓕ**빈 항목에서 Enter 는 쌓지 않는다** ⓖ새 항목은 맨 뒤가 아니라 **누른 항목 바로 뒤**. **[2] 에디터 13** — 노트·태그 탭 토글/해제 · 노드의 ✓ 인디케이터 → **노트 뷰어 팝업에서 토글**(예전엔 읽기 전용) · 팝업에서 바꾸면 **좌측 탭에 곧바로 반영**(같은 맵 데이터) · 노드 글자 안 `- [ ]` 줄의 글리프 토글 · **클릭 판정이 글리프보다 넓다** · **글리프 바깥 3px 을 눌러도 체크된다** · 원문 `[ ]`↔`[x]` 가 실제로 바뀐다. **[3] 내보낸 뷰어 12** — 내보내기 메뉴를 **실제로 눌러** 받은 HTML 을 `file://` 로 열어 확인: 원문대로 실린다 · 넓은 판정 · **누르면 켜지고 꺼진다**(예전엔 클릭 핸들러 자체가 없었다) · 상세 패널의 **노트 체크리스트도** 눌린다 · 취소선은 **글자에만**(글리프 제외) · `localStorage` 에 **바뀐 것만** 담는다 · 새로고침해도 남는다 · **다른 파일은 영향 없다**(파일별 키) · **원본 맵 문서는 안 바뀐다**. 함정 4가지 — ⑴노드는 DOM 순서로 고르면 안 된다: 오른쪽 끝 노드를 고르면 **인디케이터가 화면 밖(x=1498)** 이라 클릭이 안 간다 → 화면 안쪽 좌표의 노드를 고른다 ⑵편집 커밋은 **Enter** 다 — Escape 는 `cancelEdit()` 라 입력이 통째로 버려진다 ⑶노드 텍스트를 store 에서 찾을 때 `map.branches` 만 훑으면 **루트를 놓친다** ⑷SVG 글리프에서 '보이는 사각형'은 첫 `rect` 가 아니다 — 넓힌 투명 판정판이 먼저 그려진다. **[4] 2차 6** (2026-08-09 사용자 보고) — ⓐ뷰어 마커에도 **개수 배지**가 있다(예전엔 없어서 체크 5개짜리가 그냥 ✓ 하나로 보였다) ⓑ체크 5 ⓒ**링크 3·첨부 2·미디어 2** 도 함께 ⓓ에디터와 숫자가 같다 ⓔ**뷰어 체크 줄에 세로 스크롤바가 없다** ⓕ에디터 노트 팝업도 마찬가지(같은 원인 — `.mm-note-block` 이 `overflow-x:auto` 라 `overflow-y` 도 auto 로 계산돼, 글리프에 위아래 padding 2px 을 준 순간 줄마다 스크롤바가 생겼다). 함정 ⑸배지 숫자를 견줄 때 **에디터는 한 노드, 뷰어는 맵 전체**를 세면 안 된다 — 앞 절에서 만든 다른 체크 노드가 뷰어 쪽에만 잡혀 어긋난다. **회귀 실증**: 판정 여유(6px/pad)를 0 으로 되돌리면 **6개 FAIL**, 세로 padding 을 되살리면 스크롤바 2항목이 FAIL 한다(sh 25 vs ch 23 / 22 vs 20) | 04-node-content.md §18·20-export.md |
| e2e132 | **문서함 내용 검색** — 이름뿐 아니라 맵 안(노드·노트·태그·링크·첨부명)까지 (2026-08-08 사용자 요청) | 구성: PG + API :3000(AUTH_MODE=dev) + vite :5199. **서버 16** — ①노드 텍스트 ②맞은 **건수**(미리보기 문장이 아니라) ③노트 본문 ④태그 ⑤링크 이름 ⑥링크 주소 ⑦첨부 파일명 ⑧**첨부의 data URL(base64)은 색인에 없다**(넣으면 색인이 문서만큼 커지고 base64 쓰레기에 걸린다) ⑨이름만 맞으면 `matchCount=0` ⑩제목·내용을 함께 훑는다 ⑪여러 조각이 맞으면 건수도 여럿(노드+노트=2건) ⑫`_` 등 ILIKE 와일드카드 무력화 ⑬응답에 **search_text(맵 평문 전체)가 안 샌다** ⑭검색이 아닐 때는 matchCount 를 안 붙인다 ⑮저장하면 **색인이 곧바로 따라온다**(DB 트리거) ⑯지운 내용은 안 걸린다. **화면 9** — ⑰내용으로 좁혀진다 ⑱`맵(N건)` 배지 ⑲미리보기 문장 줄은 없다 ⑳이름이 맞으면 **그 글자가 강조**(`<mark>`) ㉑이름만 맞으면 배지 없음 ㉒건수 그대로(맵(2건)) ㉓빈 안내 ㉔지우면 전체 복귀 ㉕지우면 강조·배지도 사라진다. 함정 5가지 — ⑴맵 제목은 같은 폴더에서 유일(409) → **실행마다 고유 접미사** + 뒷정리 ⑵프런트는 **250ms 디바운스** 뒤 서버 호출 — 입력 직후 세면 0건 ⑶`CORS_ORIGIN` 에 :5199 가 없으면 **브라우저에서만** 조용히 실패 ⑷시드의 **루트 노드에 제목을 넣으면 안 된다** — 제목으로 검색할 때 내용에도 걸려 "이름만 맞음(matchCount 0)"을 검사할 수 없다 ⑸시드 첨부 파일명이 다른 검사어와 겹치면 총계 단언이 어긋난다. 성능은 별도 실측 — document-library.md §8.2 | document-library.md §8 |
| e2e131 | **뷰어 도형 파리티** — 도형 '없음'이 뷰어에서 안 먹던 버그 (2026-08-08 사용자 보고) | 구성: vite :5199 **만**. 내보내기 메뉴를 **실제로 눌러** 받은 HTML 을 **file:// 로 열어** 그려진 도형 요소를 센다. ⓪기준선(도형이 그려진다) ①**노드별** `none` → 뷰어도 도형 없음 ②글자는 남는다 ③에디터·뷰어 일치 ④**검색 강조는 '없음'이어도 노란 박스**(#FFE066/#DC2626)를 되살린다 ⑤회귀: 색 지정(fillColor/borderColor) 노드 불변 ⑥**맵 설정** 레벨 기본 도형(육각)이 뷰어에 반영된다(뷰어는 `levelShapes` 를 모르므로 **실효 도형을 구워** 보내야 한다) ⑦에디터·뷰어 일치 ⑧노드별 지정이 레벨 기본보다 우선 ⑨맵 설정 `none` → 채움색이 있어도 도형 없음 ⑩회귀: 설정을 되돌리면 다시 그려진다 ⑪**도형 12종**이 제 모양으로(타원→ellipse·다이아/육각/평행/화살◀▶/별→polygon·원통→path+ellipse·둥근/사각/캡슐→rect) + 에디터 태그와 일치 ⑫사각형 계열 **모서리 반경**(캡슐 = 높이/2, 사각 = 2). 함정 4가지 — ⑴**문자열 검사로는 이 버그를 못 잡는다**(e2e129 ⑧이 `noShape` 이 있나만 보고 통과시켰다 — 코드가 있는 것과 그 코드가 동작하는 것은 다르다) ⑵뷰어에서 도형을 셀 때 `class="mm-box"` 로 골라야 한다 — **코드·표 패널 배경도 같은 그룹의 rect** 라 안 그러면 '도형이 남았다'로 오독한다 ⑶에디터 도형은 "그룹의 첫 자식"이 아니라 **채움이 있는 첫 도형**이다 — 노드에 따라 `fill="none"` rect(클릭 판정·글로우)가 앞에 붙어 다이아 노드가 rect 로 읽혔다(b1-2) ⑷레벨 기본 도형 검사 대상은 **depth 1 노드**여야 한다 — DOM 순서로 고르면 depth 를 알 수 없어 `levelShapes[1]` 이 안 걸린다. **회귀 실증**: 내보내기에서 `shapeType` 한 줄을 빼면 13항목 중 **8개가 FAIL** 한다 | 05-node-style.md §16.2 |
| e2e130 | **레이트 리밋** (2026-08-08) | 구성: PG(TCP)+API :3000 — **브라우저 없이 API 를 직접 두드린다**(e2e125 [3] 과 같은 방식). ⚠️ API 를 **`RATE_LIMIT_MAX=5` 로 낮춰 기동**해야 한다(기본 600 이면 600번을 두드려야 해 느리고 불안정). ①한도까지 200, 넘으면 **429** ②429 본문이 **사용자에게 할 일을 말한다**(라이브러리 원문 `ThrottlerException` 이 아니라 한국어 안내 + `retryAfterSec`) ③`Retry-After` 헤더 ④`/v1/health` 는 **세지 않는다**(감시 도구가 막히면 정작 장애일 때 상태를 못 본다) ⑤**같은 IP 라도 토큰이 다르면 안 막힌다**(IP 로만 세면 같은 회사 사람들이 한 바구니에 묶여 서로 막는다) ⑥토큰 없으면 IP 로 센다. 함정 — ⑹은 **정확한 통과/차단 수를 세면 안 된다**: IP 바구니는 같은 컴퓨터에서 나간 다른 호출(수동 curl·앞선 실행)과 **공유**되어 창이 겹치면 이미 차 있다. 각 항목은 **매번 새 토큰**을 써서 앞 항목의 사용량이 딸려 오지 않게 한다 | rate-limit.md |
| e2e129 | 도형 **'없음'** — 글자만 (2026-08-08) | 구성: vite :5199 **만**(서버 불필요). ⓪기본 도형에서는 박스를 그린다 ①`shapeType:'none'` → **박스를 안 그린다** ②글자는 그대로 ③**선택 점선은 보인다**(도형 밖 별도 rect 라 영향 없음) ④연결선 그대로 ⑤라이트↔다크에서 **글자색이 바뀐다**(#1F1B16↔#E8E6E3 — 도형이 없으면 글자가 캔버스 배경 위라, 채움색 유도색·팔레트색을 쓰면 다크에서 묻힌다) ⑥**검색 강조는 도형 없음이어도 보인다**(그때만 노란 박스를 되살린다) ⑦회귀: 육각으로 바꾸면 다시 그린다 ⑧뷰어 — `buildStandaloneHtml` 결과에 뷰어 JS 의 `noShape` 분기와 `shapeType:'none'` 데이터가 **둘 다** 실린다. 함정 3가지 — ⑴노드 그룹의 자식을 셀 때 **`<g>`(콘텐츠 묶음)·`<defs>` 를 도형으로 세면 안 된다**(처음에 이걸 세서 '박스가 남았다'로 오독) ⑵글자색은 `text[fill]` 로 골라야 한다 — **아이콘 text 에는 fill 속성이 없어** 그냥 `text` 를 잡으면 계산값 rgb(0,0,0) 이 나온다 ⑶다크 전환은 `editorUiStore.setThemeName('dark')` 다(`setDark`·`toggleDark` 없음) | 05-node-style.md §19 |
| e2e128 | 로그아웃이 **이 브라우저의 로컬 초안을 전부 지운다** + 확인 게이트 (2026-08-07) | 구성: PG(TCP)+API :3000, vite :5199(인증 꺼짐) + vite :5198(인증 켜짐 — 로그아웃 UI 가 `authEnabled && session` 일 때만 뜬다). ①`signOut()` 이 초안을 **전부** 지운다 ①bGuest 종료(`exitGuest`)도 같다 ②회귀: 저장 성공은 **그 맵 초안만** 지우고 나머지는 보존(`clearLocalDraft`) ③초안이 남아 있으면 로그아웃 전에 **경고**(`logout-draft-warning`) ③b경고 단계에서는 아직 로그아웃 안 됨 ③c[취소] = 로그인 유지 + 초안 보존 ③d[그대로 로그아웃] = 로그아웃 + 초안 전멸 ④초안 0건이면 **묻지 않고** 바로 로그아웃 ⑤회귀: 남은 초안에는 복구 배너가 여전히 뜬다. 함정 3가지 — ⑴`evaluate` 안의 `import('/src/stores/authStore.ts')` 는 앱과 **다른 모듈 인스턴스**가 될 수 있다(로그아웃 뒤에도 옛 세션을 들고 있었다). 세션 판정은 persist 가 적는 `localStorage['emm.auth']` + 화면(아바타 메뉴 사라짐)으로 한다 ⑵vite 는 첫 방문에서 의존성 최적화 후 **페이지를 새로고침**한다 — 그때 evaluate 를 걸면 죽는다(한 번 데우고 들어간다) ⑶:5198 은 맵을 안 연 상태라 캔버스가 아니라 **문서함**이 뜬다 — `svg g[data-node-id]` 가 아니라 `user-menu` 로 기다린다. 세션은 `localStorage['emm.auth']` 에 심고 새로고침해 persist 로 넣는다 | 14-save.md §7.7-② |
| e2e127 | 복구 배너가 **사실일 때만** 뜬다 · 시간축 화살표 겹침 (2026-08-07 5차) | 구성: PG(TCP)+API :3000, vite :5199. ①손으로 ☁ 저장하면 **그 맵의 로컬 초안이 사라진다**(예전에는 자동저장 경로만 지워, 저장했는데도 다음에 열면 '저장되지 않은 맵이 있습니다' 가 떴다 — `notifyExplicitSave(mapId)`) ①b**'저장 없이 닫기'는 그 초안도 버린다**(사용자가 버리기로 답한 문서를 두고 다시 묻던 문제) ①c그래서 **다시 열어도 복구 배너가 안 뜬다** ②시간축 화살촉이 **다른 가지의 노드와 겹치지 않는다**(화살촉 사각형 vs 무리 밖 노드 getBoundingClientRect 교차 0건) ②b회귀: 맵 전체 시간배치는 화살표 1개 그대로. 함정: 초안 확인은 `localDraft.listDrafts()` 로 읽는다(IndexedDB — 같은 브라우저 컨텍스트를 써야 보인다) · 초안은 **구조 변경(노드 수 변화)이면 즉시**, 타이핑은 1초 뒤에 적히므로 가지를 하나 넣고 1.4초 기다린다 | 14-save.md §7.5-②·08-layout.md §22.1-1 |
| e2e126 | 시간배치 연결선·축 화살표·＋버튼 — **서브트리에서도** (2026-08-07 4차) | 구성: vite :5199 만. 보고 5건이 **한 뿌리**였다 — 축 위 노드와 그 아래 스택을 **깊이로만** 갈라서, 시간배치를 서브트리에 걸면(축 시작점이 중심 주제가 아니다) 전부 어긋났다. 이제 배치가 `_timelineRole`('axis'|'stack')을 심고 엣지·축·＋버튼이 모두 그것을 본다. ①`timeline` 서브트리 = 연결선이 **시작점 오른쪽 변**에서 나간다(보고: 위/아래에서 나갔다) ①b서브트리에도 **시간축 + 화살표**가 있다(예전엔 0개) ②`timeline-center` 서브트리 = 축 노드가 시작점과 **같은 높이**(SubtreeStrategy 의 '위 넘침 보정'이 축을 무너뜨려 아래로 밀렸다 — 시간배치는 그 보정에서 뺐다) ②b축 시작점→축 노드 엣지는 **안 그린다**(축이 곧 연결선) ②c화살표 있음 ③축 노드에 하위가 붙어도 시간배치 규칙 유지(예전엔 `from.layoutType` 이 비어 **맵 레이아웃(진행트리)** 엣지가 걸렸다) ④하위가 생겨도 **여전히 오른쪽 변**에서 나간다 ⑤축 노드의 [하위 추가] 버튼이 **그 노드의 하위가 붙는 쪽**을 가리킨다(첫째 위·둘째 아래로 부호가 갈린다) + 회귀: 맵 전체 timeline 은 중심 주제 오른쪽 변에서 주제마다 한 줄 + 화살표 1개. 함정: 하위를 붙이면 **시작점 노드 자체가 옮겨 앉는다**(블록이 커진다) — 좌표가 같은지 보면 안 되고 '여전히 오른쪽 변에서 나가는가'를 봐야 한다 · 하위 추가 액션은 `addChildNode(parentId)` 다 | 08-layout.md §22.1-1 |
| e2e125 | 실사용 3건 — 시간배치 ＋버튼 방향·서브트리 허용·**대용량 첨부 재생** (2026-08-07 3차) | 구성: PG(TCP)+API :3000, vite :5199. **[3] 은 브라우저 없이 API 를 직접 두드린다** — ③전체 요청 = 200 + `Accept-Ranges: bytes` + 올바른 Content-Type ③a`Content-Disposition: inline`(다운로드 강제 아님 — 그래야 재생) ③b앞 구간 = **206** + `Content-Range` + 그 구간 바이트 ③c가운데 구간 = 그 자리 바이트(구간 이동) ③d열린 구간(`N-`)·끝 구간(`-N`) ③e파일 밖 = **416** + `bytes */크기` ③f프런트가 **파일을 통째로 받지 않는다**(window.fetch 를 세어 0 인지 확인 + 창에 넘긴 값이 첨부 URL 인지) ①시간배치 3레벨의 ＋버튼 방향과 **실제 생성 위치의 부호가 같다**(child/before/after × 위쪽·아래쪽 주제 6조합) ①b[하위 추가]와 [형제 뒤 추가]가 **다른 자리**에 만든다(예전엔 같은 자리라 구분이 안 됐다) ②하위 노드에서 시간배치 버튼이 **안 잠긴다** ②b그 노드에만 걸리고 맵 전체는 그대로 ②c고른 노드가 축의 시작점(자식이 그 오른쪽). 함정: `before` 는 새 노드가 **선택 노드의 원래 자리**를 차지하고 선택 노드가 밀린다 — 클릭 전 좌표와 견주면 '제자리'로 잘못 읽히므로 **재배치 뒤의 선택 노드**와 견준다 · 이 테스트도 **편집 잠금을 먼저 지운다**(잠기면 읽기 전용으로 열려 서버 링크가 안 붙는다) | attachment-storage.md §13·08-layout.md §22.2 |
| e2e124 | 실사용 6건 — 시간배치 아이콘/중앙노드 재정의·첨부 유실·문서함 트리·열 정렬 (2026-08-07 2차) | 구성: PG(TCP)+API :3000, vite :5199 + **seedtree.mjs**(Guide/기획/2026 폴더 + 맵 7개). ①레이아웃 탭의 시간배치 아이콘 2개 모두 **왼쪽 끝이 중심 주제 상자**(예전엔 선부터 시작해 중심이 없었다) ①b중앙노드 아이콘은 축 위 상자 3개 ②`timeline-center` = 중심 주제가 **맵 제일 왼쪽**(모든 노드보다 왼쪽) ②b2레벨 주제가 **축 위**(루트와 같은 y, ±1.5px) ②c하위만 위/아래로 갈림 ②d시간축은 **노드 사이 토막**(주제 수+1 선분 — 한 줄이면 글자를 가로지른다) ③서버 맵이면 확인 버튼이 **'저장하고 계속'** ③b**닫기 전 편집이 서버에 남는다**(유실 수정 실증 — 마커를 넣고 게이트를 지난 뒤 getDocument 로 재확인) ⑤문서함 기본 **모두 접기** ⑤b폴더 클릭 = **그 자리에서 펼침**(홈 맵도 그대로 보인다 = 들어가지 않았다) ⑤c검색이 **하위 폴더까지**(모두 접힌 상태에서도) ⑤d맞는 것이 든 폴더만 자동 펼침(2026 폴더는 사라짐) ⑤e그 폴더의 **다른 파일은 제외** ⑥숫자 4열 머리글·합계·값이 **같은 오른쪽 선**(±1px, textAlign right). 함정: 글리프는 페이지에서 `react-dom/client` 를 import 할 수 없다 — **레이아웃 탭을 열어 실제 렌더된 svg** 를 읽는다 · 트리라 `browser-crumb-home` 이 없다 | 08-layout.md §22.1·document-library.md §5 |
| e2e122 | API 키 모드도 **웹 AI 와 같은 적용 흐름** (2026-08-06 결정) | 구성: vite :5199 만 (AI 호출은 `page.route` 로 가짜 응답). 사장님 기억 — "두 아이콘이 나란히, 기본 선택 없음, 고르면 새 맵/노드 확장을 묻고, 노드를 안 고르고 노드 쪽을 누르면 먼저 선택하라고 알려 줬다". **그 흐름은 웹 AI 모드에만 있었다**(#196·#197·#198). API 키 모드는 호출이 끝나면 confirm 하나 띄우고 **곧바로 새 맵으로 열어** "노드에 붙일까?"를 고를 기회가 없었다. ①생성 직후 **아무것도 적용되지 않고** 두 버튼이 뜬다 ②노드 없이 [선택 노드에 삽입] → **먼저 고르라고 알려 준다**(팝오버 안 뜸) ③노드를 고르면 **확인 팝오버 → 확인해야** 하위에 붙는다 ④[새 맵 생성] 도 확인을 거친다 ④b확인 문구가 **Ctrl+Z 로 돌아갈 수 있다고 말하지 않는다**(#210 이후 사실이 아님). 함정: **persist 키는 `easymindmap-ai-settings`** · 확인 팝오버는 공용 `AiConfirmPopover` 로 뽑았고 API 쪽 접두사는 `data-aiapi-*` 다(웹 AI 의 `data-webai-*` 선택자는 그대로 살렸다) | 18-ai.md |
| e2e121 | 선택 노드 확장이 **입력창 요청**을 함께 보낸다 (2026-08-06 3차) | 구성: vite :5199 만 (순수 함수). 보고: 노드를 고르고 입력창에 "고흐의 작품을 연도별로"를 적고 [선택 노드 자세히 확장]을 눌렀더니 **맵에 들어 있던 쿠버네티스 내용**이 나왔다. 원인은 `buildExpandContext` 가 **입력창 값을 아예 안 썼던 것** — 확장은 맵 문맥(프로젝트 지침+상위 경로+이 노드)만 봤다. 입력창이 바로 위에 있으니 사용자는 반영된다고 본다. ①요청이 `[요청]` 으로 프롬프트에 들어간다 ②어긋나면 **요청을 따르라**고 못 박는다 ③입력창이 비면 예전 그대로(맵 문맥만). 웹 AI 확장(클립보드 복사)도 같은 규칙으로 맞췄다 | 18-ai.md |
| e2e120 | 실사용 4건 — 진행률·아웃라인 접기·목록 합계·AI 키 안내 (2026-08-06 3차) | 구성: PG(TCP)+API :3000, vite :5198/:5199. ①조각 전송이 **보낸 바이트를 보고한다**(XHR `upload.onprogress` 연결) — 보고 "16%·23%에서 한참 멈춘 것처럼 보인다"의 원인은 진행률을 **조각 수**로만 센 것이었다(8MB 조각이라 몇십 초씩 그대로) ①b**[가드]** 화면 진행률이 그 값으로 갱신된다 — **loopback 에서는 "한 조각 안에서 여러 번 오른다"를 볼 수 없다**(브라우저가 조각을 한 번에 밀어 넣어 onprogress 가 조각당 1회) ②아웃라인 +/− 가 맵과 같은 모두 펼치기/접기 ②b접어도 되돌리기 단계가 안 는다(보기 상태다) ③열 머리글에 노드·크기·첨부·첨부 용량 **합계** ③b[＋ 새 폴더] 가 **홈 바로 오른쪽**(좌표로 확인) ④키가 없을 때 'AI로 맵 생성' 버튼이 **눌리고** AI 설정으로 이동한다 — 예전에는 `disabled` 라 "API 키를 등록하세요"라고 적혀 있어도 눌러도 아무 일이 없었다. **함정: [4] 는 persist 키가 `easymindmap-ai-settings` 다** — 처음에 `emm.ai` 로 잘못 써서 웹 AI 패널이 떠 `[data-ai-generate]` 자체가 없었다 | attachment-storage.md §12.7 |
| e2e119 | 요금제·저장 용량 — Free 10MB · Basic 10GB · Pro 30GB · Team 20GB/사용자 (2026-08-06) | 구성: **PG(TCP) 만** — API·브라우저 불필요. `npm run db:apply` 를 **여러 번** 돌려 두 가지를 지킨다. **A. `plan` 이 단일 기준**: ⓪`plan_quota_bytes()` 가 네 요금제의 바이트를 정확히 준다(숫자의 단일 출처) ①신규 가입 = `free`·10MB(트리거가 INSERT 때 넣는다) ②`plan` 을 basic→pro→team→free 로 바꾸면 `quota_bytes` 가 **매번 따라온다** — 결제 연동이 `UPDATE users SET plan='pro'` 한 줄로 끝나려면 이게 성립해야 한다 ③오타 요금제(`premium`)는 CHECK 가 막는다 ④특별 계약(`quota_bytes` 직접 지정)은 plan 무관 UPDATE 에 지워지지 않는다. **B. 일회성 승격이 재적용에 다시 돌지 않는다**: ⑤기준 시각 이전 가입 = Basic 승격 ⑥이후 가입 = Free 유지 ⑦**재적용 사이에 새로 가입한 사람은 그대로 Free**(핵심 불변식) ⑧중복 승격 없음 ⑨**일부러 Free 로 내린 기존 계정이 되살아나지 않는다**(`NOT EXISTS(plan <> 'free')` 조건) ⑩컬럼 기본값. **함정: 기준 시각을 미래로 잡으면 ⑦이 깨진다** — 처음 13:30 으로 적었을 때 실제 시각이 13:17 이라 새 가입자가 승격돼 이 테스트가 잡아냈다. `public.users` 는 `auth.users` 트리거가 자동 생성하므로 테스트는 `auth.users` 에 INSERT 한 뒤 `created_at`·`plan` 을 고쳐 쓴다 | attachment-storage.md §8.1 |
| e2e118 | 청크 업로드 — 브라우저 (C2·C3, 2026-08-06) | 구성: PG(TCP)+API :3000 **`ATTACHMENT_PART_KB=64`**, vite :5198(가짜 세션). ①**평소처럼 노드에 9MB 파일을 드롭**하면 조각 144개로 올라가고 노드에 서버 첨부 URL 이 붙는다 — 사용자가 경로를 고르지 않는다는 §12.7 확인 ①b내려받은 바이트가 원본과 **같다**(조각 순서·이어붙이기) ②올리는 동안 `upload-progress-bar` 의 `data-ratio` 가 **0에서 1로 오른다**(120ms 폴링으로 표본 수집 — 끝나면 사라지므로) ③조각 PUT 하나를 `page.route` 로 500 을 만들어도 **멱등 재시도**로 완료된다 ④[취소] → 진행률이 사라지고 첨부도 안 붙고 **오류 줄도 안 뜬다**(취소는 오류가 아니다 — `UploadAborted` 로 구분). 함정: **`ATTACHMENT_PART_KB` 를 안 주면** 9MB 가 조각 2개라 다중 조각 경로를 거의 검증하지 못한다 · 청크 경로는 로그인 상태(5198)에서만 탄다 · ④는 조각 PUT 을 `route` 로 250ms 지연시켜야 취소할 틈이 생긴다 | attachment-storage.md §12.6·§12.7 |
| e2e117 | 청크 업로드 — 서버 (C1, 2026-08-06) | 구성: **브라우저 없이** PG(TCP)+API :3000 **`ATTACHMENT_PART_KB=64`**. `fetch` 만으로 5개 엔드포인트를 두드린다. ①세션 시작 = 서버가 `partSize`·`parts` 를 정한다 ②조각을 **거꾸로** 보낸다(판정은 ⑧) ③조각이 비면 **409 + `missing` 목록** ④상태 조회로 빠진 조각을 안다(이어받기) ⑤조각 PUT 은 **멱등** — 재전송해도 받은 개수가 안 는다 ⑥크기가 안 맞는 조각은 **400 이고 저장되지 않는다**(잘린 전송이 쌓이면 complete 가 "다 왔다"고 착각한다) ⑦완료 = 단일 업로드와 **같은 모양**의 첨부 메타 ⑧내려받은 바이트가 원본과 **완전히 같다**(`i*31+7` 패턴이라 순서가 뒤바뀌면 티가 난다) ⑨완료하면 세션 404(tmp 정리) ⑩모르는 `uploadId` 404 ⑪취소 = 204 → 이후 404 ⑫상한 초과는 **시작할 때** 413. 함정: **1GB 파일을 만들지 않는다** — `ATTACHMENT_PART_KB=64` 로 띄우면 328KB 파일이 6조각이 되어 같은 경로를 전부 지난다 | attachment-storage.md §12.4·§12.5 |
| e2e116 | 엑셀 표 붙여넣기 = 표 우선 · 복구 배너 반복 (2026-08-06 실사용 보고) | 구성: vite :5199 만. ①`DataTransfer` 에 **표 HTML + 탭 구분 텍스트 + 표를 찍은 PNG** 를 함께 담아 `paste` 를 쏜다 → 노드 텍스트가 **파이프 MD 표**가 되고 `image`/`images` 는 비어 있다. **원인은 사용자가 보내 준 MD 내보내기에서 드러났다** — `![…](files/img-1.png)` 로 표가 사진으로 들어가 있었다(그래서 편집창에 안 보이고 지울 수 없었다). 스프레드시트는 표의 비트맵을 함께 주는데, 코드가 `hasImgFile ? '' : getData('text/html')` 로 그림이 있으면 HTML 을 통째로 버렸다 ②**[가드]** 배너를 [버리기] 한 뒤 같은 세션에서 새 초안이 생겨도 다시 뜨지 않는다 — **리마운트로 다시 뜨는 경로는 재현하지 못했다**(`setBrowserOpen` 으로는 언마운트되지 않는다) ③**노드에 드롭한 첨부가 실패하면 화면에 알린다** — 업로드 응답을 `page.route` 로 400 으로 바꾸고 3MB 파일(내장 한도 2MB 초과 → 서버 경로)을 노드에 드롭하면 `⚠ '큰영상.mp4' 첨부 실패 — …` 안내가 뜬다. 예전에는 **빈 catch** 로 삼켜 "무반응"이었다. 함정: ③은 **로그인 상태(5198)** 여야 서버 업로드 경로를 탄다 — 5199 는 인증이 꺼져 있어 `URL.createObjectURL` 폴백으로 그냥 성공한다 | 04-node-content.md §14.6-1 |
| e2e115 | 실사용 보고 3건 — 확인 게이트 단순화·표 중복 가드·복구 배너 오탐 (2026-08-06) | 구성: PG(TCP)+API :3000, vite :5198/:5199. ①a서버 맵을 열고 **편집하지 않아도** "닫고 진행할까요?" ①b`detachFromServer()` 로 서버 링크가 없어도(읽기 전용·로컬 파일과 같은 상태) 묻는다 ①c빈 문서면 묻지 않는다 ②**[가드]** 중첩 표(엑셀 재복사형) 변환에 셀 텍스트가 섞이지 않는다 — **이 입력으로는 수정 전에도 통과한다. 사용자의 실제 클립보드 HTML 을 확보하지 못해 "텍스트도 보이고 표도 보인다"를 재현하지 못했다.** 회귀 증명이 아니라 불변식 가드다 ③**간격만 조절**해도 초안은 적히지만 복구 배너는 뜨지 않는다(`isDraftFromThisSession`). 함정: ①의 사양 변경으로 **새 맵 만들기를 쓰는 기존 테스트(e2e99·e2e103)가 확인 단계를 먼저 통과**해야 한다 | 12-history-undo-redo.md §6.6-2 |
| e2e114 | 새 맵 만들기 2건 — 템플릿 경로 되돌리기 누수 · 확인 게이트 (2026-08-06) | 구성: PG(TCP)+API :3000, vite :5198. ①**서버 맵을 열고 편집하지 않은 채** '새 맵 만들기' → **"현재 맵 '…'을(를) 닫고 진행할까요?"** 가 뜬다(PR#209 이후 past=0 이 되어 확인이 사라졌던 회귀) ①a**템플릿으로 새 맵을 만든 직후 `past === 0`** — 수정 전에는 "기본 골격 → 템플릿 골격" 전환이 1건 남았다 ②그 뒤 편집·되돌리기·0확정·Ctrl+Z 10회에도 다른 골격이 새어 나오지 않는다 ③빈 문서('문서 없음')면 묻지 않고 바로 템플릿 선택으로. **함정: ①a 가 없으면 ②는 공허하게 통과한다** — 기본 골격과 '트리-진행트리맵' 템플릿이 둘 다 11노드·제목 '새 맵'이라 노드 비교로는 구분되지 않는다 | 12-history-undo-redo.md §6.6-1·§6.6-2 |
| e2e113 | 되돌리기는 문서 경계를 넘지 않는다 (2026-08-06 실사용 보고) | 구성: PG(TCP)+API :3000, vite :5198. 보고 경로를 그대로 재현한다 — ①**서버 맵 → 편집 → 맵 닫기 → 새 맵 → 편집 3회 → Ctrl+Z 10회**: 이전 맵(`통계C-큼`·`이전맵편집*`)이 **한 번도 나오지 않는다** ②맵 닫기 직후 `past/future = 0` ③새 맵 직후 `past/future = 0` ④**같은 맵 안에서는 되돌리기·다시 실행이 그대로**(회귀) ⑤서버 맵 열기도 경계를 끊는다. 수정 전에는 ②`past=5` ③`past=6` 이었고 ①에서 `통계C-큼`이 튀어나왔다(stash 로 되돌려 실패를 실측). 함정: **vite 를 재시작하지 않으면** HMR 이 스토어를 두 인스턴스로 갈라 놓아 "앱 클릭은 반영 안 되는데 `page.evaluate` 의 `import()` 로는 동작하는" 거짓 실패가 난다 — 이 건에서 e2e103 [4b] 가 그렇게 한 번 거짓 실패했다 | 12-history-undo-redo.md §6.6-1 |
| e2e112 | 초안 쓰기 실패를 알린다 — 마지막 사각지대 (2026-08-06) | 구성: vite :5199 만. ①`putDraft` 가 **성공 true / 실패 false** 를 돌려준다 — 구조화 복제 불가 값(함수)을 넣어 실패를 만든다 ②`draftWriteFailed` 가 서면 화면에 **"브라우저 임시 보관에 실패했습니다 · 지금 편집은 이 브라우저에도 남지 않습니다"**(`draft-write-failed`) ③다시 성공하면 사라진다. 배경: 저장소가 꽉 차면 초안이 하나도 안 적히는데 **첫 열기는 성공**하므로 `draft-storage-off` 검사는 통과했다 → 사용자는 보호받는 줄 알았다. 함정: 쿼터 초과는 `req.onerror` 가 아니라 **트랜잭션 `onabort`** 로 나타나므로 둘 다 봐야 한다 | 14-save.md §7.11 |
| e2e111 | "편집"의 경계 — 접기/펴기는 편집이 아니다 (2026-08-06) | 구성: PG(TCP)+API :3000, vite :5198/:5199. ①노드 접기/펴기 3회 = **되돌리기 단계(past.length)가 늘지 않는다** ②`collapseAll`/`expandAll` 도 마찬가지 ③접은 뒤 `undo()` = 접기가 아니라 **그 앞의 진짜 편집**이 되돌아온다(루트 텍스트로 확인) ④서버 맵에서 접기/펴기 12회 = `pendingEdits` 그대로 + `PUT /document` **0건** ⑤반대로 `updateNodeStyle` 은 `pendingEdits` +1 · 배지 `dirty`(좌우·스타일은 내용 쪽). 함정: 되돌리기 기준점을 만들려면 **진짜 편집을 1회 먼저** 해야 한다(past 가 0이면 [3]이 무의미) · 접기 액션은 스토어 API 로 직접 부르는 편이 안정적이다(토글 아이콘은 호버해야 나오고 선택 노드·그 부모는 숨는다) | 14-save.md §7.10 |
| e2e110 | 저장 모델 개편 — 실시간 저장 제거 (2026-08-06) | 구성: PG(**TCP 리스너 필수** `-h 127.0.0.1`)+API :3000, vite :5198/:5199. ①**디바운스 제거** — 편집 후 4초를 기다려도 `PUT /document` 0건(예전엔 1.5초·최대 5초에 갔다) ②**안전 시점** — 탭 숨김(hidden)에서 즉시 1건 ③**미저장 편집 50개** — Enter 52회면 주기 전이라도 나간다 ④**주기 자동저장** — `setAutosaveIntervalMin(0.05)`(=3초)로 낮추면 틱(5초) 안에 나간다 ⑤**자동저장=버전 없음 · ☁ 저장=버전 +1**(`map_document_versions` 실카운트) ⑥배지 = "미저장 편집 N개" ⑦개인 설정 `autosave-interval` 기본 5 · 3/5/10 ⑧**되돌리기 -3 배지 클릭 = 0으로 확정**(내용 그대로) ⑨**간격(spacingX)만 바꿔도 편집으로 센다**. 함정: ⑨는 **지금 값과 다른 값**을 넣어야 한다 — 앞 실행이 저장해 둔 값과 같으면 아무 일도 안 일어나 ⑨·④가 함께 거짓 실패한다(실제로 겪었다) · 판정은 배지 상태가 아니라 **PUT 발생**으로 해야 흔들리지 않는다 | 14-save.md §7.9 |
| e2e109 | 유실 0 마무리 — R3·R6·"마지막 1초" (2026-08-06) | 구성: PG+API :3000, vite :5198(가짜 세션)/:5199. **브라우저 컨텍스트 공유** 필수(IndexedDB). ①**구조 변경은 즉시 초안** — 노드 추가 뒤 350ms(디바운스 1초보다 짧게)에 이미 적혀 있다. 첫 변경은 기준 노드 수를 잡는 용도라 **Enter 를 두 번** 눌러야 2회차가 구조 변경으로 잡힌다 ②**화면 이탈 즉시** — 텍스트만 바꾼 뒤(노드 수 불변) 120ms 만에 hidden 을 쏴도 초안이 남는다 ③**저장이 끝난 문서는 초안을 남기지 않는다**(탭 전환마다 거짓 배너가 뜨던 문제) ④**hidden 이면 자동저장 즉시 발사**(R6) — 편집 150ms 뒤 PUT 0건 → hidden 후 1건 ⑤초안 2건 = "외 1건" + 한 건씩 차례로 ⑥**복구 후에도 초안이 남고** 배지는 `unsaved` ⑦**편집권 상실**(R3) — SQL 로 `map_edit_locks.session_key` 를 남의 것으로 바꾸면 다음 하트비트(주기 25초)에서 `cloudMapId=null` + `unsaved` + 초안 보관 + 사유 메시지. 함정: `document.visibilityState` 는 읽기 전용이라 `Object.defineProperty` 로 갈아 끼운 뒤 `visibilitychange` 를 직접 dispatch 한다 · [7] 은 하트비트 주기 때문에 최대 ~35초 걸린다 · **PG 는 TCP 리스너(`-h 127.0.0.1`)로 띄워야** 한다(소켓 전용이면 e2e96 등이 5433 연결 거부로 죽는다) | 14-save.md §7.8 |
| e2e108 | 유실 방어 3종 — 로컬 초안·maxWait·주기 버전 (2026-08-05 감사 R1·R2·R4) | 구성: PG+API :3000, vite :5198/:5199. **브라우저 컨텍스트를 공유**해야 IndexedDB 초안이 다음 페이지에서 보인다. ①편집 1초 뒤 초안이 IndexedDB 에 적힌다 ②다음 실행에 **"저장되지 않은 맵이 있습니다 — 복구할까요?"** 배너 → [복구] = 노드 수 그대로 복원 + 배너 사라짐 ③[버리기] = 초안 삭제 ④**maxWait** — 1초 간격으로 계속 편집해도 첫 변경 5초 안에 `PUT /document` 가 나간다(예전에는 무한정 미뤄졌다) ⑤개인 설정 `version-interval` = 기본 5분 · 3/5/10 선택 | 14-save.md §7.7 |
| e2e107 | "저장 안 됨"을 정직하게 알린다 (2026-08-05 유실 감사 후속) | 구성: PG+API :3000, vite :5198. ①빈 문서(첫 화면)는 거짓 경고 없이 `saved` ②**서버 미연결 문서**(새 맵 → 건너뛰기 → 편집)는 배지 `unsaved` + "저장 안 됨" 문구 (예전에는 5회 편집 후에도 '저장됨'이라 말했다 — 실측으로 구멍을 먼저 확인) ③서버 맵은 그대로 자동저장(회귀 — 편집·되돌리기 뒤 `saved`) ④편집 이력이 있는 `unsaved` 에서 `beforeunload` 가 `defaultPrevented` (창 닫기를 브라우저가 막는다). 함정: 합성 `beforeunload` 이벤트는 `cancelable: true` 로 보내야 `defaultPrevented` 가 잡힌다 | 14-save.md §7.6 |
| e2e106 | 저장 경로 전수 감사 + 접기 아이콘 위치 (2026-08-05 10차 보고) | 구성: PG+API :3000, vite :5198/:5199. ①**문서 출처 검사** — 서버 맵을 연 채 `loadMap` 으로 문서만 통째로 바꿔도(링크는 그대로) 자동저장이 그 맵을 덮어쓰지 않는다. 재현으로 먼저 실측했다: '통계B-중간' 문서가 AI 맵으로 바뀌는 것을 확인한 뒤 고쳤다 ②AI 새 맵 생성(AITab)이 `loadMap` 전에 `detachFromServer` 를 부른다(정적 확인 — 웹 AI 경로만 부르고 API 키 경로는 빠져 있었다) ③접기 아이콘 = **연결선이 노드를 떠나는 지점** 실측 5종: 트리·오른쪽/진행트리=아래 변 **왼쪽 스파인**(한가운데 아님) · 트리·아래=아래 변 한가운데 · 계층형/방사형=좌우 변 한가운데. 함정: 펼쳐진 노드의 '−' 토글은 **노드에 마우스를 올려야** 나타나고, **선택 노드와 그 부모**는 토글이 숨는다(초기 선택이 b1-2 라 b1 로 재면 안 된다) · 레이아웃을 바꾸면 노드가 화면 밖으로 나가므로 `requestFit()` 후 잰다 | 14-save.md §7.5·10-canvas.md §21.0-1 |
| e2e105 | 맵이 통째로 비워진 유실 — 3중 방어 (2026-08-05 9차 보고) | 구성: PG+API :3000, vite :5198. **검증용 맵을 새로 만들어 쓰고 끝나면 지운다**(고정물 통계A/B/C 를 건드리지 않는다). ①서버 맵을 연 뒤 `Ctrl+Z` 8번 = 문서가 **'연 시점'보다 뒤로 가지 않는다**(loadMap resetHistory) ②가지를 모두 지우고 ☁ 저장 = **확인창** → 취소하면 DB 그대로(3) ③확인을 누르면 그때는 반영(0) ④서버 마지막 방어선 — API 직접 PUT: `allowEmpty` 없는 빈 문서는 **명시 저장(keepVersion=true)이어도 거부**(unchanged, DB 3 유지), `allowEmpty:true` 면 통과(0). 배경: 재현 실측으로 DB 가지 3→0 을 먼저 확인한 뒤 고쳤다 — 자동저장만 막고 명시 저장은 통과시키던 것이 구멍이었다 | 14-save.md §7.4 |
| e2e104 | 8차 보고 3건 (2026-08-05) | :5199 + **클립보드 권한**(`grantPermissions`). ①패널 머리글 `panel-close` ✕ = 패널 접힘(레일만 + '패널 펼치기' 버튼) — 예전 ⋯ 는 onClick 없는 장식이었다 ②노드 텍스트 **전체 선택 + Del + Enter = 정말 비워진다** ②b`Ctrl+X` 도 같고 그 사이 `Ctrl+Z` 로 원복. 가드가 **두 겹**이었다 — 편집창 `saveEdit` 과 스토어 `updateNodeText` 양쪽에서 빈 문자열을 무시했다 ③**다른 탭의 노드 붙여넣기** — 탭 A 에서 Ctrl+C → `navigator.clipboard.readText()` 로 꺼낸 텍스트를 **모듈 메모리가 다른 탭 B** 에 합성 paste (= 다른 창·다른 맵과 같은 조건) → 서브트리가 붙는다 ④`[--iThinkWise--]` 자리표시 텍스트는 노드로 붙지 않고 `canvas-notice` 안내. **함정: vite HMR** — 소스를 고친 뒤에는 모듈 URL 에 `?t=` 가 붙어, `page.evaluate` 의 `import('/src/stores/documentStore.ts')`가 **앱과 다른 스토어 인스턴스**를 잡는다(검증이 거짓 실패). 고친 직후에는 **vite 를 재시작**하고 돌린다 | 02-node-editing.md §5.2·10-canvas.md §21.0 |
| e2e103 | 화면 정리 4건 (2026-08-05 7차 보고) | 구성: PG+API :3000, vite :5198(가짜 세션)/:5199. ①문서함 폴더·맵 **이름 버튼에 `title` 툴팁 없음**(행 강조가 대신한다) ②에디터 검색 결과 행도 툴팁 없음 + **목록 위 한 줄 안내**("누르면 그 노드로 이동합니다") + `.mm-list-row` 강조는 유지 ③문서함 **기본 정렬 = 이름 ▲**(목록이 실제 가나다순인지 `localeCompare('ko')` 로 대조) ④템플릿 선택 단계 `[data-testid="tpl-cancel"]` ✕ = **새 맵 만들기 취소** — 카드가 떠 있는 동안에도 문서가 그대로고(`during`), 취소 후에도 그대로 + 카드 닫힘 + 아래 메뉴 복귀 ④b`tpl-skip` 건너뛰기는 여전히 기본 골격(11노드)으로 새 맵을 시작. 함정: 이 검증은 **문서 교체 시점을 미룬** 구조 변경에 의존한다 — 예전처럼 '새 맵 만들기'를 누르는 즉시 갈아 끼우면 ④의 `during` 이 깨진다 | 01-map.md §5.1·coding-conventions.md §5-1-1 |
| e2e102 | 목록 행 호버 강조 + 저장 실패 배지 (2026-08-05 6차 보고) | 구성: PG+API :3000, vite :5198(가짜 세션)/:5199. **선행 정리**: 앞 실행이 남긴 `map_edit_locks` 를 SQL 로 지운다 — 잠긴 맵은 읽기 전용으로 열려 cloudMapId 가 붙지 않아 [2] 가 흔들린다(제품 버그 아님). ①문서함 맵 행에 호버 = 배경·테두리 변화(`.mm-list-row` 공용 클래스, 색은 `--row-hover`/`--row-hover-bd` 로 주입) ①b폴더 행도 같은 규칙(DB 에 폴더가 없으면 SKIP) ②편집 중인 맵 행은 `aria-selected="true"` 로 계속 강조 ③에디터 검색 결과 행도 같은 규칙(선택된 행은 이미 강조라 **aria-selected="false" 인 행**으로 호버 검증) ③b선택 중인 노드의 결과 행은 호버 없이도 강조 ④배지 문구가 갈렸다 — `retrying`="재시도 중…" · `error`="☁ 저장을 눌러 주세요" ⑤**되돌리기 중 "저장 실패" 회귀 가드** — 편집·되돌리기 뒤 배지가 `saved` 로 끝나고 `/document` 409 가 0건. 함정: 검색어는 초기 샘플 맵('2026 제품 로드맵')에 실제로 있는 말('노드')이어야 결과가 뜬다 · 맵을 연 직후 cloudMapId 는 비동기로 채워지므로 waitForFunction 으로 기다린다 | 14-save.md §7.3·coding-conventions.md §5-1 |
| e2e101 | 드롭존 "노드 안 = 하위" (2026-08-05 5차 보고) | :5199, 새 맵 기본 골격. ①'주제 3'을 '주제 1' **한가운데**로 실드래그 → 놓으면 실제로 주제1의 자식(브랜치 3→2) ②그 지점의 인디케이터 = **노드 전체를 감싸는 초록 테두리**(stroke-width **2** · fill-opacity 0.12 — 2026-08-05 6차에서 3→2 로 얇게) ③박스 **바깥** 좌·우 = 테두리 없이 변 바(형제/부모). 관찰용 드래그는 **빈 공간에서 손을 떼** 이동이 일어나지 않게 한다(Escape 는 드롭을 막지 못한다). 배경: 자식이 가로로 자라는 노드에서는 아래로 끌어도 하위가 되지 않아 "좌우만 보이고 하위에 못 넣는다"·"존이 2곳만 보인다"가 났다 | 02-node-editing.md §노드 안쪽=하위 |
| e2e100 | 불러오기 실패 안내 (2026-08-05 4차 보고) | :5199. 임시 파일 3종을 만들어 파일 선택기로 실제 업로드: ①**일반 웹페이지 HTML**(맵 메타데이터 없음) → `data-notice-kind="error"` 빨간 안내(rgb(185,28,28)) + 파일명·대안 안내 포함 ②구조 없는 MD → 같은 오류 스타일 ③정상 MD → 오류 없이 맵 표시(회귀). 배경: 메시지 코드는 있었지만 **성공과 같은 10.5px 주황 글씨로 패널 맨 위에 2.5초**만 떠서, 아래쪽 불러오기 버튼을 쓴 사용자에게는 화면 밖이라 "아무 반응 없음"으로 보였다 → 오류 전용 스타일 + 8초 + scrollIntoView + 새 파일 선택 시 이전 안내 제거 | importMapFile.ts·NewMapPanel |
| e2e99 | 실사용 3건 (2026-08-05 3차) | :5199. ①**Ctrl+X 잘라내기** — '하위 주제' 서브트리(3노드)를 잘라 11→8, '주제 3' 선택 후 Ctrl+V 로 11 복귀, Ctrl+Z 두 번으로도 11 (복사·붙여넣기만 있고 잘라내기가 없었다) ②'진행트리-트리맵' 템플릿의 **3레벨('하위 주제') 자식 배치 = tree-right**(진행트리에서 변경 — 모듈을 직접 import 해 layoutType 확인) ③가지 0개 문서 = 자동저장 스킵 조건 성립. 서버 쪽 같은 가드는 별도 **guard5.mjs**(API 4단언: 자동저장 빈 문서 거부·명시 저장 통과·내용 있는 자동저장 정상) | 14-save.md §7.2·libraryTemplates.ts |
| e2e98 | 코드 블록 격자 배치 + 도식 살리기 (2026-08-05) | :5199. 한글·영문·기호가 섞인 상자 도식(6줄·각 16칸)을 웹AI 경로로 붙여넣어 맵 생성 후 **브라우저에서 실측**: ①각 줄 `<text>` 의 `getBBox().x + width`(오른쪽 끝)가 6줄 모두 **동일**(spread 0px) ②같은 칸 수 줄들의 렌더 폭도 동일(105.6px) — 격자 전에는 한글 줄만 짧아 spread 33px·폭 편차 49px 였다 ③기본 템플릿 v4.2 = 'ASCII 아트 도식은 금지' 없음 + '글자 격자에 맞춰' 있음 ④**내보낸 HTML 뷰어**를 file:// 로 열어 같은 실측 통과. 함정: 이 테스트가 처음 잡아낸 진짜 원인은 폰트가 아니라 **`mapSourceCandidates` 의 펜스 제거 폴백**이었다 — 견출이 펜스 밖에 있는 답변에서 ``` 줄을 지워 도식이 평문이 됐다(`hasHeadingOutsideFence` 후보 추가로 수정) | monoGrid.ts·web-ai-clipboard.md |
| e2e97 | task #115 실사용 4건 (2026-08-05 보고) | 구성: e2e96 과 동일(PG+API+vite 5198/5199). ①문서함 **관리 버튼 = SVG 아이콘 3종**(I.Pencil·I.FolderMove·I.Trash, 28×26 테두리 버튼 + aria-label) — ✏📂🗑 이모지는 글꼴에 따라 알아볼 수 없이 작아졌다 · 3버튼 묶음 중심이 '관리' 머리글 중심과 ±6px ②**머리글 정렬 = 값과 같은 쪽**(숫자 4열은 머리글도 오른쪽 끝 일치 ≤4px) ③**AI 바로가기 분리** — window.open 을 가로채 실제 주소 검증: Claude/ChatGPT(일반)는 `?q=`에 **프롬프트 전체**, Copilot GPT는 `?q=`에 **주제만**, Gemini 는 파라미터 없음(자동 입력 미지원) ④**붙여넣기=인식만** — 붙여넣어도 노드 수 불변·팝오버 없음, '③ 새 맵 생성' → 팝오버 **취소 = 변화 없음**, 다시 눌러 **확인해야** 새 맵. 함정: window.open 후킹은 페이지 로드 뒤에 해야 하고, prefill 길이가 PREFILL_MAX_LEN(6000)을 넘으면 `?q=` 가 붙지 않는다 | web-ai-clipboard.md·document-library.md |
| e2e96 | task #114 실사용 3건 (2026-08-04 3차 보고) | 구성: 로컬 PG + API :3000(dev) + vite :5198(가짜 세션), '통계A/B/C' 맵 시드(verify114.mjs — 5/10/25노드, B·C에 data URL 첨부 2개). ①문서함 **상세 컬럼 7종**(이름·생성일·수정일·노드·크기·첨부·첨부 용량) 머리글 + 값 표시(10노드·8.7KB·첨부 2·5.9KB, 날짜 `YYYY.M.D HH:mm` 로캘 무관) + 통계 NULL(구저장분) = '—' ②**머리글 클릭 정렬** — 노드수 desc(큼 먼저)→asc(중간 먼저) 토글, NULL 은 양방향 모두 끝(NULLS LAST) ③**자동저장 유실 가드** — 서버 맵 열고 Space 로 자식 추가(디바운스 예약) 직후 웹AI 붙여넣기로 새 맵 전환(확인 팝오버 수락) → 3.5s 대기 후 이전 맵의 node_count·updated_at·doc 내용 **무변화**(자동저장 자체가 안 감). e2e95 [2] 에 팝오버 위치 검증 추가(left ≥ 패널 right, 세로 중앙 ±40px). 함정: 웹AI 확인은 이제 `[data-webai-confirm-ok]` 클릭 — dialog 핸들러는 NewMapPanel 의 '현재 맵 닫고 계속'(window.confirm)에만 남는다 | 14-save.md §7.1·document-library.md·web-ai-clipboard.md |
| e2e95 | 웹 AI 실사용 3건 (2026-08-04 2차 보고) | :5199, 새 맵 11노드에서 시작. ①**진행트리 드롭존**: 하위 주제에 자식 추가 후 그 자식을 하위 주제 **오른쪽 존**으로 드래그 — 초록 **세로 바**(다음 형제) 표시 + 놓으면 같은 행의 형제로 이동 (이전엔 side만 봐서 아래 바가 "하위"로 읽히고 오른쪽 표시가 없었다 — Canvas childDirOf/findDropZone 방향 인지) ②웹AI 패널 **적용 대상**: 노드 선택 → `하위에 삽입` 토글 → 합성 붙여넣기(자동 실행 on) = 선택 노드 하위 +4 (새 맵 안 열림 — 이전엔 자동 실행이 항상 새 맵) ③새 맵 생성 버튼 🗺 이모지 제거(윈도 우산 글리프) + ② 단계 드래그 복사 경고 문구 + AI 설정 기본 템플릿 = v4.1(**ASCII 아트 도식 금지** — 규칙 6). 함정: 기본 화면은 샘플 맵(새 맵 생성 절차 필요) · 선택 노드 textContent에는 크기조절 툴팁이 붙어 **접두 일치**로 찾는다 · 패널 버튼 클릭 후 keydown 전 activeElement.blur() | 02-node-editing.md·web-ai-clipboard.md |


### 2.12 협업 (실시간 동시 편집)

> **여기 적는 것은 코어가 책임지는 부분뿐이다.** 협업 구현은 유료 모듈
> (`open-core-boundary.md`)이고, **그쪽 검증은 그쪽 카탈로그에 적는다** —
> 공개 카탈로그에 적으면 무엇을 어떻게 만들었는지가 그대로 드러난다.
>
> 코어의 몫은 둘이다. **협업맵에서는 단일 세션 편집 잠금을 비켜 주는 것**
> (27-sync-model §7)과 **`map_members` 기반 접근 판정**(§9). 둘 다
> 유료 모듈이 없어도 코어 혼자 지켜야 하는 약속이다.
>
> 실행 환경도 다르다 — 공개 저장소를 로컬에서 띄우면 협업은 꺼져 있으므로
> (`ProStub`), **dev 서버를 실물로 두고 REST 로** 잰다.

| ID | 대상 | 핵심 검증 | 문서 |
|---|---|---|---|
| e2e178 | **협업맵에서 코어가 물러나는가 — dev 서버 실물** (2026-08-23) | 구성: dev 서버(`api-dev` · `auth-dev`) 실물. 계정 2개를 GoTrue `/signup` 으로 직접 만들어(자체 호스팅 GoTrue 는 `mailer_autoconfirm=true` 라 메일 없이 만들어진다) 코어 REST 만으로 잰다. **공개 코어가 책임지는 두 가지**만 여기 적는다 — 협업 자체(동기화·물질화·게이트웨이)의 검증은 **유료 모듈의 것이라 이 카탈로그에 적지 않는다**(open-core-boundary.md). **편집 잠금 8 (27-sync-model §7)** — solo 맵은 첫 세션 `acquired` · 둘째 세션 `busy` · 둘째 세션 저장 **409**, 협업맵은 **`editLock` 을 아예 주지 않고**(잠근 적 없으면서 `acquired` 라고 말하지 않는다) 둘째 세션 저장 **200** · 하트비트 `held:true` · 해제 `ok:true`. **네 자리(열기·저장·하트비트·해제)를 실물에서 다 확인했다** — 하나만 빠져도 협업맵이 조용히 잠긴다. **접근 판정 3 (`map_members`)** — 참가자가 아닌 계정은 맵 메타·문서 모두 404, "공유받은 맵" 0건. 초대된 뒤에는 "공유받은 맵" 에 뜬다. **검증하지 못한 것** — 브라우저 화면. 개발 앱 주소를 `dev.mindmap.ai.kr` 로 알고 갔는데 404 였다 — **주소가 `pro-dev.mindmap.ai.kr` 로 옮겨 간 것**을 나중에야 알았다(2026-08-19 · vision.md "환경별 도메인"). 서버가 죽은 것이 아니었다. 함정 1가지 — 스냅샷을 `PUT` 할 때 `editSession` 을 주면 **그 저장이 잠금을 쥔다.** 시드를 그렇게 만들어 두고 "첫 세션이 왜 `busy` 냐"를 한참 봤다 — 시드는 세션 없이 저장한다 | 27-sync-model.md §7 · open-core-boundary.md |

---

## 3. 회귀 실행 가이드 (영역별 최소 세트)

새 변경을 낼 때 **건드린 영역**의 아래 테스트를 최소한으로 돌린다.

| 변경 영역 | 함께 돌릴 회귀 테스트 |
|---|---|
| 노드 렌더링·마크·크기 | e2e18, e2e35, e2e37, e2e51 |
| 붙여넣기·사진 | e2e38, e2e39, e2e40, e2e41 |
| 레이아웃·드래그 이동 | e2e19, e2e20, e2e21, e2e22, e2e42 |
| 접기/칩/줌 | e2e45, e2e46, e2e46b, e2e49, e2e49b |
| 내보내기/불러오기 | e2e25, e2e27, e2e29, e2e31, e2e32, e2e47 |
| 뷰어(exportHtml) | e2e33, e2e36, e2e37, e2e48, e2e49b (레이아웃 전수 스윕), e2e53 |
| 검색·아웃라인 | e2e37, e2e48, e2e50, e2e53 |
| AI | e2e43, e2e44, e2e52 |
| 저장·히스토리 | e2e79, e2e80, e2e90, e2e93 |
| 협업 (dev 서버 실물) | e2e178 |

> **뷰어 JS는 TS 검사가 닿지 않는다**: `exportHtml.ts`의 VIEWER_JS는
> 템플릿 문자열이라 타입체크가 미치지 않는다. 뷰어를 고칠 때는
> ① 내보낸 스크립트 `eslint no-undef` 정적 검사 ② e2e49b 레이아웃
> 전수 런타임 스윕을 함께 돌린다 (docs/04-extensions/import-export/
> 20-export.md "뷰어 JS 품질 주의" 참조).

---

## 4. 갱신 이력

> **번호 규칙** (2026-09-06 정리): 새 줄은 **맨 위에** 넣고 차수는
> **바로 위 줄 + 1**. 날짜는 그날 날짜.
>
> ★ **같은 날 두 PR 이 같은 번호를 집는 것**이 이 표의 고질병이다 —
> 동시에 열린 PR 은 서로를 못 보기 때문이다(e2e 번호와 똑같은 사고).
> 그래서 CI 가 **`(날짜, 차수)` 가 겹치면 실패**시킨다. 걸리면 번호만
> 올려서 다시 밀면 된다.
>
> ⚠️ **맨 아래 7줄**(2026-08-03·08-04)은 **차수가 다른 뜻**이다 — 전역
> 카운터가 생기기 전이라 *그날의 N번째* 를 세었다. 그래서 위쪽 번호와
> 겹쳐 보이지만 날짜와 함께 읽으면 유일하다. **고치지 말 것** — 그때의
> 기록을 지금 규칙으로 고쳐 쓰면 없던 역사를 만드는 셈이다.

- 2027-01-01 (323차): **e2e356 — MCP 새 맵의 저장 폴더**(사용자 요청). `folder`·`create_folder`·`list_folders`·emm `folder:`. 단위 53 · 통합 14 · 변이 셋 모두 FAIL.
- 2026-10-31 (322차): **e2e355 — 맵 내장 MD 첨부도 웹 편집기로**(사용자 보고). opener postMessage 다리, 편집기 `b816552`. 단위 mdEmbedBridge 31(변이 시 1·5 FAIL). 브라우저 e2e 미실시(레지스트리·CDN 차단).
- 2026-10-31 (321차): **e2e354 — 첨부 내용 덮어쓰기 `PUT /v1/attachments/:id/content`**(웹 마크다운 편집기 저장, e2e353 의 백엔드). 단위 attachment-content (CI).
- 2026-10-31 (320차): **e2e353 — MD 첨부를 웹 마크다운 편집기(`/md-editor/`)로 새 탭에서 연다**(사용자 요청). 토큰은 해시에만. 단위 mdEditorUrl 15(변이 시 5 FAIL). 브라우저 e2e 미실시(레지스트리 차단).
- 2026-10-17 (319차): **e2e352 dev 실측** — get_map 주소 → append_to_map → get_map, 같은 첨부·640×129 그대로.
- 2026-10-17 (318차): **e2e352 — 저장소 사진이 get_map ↔ create_map·append_to_map 왕복해도 원래 크기로**(사용자 요청). 주소 끝 `#emm=WxH` 조각. 단위 doc-to-emm 28.
- 2026-10-17 (317차): **e2e351 dev 실측** — 배포 뒤 get_map 이 검증 맵의 사진 12장(files/ 5 · 저장소 7)을 모두 보여 줌(고치기 전 5장).
- 2026-10-17 (316차): **e2e351 — `get_map` 이 저장소로 옮긴 사진·첨부도 보여 준다**(사용자 요청). 상대 경로 `/v1/attachments/<id>` 에 요청 서버 주소를 붙인다. 단위 doc-to-emm 25(+7, 다섯은 고치기 전 FAIL).
- 2026-10-17 (315차): **e2e350 dev 실측** — 배포 뒤 emm 커넥터로 맵진행방향.pdf(url) → 그림 12장 보고, 맵 613505f7…(get_map 에는 data URL 로 남은 5장만 보임 — 저장소로 옮긴 7장은 참조라 안 나옴, 원래 동작).
- 2026-10-17 (314차): **e2e350 — `import_pdf` 그림을 노드 사진으로**(사용자 요청). JPEG 그대로·그 밖은 PNG 로, 장식(작음·되풀이 로고) 제외, 본문 사이 제자리. 단위 pdf 86(+19) · 실측 맵진행방향.pdf 그림 12장.
- 2026-10-15 (313차): **e2e349 결과 — dev 실물 20 PASS**(#647 배포 뒤). 하네스 주의: 저장돼 있던 긴 표는 받을 때 줄바꿈(#646)을 거치지 않아 1,779px 로 넓다 — 표 한가운데를 더블클릭하면 화면 밖이라 팝업이 안 뜬다. 보이는 왼쪽 끝을 더블클릭한다. 셀 id 는 머리글이 `0x*`, 본문 첫 행이 `1x*`.
- 2026-10-15 (312차): **e2e349 — 표 편집 팝업 3가지(창 이동 · 긴 셀 · 줄바꿈 단추)**(사용자 요청).
- 2026-10-15 (311차): **e2e348 — 받는 표의 긴 셀 자동 줄바꿈 `<br>`**(사용자 요청). 단위 15.
- 2026-10-15 (310차): **e2e346 보강 — `import_pdf` 한글 줄 잇기**(dev 실측 버그: "제시함으로 써"·"분석하 여"). 줄 끝 빈칸이면 띄우고, 아니면 다음 줄 첫 토큰이 조사·어미 조각일 때만 붙인다 — 혼자 쓰이는 낱말일 수 있는 조각("이"·"해"·"보다"·"써"·"록")은 줄 끝 빈칸으로 낱말 경계를 표시하는 문서에서만(표시 판정은 문단 안에서 잇는 줄바꿈만 셈), 영어 하이픈 잇기는 줄 끝 빈칸보다 먼저(#645 Codex 세 차례). 단위 pdf 67(+7, 여섯은 고치기 전 FAIL).
- 2026-10-15 (309차): **e2e347 — 연결 맵(노드→새 맵 · 저장된 맵 연결 · 잠금 · 문서함 연결 수)**(사용자 요청). dev 실물 19 PASS.
- 2026-10-15 (308차): **e2e346 — MCP `import_pdf`(PDF → 새 맵, 요약 없이 글 전체, 11번째 도구)**(사용자 요청). 단위 pdf 60.
- 2026-10-15 (307차): **e2e345 — MCP `get_youtube_transcript`(유튜브 영상 → 맵, 10번째 도구)**(사용자 요청). 단위 youtube 62.
- 2026-10-15 (306차): **e2e344 — 표 셀 줄바꿈 `<br>`**(사용자 요청). GFM 표는 줄=행이라
  셀 안 줄바꿈은 `<br>` 뿐이다 — 원문은 그대로 두고 캔버스·아웃라인·노트·HTML 뷰어·복사가
  줄로 나눠 그린다. 한 줄 행의 기하는 예전과 같다(기존 맵 불변). 팝업 셀은 여러 줄 입력칸
  (Enter=줄바꿈, Ctrl+Enter=확인). 단위 705 PASS · 브라우저 18 PASS(수정 전 4 PASS/14 FAIL).
- 2026-10-14 (305차): **e2e343 — MCP `push_map_to_github`(맵 → GitHub 파일 반영, 9번째 도구)**(사용자 요청). 단위 github-push 105.
- 2026-10-14 (304차): **e2e342 — 문서함(폰) 길게 눌러 끌어서 옮기기**(사용자 요청).
- 2026-10-14 (303차): **e2e341 — 문서함 끌어서 옮기기**(사용자 요청).
- 2026-10-14 (302차): **e2e340 — 문서함 폴더 이동(안의 맵·하위 폴더 함께)**(사용자 요청).
- 2026-10-14 (301차): **e2e339 — 관리자 콘솔 주소록관리 탭 자리 · 인증번호 메일 실패 문장**(사용자 요청·보고).
  탭은 `collab` 이 켜진 서버에서만, 알맹이는 유료. 메일 서버 거절은 503 + 응답 그대로.
- 2026-10-05 (300차): **e2e338 — 폰은 Pan 모드로 시작**(사용자 요청, 실기기 스크린샷). 맵을 열 때마다
  (`viewportStore.reset`) 폰이면 Pan, 맵 도구에 ✋ 단추 상시, Pan 안내문은 켜는 순간 4초(폰은 한 줄 작은 글).
  데스크톱도 안내문 4초 — 정보 칩 표시는 그대로. 17항목 PASS.
- 2026-10-05 (299차): **e2e337 — 화면 언어를 계정에**(사용자 요청). `users.language` 더하는 델타 +
  `PUT /v1/account/language`, 프로필을 읽을 때 계정 언어가 이긴다 · 비었으면 올린다 · 바꾸면 저장.
  열이 없는 서버에서는 브라우저에만(앱은 죽지 않는다). 11항목 PASS, 되먹임 방지를 빼면 실패 확인.
- 2026-10-05 (298차): **e2e336 — 모바일 웹**(사용자 요청). 폰 판정 한 곳(`useViewport.ts` `usePhoneLayout`),
  상단 막대 ⋯ 메뉴 · 패널 서랍 · 캔버스 터치(핀치·끌기·길게 누르기) · 문서함 카드 + 아래 시트 · 대화상자 ·
  HTML 뷰어. 데스크톱은 그대로 + 휠 확대 밀림 수정. 참고: guide01-02.mjs 는 이번 변경 전부터
  `[title="모두 펼치기"]` 를 못 찾는다(09-21 에 제목이 바뀜) — 손대지 않았다.
- 2026-10-05 (297차): **e2e335 — 다국어(ko·en·zh·ja)**(사용자 요청). 화면 문자열 전부를 영역별 사전으로,
  언어 고르기(로그인·⚙ 개인 설정·공개 링크), HTML 뷰어 문구 현지화, AI 출력 언어 지시, 소스 표식·탈퇴
  확인 문구의 언어별 허용(API `DELETE`). 네 언어 화면 점검 13장면 — en·zh·ja 에 남은 한글은 테스트 계정
  이름과 언어 목록뿐. 단위 테스트는 Node 언어가 영어라, 한국어 문장을 보는 테스트에 `setLang('ko')`.
- 2026-10-05 (296차): **e2e334 — HTML 뷰어 첫 화면을 크기가 정해진 뒤에도 가운데로**(dev 발견, 사용자 요청).
  크기 0 으로 시작한 뷰어(뒤에서 연 탭)는 중심 주제가 왼쪽 위 `(0,0)` 에 붙었다. 사용자가 움직이기 전까지
  `ResizeObserver`·`visibilitychange` 에 다시 맞춘다. 고치기 전 2건 어긋남 → 고친 뒤 4/4 PASS.
- 2026-10-04 (295차): **e2e333 — GitHub 문서 → 새 맵, 기본은 저장소 전체**(사용자 요청). `docs/` 우선 판정을 걷고
  저장소 전체의 .md(node_modules·vendor·점 폴더 등 제외). 익명 50개 초과도 가져오고 커밋 시각만 앞 50개.
  단위 86 PASS · K-PaaS/container-platform 실제 목록 → 문서 66개.
- 2026-10-03 (294차): **health-watch — down 메일에 '답한 쪽(Server 헤더)·본문 앞부분'**.
  10-03 22:15 다운은 pro #208 배포(컨테이너 교체 틈)로 확정, 10-02 02:50 다운은
  배포·재시작 모두 없어 앞단(NPM/Traefik) 404 로 추정 — 다음부터 메일만 보고
  가르게. 로컬 404 서버로 dry-run 1건(Server=openresty 가 본문에 찍힘).
  문서: runbook §2.2 설치 줄(갱신도 같은 두 줄).
- 2026-10-03 (293차): **e2e332 — 대시보드 새 탭 한 줄**(사용자 요청, #616). 제목 줄을 없애고 뷰어 머리말
  (제목 · 검색 · 보기 단추) 가운데에 `🟢 연결됨 📊 시각 ⟳ 10초`, 오른쪽 끝에 `✕ 닫기`. sandbox 뷰어가
  빈 칸 좌표를 postMessage 로 알린다. 유료 PR 검사 UI 59 · HTTP 110 PASS.
- 2026-10-03 (292차): **e2e331 — 새 탭 제목 줄 가운데에 시각·연결 상태**(사용자 요청, #615). [새 탭에서 열기]
  화면은 `대시보드맵1 … ✕ 닫기` 줄 가운데에 `🟢 연결됨 📊 시각 ⟳ 10초`. 끼운 화면은 바닥글 가운데 그대로.
  유료 PR 검사 UI 56 · HTTP 110 PASS.
- 2026-10-03 (291차): **e2e330 보강 — 미니맵 여백 상한 300px**. 긴 맵에서 창 위쪽이 여백만
  보이던 것(12% = 5,000px). 단위 전부 통과 · 브라우저 35+15.
- 2026-10-02 (290차): **e2e330 — 미니맵, 맵 밖으로는 못 간다**. 첫 화면 보고는 변경 이력으로
  "미니맵 사각형 끌기" 로 확정 → 가둠. 단위 5 · 브라우저 2.
- 2026-10-02 (289차): **e2e329 — 대시보드 퍼블리싱 창 단순화 · 갱신 표시 바닥글 가운데**(사용자 요청, #612).
  대시보드맵은 [🔗 링크 만들기] 한 번으로 끝, 보관·공개 전환과 취소 단추를 뺐다. 링크로 연 화면의
  `🟢 📊 시각 ⟳ 간격` 은 위쪽 막대 대신 맨 아래 줄 가운데. 유료 PR 검사 UI 53 · HTTP 110 PASS.
- 2026-10-02 (288차): **e2e328 — 새 중심주제 배치 모드**. 툴바 [새 중심주제] 가
  배치 모드를 켜고(십자 커서·배지) 빈 캔버스를 클릭한 자리에 중심을 만든다
  (`addCenter` 에 `pos` 인자). 전에는 맨 오른쪽 자동 배치뿐. 단위 +3. 문서:
  08-layout §23.1 · 10-canvas §21.2 · user-guide 03.
- 2026-10-01 (287차): **e2e327 — 첫 화면 보호(렌더 단계) + 진단 훅**. 새로고침 뒤에도 중심
  주제가 아래쪽이라는 보고(재현 못 함) — 조작 전에는 렌더가 첫 화면 pan 을 쓴다.
  `__emm.viewport()`. 브라우저 12 PASS.
- 2026-10-01 (286차): **e2e326 — 대시보드 공개 화면 위쪽 갱신 막대 · 문서함 연결 주소 줄 뺌**(사용자 요청, #606).
  링크로 연 화면도 에디터처럼 맨 위에 `🟢 지금 시각 ⟳ [10초▾]`. 연결 주소는 줄의 🌐 퍼블리싱 창에서.
  유료 PR 검사 UI 49 · HTTP 110 PASS. 가이드 그림 2장 갱신.
- 2026-10-01 (285차): **e2e325 — 문서함 📊 대시보드 구역 · 연결 주소 줄 + 노드를 내용째 추가**(사용자 요청).
  대시보드맵은 퍼블리싱 구역이 아니라 제 구역에 모이고, 맵마다 `…?embed=1` 연결 주소와 복사·iframe·열기
  (없으면 [🔗 연결 주소 만들기], 보관이면 [다시 열기]). 노드를 내용째 추가는 유료 쪽(유료 카탈로그).
  유료 PR 검사 UI 49 · HTTP 110 PASS.
- 2026-10-01 (284차): **e2e324 — 그림만 붙여넣기 = 선택 노드의 첨부**. 캡처를
  선택 노드에 Ctrl+V 하면 하위 노드 사진 대신 그 노드의 📎 첨부(드롭과 같은
  길). `utils/pasteIntent.ts` 가 클립보드 모양(그림·글자·표·기사 사진)으로
  판정, 이름은 `캡처-시각.png`. 편집 중 붙여넣기(노드 사진)는 그대로. 첨부 탭에
  「📋 첨부파일로 이미지 붙여넣기」 단추(`clipboard.read()`)와 첨부 종류 한 곳
  (`attachmentKind.ts` — 그림은 file, 목록은 이름으로 🖼). 업로드 뒤 같은
  문서인지 `docEpoch` 로 확인(Codex). 단위 15+14+5항목.
  문서: 02-node-editing §5.2 · user-guide 03/05/09.
- 2026-09-30 (283차): **e2e323 — MD 왕복 레이아웃·노트 복원 + HTML 뷰어 첫 화면·미니맵**.
  `levels:` 를 노드 layoutType 에서 유도, 선언 `blocks: note` 로 노트 자동 복원, 뷰어
  `home()`·미니맵. 파서 14 · 프런트 6+9 · 브라우저 9 · 실제 맵 2,847노드 왕복.
- 2026-09-30 (282차): **대시보드 표시 시각 = 지금 시각(매초)**(사용자 정정 — 280차는 "마지막 확인
  시각" 으로 잘못 알아들었다). 확인이 멈추면 ⚠️. 공개(붙인) 화면도 같게. 에디터 쪽 pro-e2e39.
- 2026-09-30 (281차): **e2e322 — 큰 맵: 뷰포트 컬링 · NodeRenderer memo · "여는 중" 안내**.
  4,629노드 불러오기 24초 → 1.7초, 클릭 1,716ms → 17ms. 브라우저 14 PASS + 회귀 4벌.
- 2026-09-30 (280차): **대시보드 자동 갱신 — 시계 눈금 · 확인 시각 표시**(사용자 요청). 공개(붙인)
  화면도 :00·:10·:20… 에 묻고, 보이는 시각은 마지막으로 확인한 시각. 에디터 쪽은 pro-e2e38.
- 2026-09-30 (279차): **대시보드맵 — 세 가지 길 정리 + DB 함수**(문서, 알맹이는 pro-e2e36).
  변수·글자 통째로를 시험 프로그램 · API 직접 · **DB SQL 한 줄**(`dashboard_set_var` ·
  `dashboard_set_text`)로. `INSERT` 한 번 + `UPDATE` 의 함정(없는 행 UPDATE 는 0건) 설명.
  열쇠는 API 에만, **맵에 하나**.
- 2026-09-30 (278차): **대시보드맵 가이드 — Windows PowerShell 안내**(문서만). 사용자의 첫
  dev 시험이 PowerShell 이라 `export`·`curl -O` 가 안 됐다 — `curl.exe -o` · `$env:` ·
  `Invoke-RestMethod`(UTF-8 본문). 카드 쪽은 pro-e2e35. dev 실물로 `nodes`·`demo` 반영 확인.
- 2026-09-30 (277차): **e2e321 — 대시보드맵을 사내 시스템에 붙이는 링크**. 새 링크 대신
  기존 퍼블리싱을 열었다(링크까지만 — 지식창고·유료는 막음). 공개 화면이 10초마다 표식만
  묻고 스스로 갱신, `?embed=1` 로 iframe. 규칙 단위 26, e2e 는 pro-e2e34.
- 2026-09-30 (276차): **e2e320 — 읽기 전용 배지 폭 제한 · 도구줄이 실제로 넘치면 줄인다** + 대시보드맵 사용자 가이드 13장 ·
  설계 v3.2. pro 의 새 PR 검사(코어에 얹어 실제로 띄우는 HTTP·화면 시험)가 1400px 에서 도구줄
  끝 단추가 화면 밖으로 밀린 것을 잡았다. 가이드 그림 4장은 그 화면 시험이 찍었다.
- 2026-09-30 (275차): **e2e319 — 대시보드맵, 코어의 규칙과 자리**. 사람의
  편집 잠금(`saveDocument` 403)·전환 가드(기능·퍼블리싱·협업·겹친 ID —
  되돌리기는 언제나)·문서함 `📊`·읽기 전용 열기·`@pro` 자리 둘·
  `renderDashboardDoc` 계약. 규칙 단위 22항목. 알맹이는 pro(카탈로그도 pro).

- 2026-09-30 (274차): **e2e318 — 자리표시 사진 주소(`https://…png`)가 MD 불러오기를 영원히
  멈추게 하던 것**. 받으러 가기 전에 주소를 가르고(`isFetchableImageUrl`) `<img>` 로드에
  시간제한. 단위 9 · 브라우저 재현(수정 전 160초 무응답 → 수정 후 열림).
- 2026-09-29 (273차): **e2e317 — 코드 안의 ``` 를 살려 내보내고 되읽는다 + .md 를 HTML 로
  오판하지 않는다**. 사용자 mmd(2.3MB) 가 "뷰어 HTML 이 아닙니다" 로 거절되고, 읽으면 중심
  209개가 되던 것. 파서 `fence.ts`(펜스 길이 규칙) · `looksLikeHtmlFile`. 파서 16 · 프런트 7
  추가, 실제 파일 중심 1·노드 2,847. **e2e316 — 첫 화면 보정을 켜져 있는 동안 계속**(빈
  화면 보고, 재현 못 함 → 마지막 배치가 이기게). 브라우저 8 PASS.
- 2026-09-29 (272차): **`import_github_docs` 기본 레이아웃을 방사형으로**(e2e290 보강).
  사용자 결정: "새 맵의 레이아웃이 왜 트리가 기본인가 — 문서 가져오기 기본도 방사형으로".
  `template` 을 비우면 create_map·앱 새 맵과 같은 방사형(양쪽), 트리는 "TR" 로. API
  `test:mcp` 전부 통과.
- 2026-09-29 (271차): **e2e315 — 첫 화면을 레이아웃에 맞춘다**. 트리·진행트리 맵이 위
  1/5 이 빈 채로 열리던 것 — 중심 주제가 원점 위에 있고 아래로만 자라서다. 열 때
  중심 주제 위 변을 72px 에. 방사형은 그대로. 브라우저 6 PASS.
- 2026-09-29 (270차): **e2e314 보강 — 줄기 끌기가 안 된다**. 손잡이가 라벨 층 밑이라
  줄기 가운데 라벨이 덮었다. 손잡이를 맨 위로·라벨 비킴·줄기 선 자체 끌기. 브라우저
  +6(58).
- 2026-09-29 (269차): **e2e314 — 연결선 줄기 끌어 옮기기**. 사용자 캡처(줄기가 트리
  연결선 위에 겹침). `Connector.offset` + 고른 선의 줄기 손잡이 드래그(undo 1단계) ·
  패널 [제자리로] · mmd `offset:` · 뷰어 같은 식. 같은 보고의 둘째 건(협업맵에서
  상대의 연결선이 바로 안 보임)은 pro 쪽 — pro-e2e31(처음 pro-e2e29·30 으로 적었다가 겹쳐 고쳤다). 단위 +6(40) · 브라우저 +8(52).
- 2026-09-29 (268차): **e2e313 — 회원만 산다 + [내 구매]**. 사용자 결정으로
  27b §7 의 **비로그인 구매를 되돌렸다**: 그 구조는 30일짜리 열쇠 하나에
  매달려 있어 **산 사람이 잃을 수 있었다.** 계정에 붙으면 [내 구매]에서
  언제든 다시 받고 환불·문의도 계정으로 이어진다. 열쇠·연결 기계는 그대로
  살아 있고(결제 직후 다운로드 · 옛 비로그인 구매 자동 합류) **입구만**
  닫았다. 계정 메뉴에 [🧾 내 구매] 를 **판매·정산과 다른 줄**로 냈다(산
  사람과 파는 사람은 다른 사람이다). 받는 일은 한 자리(`salesFile.ts`).
  20항목 PASS · ★ 되돌려 깨뜨리기 **두 겹**(한 겹만 빼면 서비스가 잡고,
  두 겹을 빼면 비로그인 결제가 생긴다).
- 2026-09-28 (267차): **e2e312 — `+` 메뉴 ▸ 여러 노드 추가…**. `Ctrl+Space` 가 다른
  프로그램에 잡힌 PC 에서 다중 노드 추가를 열 길이 없었다. 툴바 `+` 메뉴에 항목을
  넣어 같은 창을 연다. 문서: 10-canvas §21.2 · user-guide 03·09.
- 2026-09-28 (266차): **e2e311 — DB 백업 운영 네이티브 PG 분기**(B20 ⑤,
  미리). `PG_MODE=native` 면 `runuser -u postgres -- pg_dumpall`, 설정은
  `/etc/emm-backup.env`(cron 환경변수가 우선). 가짜 `runuser` 로 ⑪ 15항목
  (39 → 54) — docker 를 한 번도 부르지 않는 것까지. 런북 §2.1 ⑤ 에 구축
  날 할 넷, `emm-backup.env.example` 신규. 같은 날 복원 리허설 첫 통과(#572).

- 2026-09-27 (265차): **e2e310 실측 갱신 — ChatGPT 대화에서 맵 목록이 나왔다**.
  pro #176(CORE_SHA 27b2f50) 뒤 다시 연결 한 번 → 새 채팅 `list_maps` 성공(맵 20개).
  API 경로의 증거일 뿐 프런트 배포·`scope=local` 의 증거는 아니다(Codex 지적).
  프런트 배포는 번들 grep 으로 따로 확인(1건) — 로그아웃 뒤 다음 날 갱신 확인이
  남았다. 문서: mcp-connector §12.11.
- 2026-09-27 (264차): **e2e310 — 앱 로그아웃이 AI 커넥터 세션까지 지운다**. ChatGPT 가
  도구를 호출하자 GoTrue 가 "Refresh Token Not Found" — 우리 로그아웃이 scope 없이
  `/logout` 을 불러 GoTrue 기본 global 이 사용자 세션 전부(OAuth 세션 포함)를 지웠다.
  `scope=local` 로 고치고 단위 3항목. 09-24 의 시험은 커스텀 GPT 안이라 무효.
  문서: mcp-connector §12.10 · user-guide 12 §2-D.
- 2026-09-27 (263차): **e2e309 — 산 사람의 사진·첨부**(27b 8단계). 파일이 어디
  있는지는 코어가 알고, 샀는지는 유료 원장이 안다 — **코어가 열고 판정만**
  `ProContract.saleGrantsMap` **으로 묻는다**(유료가 저장소 드라이버를 베끼면
  로컬·S3 가 갈릴 때 한쪽만 고쳐진다). 열쇠는 **본문으로만**(POST), 판정은
  **그 맵의 첨부인지 먼저 보고 그다음에**, 없는 것과 못 여는 것은 **같은 말로**.
  손님이 받는 파일은 저자의 [내보내기]와 **같은 함수**가 만든다 — 첨부를 가져오는
  길만 갈아 끼웠다. 16항목 PASS · 되돌려 깨뜨리기 1(판정을 빼면 열쇠 없이 아무나
  받는다).
- 2026-09-24 (262차): **e2e308 — 손님 [구매하기]**. 27b 7단계. 사용자 결정으로
  **환불을 사람이** 한다(사이다페이 콘솔 + 관리자 [환불 처리] 기록) — 결제-후
  취소 API 를 기다리며 화면을 막아 두면 팔 수 없는 상태가 계속된다. 손님은
  결제 뒤 **산 맵의 페이지로** 돌아와 열쇠를 받아 **다시 불러올 수 있는 HTML**
  을 받는다. 법이 요구하는 문구는 **사기 전에** 적고 `downloaded_at` 이 그
  경계를 기록한다. ★ 목 모드 전용 [결제완료 처리]는 실 PG 모드에서 409 —
  되돌려 빼면 **돈을 받지 않은 판매가 paid 가 된다**. 27항목 + 문지기 1 PASS.
  남은 것: 사진·첨부 원본 전달(8단계, §8.2.1).
- 2026-09-24 (261차): **e2e307 — MCP 로그 구멍**. ChatGPT 재연결은 token 200 인데
  대화에서 도구가 안 불리고 서버 흔적 0건 — 가드의 모든 거절·메타데이터 읽기·겉면
  authorize 를 로그로 남겨 "안 왔다/조용히 거절됐다" 를 가를 수 있게 했다.
  문서: mcp-connector §12.9 · api-spec 40a.
- 2026-09-23 (260차): **e2e306 — 연결선 시작 면·끝 면**. 사용자 캡처(왼쪽 노드
  오른쪽 → 오른쪽 노드 왼쪽으로 크게 도는 선) 보고. `fromSide`/`toSide`(auto·top·
  bottom·left·right) + `routeBySides`(같은 면 고리 4방향 장애물 회피 · 마주 봄 ㄷ ·
  등짐 6점 · 직각 ㄱ/ㄹ) 를 캔버스·HTML 뷰어 JS·mmd 선언에 같이. 단위 +15(34) ·
  브라우저 +10(44). 문서: 10-canvas §31 · emm-spec §3.7 · user-guide 03.
- 2026-09-22 (259차): **e2e305 — 관리자 ▸ 판매관리**. 저자 화면(258차)을 쓰려면
  누군가 계좌를 **확인**해 줘야 하는데, 그 길이 API 뿐이었다 — 탭 하나로 냈다.
  요율·계좌·정산 회차·보냄 표시가 **한 화면**에 있다(갈라 두면 "등록했다는데 왜
  못 파나" 를 세 군데서 맞춰 봐야 한다). 돈이 나가는 자리라 화면이 **"이것은
  송금이 아닙니다"** 라고 적는다. 되돌려 깨뜨리기: 정산 끝 날짜를 자정으로
  보내면 그날 판 45,000원이 빠진다. 19 PASS + 꺼진 서버 6 PASS. 문서: 27b
  §8.3.1 · open-core-boundary §5.4.
- 2026-09-22 (258차): **e2e304 — 저자 화면(유료공개)**. 값 칸을 **기본 잠김**으로 두고
  유료 모듈의 자리(`ProSalesGate`)가 풀어 준다 — 모드 A 의 판정은 "정산 계좌가
  확인됐나" 이고 그 표는 유료 것이다. 수수료·원천징수는 **갈라서** 적고(27a §6.4),
  금액은 원장이 쓰는 `money.ts` 를 그대로 불러 쓴다(화면에서 다시 짜지 않는다).
  계정 메뉴에 [💰 판매·정산](계좌·못 받은 돈·판매 내역·정산 회차). 서버도 같은
  판정을 다시 한다 — `checkout` 이 저자 계좌를 보고 막는다(되돌리면 계좌 없는
  저자의 50,000원 맵이 결제로 넘어갔다). 실 DB + 실 API + 실 브라우저 28 PASS ·
  pro-e2e29 28 PASS · 되돌려 깨뜨리기 2. 문서: 27b §8.1.1·§8.1.2·§10 6단계 ·
  open-core-boundary §5.4.
- 2026-09-22 (257차): **e2e303 — 연결선(노드↔노드)**. 사용자 요청 기능. 자료형
  `map.connectors` · 저장소 3동작(undo 각 1단계, 노드 삭제 시 정리) · 툴바 [연결]
  연결 모드 · 캔버스 두 층(선/라벨) · 스타일 탭 연결선 패널 · 기하 순수 함수를
  HTML 뷰어 JS 로 그대로 옮김 · mmd 선언 `connectors:`(노드 경로) 왕복. 브라우저
  34 PASS(4회) · 단위 19+14 · 파서 6. 문서: 10-canvas §31 · emm-spec §3.7 ·
  user-guide 03·09 · functional-spec 19c.
- 2026-09-22 (256차): **e2e302 — MCP 요청 로그**. ChatGPT 계정 연결은 성공(§12.6 겉면
  확인)했는데 "액션이 없다" — 서버에 근거가 없어 요청 로그 한 줄(메서드·도구·UA·
  상태)과 405·토큰 거절 warn 을 넣었다. 문서: mcp-connector §12.7 · user-guide 12
  §2-D(API 로그 스크립트) · api-spec 40a.
- 2026-09-22 (255차): **e2e301 — ChatGPT 연결 실패의 진짜 원인과 인가 서버 겉면**.
  GoTrue 로그로 확정: DCR·인가·동의는 통과, **토큰 교환 500 (`openid` → HS256
  ID 토큰 불가)**. 첫 진단(DCR)은 틀렸고 로그가 바로잡았다. 우리 API 가
  인가 서버 겉면이 되어 `/v1/oauth/authorize` 에서 `openid` 를 떼고 GoTrue 로
  302 하며, PRM 과 `/.well-known/oauth-authorization-server` 를 우리가 낸다.
  서명키·가드·기존 로그인 무변경. 단위 +24 (전체 59 PASS). 확정은 재배포 뒤
  ChatGPT 플러그인 재생성. 문서: mcp-connector §12.5·§12.6 · user-guide 12 §2-D ·
  api-spec 41c·41d·41e.
- 2026-09-22 (254차): **e2e300 — 안쪽 노드 레이아웃 변경 사고: 노드 id 충돌 +
  서브트리 배치 결함 9종 · 불변식 시험**. 사용자 보고(심각). 근본 원인은 한
  틱에 여럿 만든 노드의 id 충돌(`createNodeId` 0~999 난수), 오버라이드가 id 로
  노드를 떼었다 붙이며 흩어짐. 생성기 교체 + `dedupeNodeIds`(열 때 고침) +
  `SubtreeStrategy`/`HierarchyStrategy` 결함 A~I. 재발 방지: `layoutInvariants.
  test.ts`(체인) + `nodeIds.test.ts` + `scripts/layout/fuzz.ts·matrix.ts` +
  `guide04-layout-nested.mjs`. 단위 12+6 · 브라우저 17항목(3회) PASS.
- 2026-09-22 (253차): **e2e299 — 노드 노트 문단·코드·표도 여러 개, 배지에 개수**.
  사용자 요청. `NoteTagTab` 의 "노드당 1개" 한도(버튼 비활성)를 없애고 안내에
  "(지금 N개)"; `OutlineEditorPane` 인디케이터에 개수 배지
  (`data-outline-ind-count`, 캔버스와 같은 규칙). 캔버스 배지·NoteViewerPopover·
  HTML 뷰어 마커·mmd 파서/직렬화는 이미 여러 개를 다뤘다. 브라우저 14항목(2회)
  + e2e282 노트 표 16항목 PASS.
- 2026-09-22 (252차): **e2e298 ⑧-b/⑨ — 코드 블록도 여러 개, 표·코드를 원문
  순서대로**. 사용자 보고(두 번째 코드 블록이 펜스 원문으로 보였다). 새
  `nodeBlocks.ts`: `splitNodeParts`(한 번의 줄 훑기로 글·표·코드) ·
  `layoutNodeBlocks`(plainText + blocks[].beforeLines/blockH) · `blockGaps`
  (tableBlockGaps 를 옮김). `sizeNodeForText.blocks[].at`, `NodeRenderer`
  블록마다 `boundaryY`·`ordinal`(같은 종류 안 순번 → `replaceCodeBlock/
  replaceMdTable(index)`), `RichTextHtml` 은 `parseMdCodes` 로 코드마다 앞 글 →
  패널, 뷰어 JS `splitNodeBlocks`+`bShiftAt`. 예전 "표와 코드가 함께면 글
  뒤로" 규칙은 없어졌다 — 원문 순서. 브라우저 52항목(3회) + 단위 18 PASS.
- 2026-09-22 (251차): **e2e298 ⑨ — HTML 내보내기 뷰어도 표 전부**. 사용자 요청.
  뷰어 JS 에 `parseMdTables`, 노드 그리기는 표마다 `tAts`·`tGapAboves/Belows`·
  `tBlockHs`(에디터 `tableBlockGaps` 와 같은 규칙) · 줄 밀림 `tShiftAt(li)` ·
  표 위치에 앞 표 블록 높이 누적(`tAcc`); 아웃라인 `richTextPlain` 재귀;
  `bakeChecks` 는 `parseMdTables` 로 표 전부를 뺀 글에서 체크 줄을 센다.
  ③ 두 줄 확인은 노드를 화면 가운데로 옮긴 뒤 센다(화면 밖 노드는 안 그려져
  흔들렸다). 브라우저 43항목(3회) PASS.
- 2026-09-22 (250차): **e2e298 2차 수정 — 달력 노드 빨간 날·회색 점선·공휴일
  이름 · 노드 표 2개 렌더**. 사용자 수정 4건 + 버그 1건. `dayStyle(d, month)`:
  다른 달은 `#A3A3A3` + `borderColor #CFCFCF` + `dashed`, 일·토·공휴일 빨강;
  `dayText()` 가 공휴일에 `\n[이름]`; `calendarTable()` 은 굵게만. 표 2개:
  `parseMdTables`/`layoutMdTables`(mdTable.ts) → `sizeNodeForText.mdTables[].at`
  · `NodeRenderer` 가 표마다 `boundaryY`(앞 표 블록 높이 누적)·`tableShiftAt(i)`
  로 그리고 더블클릭은 `index` 로 그 표만 `replaceMdTable`; `RichTextHtml.
  renderPlain` 재귀. 여백은 `tableBlockGaps()` 한 곳. 브라우저 41항목(2회) +
  단위 63 + 13(tableDialog) PASS. HTML 내보내기는 아직 첫 표만(문서에 명시).
- 2026-09-22 (249차): **e2e298 수정 — 달력 노드: 주 노드 문구 · 날짜 노드 7개 ·
  빨간 날 · 표로 붙여넣기**. 사용자 수정 요청 3건. `weekLabel` →
  `[36주] 2026/08/30(일) ~ 09/05(토)`(해가 바뀌면 끝에도 년도), 주 아래 날짜
  노드 7개(`fmtDay` 4자리 년도), `dayStyle` 이 일요일·공휴일 `textColor`
  `#DC2626` · 토요일 `#2563EB` 를 `OutlineItem.style` 로 실어 `addChildOutlineBulk`
  가 노드에 복사. 공휴일은 새 `utils/koreanHolidays.ts`(고정 8일 + 2024~2030
  연도별 표 — 설·추석·부처님오신날·대체공휴일·선거일·임시공휴일, 표 밖 해는
  고정만 + 창에 안내). "표로 붙여넣기" 체크(월 필수) → `calendarTable()` GFM 표를
  `updateNodeText` 로 노드 내용 끝에. 브라우저 31항목(3회) + 단위 58항목 PASS.
- 2026-09-22 (248차): **e2e298 — 우상단 `+` 메뉴 · 달력 노드**. 선택 없음 =
  중심 노드, 선택 있음 = 메뉴(자식 / 달력). 달력은 `calendarNodes.ts` 가 글·
  조상에서 년도·월을 읽어 `CalendarNodeDialog` 에 미리 채우고, 확인하면
  `addChildOutlineBulk` 로 월(12) 또는 주(`NN주` → 일~토) 를 한 번에. 브라우저
  18항목 + 단위 39항목 PASS.
- 2026-09-21 (247차): **e2e297 — [+]/[−] 뒤 선택 노드를 100% 로 중앙에**.
  `CanvasFloatingToolbar.afterFold`: 선택이 있으면 `requestCenterNode(id, 100)`,
  없으면 전체 맞추기. 브라우저 11항목 PASS.
- 2026-09-21 (246차): **e2e291 ⑧-b/c/d · e2e296 ③-b — 미니맵 창 따라오기·휠·
  대비, 다크 접힘 숫자**. 끄는 중 사각형을 가장자리로 밀면 창이 그만큼 흐른다
  (`MinimapOriginMode` follow), 휠은 창만(hold), 노드는 팔레트 테두리색으로.
  접힘 칩 숫자는 `readableTextOn(t.primary)`. 브라우저 35 + 13 · 단위 35 PASS.
- 2026-09-21 (245차): **e2e296 — 다중 선택 레이아웃 일괄 적용 · 접힘 배지 유지**.
  `LayoutTab` 이 `multiSelectedIds` 를 스타일 탭과 같은 규칙으로 받아
  `updateNodesLayoutType` 한 번에 적용. 캔버스 접힘 토글은 다중 선택 중엔 대표
  노드에서도 숨기지 않는다(+/− 가 없으니 겹칠 게 없다). 브라우저 11항목 +
  단위 9항목 PASS.
- 2026-09-21 (244차): **e2e294 — 유료 맵은 pro 없이도 새지 않는다**
  (27b §10 **2단계**. 사용자가 법·세무 확인과 PG 계약이 끝났다고 알렸다).
  코어가 하는 일은 **자르는 것**이다 — `trimForPreview` 는 지울 것을 세지
  않고 **남길 것만** 센다(새 칸이 늘어도 기본이 '안 내보낸다'). 네 길이
  `openWhere()` 한 줄을 쓰고, 검색은 유료 맵만 2레벨 색인
  (`preview_text`)을 훑어 **스무고개**를 막는다. 값(`price_krw`)은
  코어에, 거래는 pro 에. 문서 48항목 + 단위 37항목 PASS, 되돌려 깨뜨리기
  두 번(14건·3건 FAIL). **아직 아무도 살 수 없다** — `map-sales` 가 꺼져
  있어 값 칸이 그려지지 않는다(일부러). 화면 쪽은 e2e295(17항목) —
  띠가 **무엇이 빠졌는지**와 **왜 못 사는지**를 말한다.
  문서: 27b §0 · api-spec.
- 2026-09-21 (243차): **e2e291 ⑧⑨ — 미니맵 고정 패널 · 창 모드 · 열 때 100%**.
  사용자 보고 "미니맵 창과 표시창이 너무 작다"(2,808 노드 진행트리에서 폭
  30px 띠) + "열 때는 100% 로". 패널은 항상 창의 24%×36%, 표시창 최소
  60×45 를 보장하고 맵이 안 들어가면 화면 주변만 보이는 창 모드
  (`minimapGeometry(nodeBounds, view, panelW, panelH, prev, freeze)`). 여는
  순간 100% + 중앙 유지. 브라우저 26항목 + 단위 29항목 PASS.
- 2026-09-21 (242차): **e2e293 — 문서함 ↻ 새로고침**. "내 문서" 다음 버튼이
  `load()` 를 다시 불러 폴더·내 맵·공유받은 맵을 한 번씩 더 읽는다. 읽는
  동안 잠금. 브라우저 9항목 PASS.
- 2026-09-21 (241차): **e2e292 — ChatGPT 에서 MCP 맵 도구 쓰기 + 도구
  힌트(`annotations`)**. 사용자 질문 둘("ChatGPT 로도 되나" · "어떻게
  설정하나"). 답은 "된다 — 개발자 모드의 커스텀 MCP 커넥터, OAuth 로
  claude.ai 와 같은 길". 서버에 빈 것은 `readOnlyHint` 뿐이라 여덟 도구에
  힌트를 달고 단위 6항목을 더했다(전체 41 PASS; Codex P2 로 `check_items` 도 파괴적으로). 실제 ChatGPT 화면 확인은
  사용자 몫(유료 요금제). 문서: mcp-connector §12(+§8-3 닫음 · §9.2 ②-E) ·
  user-guide 12 §2-D · api-spec 40a.
- 2026-09-21 (240차): **e2e291 — 미니맵**. 우하단 패널(`Minimap.tsx`)에
  배치 노드를 자리·색만 사각형으로, 보이는 영역을 캔버스 창 px ÷ 배율로
  사각형화(`minimapMath.ts`). 끌기 = 실시간 pan, 빈 곳 클릭 = 그 자리 중앙.
  상태바 100% 아이콘 다음 버튼 · `Alt+M`/`Alt+H`(`H` 단독 Pan 은 그대로).
  브라우저 15항목 + 단위 18항목 PASS.
- 2026-09-21 (239차): **e2e290 — MCP 도구 둘: GitHub 저장소 문서 → 새 맵
  (`import_github_docs`) · 저장소 변경 반영(`update_map_from_github`, 노드
  단위 — 맵 전체·폴더·문서·문서 안 절)**. 사용자 요청. 순수 로직 81항목
  단위 시험을 `test:mcp` 에 넣고, JSON-RPC 시험의 "삭제·수정 도구 없음" 에
  이 도구 하나를 예외로 못 박았다(§2-3 둘째 예외 — 자기가 만든 노드만,
  사용자 노드·노트 보존, 히스토리 버전). 실제 GitHub·Claude 대화 확인은
  dev 배포 뒤 사용자 몫. 문서: mcp-connector §9.14 · user-guide 12 ·
  api-spec 40a · `.env.example` GITHUB_TOKEN.
- 2026-09-21 (238차): **e2e289 — Pan 모드에서 노드를 고를 수 없던 것 +
  [모두 접기]가 가지를 통째로 닫지 않던 것** (237차 후속, 사용자 보고 둘).
  뿌리는 **포인터 캡처 하나**였다 — Pan 모드에서 누르는 즉시 캡처하니
  `click` 이 `<svg>` 로 가서 선택이 풀렸고, 그 탓에 아웃라인 동기화도
  ＋/− 의 "선택한 노드만" 도 함께 죽어 보였다. 이제 **움직인 뒤에만**
  잡는다. 막는 것은 끌어 옮기는 것 하나뿐이다. 그리고 `collapseSubtree` 가
  **고른 노드 자신까지** 접는다(2026-09-08 결정을 사용자가 뒤집었다 —
  `Alt+-` 도 같이 바뀐다). 문서 19항목 + 단위 9항목 PASS.
  문서: 10-canvas §6.5 · §21.2-A · 사용자 가이드 04.
- 2026-09-21 (237차): **e2e288 — Pan 모드에서 노드가 딸려 오던 것 +
  [모두 펼치기·접기] 범위를 선택에 맞춘다**. Pan 모드는 이제 화면만 옮긴다
  (2026-07 결정을 사용자가 뒤집었다 — 그때는 모드 표시가 없었다). ＋/− 는
  선택이 없으면 맵 전체, 노드를 고르면 그 아래만이고 **중심 선택은 전체와
  같다**. 판정은 `utils/expandScope.ts` 한 곳에 두어 맵 툴바와 아웃라인이
  같은 셈을 쓴다. ⊞/⊟ 전용 단추는 없앴다. 문서 17항목 + 단위 13항목 PASS.
  문서: 10-canvas §6.5 · §21.2-A.
- 2026-09-21 (236차): **e2e287 — 퍼블리싱 창이 화면보다 길 때 X 가 화면
  밖으로 밀려 있던 것**. × 는 있었고 **보이지 않았을 뿐**이다 — 세로 가운데
  정렬 + `position: fixed` 라 넘친 위쪽(제목·×)에 닿을 길이 없었다(화면 900 에서
  × top −26). `DialogXButton` 만 옮기고 `maxHeight`+본문 스크롤을 안 옮긴 것이
  뿌리다. 패널을 화면 안에 묶고 본문만 굴린다. 다섯 높이로 21항목 PASS.
  문서: coding-conventions §5-1-7 에 "× 만 옮기면 절반만 옮긴 것" 으로 규칙화.
- 2026-09-21 (235차): **e2e286 — DB 백업을 NAS 로 (`OFFSITE_DIR`)**.
  사용자 결정(첨부와 다른 NAS hng2 의 `hng2/easymindmap_db_backup`, dev → 운영 전환 시 운영만).
  표식 파일로 마운트 빠짐을 잡고, `cp → cmp → mv` 로 사본을 검증, NAS
  보관은 60일. 가짜 docker 27 → **39항목**. 런북 §2.1 에 NAS 설정과
  **복원 리허설**(빈 PG + 격리 GoTrue 로 로그인까지, 운영 방식 포함)을
  적었다 — 실물 실행은 아직.

- 2026-09-21 (234차): **e2e285 — 미리보기가 왜 실패했는지 화면이 말한다**.
  "여전히 안 된다" 는 보고를 받고도 원인을 좁힐 근거가 화면에 없었다 —
  `catch {}` 가 이유를 버리고 있었다. 살리는 것과 말해 주는 것은 다른
  일이다. 서버가 말한 이유를 안내와 대화상자 양쪽에 남기고, 실패의 범위
  (퍼블리싱·지식창고는 그대로)까지 적는다. 문서 조회를 503 으로 막아
  11항목 PASS. 문서: 27a §2.2.3.
  ★ 이날 함께 확인한 것 — 배포본(`pro-dev`)의 번들이 **09-19 23:57 그대로**여서
  #523·#524 가 실려 있지 않았다. `dev-server-coolify.md` §8 의 「30초 확인」이
  그대로 들어맞는 자리다(코어 SHA 를 올리고 pro 에서 재배포해야 한다).
- 2026-09-21 (233차): **e2e284 — 지식창고는 체크가 아니라 단추로 반영한다**.
  대화상자의 다른 것들은 누르면 곧 일어나는 단추인데 체크만 예약처럼 보여,
  저자가 "닫기를 눌러야 올라가나" 를 물어야 했다. 더 중요한 것은 진열이
  **실루엣이 함께 나가는 일**이라는 점이다 — 그림을 보고 나서 누를 자리가
  있어야 한다. 체크는 뜻, 반영은 [올리기]/[내리기] 단추. 그냥 닫으면 아무
  일도 일어나지 않는다(안전한 쪽이 기본값). 서버 상태로 가려 21항목 PASS.
  문서: 27a §0.4.
- 2026-09-21 (232차): **e2e283 — 퍼블리싱 미리보기가 엉뚱한 맵을 그리던 것**.
  `uploadPreview` 가 편집기에 열린 맵으로 실루엣을 그려, 문서함에서 연 맵의
  카드에 **다른 맵**(빈 맵이면 중심 하나)이 올라갔다. 카드에는 서버가 센
  `111노드` 가 함께 적혀 그림과 숫자가 대놓고 어긋났다. 편집기 맵일 때만
  스토어를 쓰고 아니면 `getDocument` 로 그 맵을 받는다. 접힌 맵이 작게
  그려지던 것도 함께 고쳤다(`expandAll` — 접기는 화면 상태다). 올라간 PNG 의
  잉크를 재어 14항목 PASS, 되돌려 8건 FAIL 로 증상 재현. 문서: 27a §2.2.
- 2026-09-19 (231차): **e2e282 — 노드 노트 표 블록을 격자 선택 + 표 팝업으로**.
  `+표` 가 textarea 대신 `TableGridPicker`(사이드바 안, `anchor="right"`) →
  `TableDialog` 를 열고, 표 블록은 `NoteTableView` 로 그려 ✎/더블클릭으로
  고친다. 저장 형식은 그대로(`noteTableFromMd`/`noteTableToMd`) — 뷰어·
  내보내기·불러오기 무변경. 브라우저 16항목 + 단위 12항목 PASS.
- 2026-09-19 (230차): **e2e281 ⑨ — 흰 노드에서 뜬 붓이 색 가지를 흰색으로**.
  사용자 보고 "배경색이 흰색은 적용이 안 된다". 기본 흰색은 `style.fillColor`
  가 아니라 colorKey 부재 + 깊이(`resolveNodeColors`)에서 나오므로 붓에
  아무것도 담기지 않았다. `snapshotNodeStyle(node, depth)` 가 colorKey 없는
  원본에 레벨 기본 계열(1레벨 `l1A`, 그 아래 `l2`)을 채운다. 브라우저 27항목
  + 단위 25항목 PASS · 되돌리면 ⑨ FAIL.
- 2026-09-19 (229차): **e2e281 — 스타일 복사(붓)**. 우상단 툴바 노드
  그룹에 붓 버튼. 선택 노드의 `style`(fontSize 제외)·`textAlign`·`colorKey`
  를 그 순간 떠서 붓에 담고, 노드 클릭/러버밴드로 **통째로** 입힌다(원본에
  없는 항목은 지워져 같은 겉모습). 커서 옆 붓 칩은 컨테이너 기준 좌표로
  따라다니고 `pointer-events: none`. ESC 는 붓만 내려놓고 선택은 둔다.
  브라우저 23항목 + 단위 17항목 PASS.
- 2026-09-19 (228차): **e2e280 — 지식창고에서 맵을 새 탭으로 열고 그 탭을
  닫는다**. 사용자 지적대로 같은 탭에서 열려 목록(검색어·불러 둔 줄)이 사라지고
  돌아갈 자리가 브라우저 뒤로가기뿐이었다. 카드를 `target=_blank`(+`noopener`,
  `noreferrer` 는 아니다)로 열고, 뷰어 위에 `[← 지식창고] [✕ 닫기]` 막대를 둔다.
  ★ 막대는 **뒤로 갈 곳이 없는 탭에만** 그린다(`viewerChrome.ts`) — 블로그에서
  같은 탭으로 온 사람에게는 브라우저가 이미 길을 준다. 운영과 같은 2단 nginx 에
  진짜 빌드본으로 27항목 PASS. 문서: 27a-paid-publish §0.4.
- 2026-09-18 (227차): **e2e279 — HTML 뷰어, 중심을 접었다 펴면 배치가 바뀌던
  것**. 접기 칩을 누르면 `DYN` 이 영영 켜져 구운 좌표로 돌아오지 않았고, 재배치
  기준이 옛 `root.layoutType` 이라 진행트리가 트리·오른쪽으로 놓였다. 내보낼
  때의 접힘 상태와 비교해 같으면 구운 좌표를 다시 쓰고, 첫 중심 기준은
  `mapLayout` 을 먼저 본다. 사용자 파일을 크로미움으로 원본·고친 뷰어 비교
  (루트 접기→펼치기 · 모두 접기→모두 펼치기 · 상단 표시). 문서: 20-export 뷰어 표.
- 2026-09-18 (226차): **e2e278 — 간격 배율 × 진행트리, 중심 연결선이 여러
  줄로 갈라지던 것**. 사용자 보고(진행트리·151노드·세로 115%)를 HTML
  내보내기의 구운 좌표로 재현했다. `applySpacing` 이 세로 배율을 중심점에
  곱해 윗변 정렬 행의 형제 윗변이 벌어진 것이 원인 — 여러 중심주제
  배포와는 무관(직전 엔진도 같은 입력에 6줄). 부모 배치가 윗변 정렬 행이면
  윗변을 늘리도록 고치고 단위 19항목을 CI `test:unit` 에 넣었다. 뷰어가
  첫 중심의 연결선 모양을 옛 `root.layoutType` 으로 고르던 것도 편집기
  맵 레이아웃으로 통일. 문서: 08-layout §6.8.1.
- 2026-09-18 (225차): **e2e277 — 지식창고 올리기**. 사용자가 *"퍼블리싱과
  지식창고가 같은 개념 아니냐"* 고 물어 **두 기능의 뜻을 갈랐다**: 퍼블리싱은
  *주소를 만드는* 것(비공개 ↔ **링크 공개**), 지식창고는 *불특정 다수에게
  공개하는* 것(무료/유료). 그래서 화면에서 "무료공개" 를 **"링크 공개"** 로
  바꿨다(DB 값은 그대로). 저자가 켜는 자리를 둘 만들었다 — 문서함 행의 📚
  토글(퍼블리싱된 맵에는 **공유·폴더 이동 대신**)과 퍼블리싱 대화상자의 체크
  한 줄. `listed:true` 하나로 **등록·공개까지 서버가 해 준다** — 전에는
  "먼저 퍼블리싱해 주세요" 로 돌려보냈는데 그건 내부 순서를 외우게 하는
  것이었다. 진짜 PG + API **30항목**, 진짜 크로미움 **24항목** PASS,
  등록·공개 블록을 빼면 15 FAIL.

- 2026-09-17 (224차): **e2e276 — 표 셀 안 `\|` 를 GFM 이스케이프로**. 사용자
  요청 → 공용 splitPipeCells/escapePipe · 뷰어·노트·복사·mmd 파서까지 → 프런트 +3 ·
  파서 +5 · 브라우저 +2 → 가이드 03·markdown-export·rich-node-content.
- 2026-09-18 (223차): **e2e275 — DB 백업 확인 단계의 거짓 실패**. dev 에
  백업 cron 을 처음 거는 날 손으로 돌린 첫 실행이 "'gotrue' 이 백업 파일
  안에 없습니다" 로 끝났다. `grep -q` 가 첫 일치에서 끝나 gzip 이
  SIGPIPE 로 죽고 `pipefail` 이 실패로 본 것 — 가짜 시험(40KB)은 파이프
  버퍼 안이라 못 잡았다. `grep -c` 로 고치고 3MB 덤프 시험 ⑨ 3항목을
  더했다(24 → 27). 옛 스크립트는 ⑨ 3건 FAIL.

- 2026-09-17 (222차): **e2e274 — 표 GFM 열 정렬**. 사용자 요청(정렬 콜론 반영 +
  팝업 열 정렬 버튼) → 파서·팝업·캔버스·아웃라인·HTML 뷰어·mmd 파서/직렬화 →
  파서 단위 9 + 프런트 6 + 브라우저 4 → 가이드 03·markdown-export·emm-spec.
- 2026-09-18 (221차): **e2e273 — 팝업의 닫기 × 전수 확인**. 사용자가
  "규칙에 넣었는데 아직 반영 안 된 팝업이 있다" 고 지적해 **전부 세어
  봤다** — `DialogFrame` 을 쓰는 것은 `UserMenu` 하나뿐이었고 × 가 없는
  팝업이 **여덟**이었다(퍼블리싱·맵 저장·폴더 고르기·다중 추가·코드·표·
  저장 안 됨 경고·상세 정보 카드). `DialogXButton` 을 한 벌로 뽑아 여덟
  곳이 같은 × 를 쓰게 했다. 진짜 vite + 크로미움 **31항목 PASS**,
  한 줄 지우면 FAIL. **상세 정보 카드가 잘리던 것**도 같이 고쳤다 —
  높이를 250 으로 추측하던 셈을 실제 측정 + `popupPosition.ts`(단위
  14항목)로 바꿨다. 여섯 팝업의 `DialogFrame` 이관은 **남은 빚**으로
  적었다.

- 2026-09-17 (220차): **e2e271 보강 — 표 팝업의 행·열 버튼을 커서 셀 기준으로**
  (사용자 요청: +행=커서 행 아래 · −행=커서 행 · +열=커서 열 오른쪽 · −열=커서
  열). 브라우저 6항목 추가(19), 가이드 03 문구·캡처 갱신.
- 2026-09-17 (219차): **e2e272 — 헬스 감시 판정을 jq 로**. `health-watch.sh`
  가 `/v1/health` 의 `status` 를 문자열 grep 이 아니라 `jq -r .status` 로
  읽는다(jq 가 없으면 공백 허용 grep 폴백). 가짜 엔드포인트로 jq 있음 10 ·
  없음 8 항목 확인, 옛 스크립트는 공백 JSON 을 degraded 로, 중첩 `status`
  를 ok 로 잘못 봤다. 런북 §2.2 설치 절에 `apt-get install jq` 추가.

- 2026-09-17 (218차): **e2e271 — 노드 표 삽입·수정 팝업**. 사용자 요청(툴바에 표
  아이콘 · 10×10 격자 · 코드 팝업 같은 표 팝업 · MD 원문 보기 토글) → TableDialog
  + 격자 선택기 + 맵/아웃라인/리치 HTML 연결 → 단위 15 + 브라우저 13 → 가이드 03
  캡처 7장(표 4 · 코드 팝업 2 · 툴바 재촬영) → rich-node-content P5.
- 2026-09-17 (217차): **e2e270 — 지식창고 검색(이름 + 맵 내용)**. 사용자
  요청으로 `/library` 에 검색창을 붙였다. 문서함과 **같은 색인**
  (`map_documents.search_text`)을 써서 이름에 없어도 **맵 안의 노드·노트·
  태그**에 있으면 찾고, 내용이 맞은 것만 `내용 N건` 으로 알린다. `?q=` 가
  주소에 남아 찾은 결과를 그대로 나눠 줄 수 있다. 진짜 PG + 빌드본 API +
  진짜 nginx + 크로미움으로 **99항목 PASS**, `q` 를 무시하게 되돌리면
  16 FAIL. 원래 있던 버그 둘을 함께 고쳤다 — **NUL 한 글자로 500**(문서함
  검색도 같았다. 다듬는 규칙을 `common/search-term.ts` 한 벌로 모았다)과
  **휴대폰에서 글이 화면 끝에 붙는 것**(`.wrap` 과 겹쳐 쓴 칸이 좌우 여백을
  지우고 있었다 — 다섯 화면 전부).
  문서: api-spec `GET /published` · 27a §0.4 ⑵·⑶ · `apps/site/README.md`

- 2026-09-16 (216차): **e2e269 — 여러 중심주제 3단계**. 아웃라인(중심마다
  최상위 행)·검색·칸반(모든 중심의 가지 = 컬럼)·HTML 뷰어(`centers` 뿌리
  배열 + `ROOTS()`)·MCP(`findByPath` 중심 이름/`id:`/"중심 > 가지",
  `appendSubtree`·`checkItems`·`create_map` 중심 인식) + 파서 A-1 ②(`#` 없는
  문서의 최상위 항목 → 중심, `rootSeen` 은 어느 `#` 든) → 파서 48 + 코퍼스
  15/15 → emm-spec §3.1 · markdown-export · 21-import · 08-layout §23.2 ·
  mcp-connector.
- 2026-09-15 (215차): **e2e268 — 여러 중심주제 2단계(편집)**. 스토어를
  "중심 하나를 보는 창"(`centerOfNode`/`withCenter`/`mapAllBranches`/
  `extractFromMap`)으로 재작성해 추가·형제·상위·삭제·이동이 어느 중심에서든
  (중심을 건너서도) 돈다. 새 액션 `addCenter`·`setCenterPos`·
  `mergeCentersInto`·`promoteToCenter`. 캔버스: 둘째 이후 중심 루트 드래그 =
  자리 옮기기(`pos`). 툴바 [중심] 그룹 3버튼. → 단위 81 + 회귀 25 →
  08-layout §23.1 · 10-canvas §21.2 · emm-spec §3.1. (처음 e2e267·213차로
  적었으나 #492 가 먼저 가져가 268·214차로 옮김 — 커밋 5f2dc7c 메시지의
  e2e267 은 이 항목이다.)
- 2026-09-17 (215차): **용어 통일 2 — 화면 문구·AI 지시문·홈페이지도 mmd**
  (사용자 요청). 프런트 AI 탭·AI 설정·웹 AI 패널·계정 메뉴 문구, 기본 시스템
  프롬프트(v4.3 — 옛 기본값은 `EMM_SYSTEM_PROMPT_PREVIOUS` 에 넣어 저장된 기본값을
  자동 승격)·확장 지시·웹 AI 붙여넣기 지시, API MCP 도구 설명, 홈페이지
  `/emm` → `/mmd`(옛 주소 유지)와 선언 블록 설명(메타데이터 폐기 반영). 가이드 07
  캡처 2장 재생성. 검증: 프런트 tsc·test:unit, API build·test:mcp, 사이트 tsc·vite
  build 통과. 코드 주석·`EMM_*` 상수·`EMM-NODES`·이전 기본 프롬프트 본문은 그대로.
- 2026-09-15 (214차): **용어 통일 — 형식 이름 EMM → mmd(Mindmap Markdown), emm 은
  EasyMindMap 의 준말** (사용자 결정, 문서만). docs·README·CLAUDE.md 의 대문자
  EMM 236곳 중 형식을 뜻하는 것을 mmd 로(조사 은/을/이/으로 → 는/를/가/로),
  `EMM-NODES`·`EMM_*` 환경 변수·CI 잡 이름·파일 이름·코드 식별자는 그대로.
  규칙은 `glossary.md` §3 · CLAUDE.md §1. 시험 없음(문서만).
- 2026-09-15 (213차): **e2e267 — 홈페이지 기능·AI 메뉴**. 사용자 요청으로
  홈 문구에 AI 를 넣고(`AI 와 나눈 생각이, 그대로 한 장의 지도가 됩니다`),
  특장점 6장을 **데이터(`content/features.ts`)로** 빼 늘리기 쉽게 했으며,
  `/function`(기능 6묶음 30항목)과 `/ai`(사상 넷 · 도구 여섯 · 붙이는 두
  갈래)를 새로 만들었다. **AI 를 따로 뺀 이유**는 "둘 중 뭘 고르나" 라는
  물음의 답이 — **고르는 것은 클라이언트다** — 기능 목록 한 줄로는 전달되지
  않기 때문이다. 진짜 nginx + 빌드본 + 크로미움으로 **43항목 PASS**,
  `App.tsx` 의 `'/ai'` 줄만 빼면 10 FAIL(되돌려 깨지는 것 확인).
  문서: 27a §0.4 ⑵ · `apps/site/README.md` · mcp-connector §9.2.1(역참조)

- 2026-09-15 (212차): **e2e266 — 여러 중심주제 1단계**. mmd 표준 세션
  결정대로 두 번째 `#` 를 **새 중심주제**로 읽는다(h1Mode 폐기). 모델
  `SampleMap.centers[]`(`{root, branches, pos?}`) · 파서(`startCenter`) ·
  직렬화(중심마다 `# 제목`) · `countMapNodes`/inline 순회 · 레이아웃 엔진
  `computeCenterLayout` 중심마다 배치 + 자동 배치(앞 테두리 오른쪽
  `CENTER_GAP` 160) · 스토어 find/depth/parent/index/mutate 중심 인식 ·
  불러오기 되잇기 순회 → 단위 31 + 코퍼스 14/14 → 문서 6곳 · `sync:emm`.
  남은 것(2단계): 중심 추가·삭제·드래그(`pos`) · 노드 추가/삭제/이동 ·
  아웃라인·검색·HTML 뷰어·MCP 의 둘째 중심 · 견출 없는 문서의 최상위
  항목 → 중심("하나로 묶기" 와 함께).
- 2026-09-15 (211차): **e2e265 — MD 메타데이터 주석 폐기**. 사용자 결정(1안)
  → 내보내기는 ```emm 선언(맵 ID·레벨별 layout/shape/font)만, 불러오기는
  본문 + 선언(enrich 제거), 파서에 📎 첨부 줄·files/ 사진·emm 노트 건너뛰기
  → 단위 22 + 프런트 16(재작성) → 스펙·문서 12곳 폐기 표기 · 프롬프트 §2.5
  → `sync:emm`.
- 2026-09-15 (210차): **e2e264 — 홈페이지 내용**. 소개(`/`) · **mmd 표준
  소개**(`/emm`) · **지식창고**(`/library`) 셋을 채웠다. **내용을 지어내지
  않았다** — `product-highlights.md` 와 `emm-spec.md` §1 에서 그대로 옮기고
  비교표에는 **출처를 화면에 적었다**. 메뉴 이름은 사용자 제안대로
  **지식창고**로 정했다(`퍼블리싱맵` 은 내부 용어, `마켓` 은 무료뿐인 지금
  값부터 연상시킨다). 진짜 nginx + 빌드본 + 크로미움 **15항목**, 콘솔 오류 0,
  **390px 에서 가로 스크롤 0**(비교표를 제 상자 안에서 구르게 했다).
- 2026-09-15 (209차): **e2e263 — 여러 줄 노드·블록 노드 MD 왕복**. 사용자
  지적(줄바꿈·인용문 표시 소실, 코드 노드가 왕복마다 깊어짐) → 직렬화
  `splitNodeBody`(제목 첫 줄 + `>` 나머지, 잎 블록 노드는 라벨 없이) →
  단위 19 + 프런트 4 → 문서(markdown-export §2) → `sync:emm`.
- 2026-09-15 (208차): **e2e262 — 리스트 항목 MD 왕복**. 사용자가 내보낸
  파일을 다시 불러온 화면에서 `- 항목` 이 `###` 견출로 바뀐 것을 지적 →
  파서 `mdForm: 'list'` 표시 + 직렬화 리스트 모드(하위 강제·견출 뒤 형제는
  견출) → 단위 19 + 프런트 왕복 4 → 문서(markdown-export §1.2·§2 ·
  emm-spec §4.3) → 적합성 스냅숏 갱신(`mdForm` 추가만) → `sync:emm`.
- 2026-09-15 (207차): **e2e261 — 빈 노드 MD 왕복**. 사용자 요청서(첨부)
  대로 재현 → 파서·직렬화·선언 파서 수정 → 단위 13 + 프런트 왕복 8 →
  문서(emm-spec · markdown-export) → `sync:emm`. 되돌리면 11 FAIL. 프런트
  시험은 Vite SSR 러너(`scripts/run-vite-test.mjs`)로 돈다 — tsx 가
  `import.meta.env` 를 모르기 때문이다.
- 2026-09-14 (206차): **문서 — 가이드 11 소유권 넘기기 캡처 연결 (사용자
  캡처)**. 유료 모듈 화면이라 사용자가 운영에서 찍어 `assets/` 에 직접
  올렸다(`961c4cc`). **실제 참여자 두 명의 이름·이메일이 찍혀 있어 모자이크
  처리**한 뒤 연결했다 — 공개 저장소다. 원본은 그 업로드 커밋의 이력에
  남아 있다(이력 재작성은 파괴적이라 하지 않았다 — 사용자에게 알렸다).
  **문서 어긋남 수정** — 11.10 의 경로 "맵 설정 → 소유권 넘기기" 는 실제
  화면(툴바 [공유] → 맵 공유 대화상자 → 참여자 줄의 [소유권 넘기기] →
  [넘기기 제안])과 달라 고쳤다. 그 아래 ASCII 그림("자동 버전은 넘어가지
  않습니다")은 화면 문구("버전·첨부가 모두 함께 넘어갑니다")와 상충하는데
  유료 모듈 코드를 볼 수 없어 **손대지 않고 사용자에게 물었다**. 이로써
  사용자 가이드의 스크린샷 TODO 는 **0개**다.
- 2026-09-14 (205차): **문서 — 가이드 07·08·11 스크린샷 7자리(그림 8장) +
  못 만드는 1자리 명시**. `guide07.mjs`(AI 제공사 HTTP 를 스텁 — 그 뒤의
  mmd 파싱·확인·삽입은 진짜 코드) · `guide08.mjs`(뷰어는 실제
  `buildStandaloneHtml` 로 만든 HTML 을 열어 찍음) · `guide11.mjs`(서버 맵
  link + `/versions`·`prune-preview` 스텁). **코드 확인** ⓐ 생성 결과 →
  [선택 노드에 삽입] → 패널 옆 확인 창 → 반영, 문서 그대로 ⓑ **확장은
  `window.confirm`** 으로 묻는다(패널 확인 창이 아니다) — 캡처엔 안 찍혀
  가이드에 "브라우저 확인 창" 이라고 적었다 ⓒ 내보내기 메뉴·Local 파일
  불러오기(MD 블록 배치 옵션 · HTML · ZIP)·뷰어 헤더 도구가 문서와 일치.
  **함정** ⓐ AI 설정 대화상자에 넣은 anthropic 예시 키가 남으면 우선순위
  1순위라 anthropic 으로 가서 스텁을 안 탄다 — 캡처 뒤 지운다 ⓑ 내보내기
  버튼에는 testid 가 없고 `export-menu` 는 펼쳐진 목록이다 ⓒ `loadMap({
  serverMapId })` 만으로는 `cloudStore` 가 안 묶인다 — `link()` 를 따로
  부른다 ⓓ prune-preview 스텁에 `expired/thinned/expiring` 배열이 없으면
  `HistoryPanel` 이 `.length` 에서 죽는다(스텁은 타입대로). **못 만든 것** —
  11 소유권 넘기기 화면은 `ProShareDialog` 가 유료 모듈이라(공개판은
  `pro/stub.tsx`) 이 저장소에서 렌더할 수 없다. 깨진 그림 링크는 지우고
  TODO 에 이유를 적었다. 가이드 01 의 `01-overview.png`, 11 의 두 그림처럼
  **없는 파일을 가리키던 링크**가 셋이었다 — 이제 남은 것은 소유권 하나다.
- 2026-09-14 (204차): **문서 — 가이드 04·05·06 스크린샷 8자리(그림 10장)**.
  `guide04.mjs` · `guide05-06.mjs`. 레이아웃 탭 · 접힌 노드 배지 · 아웃라인
  분할(줄 클릭 → 맵 노란 강조) · 모드 전환 버튼 + 아웃라인 전체 화면 ·
  노트·태그 탭 · T 배지 → 문단 노트 팝업 · 태그 필터(Tag 표시 토글) ·
  검색 결과 4건([노드]·[노트] 배지) · 결과 클릭 강조(노란 채움 + 붉은
  테두리). **코드 확인·발견** ⓐ 접힌 노드 배지는 `+N` 이 아니라 **숫자만**
  (`CollapseControl` 이 `String(count)`) — 가이드 04 의 "숫자 배지(+N)" 를
  "숫자 배지(예: 8)" 로 고쳤다 ⓑ 그 배지는 **노드를 선택하면 `+` 인디케이터에
  가려진다**(같은 자리) — 캡처는 선택을 풀고 마우스만 올려 찍었고, 가이드에
  "마우스를 올리면 같은 자리가 토글" 을 적었다 ⓒ 노트 배지의
  `data-node-ind` 는 kind(`note-paragraph`), `addNoteBlock` 의 type 은
  `NOTE_KIND_META[kind].blockType`(`paragraph`) — 둘이 달라 첫 시도에 노트가
  안 생겼다(README 함정에 추가할 것). e2e 는 늘리지 않았다.
- 2026-09-14 (203차): **문서 — 가이드 01·02 스크린샷 5자리(그림 6장)**
  (사용자: "01 부터 순서대로 다 채워라"). `guide01-02.mjs` — **인증 모드**
  (세션·API 스텁, `lib.mjs` 의 `authStubs`)로 띄워 샘플 맵을 열고 ①
  화면 구성 전체(툴바·레일·맵·상태바·맵 도구에 번호 배지 — 설명용이라고
  적음) ② 다크 토글 위치(링) + 다크 화면 ③ 문서함 **＋ 새 맵 ▾ ▸ 새 맵
  만들기** 직후 같은 자리의 "현재 맵을 닫고 진행할까요?" ④ `tpl-choose`
  템플릿 선택 카드 ⑤ 레일 템플릿 패널의 [등록]. **코드 확인** — 문서
  02 의 흐름(메뉴 자리에 확인 → 계속 → 템플릿 선택 → 건너뛰기 → 편집
  화면)이 그대로 재현됐다. **발견** — 가이드 01 이 가리키던
  `assets/01-overview.png` 은 **파일이 없었다**(깨진 링크) — 이번에 생겼다.
  **함정** — 첫 `requestFit` 은 사이드바가 자리 잡기 전에 돌아 맵 오른쪽이
  잘린다; `openSample` 에서 0.5초 뒤 한 번 더 건다. 번호 배지는 30px 로는
  문서 폭 720 에서 점으로 보여 44px 흰 테두리로 키웠다.
- 2026-09-13 (202차): **문서 — 가이드 03 남은 스크린샷 3자리 + 캡처를
  코드로 만드는 절차를 저장소에 남김** (사용자: "앞으로 캡처는 네가 다
  만들 수 있겠다 — 문서에 반영하라"). ⑴ **부분 강조 툴바** — 더블클릭
  편집 → `mark-toolbar` (B I S U H `{ }` ☑) 가 노드 위에 뜨는 장면, 글자
  구간을 골라 둔 상태. ⑵ **드래그 4장면** — `page.mouse` 로 4px 넘게 끌어
  하위(초록 테두리) · 뒤 형제(초록 바) · 방사형·양쪽 반대편(`flip-hint`
  "⬅ 놓으면 왼쪽으로 이동") · 다중 선택을 상위 자리로(`multi-drag-badge`
  "2개 이동" + `drop-parent-blocked` 주황 "상위로 붙이기는 1개만 가능").
  ⑶ **기사 붙여넣기** — `ClipboardEvent('paste')` 에 text/html(제목·문단·
  `data:` 사진·문단)을 실어 선택 노드에 보냈고, 새 하위 노드에 글→사진→글
  순서로 들어갔다(사진 1장 확인). **셋 다 코드 동작이 문서 설명과 일치**
  했다 — 가이드 03 의 스크린샷 TODO 는 0개다. **저장소에 남긴 것** —
  `apps/frontend/scripts/doc-shots/`(공용 `lib.mjs` + 장면별 스크립트 4 +
  `finish.py`)를 커밋 전에 **다시 돌려 18장이 그대로 나오는 것을 확인**했다.
  Playwright 는 전역 설치본을 `PLAYWRIGHT_MODULE` 로 가리킨다(번들 의존성에
  넣지 않는다). CLAUDE.md §4 에 "가이드 TODO(스크린샷) 는 내가 만든다" 를,
  assets README 에 그림↔스크립트 표를 적었다. **함정** — 첫 시도의 다중
  드래그는 2레벨 노드 옆이 아니라 1레벨 옆에 놓아 `flip` 배지가 잡혔다;
  상위 자리는 **2레벨 노드의 부모 쪽 변 안쪽 6~14px** 이다. e2e 는 늘리지
  않았다(캡처 스크립트가 문서 도구이고, 동작 확인은 그림으로 남는다).
- 2026-09-13 (201차): **문서 — 가이드 03 "노드 추가" 에 레이아웃별 `+` 버튼
  방향 그림 12장** (사용자 요청 · 196차 방식). 개발 모드 에디터를 vite +
  Playwright 로 띄워 스토어(`setLayoutType` · `setSelectedId` ·
  `requestCenterNode`)로 8개 레이아웃 × 노드 위치(중심 · 오른쪽/왼쪽 가지 ·
  축 위/축 아래)를 실제로 만들고, `[data-add-indicator]` 의 `<title>` 문구를
  각 `+` 옆에 라벨로 얹어 찍었다(툴팁은 브라우저 네이티브라 캡처에 안 찍힌다
  — 라벨은 설명용이라고 문서에 밝혔다). **문서가 곧 코드 확인이었다**
  (사용자 지적) — 12장면 모두 `NodeIndicators.tsx` 의 side 규칙(`right`/
  `left`/`down`/시간배치 축·스택)과 실제 배치가 **일치**했다. 칸반은
  `[data-node-id]` 가 0개라 `+` 버튼 자체가 없고, 자유 배치는 `right` 기본
  규칙이다. **가이드 결함 하나를 바로잡았다** — "노드에 마우스를 올리면
  나오는 `+`" 는 사실이 아니다: `Canvas.tsx` 는 **선택된** 노드에만
  `NodeIndicators` 를 그린다(`selectedNode && …`). 문구가 뜨는 것은 `+` 에
  마우스를 올렸을 때다. **함정** — 캔버스는 스크롤이 아니라 pan/scale 이라
  `scrollIntoView` 가 듣지 않는다; 검색 결과 클릭이 쓰는
  `requestCenterNode(id, 100)` 로 노드를 중앙에 놓아야 툴바·사이드바가
  안 찍힌다. e2e 는 늘리지 않았다(기존 동작을 그림으로 확인한 것이다).
- 2026-09-13 (200차): **e2e260 추가** — 배포 중 안내 배너(B20 ⑧ⓑ). 단위 11항목,
  브라우저 검증은 이 환경에서 못 했다(카탈로그 행에 적었다).
- 2026-09-13 (199차): **문서 — 가이드 12 스크린샷 셋에 테두리 + 크기 조정**
  (사용자 요청: "테두리를 넣고 문서 내용과 어울리게 줄여 달라"). GitHub 는
  `![]()` 에 크기를 못 주고 `style` 을 지우므로 **테두리는 PNG 자체에**
  (Pillow, 연회색 · 표시 배율로 나눠 화면 1px), **크기는 `<img width>`**
  (토큰 400 · 클라우드 환경 340 · 동의 480)로 했다. 동의 화면은 카드 주변
  베이지 여백이 넓어 480 으로 줄이면 카드가 작아져 **카드 기준 40px 만
  남기고 잘랐다**(1800×860 → 924×760). 세 그림을 본문 폭 960 의 HTML 로
  렌더해 Playwright 로 미리보기를 찍어 확인했다. 규칙은 `assets/README.md`
  에 적었다. e2e 는 늘리지 않았다.
- 2026-09-13 (198차): **문서 — 2-B 클라우드 환경 추가 대화상자 스크린샷**.
  가이드 12 의 마지막 `TODO(스크린샷)` 이다. claude.ai 화면이라 우리
  컴포넌트로 렌더할 수 없어 **사용자가 직접 캡처**했다(#475). 이 세션은
  GitHub 접근이 저장소 경로로만 열려 있어 **이슈 첨부(`user-attachments`)
  는 403 으로 못 받는다** — 사용자가 GitHub 웹의 [Upload files] 로
  `docs/user-guide/assets/mcp-cloud-env.png` 에 직접 커밋했고(로그인 안 된
  브라우저에서는 "Uploads are disabled" 가 뜬다), 여기서는 `main` 을 당겨
  그림을 확인(빈 대화상자 — 토큰·개인정보 없음)하고 §2-B 3번 아래에
  연결만 했다. 이로써 가이드 12 의 스크린샷 TODO 는 **0개**다.
  e2e 는 늘리지 않았다.
- 2026-09-13 (197차): **문서 — 1단계 토큰 발급 화면 스크린샷** (196차와 같은
  방식). 에디터 전체를 vite + Playwright 로 띄워 계정 메뉴 ▸ 🔌 AI 커넥터(MCP)
  ▸ 이름 입력 ▸ [발급] 까지 **실제로 눌러** 발급 직후 상태(주황 원문 상자 +
  [복사] · 목록에 새 토큰)를 `mcp-dialog` 요소만 잘라 찍었다. API 는 전부
  스텁이다(`/mcp-tokens` GET/POST 는 상태를 가진 스텁, 문서함·프로필·
  AI 설정은 빈 응답) — 그래서 토큰 값·이름·날짜는 **예시**이고 가이드에
  그렇게 적었다. 연결 주소는 `VITE_API_URL` 을 dev 주소로 줘서 실제
  배포와 같은 `https://api-dev.mindmap.ai.kr/v1/mcp` 가 찍혔다. **함정** —
  스텁 응답의 모양이 실제 타입과 다르면(`/folders` 를 `[]` 로 주자
  `folders is not iterable`) 문서함이 죽어 계정 메뉴까지 못 간다. 스텁은
  `apiClient.ts` 의 응답 타입을 보고 맞춰야 한다. 남은 TODO 스크린샷은
  `mcp-cloud-env.png`(claude.ai 클라우드 환경 대화상자) 하나 — 우리
  화면이 아니라 사용자가 직접 캡처해야 한다.
- 2026-09-13 (196차): **문서 — 2-C 동의 화면 스크린샷 + OAuth 경로 재확인**.
  사용자가 claude.ai 커넥터 `emm` 이 ⚠[다시 연결] 로 떨어진 것을 다시
  붙였고, 그 과정의 캡처("Claude 을(를) 연결할까요?")를 가이드에 넣어
  달라고 했다. **서버 쪽은 정상이었다** — 이 세션에서 curl 로 인가 서버
  메타데이터(issuer 절대 주소) · PRM(`scopes_supported:["email"]`) ·
  무토큰 401 의 `resource_metadata` · 동의 화면 번들 4가지를 찍어 확인했고,
  재연결 뒤 **그 OAuth 커넥터가 이 세션에도 붙어 `list_maps` 를 실제로
  불렀다**(내 맵 12개 · 공유받은 맵 1개, 도구 6개) — e2e248 이후 두 번째
  실측이다. **스크린샷은 대화에 붙인 이미지가 아니다** — 붙여 넣은 이미지는
  바이트를 꺼낼 수 없어, 저장소의 진짜 `OAuthConsentPage` 를 vite + Playwright
  로 띄워(인가 요청 조회만 `scope=email` 로 스텁, 계정은 `you@example.com`)
  같은 장면을 렌더했다. 실제 화면과 다른 점은 이메일 자리뿐이고, 사용자
  캡처에 없던 "앱 주소" 줄이 뜨지 않게 `client.uri` 를 비웠다(claude.ai 의
  DCR 도 안 보낸다). 가이드 §2-C 6단계에 넣고 "`이메일 주소` 하나만 보이면
  정상" 을 그림 아래 적었다. e2e 는 늘리지 않았다(문서 산출물이다).
- 2026-09-13 (195차): **e2e259 — 홈페이지 `apps/site`**. 사용자가 퍼블리싱맵
  목록을 **`www.easymindmap.org` 의 메뉴**로, 퍼블리싱된 맵도 **같은
  도메인**으로(B안) 정했다. 앱을 하나 더 만들되 **뷰어는 복제하지 않고**
  `/p/` 를 nginx 가 기존 앱으로 프록시한다 — 복제했다면 두 벌이 갈라지고,
  그것이 e2e255 에서 겪은 사고다. 진짜 nginx + 빌드본 dist + 크로미움으로
  **23항목**, 콘솔 오류 0. **함정 둘** — 번들 주소가 겹치는 것(`base` 로
  분리) · `alias` 와 `try_files` 를 함께 쓰면 안 된다는 것. **내 기대값이
  틀린 것 하나**(제목이 두 줄)와 **하네스 결함 하나**(alias 경로 미치환)도
  실측이 잡았다. CI 에 홈페이지 빌드 잡을 더했다.
- 2026-09-12 (194차): **e2e258 — 진열대 `listed` 칸 + 목록 API**. 사용자가
  퍼블리싱맵 목록을 **`www.easymindmap.org` 홈페이지 메뉴**로 만들기로
  정했다(`vision.md` 가 2026-08-09 에 이미 정해 둔 도메인 계획과 같다).
  서버부터 만들었다 — 칸 하나(**기본 FALSE**) · 켜고 끄는 라우트 · 비인증
  목록. **재는 것은 "안 새는가" 다**: 진열 안 함·비공개·등록취소·휴지통 맵
  넷을 거른다. 진짜 PG16 + 빌드본 API 3벌로 **23항목**, **되돌리면 9건이
  샌다**. 델타는 두 번 적용해도 안전하고 **11건 전부 `listed=f`** 로
  남는다. **`robots` 도 이제 갈린다** — 진열한 맵만 `index`.
  남은 것은 화면(홈페이지 앱 + 저자가 켜는 체크 한 줄)이다.
- 2026-09-12 (193차): **multer 취약점 4건 정리 — 버전만 올리면 안 막힌다**.
  Dependabot 이 `main` 에서 센 4건이 **전부 `multer` 하나**였다. `overrides` 로
  2.2.0 → 2.3.0 을 강제하고(`@nestjs/platform-express` 는 12.x 도 2.2.0 을
  고정한다), **2.3.0 이 손잡이만 주고 기본값은 `Infinity`** 라는 것을 재서
  확인해 `src/common/upload-limits.ts` 를 함께 넣었다. 2.2.0 에서 필드 이름
  한 줄로 **길이 1억짜리 배열**이 만들어지는 것을 직접 봤다. e2e257.
- 2026-09-12 (192차): **e2e256 — 소개가 목차가 아니라 첫 가지의 본문이었다**.
  사용자가 네이버 블로그에 붙여 본 캡처에서 드러났다. 가지의 **본문 전체**를
  이어 붙여 **첫 가지 하나가 180자를 다 먹었고**(가지 13개 중 한 개도 제대로
  안 보였다), 맵 이름의 꼬리(`-01`) 때문에 중심 주제가 **제목을 되풀이**했다.
  `headLine()`·`echoesTitle()` 로 고쳐 143자 목차가 됐다. 단위 **26항목**,
  **되돌리면 5 FAIL**, 시험 3개는 중심 주제로 옮겼다. **★ 코드로 못 고치는
  것을 확정했다** — 카카오톡은 큰 그림 카드에서 **소개를 아예 안 보여 준다**.
  같은 주소를 네이버에 붙이면 소개가 뜬다. **제목 길이를 의심해 접미를 떼려다
  하지 않았다** — 네이버가 같은 제목으로 보여 주므로 길이가 원인이 아니다.
- 2026-09-12 (191차): **e2e255 — 표가 노드 밖으로 삐져나왔다**. 사용자가
  퍼블리싱 링크를 열어 보고 캡처와 함께 알렸다(에디터는 멀쩡). **내보낸
  HTML 파일도 같은 코드라 똑같이 깨져 있었다** — 공개 뷰어와 내보내기는
  `buildStandaloneHtml` 하나를 쓴다. 표는 **상자 폭을 에디터가 굽고 격자는
  뷰어가 그리는데**, 뷰어가 셀을 **원문 그대로**(백틱·별표 포함) 재고
  그렸다. 진짜 크로미움으로 12항목, **되돌리면 그 표가 +44px 넘치고 마커
  보이는 셀 5개**. **이 파일에서 배운 것 둘** — 뷰어 코드는 문자열로 실려
  나가므로 **백틱도, 정규식의 유니코드 이스케이프도 못 쓴다**(둘 다 실제로
  당했다). **내가 세 번 틀렸고 셋 다 실측이 잡았다**(백틱·이스케이프·고정폭
  글꼴). 측정 지표와 에디터 기준값도 각각 한 번씩 틀렸다.
- 2026-09-12 (190차): **e2e254 — 카드는 떴는데 소개가 안 보였다**. e2e253 로
  압축을 고치자 카드가 떴지만(사용자가 카카오톡에서 실물 확인) **소개 줄이
  없었다.** `og:description` 에 **줄바꿈이 그대로** 남고 `**굵게**` 의 별표까지
  실려 있었다 — 노드 글은 사용자가 쓴 **마크다운**인데 다듬지 않고 넣었다.
  `oneLine()` 으로 기호를 걷어내고 모든 공백을 하나로 접는다. 단위 **17항목**,
  **되돌리면 9 FAIL**, CI 에 `test:og` 를 넣었다. 기울임은 일부러 두었다(곱셈
  기호를 잘못 지울 위험). **카카오톡이 줄바꿈 때문에 감췄는지는 단정하지
  않았다** — 그쪽 파서를 볼 수 없다. 줄바꿈·기호가 카드에 부적절한 것은
  그와 무관하게 참이라 고쳤다.
- 2026-09-11 (189차): **e2e253 — 링크 카드가 통째로 깨져 있었다**. 사용자가
  준 퍼블리싱 주소로 크롤러가 받는 HTML 을 재 보니 `<head>` 안에 **gzip
  바이너리**가 박혀 있었다(`og:title` 0개). nginx 가 클라이언트의
  `Accept-Encoding` 을 SSI 서브요청에 그대로 넘기고, 받은 바이트를 **풀지
  않고** 끼워 넣는다 — 크롤러는 거의 전부 `gzip` 을 보낸다.
  `proxy_set_header Accept-Encoding "";` 한 줄. 진짜 nginx 로 11항목,
  **되돌리면 gzip 두 경우가 FAIL**. **e2e221 이 놓친 이유가 교훈이다** —
  `curl` 은 `--compressed` 없이는 `Accept-Encoding` 을 안 보낸다. 시험이
  크롤러처럼 굴지 않으면 크롤러가 겪는 것을 못 본다. **검증에서 겪은 것** —
  설정을 줄 번호로 떼어 내 블록이 잘렸고 reload 가 실패해 **nginx 가 옛
  설정을 돌린 채 "되돌려도 통과" 라는 가짜 결과**를 냈다. 표식 + 중괄호
  균형 검사로 막았다. `API_ORIGIN` 이 제대로 들어가 있다는 것도 확정됐다.
- 2026-09-11 (188차): **문서 — 마지막 참가자가 빠지면 단독맵으로**(유료
  pro-e2e25, 사용자 결정 "자동 되돌림"). collaboration/29 §2.1 · user-guide
  08. 코어 코드 변경 없음 — 방이 없을 때만 즉시, 있으면 방이 내려갈 때.
- 2026-09-11 (187차): **e2e252 — 경로 D 재확인 · 401 세 갈래 실측 · C·D
  차이를 사용자 말로**. 사용자가 "내가 해야 할 ACTION 이 정확히 무엇인지
  모르겠다" 고 물었다. 원인은 **두 세션이 서로 다른 접속 경로(C=OAuth,
  D=PAT)를 각각 뚫고 있었는데 그 구분을 사용자에게 말해 주지 않은 것**이다.
  운영 서버에 직접 때려 넷을 재고(자리표시·없는 토큰·헤더 없음이 **서로
  다른 문장**을 준다 · PRM 에 `openid` 없음), 사용자가 새 세션에서 맵 목록을
  확인했다. **문서가 산출물** — 가이드에 §어느 방법을 고르나(비교표·장단점),
  2-B 에 세 조각 그림과 401 원인 표, mcp-connector §9.2.1. **도구 수를 6으로
  현행화**하되 과거 실측 기록의 "5개" 는 그날 맞는 수라 두었다. **두 가지를
  바로잡았다** — ①"C·D 중 고르면 된다"는 틀렸다(클라이언트가 정한다)
  ②`PUBLIC_APP_URL` 은 안 넣어도 된다(`X-Forwarded-Host` 대체).
- 2026-09-11 (186차): **e2e251 — 유료 모듈이 꽂혀도 `PRO` 가 밖으로 안
  나가던 것**. e2e249 의 협업 방 거절이 dev 에서 조용히 꺼져 있었다 —
  `pro.module.ts` 유료 분기가 `PRO` 를 re-export 하지 않았다. 실제 Nest
  컨테이너로 도는 DI 시험 5항목, 고치기 전 2 FAIL.
- 2026-09-09 (184차): **사용자 가이드 12(AI 커넥터) 전체 검토** — 시험이
  아니라 문서 결함 수리다. 고친 것 ①**문제 해결 표가 두 동강**나 있었다:
  표 한가운데 인용문이 끼어 뒤 8줄이 **머리글 없는 새 표**로 그려졌다
  (인용문을 표 아래로 옮겼다) ②**"앱 쪽에서도 끊을 수 있습니다"는 사실이
  아니었다** — 앱의 [AI 커넥터(MCP)] 화면은 PAT 전용이고 2-C(OAuth) 연결을
  끊는 UI 는 코드에 없다(`grep` 으로 확인) ③**협업맵 행이 183차보다
  낡아 있었다**("확인하지 않았습니다" → 실제 거절 문구와 "닫고 1분 뒤")
  ④인트로 비교표가 아직 "Claude Code 전용 · 토큰 필요"였다(2-C 는 로그인만)
  ⑤Guest·토큰과 보안·도구 목록 갱신 절이 2-C 를 빼놓고 있었다 ⑥가장 쉬운
  길로 바로 가는 앵커 링크와 2-C 스크린샷 자리. **바로잡은 판단** —
  "2026-09-09 은 미래 날짜다" 라고 볼 뻔했으나 컨테이너가 UTC 라 그렇고
  커밋은 KST 09-09 다(`git log --date=short` 로 확인). **하지 않은 것** —
  절 순서(2-C 를 맨 앞으로)는 `test-catalog` 가 **§2-C** 를 가리키고 있어
  번호를 흔들지 않았다. 대신 앵커로 건너뛰게 했다.
- 2026-09-09 (183차): **e2e249 — 협업 방이 살아 있으면 MCP 쓰기 거절(B안)**.
  협업맵을 열어 둔 채 `check_items` 한 체크 12개가 방의 물질화에 덮여
  사라진 사고. `ProContract.collabRoomLive?` 를 두고 `openForWrite` 에서
  거절한다. 도구 계층 6항목 · 되돌리면 4 FAIL.
- 2026-09-08 (182차): **GoTrue OAuth 클라이언트 정리 절차** (runbook §1.10).
  **DCR 은 연결을 시도할 때마다 클라이언트 행을 새로 만든다 — 실패해도
  만들어진다.** 커넥터 하나를 붙이는 동안 `Claude` 행이 4개 생겼고(실패 3 +
  성공 1), 진단용 5개도 남았다. 살아 있는 것은 `created_at` 이 가장 최근인
  하나뿐인데 저절로 사라지지 않는다. **셋 다 CASCADE 라 잘못 지우면 연결이
  끊긴다** — 특히 `sessions.oauth_client_id`. 그래서 이름 패턴이 아니라
  **id 를 못 박고**, 살아 있는 것이 섞이면 멈추는 안전장치를 둔 스크립트를
  적었다(컨테이너 자동 탐색 + 미리보기 + 삭제, CLAUDE.md §3.2 의 "붙여넣기
  한 번" 형식). **검증** — 같은 표·같은 CASCADE 를 로컬 PostgreSQL 16 에
  만들어 돌렸고, 시험용 5개만 지워지고 자식 행이 함께 정리되며 일반 로그인
  세션은 그대로였다. **되돌려 깨지는 것까지 확인**: 살아 있는 id 를 일부러
  넣으니 트랜잭션 전체가 롤백됐다. **dev 실측** — 5개 삭제 뒤 `Claude` 4행과
  일반 로그인 세션 143개가 그대로. e2e 는 늘리지 않았다(운영 절차다).
- 2026-09-08 (181차): **문서 — `get_open_map` 은 브라우저·기기와 묶여
  있지 않다**. 사용자 질문("Claude 쓰는 브라우저가 아닌 다른 브라우저·다른
  PC 에서 EasyMindMap 을 열어도 되나 · 같은 맵을 여러 곳에서 열면 어떻게
  되나")에 **코드로** 답했다. `FocusService` 의 열쇠는 `userId` 하나이므로
  브라우저·기기가 달라도 되고(같은 계정이면 된다), **같은 맵을 두 번째로 연
  창은 읽기 전용이라 `unlink()` 로 `cloudMapId` 가 비고 하트비트가
  `if (!cloudMapIdForLock) return;` 에서 멈춰 focus 를 아예 보내지 않는다**
  — 편집 잠금이 모호함을 대신 없애 준다. 흔들리는 경우는 **서로 다른 맵을
  각각 편집권으로** 열었을 때뿐이다. e2e 는 늘리지 않았다(새 코드가 아니라
  이미 있는 동작을 코드에서 읽어 적은 것이다 — 그렇게 밝혀 적는다).
  `user-guide 12` 와 `mcp-connector.md` §9.9 에 반영했다.
- 2026-09-08 (180차): **e2e248 — 경로 C 가 열렸다. MCP 1~4단계 완료**.
  §10.9 가 *"재배포 뒤 실제로 눌러 보면 확정된다"* 고 남긴 한 줄을 실행했고,
  claude.ai 커스텀 커넥터가 **붙었다** — 도구 5개가 잡히고 이 세션에서 그
  커넥터로 `list_maps` 를 불러 문서함까지 읽었다. **"남은 위험"(claude.ai 가
  스스로 openid 를 덧붙이는가)은 사라졌다** — 동의 화면의 요청 항목이
  `이메일 주소` 하나였다. 누르기 전에 **진짜 토큰 교환을 때려** 200 과
  도구 5개를 먼저 확인했다(추측으로 두 번 틀린 뒤라 순서를 그렇게 잡았다).
  "옛 동의 기록 때문에 재현된다"는 내 판단도 소스로 **바로잡았다**.
  `mcp-connector.md` §9.2 ②-C 를 **검증됨**으로, 사용자 가이드에 **2-C**
  절차를 넣었다 — 그 경로는 **토큰 발급이 필요 없다**(로그인만 하면 된다).
- 2026-09-11 (185차): **e2e250 — 노트 문단 리치 붙여넣기**. 평문에 줄바꿈,
  글을 고쳐도 사진은 앵커 자리에 다시, 다른 탭 복사도 html 유지. 15항목.
- 2026-09-08 (179차): **e2e247 — 팝업 공통 틀 `DialogFrame`**. 제목·× 고정,
  본문만 스크롤. 계정 팝업 여섯 개를 한 틀로 옮김. 코딩 규칙 §5-1-7. 12항목.
- 2026-09-08 (178차): **e2e246 — 델타 SQL 붙여넣기 한 번 형식**. `apply-delta.sh`
  + 보고서 표준 블록, 가짜 docker 로 끝까지 실행 3.
- 2026-09-09 (177차): **e2e245 — MCP `check_items`**. "현재 맵에서 완료된
  항목은 완료 체크에 체크해 줘" — 노드의 체크박스(`- [ ]` 줄 · 체크 노트)만
  `[x]` 로. §2-3 의 유일한 예외(한 글자 · 되돌리기 쉬움). 순수 44 + 도구 24,
  진짜 DB·대화 확인은 남음.
- 2026-09-08 (176차): **e2e244 — 프로필 사진·아바타 · 회원탈퇴 위치 · 팝업 ×**.
  `users.avatar` 더하는 델타, 열 없어도 프로필은 살고 사진만 안내. API 9 + Chromium 14.
- 2026-09-08 (175차): **e2e243 — 선택 노드 하위 모두 펼치기/접기**. 도구
  `⊞`/`⊟` 와 `Alt+=`/`Alt+-`, 다중 선택 지원. 단위 7 + Chromium 8.
- 2026-09-08 (174차): **e2e242 — 서브트리 오버라이드 뒤 다음 가지가 밀리던
  것**. 크기 변화를 레벨마다 길목 서브트리로 전파(중복 가산 제거). 조합 10,
  옛 622px → 18px.
- 2026-09-08 (173차): **e2e241 — 협업맵은 STALE 에 연결을 끊지 않는다 · 성명
  규칙**. 재배포로 소켓이 끊긴 사이의 REST 저장이 409 를 받아도 보류만 한다.
  직접 호출 10 + UI 3 + API 5 + 단위 7.
- 2026-09-08 (172차): **e2e240 — 계정 프로필 휴대폰 수정·읽기 실패 안내·가입
  대기 프로필**. 메일 확인 가입에서 잃던 성명·휴대폰을 첫 로그인에 저장. 11.
- 2026-09-08 (171차): **e2e239 — 드롭존을 실제 배치 기하로**. 레이아웃 7종 ×
  네 변 68 + 단위 16, 옛 코드 61/68.
- 2026-09-08 (170차): **e2e238 — 아바타 글자 = 이름 첫 자 · 계정 프로필 창**.
  `profileStore` 가 로그인 뒤 성명·휴대폰을 읽고, 계정 프로필에서 이름을 고친다.
  단위 13 + Chromium 14.
- 2026-09-08 (169차): **e2e237 — 협업 중 글자 중복의 원인은 하트비트 통째 다시
  읽기**. 물질화로 앞서는 `updatedAt` 을 갱신으로 보고 낡은 정본을 갈아 끼우던
  것을 협업 중에는 시각만 따라가게. 두 클라이언트 재현 2 + 단위 9.
- 2026-09-08 (168차): **e2e236 — 다중 선택 드래그 이동**. 고른 노드 전부가
  하위/형제 자리에 순서대로, 상위(부모)로 붙이기는 1개만(경고 배지 + 안내).
  단위 18 + Chromium 7.
- 2026-09-08 (167차): **e2e235 — 다중 노드 추가의 들여쓰기 계층**. 스페이스·Tab
  으로 들여쓴 줄이 하위 노드, 불릿은 떼고 번호는 남긴다. 단위 11 + Chromium 5.
- 2026-09-08 (166차): **e2e234 — 다중 선택 크기 조절**. 여러 노드를 고른 뒤
  핸들 하나를 끌면 전부 같은 크기, 더블클릭이면 전부 자동 크기, 되돌리기는
  한 단계. Chromium 7항목.
- 2026-09-07 (165차): **e2e233 — 문서함 관리 열 정렬**. 관리 열을 버튼 여섯
  개가 들어가는 196px 로, 협업맵 줄은 퍼블리싱 자리를 비워 둔다. Chromium
  측정 8 — ⓘ·✏·날짜 오른쪽 선이 18줄 모두 한 값.
- 2026-09-07 (164차): **e2e232 — 커넥터가 끊긴 진짜 원인은 내가 광고한
  `openid` 였다**. §10.8 에서 "서버 쪽은 전부 준비됐다"고 적었는데, 사용자가
  [허용] 을 누르니 `mcp_token_exchange_failed` 로 끝났다. 진짜 인가 코드를
  받아 교환을 직접 때려 보니 **`500 Error generating ID token`** — GoTrue 는
  scope 에 `openid` 가 있으면 ID 토큰을 만들려 하는데 **HS256 으로는 못
  만든다**. 그 `openid` 는 우리 PRM 이 광고한 것이다. `MCP_SCOPES` 를
  `['email']` 로 고쳤다. **단위 39 + HTTP 38 PASS**, 되돌리면 각각 2 FAIL.
  이 과정에서 **틀린 답을 두 번** 했고(인증 방식 · 행이 지워졌으니 성공),
  둘 다 재 보지 않고 말한 것이었다 — 그 기록을 §10.9 에 그대로 남겼다.
- 2026-09-07 (163차): **e2e231 — 배포본으로 확인한 OAuth 동의 화면**.
  `GOTRUE_SITE_URL` 과 프런트엔드 재배포까지 끝나 §10.5·§10.7 이 적은
  막힌 곳이 **모두 풀렸다**: 302 가 이제 살아 있는 `pro-dev` 로 보내고,
  배포본 번들에 동의 화면이 실렸다(문자열 4개 0→1). 여기서 멈추지 않고
  **배포된 자산을 그대로 내려받아 브라우저로 돌렸다** — 이 컨테이너는
  프록시 때문에 dev 에 직접 못 닿는데, 문자열만 세면 *화면이 그려지는지*
  는 못 본 것이기 때문이다. GoTrue 호출만 `route` 로 가로챘다. **11항목
  PASS**. 오리진 검사 하나는 여전히 추론이고 측정이 아니라고 밝혀 적었다.
  남은 것은 **사람이 claude.ai 에서 눌러 보는 일 하나뿐**이다.
- 2026-09-07 (162차): **e2e230 — 문서함 검색 범위**. 공유받은 맵도
  서버(`GET /maps/shared?q=`)가 제목 + 맵 안을 찾고 `matchCount` 를 준다
  (전에는 받아 둔 100개 안에서 이름만). 퍼블리싱 맵은 원래부터 같은
  검색이었다 — 검증만 더했다. 서버 15/15 · 화면 15/15 · 되돌리면 4 FAIL.
- 2026-09-07 (161차): **e2e229 — 새 맵은 문서함에서**. 문서함 도구줄
  [＋ 새 맵 ▾](레일의 `NewMapPanel` 을 팝오버로 재사용) · 문서함에서는 왼쪽
  레일을 그리지 않는다 · 편집 레일에서 '새 맵' 제거(Guest 만 남긴다).
  화면 11/11 · Guest 1/1.
- 2026-09-07 (160차): **e2e228 — 문서함 행의 [공유]·[퍼블리싱] + 상단 막대
  분리**. 맵을 열지 않고 행에서 공유(초대·소유권 넘기기)·퍼블리싱을 연다.
  문서함이 열려 있으면 편집 툴바 대신 `DocsToolbar`(로고·내 문서·다크·계정)
  를 단다. 화면 14/14.
- 2026-09-07 (159차): **e2e227 — MCP 토큰 화면의 [삭제] + 안내문**. 폐기된
  토큰의 기록을 `DELETE /mcp-tokens/:id/record` 로 지운다(살아 있으면 409 —
  먼저 폐기). 안내문은 "새 맵 만들기 하나" 에서 지금 도구 다섯에 맞게
  고쳤다. API 11/11 · 화면 5/5.
- 2026-09-07 (158차): **e2e226 — 닫지 않은 ```emm 블록**. 닫는 ``` 을 잊은
  선언 블록을 첫 견출 앞에서 닫힌 것으로 본다(`emm` 에만). 사용자 보고 두
  파일(같은 내용, 펜스 안 닫힘)로 재현 → 단위 11 + 코퍼스 13.
- 2026-09-07 (157차): **e2e225 — `.mcp.json` 에 설명을 적는다.** 토큰
  환경 변수가 없으면 자리표시가 그대로 전송돼 401 이 나는데, 파일만 봐서는
  알 수 없었다. JSON 은 주석을 못 쓰므로 `"//"` 키에 적고, **설명을 넣어도
  파싱이 그대로인지**를 `claude mcp get` 대조와 실제 도구 호출로 확인했다
  (비대화형 `claude -p` 가 `list_maps` 를 불러 `is_error:false`).
- 2026-09-06 (156차): **e2e224 — OAuth 동의 화면(MCP 4단계)**. 3단계까지
  끝내고 실제로 재 보니 `/oauth/authorize` 가 `oauth authorization path not
  configured` 로 되돌려 보냈다. **GoTrue 에는 동의 화면이 없다** — 요청을
  DB 에 적고 `SiteURL + 경로` 로 넘길 뿐이라 그 자리가 비면 사용자는 404 를
  만난다. 그래서 우리가 만들었다: 로그인 → 무엇을 허락하는지 → [허용]/[거부]
  → 부른 앱으로 복귀. **범위에 없는 것(맵 접근)을 글로 밝히는 것**과
  **거부도 `error=access_denied` 로 돌려보내는 것**이 이 화면의 핵심이다.
  **e2e 31 + 단위 33 PASS**, 되돌리면 각각 2 · 4 FAIL. 콜백을 바깥 도메인으로
  두면 이동 자체를 시험할 수 없다는 함정도 겪었다(첫 실행 6 FAIL).
- 2026-09-06 (155차): **e2e223 — 틀린 진단 고치기(자리표시 토큰)**. 이
  세션의 MCP 커넥터가 실제로 401 로 막혔는데, 그 문구가 **"이 서버는
  OAuth 커넥터가 설정되지 않았습니다"** 였다. 원인은 `.mcp.json` 의
  `${EMM_MCP_TOKEN}` 이 환경 변수 없이 **자리표시 그대로** 나간 것이라,
  사용자가 할 일은 환경 변수 한 줄인데 서버 설정을 가리키는 안내였다.
  `looksLikeJwt()` 로 모양부터 갈라 **토큰 형식을 짚도록** 고쳤다.
  JWT 인데 OAuth 를 안 켠 경우의 "서버 탓" 진단은 그대로 둔다(그때는
  사실이다). **단위 10 + HTTP 14 PASS**, 되돌리면 HTTP 7 FAIL.
- 2026-09-06 (154차): **e2e222 — "emm 으로 작성해 줘" · 템플릿 ID · 오류 →
  절차 노드 아래 해결 + 내장 사진**. 짧은 ID(TP·PT·TR…)를 파서 `TEMPLATE_IDS`
  한 곳에 두고 앱·API 가 같이 쓴다. `![](data:image/*)` 가 노드 사진이 되고
  API 가 파일 머리에서 크기를 읽는다(폭 640 상한). 대화 3 + 렌더링 1 +
  단위 +50. 큰 캡처는 AI 가 base64 를 다시 쓰느라 실용적이지 않다는 한계.
  main 의 겹침(e2e220 둘 · 152차 둘)도 여기서 풀었다 — 링크 카드는 e2e221·153차.
- 2026-09-06 (152차): **e2e220 — MCP 3단계 OAuth 2.1 자원 서버**. §8 이
  "착수 전에 반드시 확인" 이라 못 박은 대로 규격을 먼저 읽었고, **그
  값어치가 있었다** — §3 이 "가장 큰 덩어리" 라던 인가 서버가 **GoTrue 에
  이미 들어 있었다**(꺼져 있을 뿐). 그래서 우리가 만든 것은 자원 서버
  쪽뿐이다: RFC 9728 메타데이터 · 401 의 `WWW-Authenticate` · 토큰 검증.
  JIT 사용자 생성은 AuthGuard 와 **한 자리**로 합쳤다(문이 둘이 됐으므로).
  **단위 27 + HTTP 23 PASS**, 되돌리면 각각 6+4 · 1 FAIL 로 재현된다.
  남은 것은 GoTrue 에서 OAuth 를 켜는 일(runbook §1.8)이고 사람이 한다.
- 2026-09-06 (150차): **갱신 이력 차수 정리 + CI 로 못 박기**. 같은 날
  두 PR 이 같은 번호를 집어 `(날짜, 차수)` 가 겹치는 줄이 **6쌍** 있었다
  (98·106·110·125·126·138차). 98차부터 위로 **49줄을 정수로 다시 매겨**
  98~149 를 빈틈·겹침 없는 오름차순으로 만들었다. **98차 미만은 하나도
  건드리지 않았다** — 그래서 표 안의 참조(`68차 추가`·`48차 때`)와
  `71.5차` 가 그대로다. 맨 아래 7줄(옛 *일일* 카운터)도 그대로 두고 그
  뜻을 위에 적었다. 재발은 **CI 가 막는다**(`(날짜, 차수)` 중복 검사).
  **정정** — 앞서 "차수 중복 12개"라고 보고했는데 틀렸다. 그중 5개
  (2·3·4·5·6차)는 **겹친 것이 아니라 옛 일일 카운터**였고, 진짜 모호한
  것은 6쌍이었다. 숫자만 세고 뜻을 안 읽은 탓이다.
- 2026-09-06 (149차): **e2e218 — 영구보관 UI + 별표 API**. 이름을 붙이는
  것이 곧 보관(`PUT …/versions/:v/pin`) · 해제(`DELETE`) · 목록의 `pin` 요약.
  히스토리 패널의 ☆/★ · 이름 입력 · 상한 교체 · 해제 경고 · 삭제 예고 카드 ·
  툴바 [☆ 이 버전 보관]. 권한은 서버가 `pinned_by` 로(개설자는 전부, 참가자는
  자기 것만, 읽기만 403). API 23/23 · 칸 없는 서버 3/3 · 화면 20/20. B19 끝.
- 2026-09-06 (153차): **e2e221 — 링크 카드·검색이 읽는 `<head>`.** `/p/*` 는
  SPA 라 크롤러가 **모든 맵에서 같은 제목 하나**만 읽어 갔다. nginx 가 그
  경로에서만 SSI 로 API 의 조각을 끼워 넣게 했다 — 페이지는 그대로 두고
  머리말만 채우므로 번들 파일 이름을 서버가 알 필요가 없다. 검색 노출은
  일부러 `noindex` 로 막아 뒀다(진열대 칸이 생기면 연다). 23+4항목,
  되돌리면 10항목 FAIL. API 가 죽으면 **502 페이지가 머리말에 박히던 것**을
  실측으로 잡아 함께 고쳤다.
- 2026-09-06 (151차): **e2e219 — 못 연 맵 id 를 주소에서 지운다.** 사용자
  보고("새로고침하면 계속 뜬다")를 그대로 재현했다 — `?map=` 이 가리키는
  맵을 지우면 그 탭은 새로고침마다 같은 오류를 냈다. 실패하면 주소에서
  그 id 를 지우고, **주인에게는** 지운 맵이라고 말한다(남에게는 그대로
  뭉뚱그린다). "휴지통에서 되살리세요" 는 쓰지 않았다 — 그 화면이 없다.
- 2026-09-06 (148차): **e2e217 — Claude Code 웹용 `.mcp.json`**. 저장소
  루트의 `.mcp.json`(토큰은 `${EMM_MCP_TOKEN}` 환경 변수) 만으로 진짜
  Claude Code 비대화형 세션이 `list_maps` 를 부른다(로컬 4). 이어서
  사용자의 실제 claude.ai/code 세션에서 도구 5개·맵 10개 확인(3). 7항목.
- 2026-09-05 (147차): **e2e216 — 종류별 노트 배치**. `code_to_note` ·
  `long_text_to_note`(파서 옵션 `codeToNote`·`longParagraphToNote`, 가장
  가까운 견출·불릿 노드의 노트). 조각 파서에 가짜 부모 `## _` 를 두어
  코드만 있는 조각·부모 노트가 된다. 단위 23 + 서버 7 + 대화 1.
- 2026-09-05 (146차): **e2e215 — "지금 열려 있는 맵의 선택한 노드 아래에"**.
  하트비트에 선택 노드를 실어 서버 메모리(FocusService)에 두고,
  `get_open_map`·`map_id:"current"`·`parent:"selected"` 로 쓴다. 노드를 고르면
  0.54초 안에 서버가 안다. 서버 15 + 진짜 Chromium 4 + 대화 1 + 단위 4.
- 2026-09-06 (145차): **e2e212 — 버전 정리 워커 `version-prune`**. 저장 뒤
  60초 + 하루 한 번 훑기로, 개설자 요금제 보관 기간(+유예 7일)과 밀도
  규칙(24h 20개·하루 3·하루 1·주 1)으로 솎는다. 영구보관·최신·`SINCE`
  이전은 절대 안 지운다. 계획은 순수 함수라 단위 8 + 서버 16 + 칸 없는
  서버 3 + 꺼짐 2, 깨뜨리기(pinned 보호 제거) 5 FAIL. 미리보기 API 와
  health `versionPrune` 을 함께 냈다.
- 2026-09-05 (144차): **e2e211 — 열어 둔 맵에 AI 가 붙인다**. 잠금 대신
  `baseUpdatedAt` 덮어쓰기 방지(409 STALE) + 하트비트 5초 `updatedAt` 갱신
  감지 + 편집 중이면 AI 가지만 합치기(`mergeAppends`), 합칠 수 없으면 초안
  보관·연결 끊기. 서버 12 + 진짜 Chromium 22 + 프런트 단위 8(CI 에 추가).
- 2026-09-05 (143차): **e2e210 — MCP `append_to_map` + `create_map` 템플릿**.
  기존 맵의 노드 아래에 덧붙인다(앱과 같은 편집 잠금 · 공개 중 거절 ·
  히스토리 버전 · 아웃라인 줄 그대로 가리키기 · 앱 규칙대로 색/방향/층별
  레이아웃). `template`(진행트리-트리맵 등)은 프런트 `emmDeclaration`·
  `levelLayouts` 의 이식이라 같은 입력에 같은 결과를 못 박았다. 단위 73 +
  서버 44 + 대화 2 + 진짜 Chromium 렌더링 2.
- 2026-09-05 (142차): **e2e209 — MCP 2단계 `list_maps`·`get_map`**. 대화에서
  기존 맵을 목록으로 찾아 mmd 본문으로 읽는다(메타 주석 없음 · 잠금 없음 ·
  12만 자 컷). 직렬화기 3파일을 `sync:emm` 복사 대상에 더했다. 단위 19 +
  서버 25 + 잠금 1 + Claude Code 대화 1. `create_map` 노드 수를 문서함과
  같은 셈(루트 포함)으로 맞췄다.
- 2026-09-05 (141차): **e2e208 — MCP 1단계를 진짜 클라이언트(Claude Code)로
  확인**. `claude mcp add` → ✓ Connected → `claude -p` 대화에서 `create_map`
  이 불려 맵이 생겼다(6항목). claude.ai 커스텀 커넥터는 OAuth 만 받아
  PAT 로는 못 붙는다 — 3단계 몫. 설계서 §7 판정·§9.2 를 클라이언트별로 갈랐다.
- 2026-09-05 (140차): **e2e207 — 협업맵 참가자 첨부의 주인 = 맵 주인 (P3)**.
  `mapId` 를 주고 올리면 주인·저장 키·용량이 맵 주인 몫이다(단일·조각·저장 시
  이관 셋이 `resolveOwner` 한 자리). 맵에 쓸 수 없으면 404/403, 개설자 한도는
  "개설자의 한도" 라고 말하고, 지우기는 편집 참가자에게도 열었다. 31/31,
  되돌리면 13 FAIL(참가자 탈퇴에 맵의 첨부 6→3). 옛 행은 옮기지 않았다 —
  attachment-storage §8.3 의 스크립트를 사용자가 판단해 실행한다.
- 2026-09-05 (139차): **e2e214 — 문서함의 퍼블리싱 자리**. 사용자가
  "'퍼블리싱' 폴더를 만들어 자동으로 옮기자" 고 했고, **보이는 것은
  그대로 만들되 데이터는 옮기지 않았다** — 진짜 폴더면 이름 충돌·거짓말·
  되돌릴 자리 기억이 따라온다. 함께 **등록은 비공개로 시작**하고,
  **공개 중에는 취소할 수 없게**(먼저 비공개로) 했다. 새 13항목 + 기존
  14벌 재검 **247항목 PASS·0 FAIL**. 그 과정에서 대화상자 미리보기가
  보관 중에 깨지는 것을 실측으로 잡아 **주인 경로**를 냈다.
- 2026-09-05 (138차): **e2e206 — 퍼블리싱 문서함(상태 셋)**. 하루 전
  e2e205 가 못 박은 "중단하면 주소가 영구히 죽는다" 를 **사용자가
  개정했다** — 유튜브·쇼핑몰처럼 **등록과 노출을 나눈다.** 비공개(보관)
  ↔ 무료공개를 오가도 **주소는 그대로**이고, 주소를 죽이는 것은 등록
  취소 하나다. 편집을 막는 기준도 "등록됐다" 에서 **"공개 중이다"** 로
  바뀌었다(보관 중에는 고칠 수 있다). 새 32+12항목 + 기존 12벌 재검
  **207항목 PASS·0 FAIL**. 칸만 없는 서버를 **실제로 만들어** 물러남까지
  쟀다.
- 2026-09-05 (137차): **e2e205 — 퍼블리싱한 맵은 완성본이다**. 사용자
  결정 셋을 한 번에 못 박았다: ⑴퍼블리싱 중에는 **편집 금지**(서버 403 +
  화면이 그 순간 읽기 전용) ⑵퍼블리싱맵 ↔ 협업맵 **상호 배제**(e2e202 를
  양방향으로 확장) ⑶중단하면 그 주소는 **영구히 죽고** 다시 하면 새 주소.
  함께 **용어를 공개 → 퍼블리싱**으로 통일했다. 새 13항목 + 기존 11벌
  재검 **163항목 PASS·0 FAIL**. 만들다 낸 회귀 하나를 기존 스크립트가
  잡았다 — 퍼블리싱 직후 대화상자가 통째로 언마운트돼 **중단할 문이
  사라졌다**(⑤가 그 자리를 지킨다).
- 2026-09-05 (136차): **e2e201 — 표 존재 판정을 한 자리로**. 같은 질문을
  하는 방식이 다섯 가지였다(전용 캐시·무캐시·인라인 질의 ×2·공용 헬퍼).
  전부 `common/table-ready.ts` 로 모으되 **"없다"를 얼마나 기억할지는
  부르는 쪽이 고르게**(`missTtlMs`) 했다 — `login_events`·`plan_quotas`
  는 관리자가 델타를 넣고 곧바로 확인하는 화면이라 `ALWAYS_RECHECK`,
  나머지는 기본 1분. 그냥 합쳤다면 "적용했는데 1분간 그대로"가 됐다.
  **단위 17/17 + 물러남 17/17 PASS**, 되돌리면 2항목 FAIL 로 재현된다.
- 2026-09-05 (135차): **e2e203 보강 — 진짜 GoTrue DB 와 대조**. 사용자가
  dev 서버에서 `\d auth.audit_log_entries` 를 실행해 실물을 확인했다.
  컬럼 다섯·인덱스 둘이 이름까지 같았고, **RLS(켜짐·정책 없음)** 하나만
  우리 shim 이 빠뜨려 맞췄다. `id` DEFAULT 는 의도한 차이라 그대로 둔다.
  대조하는 법을 runbook §1.7 에 남겼다 — GoTrue 는 자기 전용 DB 를 쓰므로
  앱 DB 탐색(§1.5-0-A)으로는 찾을 수 없고, **컨테이너 환경변수에서
  접속 정보를 읽는다.** e2e144 가 남긴 한계도 함께 풀렸다.
- 2026-09-05 (134차): **e2e203 — dev shim 에 GoTrue 감사 로그**. 로그인
  기록 화면이 로컬에서 늘 "볼 수 없다" 였고, 그래서 그 아래 경로가
  **시험되지 않은 채로** 있었다(e2e201 이 적어 둔 한계). shim 에
  `auth.audit_log_entries` 를 넣고 시드 5줄을 심어, `GOTRUE_DATABASE_URL`
  을 앱 DB 로 가리키면 화면이 그대로 뜬다. 덕분에 **`login_events` 의
  즉시 반영을 end-to-end 로** 못 박았다 — API 를 그대로 둔 채 델타를
  적용하면 곧바로 `no-table`→`no-records`. **21/21 PASS**, `ALWAYS_RECHECK`
  를 떼면 2항목 FAIL 로 재현된다.
- 2026-09-05 (133차): **e2e202 — 단독맵만 공개한다** (사용자 결정).
  협업 중이라는 것은 **아직 완료되지 않은 맵**이라는 뜻이고, 유료 게시로
  가면 **수익 배분**(지분·기여도·탈퇴자)이 따라온다. 단독맵만 공개·판매하는
  한 두 문제가 아예 생기지 않는다. 서버가 403 으로 막고, 화면은 **누르기
  전에** 서버가 준 이유를 보여 준다. 갈라 놓은 것 하나 — **게시는 막고
  취소·미리보기는 막지 않는다.** 셋을 같이 막으면 이미 공개된 맵이
  협업맵이 됐을 때 닫을 방법이 사라진다. 이미 나간 링크도 죽이지 않는다.
  **15/15 PASS** · 게시 관련 기존 e2e 7종 105항목 회귀 없음.
- 2026-09-05 (132차): **e2e204 — 받은함 `onOpenMap` 이 목록에 없는 맵을 다시
  읽고 나서 연다**. 초대 링크로 들어온 사람(유료 P2)이 "맵을 엽니다" 안내만
  보고 문서함에 남았다 — 방금 참여한 맵이 코어 목록에 아직 없어 `load()`
  만 하고 열지 않았다. 없으면 목록을 다시 받아 그 결과에서 열도록 고쳤다.
  유료 pro-e2e20 화면 14/14 로 실측, 이 변경만 되돌리면 [9] FAIL (13/14).
  함정: dev 모드 API 는 토큰을 무시하므로 사용자 둘 이상 화면 시험은
  `AUTH_MODE=supabase` + 진짜 JWT 로.
- 2026-09-05 (131차): **e2e200 — 소유권 이전 P0**. 탈퇴가 `u/<id>` 접두사를
  통째로 지우던 것을 **내 첨부 행의 키만** 지우도록 바꿨다(소유권이 넘어간
  맵의 파일이 옛 주인 탈퇴와 함께 사라지지 않게 — collaboration/29 §3.4 B).
  받은함(`ProInbox`)·[공유 설정]·[나가기](`ProSharedMapActions`) 자리 셋을
  냈고 탈퇴 대화상자가 차단 목록을 미리 보여 준다. **API 8/8 · 화면 10/10 ·
  깨뜨리기 예상대로 · 유료 UI 합체 빌드 통과**.
- 2026-09-05 (130차): **유형 칸이 `공개맵` 을 말한다** (사용자 결정).
  유형은 **한 칸에 한 값**이다 — 단독맵 · 협업맵 · 공개맵 · 대시보드맵(예정).
  공개 게시가 붙으면서 한 맵이 여러 사실을 동시에 갖게 됐는데(협업맵이면서
  공개 중일 수 있다), 표시 규칙이 흩어지면 목록과 상세 카드가 서로 다른
  말을 한다. 판정을 `mapType()` 한 곳에 모으고 우선순위를 적었다 —
  공유받은 맵 > 공개맵 > 협업맵 > 단독맵. 가려진 값은 툴팁에 남긴다
  ("협업맵 · 공개 중"). 제목 옆 중복 배지는 없앴고 클릭 복사는 유형 배지가
  겸한다. e2e199 를 9 → **12항목**으로 늘렸다.
- 2026-09-05 (129차): **e2e199 — 문서함이 공개 중인 맵을 보여 준다**.
  공개 링크를 만들고 대화상자를 닫으면 그 주소를 다시 볼 방법이 없었다.
  무엇을 공개해 뒀는지도 알 수 없어 **잊고 공개해 두기** 쉬웠다 — 이
  기능에서 가장 나쁜 실패다. 목록 질의에 `publish_id` 를 LATERAL 로
  붙이고(페이지에 실린 맵만), 행에 `🌐 공개 중` 배지를 눌러 링크를 다시
  가져가게 했다. 표가 없는 서버에서는 조인을 통째로 빼서 문서함이 죽지
  않는다. **9/9 PASS** · 게시 관련 기존 e2e 6종(93항목) 회귀 없음.
- 2026-09-05 (128차): **e2e198 — 게시 미리보기 실루엣**. 링크 카드·목록
  썸네일·유료 판매 화면이 **같은 그림 한 장**을 쓰므로 이것부터 만들었다.
  규칙은 하나다 — **글자를 한 글자도 그리지 않는다**(27a §2.1). 흐리게
  만드는 방식은 업스케일·OCR 로 복원되고, 한 번 나간 이미지는 회수할 수
  없다. 검증에서 배운 것 둘 —
  ⑴**`fillText` 를 안 부른다는 것은 코드를 읽어서는 증명되지 않는다.**
  `CanvasRenderingContext2D.prototype` 을 감싸 호출을 세고, **그 감시가
  살아 있는지도** 일부러 한 번 그려서 확인했다.
  ⑵**첫 척도가 틀렸다.** "큰 맵이 잉크를 더 남긴다" 로 규모를 재려 했는데
  큰 맵은 화면에 맞추느라 축소돼 픽셀이 **오히려 줄었다**(80,848 → 22,232).
  척도를 '프레임을 얼마나 쓰나' 로 바꾸자 **진짜 문제**가 드러났다 —
  세로로 긴 맵이 가로 5% 짜리 실오라기로 나오고 있었다. 가로에 맞추고
  세로를 자르도록 고쳐 44% 로 올렸다. 틀린 척도가 없었으면 못 봤을 버그다.
- 2026-09-04 (127차): **e2e197 — 스키마 정비 A·B·C**. `maps.owner_id`
  CASCADE → **RESTRICT**, 탈퇴 흐름을 "협업맵 개설자면 409 + 목록 →
  단독맵·휴지통 맵 삭제 → map_members 정리 → users 삭제" 로. 버전 보관
  컬럼(B)·소유권 이전 표(C)는 표·컬럼만. 델타 SQL 두 번 실행 OK, health 가
  외래키 삭제 규칙까지 본다(`outdatedConstraints`). **30/30 + 21/21 + 23/23
  PASS · 깨뜨리기 4/4 예상대로 · smoke 40/40**. Codex 리뷰 2건(kind 를
  되돌린 맵의 참여자 · 무제한 설정을 재적용이 덮음)을 고치고 항목을 더했다.
- 2026-09-04 (126차): **e2e196 — 죽은 `42P01` 검사 제거 + 물러남 테스트**.
  `account.service.ts` 의 스키마 오류 분기 4곳이 **한 번도 실행되지 않는
  죽은 코드**였다(`DatabaseService.query` 가 그 코드를 이미 503 으로
  바꿔 던진다). 델타 미적용 서버가 "스키마가 아직" 대신 "서버가 응답하지
  않아" 라는 **틀린 진단**을 내던 원인이다. 판정을 `common/table-ready.ts`
  한 자리로 옮기고(MCP 토큰도 같이), **표를 치워 보고 응답을 보는 테스트**를
  CI 에 넣었다. **14/14 PASS**, 고친 것을 되돌리면 6항목 FAIL 로 재현된다.
- 2026-09-04 (125차): **e2e195 — 무료 게시(PUBL-01~04)**. 설계만 있고
  코드가 없던 기능을 1단계까지 구현했다. 검증에서 배운 것 셋 —
  ⑴**dev 인증 스텁은 헤더가 없으면 `DEV_USER_ID` 로 인증한다.** 그래서
  "토큰 없이 열리는가" 를 dev 인스턴스로는 시험할 수 없다. `AUTH_MODE=supabase`
  인스턴스를 따로 띄워, 같은 요청이 `/maps` 에서는 401 인데 `/published`
  에서는 200 인 것을 확인했다.
  ⑵**공개 사진 문(`/published/{slug}/attachments/{id}`)을 안 내면 공개된
  맵은 사진마다 깨진다.** 이미지 외부화(D-1~D-6) 뒤로 사진은 대부분 서버
  저장소에 있고 그 주소는 인증을 요구한다 — 맵은 보이는데 그림이 안 보이는
  것은 사용자에게 그냥 고장이다.
  ⑶**soft-delete 는 CASCADE 가 돌지 않는다.** 휴지통에 넣은 맵이 계속
  공개되지 않도록 조회에서 `maps.deleted_at IS NULL` 을 직접 본다.
  같은 변경으로 `published_maps` 표가 **없는 서버**(델타 미적용)를 별도
  DB·인스턴스로 만들어, 게시만 꺼지고 맵 열기·저장은 그대로인 것과 화면이
  **미리** 이유를 말하는 것까지 확인했다.
- 2026-09-04 (124차): **e2e194 — MCP 커넥터 1단계(PAT + `create_map`)**.
  오픈코어 경계를 **공개**로 정하고(mcp-connector.md §5) 1단계를 붙였다:
  `public.api_tokens`(해시만 저장) · `POST /v1/mcp`(JSON-RPC, 직접 구현 —
  공식 SDK 는 ESM 전용이라 CJS 빌드에서 죽는다) · 도구 `create_map` 하나 ·
  아바타 메뉴의 토큰 발급/폐기 화면. **서버 14 + 화면 6 + 단위 41 PASS**,
  스모크 40/40 회귀 없음. mmd 파서는 `apps/api/src/emm/` 으로 복사했고
  (Nixpacks Base Directory 가 `apps/api` 라 `packages/` 가 컨텍스트 밖),
  **CI 가 원본과 어긋나면 실패**시킨다(`npm run check:emm`).
  남은 것은 사람이 하는 커넥터 등록 하나다 — §9.2.
- 2026-09-04 (123차): **e2e193 — 'AI 설정' 을 아바타 메뉴로, 설정도 계정에**.
  AI 탭의 '설정'(우선순위·키·모델·키 발급 방법·프롬프트 템플릿)을 통째로
  아바타 메뉴 'AI 설정' 대화상자로 옮기고 AI 탭에서 지웠다. 우선순위·모델·
  템플릿도 `user_ai_settings` 표로 계정에 저장해 다른 PC 에서 따라온다.
  **11/11 PASS** · 스모크 왕복 추가.
- 2026-09-04 (122차): **e2e192 — AI API 키를 계정에 암호화 보관**. 키가
  브라우저에만 있어 PC·브라우저·주소가 바뀌면 사라진 것처럼 보였다 →
  `user_ai_keys` 표 + `AI_KEY_SECRET` 로 AES-256-GCM 암호화 보관, 로그인 시
  받아 오고 로그아웃 시 브라우저 사본 삭제. 계정 메뉴에 'AI API 키'(118차에서
  'AI 설정' 으로 확장).
  **e2e 11+3 · 단위 9 · 스모크 왕복 PASS**(중간에 "지운 키 되살아남" 을 잡았다).
- 2026-09-04 (121차): **카탈로그 번호 중복을 CI 가 막는다.** 같은 번호를
  둘이 가져간 것이 세 번(e2e186·e2e188·e2e189) 있었고 **앞의 둘은 그대로
  `main` 에 들어갔다.** `catalog` 잡을 더해 표 행의 번호 중복을 검사한다.
  이미 겹쳐 있던 둘은 **참조되지 않는 쪽**을 옮겨 풀었다 —
  e2e186(#371) → e2e190, e2e189(#372) → e2e191. `08-layout.md` 와
  `20-export.md` 의 교차 참조는 건드리지 않았다. 새 e2e 시나리오가 아니라
  표 행은 늘지 않는다.

- 2026-09-04 (120차): **e2e191 — 레벨별로 쓸 수 없는 레이아웃을 걸러 낸다**.
  `levels: 2: {layout: kanban}` 이 아무 말 없이 무시되던 것을 고쳤다. 엔진이
  서브트리로 그릴 줄 아는 것만 2레벨 이상에 받고, 건너뛴 것은 불러오기
  안내에 적는다. 판정은 엔진의 `SUBTREE_SUPPORTED` 를 그대로 읽는다.
  **1레벨은 맵 전체라 칸반도 그대로 된다** — 다만 그 값을 더 깊은 레벨로
  물려주지 않는다.
- 2026-09-04 (119차): **e2e189 — 새 노드·AI 삽입 노드의 서브트리 레이아웃이
  형제와 같다**. 템플릿 맵에서 손으로 만든 2레벨 노드에 AI 답변을 넣자
  형제(`tree-right`)와 달리 진행트리로 펼쳐졌다 → 새 노드·삽입 노드에
  그 레벨의 레이아웃(설정 → 같은 깊이의 첫 노드)을 박는다. **10/10 PASS**.
- 2026-09-04 (118차): **e2e188 — 맵을 열면 캔버스가 비어 보인다**. 앞 맵의
  확대·이동이 새 맵에도 남아 중심이 화면 밖에 놓였다 → 문서 교체
  (`asDocumentSwap`)에서 뷰포트를 100%·원위치로 되돌린다. **7/7 PASS**.
- 2026-09-04 (117차): **e2e190 실사용 확인**. 지시문을 고친 뒤 AI 생성으로
  **체크리스트가 실제로 나온다**(사용자 확인). 고치기 전 같은 자리는 표 +
  `□` 글자였다 — **지시문 한 줄이 결과를 정하고 있었다.** 파서·렌더러는
  처음부터 체크리스트를 지원하고 있었고 고칠 것이 없었다.

- 2026-09-04 (116차): **e2e187 — 접힌 채 내보낸 진행트리 맵을 펼치면 맵이
  사라졌다**. 접힌 노드 아래 자식에 `pos` 가 없어 뷰어 재배치가 NaN 을
  만들었다 → 내보내기가 숨은 노드의 크기까지 굽고, 뷰어는 `pos` 없는
  자식을 스스로 잰다. **8/8 PASS**(수정 전 노드 2개만 남음).
- 2026-09-04 (115차): **e2e186 — AI 점검표를 체크리스트로**. AI 가 만든
  '최종 점검표'가 표로만 나와 확인란을 누를 수 없다는 보고에서 시작했다.
  **원인은 파서가 아니라 지시문**이었다 — 규칙 14 가 `최종 점검표(표)`
  라고 지정하고 있었다. 파서로 확인해 보니 **표 셀 안의 `- [ ]` 는
  체크박스가 되지 않고**(체크 정규식이 줄 시작을 요구한다), 반대로
  `- [ ]` 로 쓰면 **노트 배치든 노드 배치든 둘 다 눌린다.** 규칙 8-1 을
  신설하고 규칙 7·14 와 `tech`·`wbs` 유형 지시를 함께 고쳤다.
  **마이그레이션을 빠뜨리지 않았다** — 직전 기본값을 PREVIOUS 에 넣어야
  기본값 사용자가 새 지시문을 받는다.

- 2026-09-04 (114차): **e2e180 브라우저 실사용 확인**. NestJS 11 · Express 5
  이관은 로컬(진짜 PG + 빌드 산출물)과 CI 로만 검증했고 **화면은 못 봤다**고
  적어 두었다. dev 서버에서 맵 저장과 **한글 이름 파일 첨부**를 실제로 해
  파일명이 온전히 나오는 것까지 확인했다 — multer 2.2.0 의 latin1 전제가
  실제 브라우저 경로에서도 유효하다는 뜻이다. 같은 날 헬스체크의 `runtime`
  이 `nestjs 11.2.3 · express 5.2.1` 을 보고해 서버 반영도 확정됐다.
  **이번 이관에서 미검증으로 남아 있던 자리는 이제 없다.**

- 2026-09-04 (113차): **e2e186 — HTML 뷰어 아웃라인 양방향 동기**. 맵에서
  노드를 고르면 아웃라인의 그 행이 선택 표시되고 그 행으로 스크롤된다
  (에디터와 같은 규칙). 선택이 바뀐 때만 스크롤해 접기/펴기로 화면이
  튀지 않는다. **11/11 PASS**.
- 2026-09-04 (112차): **e2e185 — HTML 뷰어 아웃라인이 코드·표·체크를 에디터와
  같이 그린다**. 뷰어 아웃라인 행이 검색 결과용 한 줄 요약(`flattenText`)을
  써서 코드·표가 '⧉코드'·'⊞표' 칩으로만 보였다 → 에디터 `NodeRichText` 와
  같은 규칙의 `richTextEl` 로 블록을 그대로 그린다. 같은 PR 로 `?map=`
  열기 실패 안내가 맵을 열면 저절로 사라지게 했다(로그아웃·재로그인으로도
  안 지워지고 주소의 `?map=` 을 지워야 사라지던 후속 보고). **15/15 PASS**.
- 2026-09-04 (111차): **e2e184 — 토큰 갱신이 열린 문서를 지웠다**.
  로그인 1시간 뒤 첫 API 호출이 `session` 객체를 갈아 끼우고, `EditorPage`
  의 전환 리셋이 그것을 로그인 전환으로 오인해 `clearCurrentMap()` 을
  불렀다 — 저장 대화상자 뒤에서 문서가 '문서 없음' 이 되고 그대로 서버에
  가지 0개 맵이 생겼다(HTML 내보내기도 '문서 없음'). 의존성을
  `session.userId` 로 바꾸고, `saveNewMap` 이 보내기 직전에 자리표시를
  거절하며, 문서 저장 실패 시 방금 만든 맵을 지우고, `?map=` 열기 실패
  때 이유 + 문서함을 연다. 가짜 GoTrue(`expires_in=30`)로 매 호출 갱신을
  만들어 **수정 전 8항목 FAIL → 수정 후 23/23 PASS**.
- 2026-09-03 (110차): **e2e183 — `emm` 선언의 레벨별 레이아웃이 그림에 반영된다**.
  `levels:`·`template:` 선언이 설정 패널에만 보이고 **그림에는 전혀 반영되지
  않던** 문제를 고쳤다. 원인은 둘이었다 — ⑴불러오기가 `settings` 만 합치고
  노드 `layoutType` 을 안 박았다(엔진은 `settings` 를 읽지 않는다)
  ⑵`levelLayouts` 색인이 앱(branches depth)과 선언 해석(레벨 번호)에서
  한 칸 어긋나 있었다. 순회 규칙은 `utils/levelLayouts.ts` 한 벌로 모아
  설정 패널과 불러오기가 같은 것을 쓰게 했다. 저장된 맵의 `settings` 는
  **마이그레이션하지 않았다.**

- 2026-09-02 (109차): **e2e181 후속 — `commit` 은 빌드한 저장소의 SHA 다**.
  헬스체크를 넣고 dev 서버에서 처음 읽어 보니 `44d642ca5537` 이 나왔는데
  **공개 저장소에 없는 커밋**이었다. 개발 서버는 유료판 한 벌만 돌고
  그것은 private 저장소에서 빌드되니 당연한 결과다 — 그런데 런북에는
  "`git log --oneline -1` 과 눈으로 대조하라"고 적어 두었다. 그대로
  따르면 **언제나 어긋나서 '배포가 안 왔다'고 잘못 판단**한다.
  런북·api-spec·이 카탈로그의 안내를 사실에 맞게 고쳤다. 일상적으로는
  `runtime`(라이브러리 버전)을 보는 것이 맞고, `commit` 은 **private
  저장소**의 `git log` 와 대조한다.
  같은 응답이 `runtime.nestjs = 11.2.3` 을 보고해, 그동안 확정하지 못했던
  **NestJS 11 이관(#347)의 서버 반영을 처음으로 확인**했다.

- 2026-09-02 (108차): **e2e182 — 에디터 실사용 3건**. 새 노드에 붙던 '•',
  좁은 화면에서 세로로 쌓이던 툴바 글자, 새 맵에서 경고색으로 뜨던
  '저장 안 됨' 문구를 고쳤다. 세 건 모두 **되돌려 깨지는 것까지** 확인해
  수치를 남겼다(배지 높이 14px ↔ 되돌리면 240px, '•' 0개 ↔ 1개,
  중립색 `rgb(107,99,88)` ↔ 경고색 `rgb(202,138,4)`).
  기존 맵에 이미 박힌 '•' 는 **지우지 않았다** — 사용자가 일부러 넣은
  것과 구분할 수 없다.

- 2026-09-02 (107차): **e2e181 — 헬스체크가 배포 반영을 말한다**.
  `/v1/health` 에 `commit`(빌드된 커밋 12자)과 `runtime`(node·nestjs·
  express 버전)을 더했다. 그전에는 옛 코드가 돌고 있어도 응답이 똑같아서,
  **배포가 왔는지 확인할 방법이 Coolify UI 나 서버 SSH 뿐**이었다.
  #347 이관 뒤 헬스체크만 보고 '반영됐다'고 판단한 것이 근거가 못 된다는
  지적에서 나왔다 — `schema:"ok"` 는 DB 이야기지 코드 이야기가 아니다.
  노출되는 것은 공개 저장소의 커밋 SHA 와 오픈소스 라이브러리 버전뿐이라
  새로 드러나는 정보가 없다(커밋만 알면 `package-lock.json` 에 다 있다).
  환경변수가 없으면 `commit` 은 **필드째 생략**한다 — 없는 것과 모르는
  것을 섞지 않는다.

- 2026-09-02 (106차): **e2e180 — NestJS 10 → 11 · Express 4 → 5 이관**.
  `@nestjs/core` 취약점(GHSA-36xv-jgw5-4q75)을 지우는 것이 목적이었다.
  **12 가 아니라 11 에서 멈췄다** — `@nestjs/throttler` 최신(6.5.0)이 아직
  NestJS 12 를 peer 로 선언하지 않아 `npm ci` 가 막힌다. 11.2.3 이면
  취약점이 해소되므로(`<=11.1.17` 이 취약) 목적은 그대로 달성된다.
  **소스 수정은 한 줄도 없었다** — 와일드카드 라우트·`req.query` 대입·
  `req.param()` 이 애초에 없어 Express 5 가 그냥 통과했다.
  **잡은 회귀 하나**: `@nestjs/config@12` 가 ESM 전용이라 CJS 빌드가
  `require()` 로 못 읽는다. **dev 모드 기동도 스모크 33건도 전부 통과했고**,
  supabase 모드 부팅 스모크(`--no-experimental-require-module`)만 잡아냈다 —
  2026-08-01 배포 실패 뒤에 넣어 둔 그 검사가 정확히 제 몫을 했다.
  `^4.0.4`(CJS)로 되돌려 해결.
  결과: `npm audit --omit=dev` **0건**(overrides 도 전부 제거), 스모크 33/33,
  vault 단위 전부 통과, 레이트리밋 429 동작, 한글 첨부·청크 업로드 무손실.

- 2026-08-23 (105차): **e2e179 — vault 미러가 실제로 파일을 만든다**
  (vault 미러 슬라이스 3). 슬라이스 1 이 "어떤 이름", 2 가 "안전하게 쓰는
  법", 3 이 **"언제 · 어느 자리"** 다. 경로 계획 · `vault_files` 표 ·
  디바운스 · 저장 경로 배선까지 이어 붙였다.
  **직렬화기를 꽂아 실물로 돌려 봤다** — 진짜 PostgreSQL, 진짜 파일시스템,
  진짜 mmd 직렬화기(퍼블리시 전이라 타르볼을 `--no-save` 로 넣었다).
  `연구/RAG 증분 인덱싱.md` 가 폴더 트리 그대로 생기고, 제목을 바꾸면 옛
  파일이 휴지통으로 가고, 사용자가 고친 파일은 `.conflict.md` 로 비켜 쓰는
  것까지 봤다.
  **잡은 함정 둘**:
  ⑴ **경로 겹침의 마지막 판정은 `folderId` 가 아니라 디렉터리 경로여야
  한다.** 폴더 이름을 가르는 것만으로는, 부모가 사라져 **둘 다 홈으로
  올라오는** 경우를 못 막는다. 그때 두 맵이 같은 파일이 된다.
  ⑵ **충돌 때 `vault_files` 를 갱신하면 안 된다.** 갱신하면 다음 저장에서
  "우리가 쓴 그대로" 로 보여 **사용자의 편집을 조용히 덮는다.** 전용
  항목으로 박아 두었다.
  **큐는 쓰지 않았다.** 설계 §6 의 전제(`export`·`ai-generate` 큐가 있다)가
  틀렸고, vault 는 셀프호스트 전용이라 API 가 한 벌만 돈다 — 맵 id 별 타이머
  하나면 "5초 뒤 · 같은 맵은 합친다" 가 그대로 된다.
  **남은 것은 명령 하나와 코드 열 줄이다.** `@easymindmap/emm-parser` 가
  아직 레지스트리에 없다(npmjs.org 직접 404 · GitHub Packages 404 ·
  `easymindmap` 검색 0건). 퍼블리시가 끝나야 의존성을 넣을 수 있다.

- 2026-08-23 (104차): **§2.12 를 경계에 맞게 줄인다.** 102차에 적은
  e2e178 은 **유료 모듈의 구현 세부**(게이트웨이 경로 · 프레임 규약 ·
  문서 매핑 · 잡은 결함 목록)를 공개 카탈로그에 그대로 실었다.
  `open-core-boundary.md` 가 갈라 둔 선을 넘은 것이다 — **비공개인 것은
  "무엇이 있는가"가 아니라 "어떻게 동작하는가"** 인데 후자를 적었다.
  공개 코어가 책임지는 둘(**협업맵에서 편집 잠금을 비켜 주는 것** ·
  **`map_members` 접근 판정**)만 남기고, 나머지는 유료 저장소 카탈로그로
  옮겼다. 지운 것이 아니라 **자리를 옮긴 것**이다.
  같은 정정에서 e2e179(vault)가 협업 표에 들어가 있던 것도 §2.11 로
  되돌렸다 — 102차가 새 절을 표 바로 앞에 끼워 넣은 탓이다.
- 2026-08-23 (103차): **e2e178 — 협업맵에서 코어가 물러나는가** (§2.12
  신설). 공개 저장소만으로는 협업을 켤 수 없어(`ProStub`) **dev 서버를
  실물로** 두고 쟀다. 코어의 약속 둘이 실물에서 지켜진다 — 협업맵은
  단독 편집 잠금을 **네 자리(열기·저장·하트비트·해제) 모두**에서 비켜
  가고, 참가자가 아닌 계정은 맵 메타·문서 모두 404 다.
  **브라우저 UI 는 검증하지 못했다** — 개발 앱 주소를 옛 `dev.` 로 알고
  갔는데 404 였다(앱은 `pro-dev.mindmap.ai.kr` 로 옮겨 갔다). REST 만
  검증한 결과다.
  (104차에서 유료 구현 세부를 걷어냈다.)
- 2026-08-21 (102차): **e2e177 — vault 에 안전하게 쓴다** (vault 미러 슬라이스 2).
  "단방향 미러" 라는 말은 **vault 폴더를 우리가 마음대로 덮어쓴다**는 뜻이다.
  사용자가 Obsidian 으로 그 파일을 고쳤다면 그 편집이 사라진다. 그래서
  이 슬라이스는 **막는 것이 전부**다 — 마커 · 경로 · 해시 비교 · 휴지통.
  **설계에 없던 위험 셋을 막았다**:
  ⑴ **심볼릭 링크로 vault 밖에 쓰는 것.** 폴더 이름 자리가 링크면
  `연구/x.md` 가 `/etc/x.md` 가 된다. **`path.resolve` 로는 못 잡는다** —
  이미 있는 조상을 `realpath` 로 풀어야 보인다.
  ⑵ **비어 있지 않은 폴더를 vault 로 받는 것.** 마커를 빈 폴더에만 만든다.
  잘못 지정한 경로는 되돌릴 방법이 없다.
  ⑶ **지난 충돌본을 덮는 것.** 아직 정리 안 했을 수 있는데 덮으면 §7 의
  "사용자가 쓴 것을 우리가 지우지 않는다" 가 그 자리에서 깨진다.
  **원자적 쓰기가 왜 필요한지도 분명해졌다**: 반쯤 쓰인 `.md` 가 남으면
  다음 번 해시 비교가 그것을 "사용자가 고쳤다" 로 읽어 **있지도 않은
  충돌**을 만들어 낸다. 임시 파일에 쓰고 `rename` 한다.
  **이동은 새 자리를 먼저 쓴다.** 거꾸로 하면 중간에 죽었을 때 파일이
  사라진 상태로 남는다. 새 자리가 충돌이면 옛 파일을 건드리지 않는다.
  **`.md` 를 어디서 만드나 — npm 퍼블리시로 정했다.** 준비를 끝내고
  **타르볼을 실제로 만들어 빈 프로젝트에 설치, `require` 로 직렬화·왕복까지
  확인**했다(e2e172 와 같은 방법). 남은 것은 사람이 하는 `npm publish`
  하나다 — 그 전에는 `apps/api` 에 의존성을 넣으면 `npm ci` 가 404 로
  깨져 CI 가 빨간불이 된다.

- 2026-08-21 (101차): **e2e176 — vault 파일 이름 규칙** (vault 미러 슬라이스 1).
  vault 미러는 **사용자 폴더에 우리가 파일을 쓰는** 기능이다. 이름 규칙이
  틀리면 유령 파일이 쌓이거나 **남의 파일을 덮어쓴다** — 둘 다 되돌릴 수
  없다. 그래서 **디스크에 손대는 코드를 한 줄도 넣지 않고** 규칙부터 못 박고
  시험했다(B16 에서 "읽는 쪽 먼저" 를 깐 것과 같은 이유다).
  **설계 문서에 없던 위험을 하나 찾았다**: 폴더 이름이 `.attachments` 나
  `.trash` 가 되면 **vault 가 자기 폴더를 사용자 폴더로 덮어쓴다.** 앞의
  점을 `_` 로 바꿔 막고 §3.1 에 규칙을 더했다.
  **잡은 함정 둘**:
  ⑴ 앞의 점을 바꾸는 것을 **끝점 제거보다 먼저** 돌렸더니 제목 `...` 이
  `___.md` 가 됐다 — 빈 제목으로 떨어지지 않아 `Untitled-<id>` 를 못 만든다.
  순서를 뒤집었다.
  ⑵ 255바이트를 **몸통에만** 적용했다가 시험에서 잡혔다. `.md` 까지 합쳐
  255다 — 확장자를 빼고 재면 리눅스에서 `ENAMETOOLONG` 이 난다.
  **마지막은 파일시스템에 물었다.** 12개 이름을 진짜 ext4 에 파일로 만들어
  전부 성공하는 것을 봤다 — 규칙이 맞는지는 우리가 아니라 파일시스템이
  답한다.
  **설계 문서의 전제 둘이 틀린 것도 함께 적었다**(§6·§11): BullMQ 큐가
  아예 없고(`export`·`ai-generate` 큐도 없다), API 가 mmd 직렬화기를 아직
  쓸 수 없다. 슬라이스 1 은 그 둘 없이 갈 수 있게 잡았다.

- 2026-08-20 (100차): **협업 중 '맵 닫기' 는 저장하지 않고 닫는다** — 그리고
  **내 우려가 틀렸다는 것을 재현으로 확인했다.**
  걱정한 것은 "닫는 쪽의 전체 문서 저장이 **상대 편집을 덮어쓴다**" 였다.
  **아니었다.** 로컬 PostgreSQL 16 + 실제 스키마 + 유료 `CollabRooms` ·
  `PgCollabStore` 를 그대로 돌려 확인했다:
  ```
  ① B 가 CRDT 에서 n1 을 고침(아직 DB 에 없음)
  ② 방이 모르는 변경이 REST 로 들어옴 (n1 은 낡은 값 · n3 추가 · 배치 변경)
  ③ 물질화 후 → n1="원래글자+B가고침" · n3 **사라짐** · 배치는 남음
  ```
  `store.pg.ts` 의 `save()` 가 **DB 문서를 읽어 그 위에 CRDT 노드를 얹기**
  때문에, **방이 아는 노드는 방이 이긴다.** 상대 편집은 안전하다.
  **대신 반대 방향의 손실이 있다** — **방이 모르는 노드는 물질화가 지운다.**
  그래서 협업 중 전체 문서 저장은 **이길 수 없다**: 잘 되면 무의미하고
  (방이 곧 덮어씀), 안 되면 **거짓 안심**이다("저장됨" 표시만 남는다).
  자동저장은 이미 같은 이유로 비켜서 있었는데(`isCollabDriving` 세 곳)
  **저장 경로만 그 규칙에서 빠져 있었다.** 닫기에 같은 검사를 넣었다.
  **끊긴 동안에는 건너뛰지 않는다** — 소켓이 닫히면 유료 클라이언트가 곧바로
  `setCollabDriving(null)` 을 부르므로(`client.ts:164`), 그때는 평소처럼
  저장한다. 여기까지 막으면 **그 편집이 어디에도 남지 않는다.**
  **남은 빈자리(고치지 않았다)**: 위 ②·③ 은 맵 닫기만의 일이 아니다.
  **끊긴 동안 자동저장이 쓴 것도** 방이 살아 있으면 다음 물질화에서 지워진다.
  제대로 고치려면 재접속 때 **끊긴 동안의 편집을 CRDT 에 합쳐 넣는** 길이
  있어야 한다 — 이번 범위 밖이고, 27-sync-model.md §14 에 함께 둘 자리다.
  → **2026-08-21 에 닫혔다.** 재접속할 때 끊긴 동안의 편집을 **방 상태 위에
  다시 얹는다**(구현과 검증은 유료 저장소 — 이 카탈로그에는 적지 않는다,
  `CLAUDE.md` 의 공개/비공개 경계). 코어 쪽에서 달라진 것은 없다:
  자동저장·맵 닫기의 `isCollabDriving` 규칙은 그대로다.
  **재현 절차**(스크립트는 커밋하지 않는다 — 카탈로그가 산출물이다):
  로컬 PG 16 기동 → `dev/00-supabase-shim.sql` · `schema.sql` ·
  `functions/move_node_subtree.sql` · `dev/01-seed-dev-user.sql` 적용 →
  유료 저장소에서 `CollabRooms` 를 직접 띄우고 `insertText` 로 B 의 편집을
  넣은 뒤, `map_documents.doc` 를 직접 UPDATE 해 REST 저장을 흉내내고
  `rooms.flushAll()` 결과를 본다.
  **이 장치를 초안 흘리기(#42) 때 썼어야 했다** — "둘이 같은 노드를 친다"는
  정확히 이 방식으로 잡히는 것이었고, 내보내기 전에 봤을 것이다.
  타입 검사 통과(`tsc -b`).

- 2026-08-20 (99차): **e2e175 — 노트 HTML 속 사진도 문서 밖으로**
  (B16 ② 슬라이스 6). 28번 §3.5 가 "의도된 예외"로 적어 두었던 **셋째 줄을
  없앴다** — 그 줄은 원래 "아직 못 옮긴 곳"이라고 스스로 밝히고 있었다.
  **사진이 노드에 붙는 방식이 둘이라는 것이 이 작업의 전부다.**
  `image`·`images` 는 값이 주소이고, 노트 HTML 은 **주소가 문자열 안**에
  있다. 그래서 "주소를 훑는 곳" 여섯 군데가 전부 앞의 것만 보고 있었다 —
  내보내기 되돌리기 · 화면 토큰 · 메타 주석 · 저장 때 옮기기 · **정리(GC)
  참조 세기** · 쓰는 쪽. 하나라도 남기면 **노트 사진에서만** 깨진다.
  **잡은 함정 셋**:
  ⑴ 정규식 `\bsrc\s*=` 가 **`data-src=` 에도 걸렸다** — `-` 와 `s` 사이가
  단어 경계다. 지연 로딩 자리표시자(1px gif)의 주소를 진짜 사진으로 알았다.
  단위 테스트를 먼저 써서 잡았다.
  ⑵ `<img[^>]*?src=` 는 **속성값 안의 `>` 에서 끊긴다**
  (`<img alt="a>b" src="x">`). 직렬화는 속성값의 `>` 를 이스케이프하지 않아
  기사 alt 텍스트에서 실제로 나온다. ⑴⑵ 둘 다 **"조용히 안 바뀐다"** 로
  끝난다 — 파일은 정상 생성되고 그 사진만 깨지므로 사람이 열어 봐야 안다.
  그래서 정규식을 버리고 **따옴표를 지키는 속성 스캐너**를 썼다.
  ⑶ **GC 참조 세기를 빠뜨렸다면 데이터가 없어졌다.** 노트 HTML 은 주소가
  여럿인데 기존 `take()` 는 첫 하나만 본다 — 그대로 넘겼으면 두 번째
  사진부터 "안 쓰는 것"으로 판정돼 **하루 뒤 화면에 보이는 사진이 지워진다.**
  되돌릴 수 없는 종류라 전용 항목(⑲)으로 박아 두었다.
  배운 것: **"어디를 훑는가"가 규칙보다 중요했다.** 규칙은 처음부터 하나였고
  (우리 저장소 사진은 주소만 남긴다), 틀린 것은 그 규칙을 **적용하지 않은
  자리들**이었다. 그래서 `@emm/note-images` 한 곳에 모으고 여섯 자리가
  그것을 부르게 했다.

- 2026-08-20: **e2e174 — 문서에 사진 바이트가 남지 않는다** (B16 ② D-5·D-6,
  #316 에 이어).
  #316 이 D-1~D-4(들어오는 문)를 끝냈고, 여기서 **남은 두 구멍**을 막았다.
  배운 것 넷.
  ⑴ **눈으로 보는 검사가 통과해도 안 끝난 것이었다.** 메타 주석 자체가
    base64 라, 그 안에 사진 data URL 이 통째로 들어 있어도 `.md` 에는
    `base64` 라는 글자가 보이지 않는다. **디코드해 보고 나서야** D-5 가
    실제로는 손도 안 댄 상태라는 것을 알았다.
  ⑵ **막는 쪽만 시험하면 받는 쪽이 죽은 것을 못 본다.** `from-url` 의 SSRF
    차단 9항목은 전부 통과하는데 **성공 경로는 하나도 안 됐다** —
    `pinnedLookup` 이 Node 의 `lookup` 규약(`{all:true}` → 배열)을 어겨
    `Invalid IP address: undefined` 로 죽고 있었다. 차단은 연결 **전에**
    끝나므로 그 시험에는 영원히 안 걸린다.
  ⑶ **뒷문이 D-6 하나가 아니었다.** `remoteImages.ts` 도 우리 저장소
    사진을 `http` 로 보고 되받아 문서에 도로 넣고 있었다 — 앞문·ZIP 문을
    다 잠가도 **내보냈다 다시 여는 것만으로 원상복귀**된다.
  ⑷ **"기존 판정 함수를 그냥 부른다" 가 답이 아닐 때가 있다.**
    `attachmentUrlForFile` 의 ≤2MB 내장은 **첨부**에 맞는 규칙이라
    스크린샷 대부분이 문서에 남았다. 판정을 두 벌로 만들지 않으려고
    **그 함수에 `preferServer` 옵션**을 넣었다 — 첨부 동작은 그대로임을
    회귀 시험 2항목으로 확인했다.
  못 한 것: **진짜 로그인(GoTrue) 스택이 이 환경에 없어** 가짜 세션을
  주입해 쟀다. 토큰 검증 자체는 이 변경과 무관하다.

- 2026-08-20 (98차): **e2e173 — 붙여넣은 사진이 문서 밖으로 나간다(쓰는 쪽)**
  (B16 ② 슬라이스 5 · 28-sync-prework-plan.md §3.4 D-1~D-4). 읽는 쪽 둘
  (내보내기 되돌리기·화면 토큰)은 2026-08-16 에 깔려 있었다. 이번이 **쓰는
  쪽**이다 — 붙여넣는 그 자리에서 서버로 보낸다.
  **판정을 새로 만들지 않은 것이 이 작업의 핵심이다.** 첨부는 이미
  `attachmentUrlForFile()` 에서 "문서에 넣을까 / 서버에 올릴까" 를 정하는데
  **사진만 그 문을 안 지나고 있었다.** 같은 문으로 보냈다. 그 결과
  **작은 스크린샷은 지금도 data URL 로 남는다**(그 문이 2MB 이하를 문서에
  넣기 때문) — 그건 버그가 아니라 그 문의 규칙이고, 사진용 기준을 따로
  만들면 두 벌이 된다. 문서에서 빠지는 것은 저장 때 서버가 한다(e2e159).
  **잡은 함정 셋**:
  ⑴ **`192.0.0.0/24` 를 두 옥텟만 보고 막았다** — `192.0.0.0/16` 전체가
  막혔고, 하필 이 컨테이너의 IP(192.0.2.2)가 거기 걸려 **검증을 할 수
  없어서** 발견했다. 검증 환경이 아니었으면 멀쩡한 공개 대역을 조용히
  막은 채로 나갔다.
  ⑵ **URL 파서가 `[::ffff:127.0.0.1]` 을 `::ffff:7f00:1` 로 정규화한다.**
  점 표기만 보고 IPv4-mapped 를 벗기면 그 꼴이 IPv4 검사를 **통째로**
  건너뛴다. 처음엔 통과한 줄 알았는데 connect 오류로 우연히 막힌
  것이었다 — **거절됐다는 사실만 보면 안 되고 거절 이유를 봐야 한다.**
  ⑶ **전체 시간 상한을 플래그로만 뒀더니 아무것도 안 끊겼다.** 1바이트씩
  느리게 흘리는 서버에 소켓이 잡힌 채로 남는다. 열린 요청을 들고 있다가
  `destroy` 해야 한다.
  **설계가 검증에서 갈렸다**: 리치 노트 HTML 속 `<img>` 를 서버 주소로
  바꾸려다, 내보내기의 사진 되돌리기(`serverImages.ts`)와 화면의 토큰
  붙이기(`imageSrc.ts`)가 **`image`·`images` 만 훑는다**는 것을 확인했다.
  넣었으면 **내보낸 파일이 서버 없이 안 열렸다.** 그래서 노트는 data URL 로
  두고 **받아오는 일만** 서버에 맡겼다(`from-url` 의 `store: false`).
  배운 것: **"서버를 껐다"고 적는 것과 정말 끄는 것은 다르다.** API 를
  죽이고 외부 요청을 전부 차단한 채 `file://` 로 열어 `naturalWidth > 0`
  까지 봤다 — 여기서 안 봤으면 노트 HTML 건은 못 잡았다.

- 2026-08-20 (97차): **`buildTreeFromFlat` — 평평한 목록을 중첩 트리로**
  (28-sync-prework-plan.md §2.3 A-5, Step B). 협업 CRDT 는 노드를
  `{id,parentId,order}` 로 평평하게 들고 있고 정본은 중첩 트리다. **고아는
  그 변환 지점에서 생긴다** — 물질화는 유료 모듈이지만 **트리 모양 규칙은
  공개 코어에 한 벌만** 두므로 이 함수가 그 경계다.
  **처음 계획은 `documentStore` 에 `repairOrphans` 를 두는 것이었다**(사용자
  정정으로 바뀜). 거기는 **중첩 children 모델이라 고아가 구조적으로 생길 수
  없다** — 부모 없는 노드를 표현할 방법 자체가 없다. 자리를 잘못 잡을 뻔했다.
  **잡은 함정 셋**:
  ⑴ `parentId: null` 은 '뿌리 직속' 인데 `findOrphans` 는 `null` 을 '부모
  없음 → 고아' 로 읽는다. 그대로 넘겼으면 **뿌리 직속 노드가 전부 고아**가
  됐다. `'root'` 로 바꿔 넘긴다(`buildParentIndex` 와 같은 규약).
  ⑵ `findOrphans` 는 **자손까지 함께** 돌려준다(자손도 뿌리에 못 닿으니까).
  그대로 올리면 **가지가 산산조각 난다.** 끊긴 사슬의 **맨 위 하나**만 올리고
  나머지는 딸려 오게 했다. 순환이면 **id 가 가장 작은 것**을 끊어 같은
  입력이 항상 같은 결과를 내게 했다.
  ⑶ **`findOrphans` 의 기본 상한 1000 에 걸렸다.** 그건 무한 반복 방지값이라,
  정상 문서라도 사슬이 더 길면 **멀쩡한 노드를 고아로 본다** — 2만 단계 사슬
  테스트가 잡았다. 상한을 **노드 수**로 준다(한 노드는 사슬에 한 번만 나온다).
  **재귀로 짜지 않았다** — 망가진 입력에 스택이 터진다. 반복문 + 방문 표시.
  **아무것도 버리지 않는다**를 테스트로 고정했다(모든 경우에 입력 수 == 출력 수).
  단위 테스트는 `test/build-tree.test.ts` 에 두고 `npm run test:unit` 로 돈다 —
  `conformance/` 는 mmd 파싱 코퍼스라 끼워 넣지 않았다.
  **21항목 전부 통과**, 기존 conformance 회귀 없음, `tsc --noEmit` 통과.

- 2026-08-20 (96차): **순환 판정을 한 벌로** (28-sync-prework-plan.md §2.3
  Step A). 같은 판정이 세 군데 있었다 — 화면(`isSelfOrDescendant`) ·
  DB(`ltree <@`) · `packages/emm-parser`(`wouldCreateCycle`, 호출부 0곳).
  **셋 중 실제로 도는 것과 앞으로 쓸 것이 달랐다.** 협업 모듈이 emm-parser
  쪽을 부를 예정이라, 그대로 두면 **화면과 협업이 서로 다른 판정**을 하게
  된다.
  화면을 `wouldCreateCycle` 로 바꾸고 `isSelfOrDescendant` 는 지웠다 —
  남겨 두면 다음 사람이 그걸 부른다. DB 의 ltree 판정은 **그대로 둔다**:
  두 벌이지만 **역할이 다르다.** 앱은 "미리 막아 알려 주는 것", DB 는
  "그래도 들어오면 거절하는 것" — 마지막 방벽은 있어야 한다. 주석에 판정
  원본이 어디인지 적었다.
  **계획서의 표기 하나를 고쳐서 넣었다.** §2.3 은 `wouldCreateCycle(idx.get,
  …)` 이라고 적혀 있는데, `Map.prototype.get` 을 **떼어 넘기면 `this` 를
  잃어 터진다.** 화살표로 감쌌다.
  **성능** — `findParentId` 를 사슬마다 부르면 이동 한 번이 O(n²) 다.
  1만 노드에서 실측: 인덱스 방식 **2.03ms** vs 직접 넘김 **21.4ms**(11배).
  인덱스는 반드시 **이동 전에** 만든다 — 뒤에 만들면 이미 옮긴 트리를 보고
  판정해서 순환을 못 막는다.
  **깊이 가드(MAX_DEPTH)는 건드리지 않았다** — 순환과 별개 규칙이고, 빠져도
  화면이 안 깨져 한참 뒤에야 발견된다. `MAX_DEPTH` 등장 횟수 9 → 9 로 확인.
  **판정 확인 9항목 전부 통과**: 자기 자손·자기 자신 밑으로 막힘 · 남의
  가지로는 통과 · 뿌리로 올리기 통과 · 최상위 브랜치의 부모는 `'root'` ·
  뿌리는 `null` · 모르는 노드는 `undefined`(그래야 오판하지 않는다) ·
  모르는 부모에서 끊기면 순환 아님 · 고아 판정.
  `tsc -b` 통과.

- 2026-08-20 (95차): **사이드바 접기가 세 번 만에 됐다 — 부수효과 때문이었다.**
  #306 에서 기본값을 `sidebarCollapsed: true` 로 바꿨는데도 로그인하면 매번
  펼쳐졌다. 원인은 `EditorPage` 의 로그인 효과가 부르는
  `setNavTab('newMap')` — 그 동작이 탭을 고르는 김에
  **`sidebarCollapsed: false` 까지 함께** 한다.
  사용자가 아이콘을 눌렀을 때는 그 부수효과가 맞다. 그런데 여기는
  **아무도 누르지 않았다** — 로그인했을 뿐이다. 정할 것은 **"열면 무엇이
  보이나"** 지 **"열어라"** 가 아니었다.
  `useEditorUiStore.setState({ navTab, activeSection })` 로 **부수효과 없이**
  탭만 정한다. 2026-08-04 의 원래 의도(첫 화면에 '스타일' 대신 '새 맵')는
  그대로 지켜진다.
  **배운 것**: 기본값을 바꿔도 안 바뀌면 **그 값을 나중에 덮는 곳**을 찾는다.
  "한 동작이 두 가지 일을 한다" 는 것이 그 자리를 숨긴다.
  타입 검사 통과(`tsc -b`).

- 2026-08-20 (94차): **재배포해도 옛 화면이 뜨던 진짜 이유 — nginx 캐시.**
  고쳐서 배포했는데 사용자 화면은 그대로였고, 원인을 **코드에서** 찾느라
  몇 번을 헛돌았다. `index.html` 에 `no-store` 를 붙이는 블록이
  `location = /index.html` 에만 있었는데, 주소창에 `/` 로 들어오면
  **`location /` 의 `try_files` 가** index.html 을 내보내므로 그 블록을
  타지 않는다. 브라우저가 낡은 index.html 을 들고 있으면 그것이 **옛 번들
  파일 이름**을 가리키고, 그래서 배포가 아무 효과가 없어 보인다.
  `location /` 자체에 `no-store` 를 걸고, 해시 붙은 `/assets/` 는 반대로
  `immutable` 로 오래 캐시하게 나눴다(이름이 바뀌면 새로 받으므로 낡을 수가
  없다).
  **"고쳤는데 안 된다" 가 반복되면 코드가 아니라 전달 경로를 의심한다** —
  이번에 값을 치르고 배운 것이다.
  함께 낸 것 — 문서함 유형 칸을 감싸는 **유료 자리 `ProMapMembersTip`**
  (사용자 요청: 협업맵에 마우스를 올리면 참여자 목록). 공개판 스텁은
  `children` 을 그대로 돌려준다 — **자리와 규칙은 공개, 알맹이는 비공개**
  라는 경계 규칙 그대로다(open-core-boundary.md §5).
  타입 검사 통과(`tsc -b`).

- 2026-08-20 (93차): **문서함의 작은 거짓말 둘을 걷었다**(사용자 지적).
  ⑴ **열린 맵이 없는데 '문서함 닫기' 가 있었다.** 닫으면 '문서 없음' 빈
  화면만 남는다 — **갈 곳이 없는 문**이다. 사용자는 자기가 뭘 잘못 눌렀다고
  생각한다. 돌아갈 맵이 있을 때만 보여 준다(Esc 는 그대로 동작한다).
  ⑵ **읽기 전용 안내가 열람자에게 '다른 이름으로 저장하세요' 를 권했다.**
  읽기만 권한은 #307 로 **사본 저장도 막혀 있다** — 안 되는 것을 하라고
  안내하면 두 번 실망한다. 그 길이 실제로 열려 있는 경우(다른 세션이 편집
  중이라 읽기 전용)에만 문장을 붙인다.
  `openMapHere` 가 `viewer` 를 함께 돌려주게 해서, 부르는 쪽이 두 갈래를
  구분할 수 있게 했다. 타입 검사 통과(`tsc -b`).

- 2026-08-20 (92차): **열람자에게도 협업 세션 자리를 준다** — 받기만 한다.
  읽기 전용으로 연 맵은 링크(`cloudMapId`)가 없다(저장 경로를 끊는 장치다).
  그런데 `ProCollabSession` 이 그 링크를 보고 붙으므로, **열람자는 협업에
  아예 못 붙었다.** 결과는 **초대받은 시점의 문서**를 보는 것이다 — 주인이
  고쳐도 모르고, 새로고침해야 안다. 그건 **공유가 반쯤 된 것**이고
  사용자에게는 그냥 고장으로 보인다(2026-08-20 사용자 보고).
  `readOnlyInfo` 에 `kind` 를 함께 담고, 세션 자리에는
  `cloudMapId ?? (viewer ? readOnlyInfo.mapId : null)` 을 넘긴다.
  **저장 경로는 그대로 끊긴 채**로 협업만 열린다 — 두 가지를 같은 값
  하나(`cloudMapId`)로 판정하고 있던 것이 문제였다. 뜻이 다른 것은 값도
  달라야 한다.
  보내지 못하게 막는 것은 **화면(#307 잠금)과 서버(유료 게이트웨이)** 두
  곳이다. 화면만 막으면 브라우저 콘솔로 우회된다.
  타입 검사 통과(`tsc -b`).

- 2026-08-20 (91차): **읽기 전용을 '표시'에서 '잠금'으로 바꿨다**(사용자 보고).
  #305 로 배너는 떴는데 **편집도 되고 되돌리기도 되고, 저장하면 자기
  문서함에 같은 이름으로 사본이 생겼다.** 사용자가 정확히 짚었다 —
  **주인은 '읽기만' 을 준 것이지 문서를 가져가도 좋다고 한 적이 없다.**
  세 곳을 막았다. ⑴`documentStore` 의 `set` 한 자리에서 **문서(`map`)를
  건드리는 변경을 거절**한다 — 41개 액션마다 검사를 흩뿌리면 하나는 반드시
  빠뜨린다. 서버가 정한 변경(불러오기·원격 반영·닫기)만 `asServerDriven`
  으로 지난다. ⑵툴바에서 **저장·다른 이름으로 저장 버튼을 없앤다** —
  누를 수 있게 두고 거절하는 것보다 없는 편이 정직하다. ⑶`saveCurrentMap`
  이 `isViewerLocked()` 를 보고 거절한다 — 버튼이 없어도 단축키·자동저장
  경로가 남으므로, **문이 있는 모든 곳**을 막아야 한다.
  `readOnlyInfo.viewer` 로 갈래를 나눈 이유도 분명하다 — **다른 세션 잠금**
  은 내 권한이 있는 상태라 사본 저장을 열어 두는 것이 맞고, **열람자**는
  그 자체가 안 된다. 같은 '읽기 전용' 이라도 할 수 있는 일이 다르다.
  타입 검사 통과(`tsc -b`).

- 2026-08-19 (90차): **왼쪽 사이드바를 접힌 채로 시작한다**(사용자 요청).
  로그인·새로고침 직후에 '새 맵' 패널이 펼쳐져 있어서, 정작 보려던
  문서함을 가렸다. `sidebarCollapsed` 기본값을 `true` 로 바꿨다 — 아이콘
  막대는 그대로 남으므로 한 번 눌러 열 수 있고, `setNavTab` 이 열어 주기도
  한다(동작을 없앤 것이 아니라 **처음 상태만** 바꿨다).
  함께 고친 것 — **문서함 안내가 거짓말을 하고 있었다.** 읽기 전용으로
  열릴 때마다 "다른 세션(브라우저)에서 편집 중" 이라고 단정했는데,
  #305 로 **읽기만 권한**이라는 두 번째 이유가 생겼다. 사용자가 할 일이
  다르다 — 앞은 기다리면 되고, 뒤는 주인에게 권한을 올려 달라고 해야
  한다. `openMapHere` 가 `reason` 을 함께 돌려주고 문서함이 그것을 그대로
  보여 준다.
  타입 검사 통과(`tsc -b`).

- 2026-08-19 (89차): **열람자에게 편집을 허용하는 것처럼 보였다** — 실사용에서
  걸렸다. '읽기만' 으로 초대받은 계정이 맵을 고치고 **되돌리기까지** 했고,
  **저장할 때에야** 403 을 만났다. 그때는 이미 한참 작업한 뒤라 **그 편집이
  갈 곳이 없다.** 맵 닫기도 안 됐다(저장이 실패하니 닫기가 멈춘다).
  서버는 처음부터 알고 있었다 — `requireAccessibleMap` 이 `access_role` 을
  판정한다. **알면서 말하지 않은 것**이 문제였다. `GET /maps/:id/document`
  응답에 `role` 을 실었다.
  화면 쪽은 **새로 만들 것이 없었다.** 단일 세션 잠금(2026-08-04)이 이미
  "읽기 전용으로 여는 길"을 갖고 있다 — 링크를 만들지 않아 저장 경로가
  막히고, 배너가 뜨고, 닫기는 저장 없이 그냥 닫는다. `role='viewer'` 를
  그 길에 얹었다.
  다만 **이유는 갈라 적었다.** `editLock='busy'`(내 권한은 있는데 다른
  세션이 편집 중)와 `role='viewer'`(권한 자체가 없다)는 사용자가 할 일이
  다르다 — 앞은 기다리면 되고 뒤는 주인에게 권한을 올려 달라고 해야 한다.
  `readOnlyInfo.reason` 을 두어 배너가 그 문장을 그대로 보여 준다.
  타입 검사 통과(프런트·API 각각 `tsc -b`).

- 2026-08-19 (88차): **인증 프록시의 CORS 허용 주소가 고정값이라 새 프런트가
  로그인 못 했다**(`dev-server-coolify.md` §5.5 ④ 에 경고 추가).
  유료판 프런트를 `pro-dev` 로 올리자 preflight 가 막혔다 —
  `Access-Control-Allow-Origin` 이 `https://dev…` 로 **박혀 있어서** 요청한
  주소(`pro-dev`)와 달랐다. NPM 의 Advanced 설정에 손으로 적어 둔 값이다.
  **허용 목록을 두고 요청한 주소를 그대로 되돌려 주는 방식**으로 바꿨다.
  고정값은 프런트 도메인이 하나 늘어날 때마다 같은 사고를 낸다 —
  §8(임시 도메인) 처럼 **일시적으로 도메인이 늘어나는 절차가 있는 이상**
  구조적으로 다시 걸린다.
  **한 번에 하나씩 바꾼 것이 이번을 갈랐다.** preflight 만 고치고 실제
  응답용 헤더는 일부러 미뤘는데, 그것만으로 로그인이 됐다 → GoTrue 가
  스스로 붙여 준다는 것이 확인됐다. 둘 다 넣었으면 헤더가 **두 개**가 되어
  또 막혔을 것이고, 그때는 원인이 preflight 인지 중복인지 갈리지 않았다.
  문서에도 "실제 응답에는 넣지 말 것"을 근거와 함께 남겼다.

- 2026-08-19 (87차): **dev 서버 로그인이 안 되고 있었다 — `VITE_SUPABASE_AUTH_PREFIX`
  누락**(`dev-server-coolify.md` §5.5 에 경고 추가). 유료판 프런트를 올리려고
  `easymindmap-frontend` 의 환경변수를 복사하다가 이 변수가 **아예 없다**는
  것을 발견했다. 코드는 없으면 기본값 `/auth/v1` 을 쓰는데
  (`supabaseAuth.ts` — `!== undefined` 로 판정하므로 "없음"과 "빈 값"이
  다르다), dev 의 GoTrue 는 **단독 배포라 루트로 서비스한다.**
  실측으로 확인했다 — `/health` 는 `{"version":"v2.194.0","name":"GoTrue",…}`,
  `/auth/v1/health` 는 **`404 page not found`**.
  **내가 만든 문제가 아니라 원래 있던 문제다.** §5.5 표에는 처음부터 올바른
  값이 적혀 있었고, 배포에 반영되지 않았을 뿐이다. 시험으로 잡히지 않은
  이유도 분명하다 — e2e 는 GoTrue 없이 shim 으로 돌아서 **프런트가 어느
  주소를 부르는지는 아예 검증 범위 밖**이다(e2e138 이 같은 이유로 반쪽이었던
  것과 같은 자리다).
  문서에 세 가지를 못박았다. ⑴증상이 **"화면은 뜨는데 로그인만 안 된다"**
  이고 기동 로그에 아무것도 안 남는다는 것 ⑵권장 값을 빈 값이 아니라
  **`/`** 로 바꿨다 — 결과는 같은데(`'/'.replace(/\/$/,'')===''`) UI 가
  빈 값을 저장하지 않는 경우를 피하고, **"넣었는데 비었다"와 "안 넣었다"를
  눈으로 구별**할 수 있다 ⑶`VITE_*` 는 빌드 시점에 박히므로 **고친 뒤
  반드시 재배포**해야 한다는 것.

- 2026-08-18 (86차): **e2e172 — 유료판 배포 준비**(파서 패키징 · 종료 훅).
  유료 모듈을 서버에 올리려고 **배포와 같은 방식**(npm 타르볼 설치)으로
  심어 보다가 둘을 찾았다.
  ⑴ **파서를 밖에서 쓸 수 없었다.** `main` 이 `src/index.ts` 라 Node 가
  읽지 못한다 — mmd 의 **레퍼런스 구현**이라면서 정작 제3자가 설치해 쓸 수
  없는 모양이었다. CJS·ESM·타입을 함께 내도록 고쳤다. 프런트엔드는 그대로
  소스를 본다(`@emm` 별칭) — 고치는 즉시 반영돼야 하기 때문이다.
  ⑵ **재배포 때마다 마지막 편집이 조용히 사라질 뻔했다.** `main.ts` 에
  `enableShutdownHooks()` 가 없어 종료 훅이 한 번도 불리지 않았고, 훅을
  켠 뒤에도 **열린 WebSocket 이 HTTP 서버 close 를 붙잡아** 저장이 20초가
  지나도 시작되지 않았다. 저장을 `beforeApplicationShutdown` 단계로
  올리자 **0.6초**에 저장되고 프로세스는 2.1초에 끝난다(유료 저장소 #15).
  배운 것: `--no-save` 설치는 다음 `npm install` 이 지운다 — 이미지를
  만들 때 **유료 모듈과 파서를 한 번에** 설치해야 한다.
- 2026-08-18 (85차): **e2e171 — 초대 화면과 "공유받은 맵" 목록**(협업 6단계).
  **SQL 없이 협업을 시작할 수 있게 된 날**이다. 그전까지 참가자는 DB 에
  직접 넣어야 했다.
  나눈 자리: **읽기는 코어, 쓰기는 유료.** 코어는 `map_members` 를 읽어
  권한을 판정하고 "공유받은 맵" 목록을 보여 주고, **행을 넣고 빼는 초대
  API 는 유료 모듈**이 가져온다.
  설계에서 갈린 지점 둘. ⑴**공유 목록을 `GET /maps` 에 합치지 않는다** —
  공유받은 맵의 폴더는 **소유자의 폴더**라, 내 트리에 섞으면 있지도 않은
  폴더 안에 파일이 있는 것처럼 보인다. ⑵**초대하면 맵을 협업맵으로
  올린다** — 안 그러면 초대는 됐는데 단일 세션 잠금 때문에 **둘이 열면
  한쪽이 읽기 전용**이 된다.
  **검증이 코드를 고쳤다.** 공유 목록이 늘 비어 있었는데, 원인은
  `u.email`(이메일은 `auth.users` 에 있다)이었다. 그런데 그 오류를
  **catch 가 통째로 삼켜** "공유 없음"으로 보여 주고 있었다 — 컬럼 이름
  하나 틀린 것을 아무도 못 찾는 모양이다. `to_regclass` 로 **표만
  확인**하고 나머지는 드러나게 바꿨다(코어 map-access 와 같은 규칙).
  함께 살린 것: 툴바의 **공유 버튼**. 예전에는 `onClick` 이 없어 **눌러도
  아무 일도 일어나지 않았다** — 가짜 빨간 점을 지웠던 것과 같은 이유다.
- 2026-08-18 (84차): **e2e169 — 협업 프런트엔드 자리**(협업 5단계, 공개 쪽).
  협업 프런트엔드의 첫 문제는 커서도 아바타도 아니었다 — **누가 저장을
  책임지는가**였다. 코어의 자동저장은 문서 **전체 스냅샷**을 올리고 협업은
  글자 단위로 합친다. 둘을 함께 켜면 합쳐 놓은 결과 위에 내 화면을 통째로
  얹어 **같은 순간 남이 고친 것을 지운다.**
  그래서 스위치를 하나 뒀다(`setCollabDriving`). 판정 기준은 **"협업맵이면"
  이 아니라 "협업이 실제로 붙어 있으면"** 이다 — 유료 모듈이 없거나 소켓이
  끊긴 서버에서도 협업맵은 열리는데, 그때까지 저장을 멈추면 **편집이
  어디에도 남지 않는다.** 공개판 검증 13항목이 그 자리를 지킨다.
  **검증이 코드를 고쳤다.** 배지 값을 `saveState` 한 칸에 얹었더니 **맵
  여는 경로가 뒤늦게 `'saved'` 로 덮어써서**, 통째 저장을 안 하고 있는데
  "저장됨"이라고 말하는 화면이 됐다. 몰고 있는 맵 id 를 따로 두고 배지가
  그것을 우선으로 파생하게 고쳤다.
  **검증도 고쳤다.** 원격 변경을 한 번만 넣어서는 "남의 편집이 되돌리기에
  안 쌓인다"를 증명하지 못한다(한 칸 되돌려도 결과가 같아 보인다). 세 번
  넣고 **Ctrl+Z 한 번**으로 내 편집이 돌아오는지 보게 바꾼 뒤에야 가드를
  뺐을 때 실제로 깨졌다.
  함께 막은 것: `packages/pro-ui/` 를 **.gitignore 에 넣었다.** 유료 UI 를
  이 작업 사본에서 빌드하면 `git add -A` 한 번으로 **유료 화면이 통째로
  공개**된다.
- 2026-08-18 (83차): **e2e168 — 참가자 표 델타 스크립트**(런북 §1.5-0-G).
  **4항목**. ①`bash -n` 문법 통과 ②**가짜 `docker` 를 PATH 에 심어** 이
  서버 상황(rbooster + easymindmap)을 재현 → `rb-api-…` 를 건너뛰고
  **우리 표가 있는 DB** 를 고른다 ③진짜 PostgreSQL 에 **두 번 실행해도**
  같은 결과(멱등) ④검증 출력이 표 이름과 참가자 수를 준다.
  e2e166 에서 정한 방식(이름·포트가 아니라 **우리 표로 확인**)을 새 델타에도
  그대로 썼다 — 같은 실수를 세 번째로 하지 않기 위해서다.
- 2026-08-18 (82차): **e2e167 — 공유받은 사람이 맵을 연다** (협업 4단계).
  협업의 첫 장애물은 CRDT 도 소켓도 아니었다. **공유받은 사람이 맵을 아예
  열 수 없다**는 것이었다 — 코어의 모든 맵 조회가 `owner_id = $2` 였다.
  `map_members` 를 **코어에** 두기로 했다. 협업 자체는 유료지만, "이 사람이
  이 맵을 열어도 되는가"는 **데이터를 가진 쪽**이 답해야 한다. 권한 판정이
  플러그인에 흩어지면 **플러그인이 틀렸을 때 남의 문서가 열린다.**
  표가 비어 있으면 코어는 예전과 똑같이 소유자 전용으로 돈다(행을 넣는
  초대 흐름이 유료다).
  **첨부를 함께 열었다.** 이게 없으면 공유받은 맵이 **이미지 자리마다 깨진
  채로** 열린다 — 맵은 보이는데 그림이 안 보이는 것은 공유가 반쯤 된
  것이고, 사용자에게는 그냥 고장으로 보인다. 지우기는 소유자 전용 그대로다.
  **검증이 코드를 고쳤다.** 델타 미적용 서버를 흉내 내려고 표를 지웠더니
  **맵 열기가 통째로 503** 이었다. 코어의 `DatabaseService` 가 `42P01` 을
  **503 예외로 바꿔서** 올려 주기 때문에, 오류 코드를 보고 물러나려던 첫
  구현은 아무것도 잡지 못했다. `to_regclass` 로 **존재 여부를 직접 묻도록**
  바꿨다. "없다"는 답은 60초 뒤 다시 묻는다 — 실측에서 델타를 적용하자
  **재기동 없이 50초 만에** 공유가 살아났다.
  하지 않은 것을 분명히 적어 둔다: **"나에게 공유된 맵" 목록이 없고**
  (`GET /maps` 는 여전히 소유한 맵만 준다 — 맵 id 를 알아야 들어간다),
  **초대 API 도 없다**(참가자 행은 아직 SQL 로만 들어간다).
- 2026-08-18 (81차): **e2e166 — 런북이 남의 앱 DB 를 고르지 않는다**.
  같은 실수가 **두 번째**다. 8월 14일에는 "이미지 이름으로 postgres 를
  찾다가 다른 앱 DB 가 잡혔다"였고(e2e151), 이번엔 **"API 컨테이너를
  이름·포트로 고르다가 rbooster 가 잡혔다"** 였다. 사용자가 델타 SQL 을
  **남의 DB 에 실행**했고, 표가 없어 끊겨서 아무것도 안 바뀌었을 뿐이다.
  **고친 방향이 지난번과 다르다.** 지난번엔 "`DATABASE_URL` 을 읽어라"로
  고쳤는데, 그것만으로는 **어느 컨테이너의** `DATABASE_URL` 인지를 여전히
  추측한다. 이번엔 **우리 표(`map_documents`)가 있는지 직접 확인**하도록
  바꿨다 — 추측이 한 겹도 남지 않는다. 런북의 8곳을 모두 바꿨다.
  **가짜 `docker` 를 PATH 에 심어** rbooster + easymindmap 이 같은 호스트에
  있는 상황을 재현해 확인했다. 서버 스크립트도 검증할 수 있다.

- 2026-08-18 (80차): **e2e165 — 구독 요금을 관리자 화면에서** (사용자 요청).
  용량처럼 요금도 콘솔에서 정한다. 결제가 **청구액을 이 값에서 읽는다** —
  화면이 보낸 금액을 쓰는 길은 아예 만들지 않았다(그러면 1,000원 결제로
  상위 요금제를 받아갈 수 있다).
  **1~999 를 막는다.** PG 최소 결제 금액이 1,000원이라, 통과시키면
  **저장은 되는데 결제창에서 거절**되는 값이 생긴다. `0` 은 "결제하지 않는
  요금제"라는 뜻으로 따로 허용한다.
  **검증에서 잡은 것 둘.** ⑴처음엔 요금을 용량과 **같은 쿼리**로 읽었는데,
  컬럼이 없는 서버(델타 미적용)에서 쿼리 전체가 실패해 **용량 편집까지
  사라졌다.** 새로 더한 것 때문에 이미 되던 것이 사라지면 안 된다 — 쿼리를
  나눴다. ⑵저장 실패 메시지가 "`/v1/health` 의 missingColumns 를 보라"고
  안내하는데 **그 목록에 이 컬럼이 없었다.** 아무것도 알려주지 않는 곳을
  가리키는 안내라 `REQUIRED_COLUMNS` 에 넣었다.
  요금 변경은 **회원 행을 건드리지 않는다** — 이미 결제한 원장은 그때의
  청구액을 들고 있어 과거 결제가 흔들리지 않는다.

- 2026-08-18 (79차): **e2e164 — 결제 통지 경로를 레이트 리밋에서 뺀다** (PG 준비).
  사이다페이 연동 설계에서 **코어를 먼저 고쳐야 할 것 2개**를 짚었는데,
  **되돌려 깨뜨리기가 그중 하나를 뒤집었다.**
  ⑴ **레이트 리밋 예외는 진짜였다** — 빼면 통지 경로가 429 로 막힌다.
  PG 는 429 를 실패로 보고 재전송을 소진한다 → 돈은 빠져나갔는데 원장은
  미결제. 헬스체크와 같은 이유로 비켜 준다.
  ⑵ **폼 파서 추가는 필요 없었다.** `main.ts` 에 JSON 파서만 보여서
  "폼 인코딩 본문이 빈 객체로 들어온다"고 적었는데, **파서를 빼고 다시
  재 보니 그대로 들어왔다** — Nest 가 기본으로 등록한다.
  `useBodyParser('json', …)` 은 JSON 설정만 바꾼다. **코드를 읽고 내린
  결론이 틀렸고, 되돌려 깨뜨리는 검증이 그것을 잡았다.** 근거가 틀린
  변경은 넣지 않는 쪽이 맞아서 `main.ts` 는 원복했다.
  기본 한도 100kb 는 통지 본문(수백 바이트~2KB)에 충분하다.

- 2026-08-18 (78차): **e2e163 — 트리 모양 규칙을 한 벌로** (협업 준비).
  `27-sync-model.md` §4 가 "규칙을 두 벌로 만들지 않는다"고 적어 둔 것을
  실제로 지킬 수 있게 했다. 순환 판정과 고아 찾기를 **순수 함수로
  `packages/emm-parser`(공개)** 에 두었다 — 유료 협업 모듈도 이것을
  가져다 쓴다. 트리 모양은 **포맷의 일부**라 공개가 맞다(경계 §3.1 ②).
  갈린 지점 둘. ⑴**판정할 수 없으면 막는다** — 사슬을 훑는 상한을 두고,
  넘으면 `true`(이동 거절). 이미 순환이 들어간 문서를 만나도 **무한
  반복에 빠지지 않는다.** ⑵**고아는 지우지 않고 뿌리로 올린다.**
  순환에 갇혀 뿌리에 못 닿는 노드도 고아로 센다 — **화면에서 사라지는
  것은 부모가 없는 것과 똑같기** 때문이다.
  적합성 12/12 무회귀 확인.

- 2026-08-18 (77차): **e2e162 — Yjs 실측** (협업 착수 전).
  설계 문서에 **"구현 전에 재 봐야 한다"** 고 적어 둔 것을 건너뛰지 않고
  쟀다. 결과는 설계를 **바꾸지 않아도 된다**는 쪽이었다 — 인코딩이 우리
  JSON 의 1.28배, 한 글자 전파 24바이트, 물질화 15ms.
  **§3 에서 겁냈던 묘비 문제는 구조 편집에서는 없었다** — 1만 번 편집 뒤
  1.07배, **노드를 절반 지우면 오히려 0.56배로 줄었다.** 무서운 것은
  구조가 아니라 **바이트를 CRDT 에 넣었을 때**다(그래서 사진을 뺀 것이
  맞았다).
  **대신 새 제약이 드러났다.** 서버 메모리가 노드당 약 2.1KB — 사람 수가
  아니라 **동시에 열려 있는 큰 맵 수**에 비례한다. 1만 노드 맵 100개면
  약 2GB 다. 설계의 "아무도 없으면 내린다"가 **선택에서 필수로** 바뀌었고,
  인스턴스당 상한과 **거절 이유를 말하는 것**을 구현 항목에 넣었다.
  **재지 않은 것을 재지 않았다고 적었다** — awareness 오버헤드, 브라우저
  메모리, 접속자 20명 상한의 근거. 마지막 것은 이번 측정이 답하지 않는다:
  대역폭이 아니라 **화면에 아바타 20개가 의미 있는가**가 진짜 질문이다.

- 2026-08-18 (76차): **e2e161 — 루트 노드 사진이 MD 로 나간다** (B17).
  e2e159 검증 중 발견한 유실 버그다. 루트에 붙인 사진이 MD 내보내기에서
  **사라졌다**(HTML 은 정상이었다).
  **직렬화만 고치면 안 됐다.** 파서는 첫 견출 앞의 문단을 루트 노트로
  담으므로, 내보내기만 고치면 돌아올 때 **사진 문법이 그대로 적힌 루트
  노트**가 된다 — 유실이 오염으로 바뀔 뿐이다. 파서에 "첫 견출 전의
  사진만 있는 문단 → 루트 사진" 갈래를 함께 넣었다.
  **기존 적합성 12/12 무회귀**를 먼저 확인하고 손댔다 — 파서는 왕복
  규칙이 얽혀 있어 한 갈래를 넣으면 다른 갈래가 조용히 바뀐다.
  배운 것: `files/` 상대 경로는 **본문이 아니라 메타데이터·ZIP 이
  복원한다**(가지 노드도 같은 규칙). 이걸 모르고 본문 왕복을 기대해서
  **멀쩡한 동작을 두 번 실패로 읽었다.**

- 2026-08-18 (75차): **e2e160 — 안 쓰는 사진만 지운다** (B16 ② 슬라이스 4 · 마지막).
  **사용자 파일을 지우는 코드**라 안전장치를 셋 두고 각각을 검증했다.
  ⑴**우리가 옮긴 사진만**(`img-<해시>.<확장자>` 이름) — 잘못 돌아도 사람이
  올린 파일은 안전하다. ⑵참조는 **현재 문서 + 모든 히스토리 버전**에서
  모으고, 사진만이 아니라 **사람이 붙인 첨부까지** 센다 — 하나라도
  빠뜨리면 쓰는 파일을 지운다. ⑶**하루가 지난 것만** — 사진을 지우고
  자동저장이 돈 직후 Ctrl+Z 를 누르면 다시 필요해진다.
  **설계에서 놓쳤다가 검증에서 잡은 것**: 처음엔 바뀐 저장에서만 정리했다.
  그런데 사진을 지운 저장은 **한 번뿐이고 그때는 유예기간 안**이라 못
  지운다 — 그 뒤로는 문서가 그대로라 **정리할 기회가 영영 오지 않는다.**
  무변경 저장 경로에도 정리를 넣었다.
  **내 오해 둘.** ⑴`keepVersion:true` 픽스처 때문에 히스토리 버전이 사진을
  붙들고 있었는데 GC 버그로 의심했다 — **코드가 옳았다.** ⑵옛 첨부 id 를
  물고 있는 픽스처를 재사용해 GC 가 "안 쓰는 사진"으로 옳게 판정한 것을
  실패로 읽었다. **검증 문서는 매번 현재 DB 에서 떠야 한다.**
  알려진 한계로 남긴 것: 사용자가 올린 파일 이름이 우연히 우리 꼴이고
  어디서도 참조되지 않으면 지워진다.

- 2026-08-16 (74차): **e2e159 — 저장하면 사진이 저장소로 옮겨간다**
  (B16 ② 슬라이스 3). **65,941 바이트 → 741 바이트.** 여기서 문서가
  실제로 가벼워졌다.
  설계에서 갈린 지점 넷. ⑴**주소는 상대 경로** — 서버는 브라우저가 어느
  주소로 접속했는지 모르고, **도메인이 바뀌면 절대 URL 이 전부 깨진다.**
  사람이 붙인 첨부는 절대 URL 이라 프런트가 둘 다 알아보게 넓혔다.
  ⑵**내용 해시로 같은 사진을 알아본다** — 이게 없으면 조용히 망가진다:
  화면은 저장 뒤에도 **메모리에 data URL 을 들고 있어** 자동저장마다 같은
  것을 또 보내고, 그러면 **저장할 때마다 사진이 하나씩 늘어** 사용자
  용량을 갉아먹는다. ⑶**쿼터를 재기 전에 옮긴다** — 순서를 바꾸면 같은
  바이트를 문서와 첨부에서 두 번 센다. ⑷**옮기다 실패하면 그 사진만
  원래대로 둔다** — 저장을 실패시키면 사용자가 사진 한 장 때문에 편집분
  전체를 잃는다. 다만 **쿼터 초과(413)는 그대로 올린다.**
  되돌려 깨뜨리기를 두 방향으로 했다 — 이관을 끄면 옛 동작 그대로,
  다시 켜면 **옛 문서를 읽어 주고 다음 저장에서 옮긴다**(일괄
  마이그레이션 없이). 이게 역호환의 전부다.
  배운 것: `POST /maps` 응답 키는 `id` 가 아니라 **`mapId`** 다.

- 2026-08-16 (73차): **e2e158 — 사진 이관의 읽는 쪽** (B16 ② 슬라이스 1·2).
  아직 사진을 옮기지 않았지만 **받는 쪽을 먼저 깔았다.** 순서를 바꾸면
  옮기기 시작한 그 순간부터 내보내기가 깨진 파일을 만들어 낸다.
  **아직 없는 것을 검증하는 방법** — 진짜 1×1 PNG 를 첨부로 올리고, 그
  URL 을 `image.src` 에 넣은 문서를 손으로 만들어 돌렸다. "쓰는 쪽이
  없으니 검증도 못 한다"가 아니다.
  설계에서 갈린 지점 셋. ⑴**우리 것만 손댄다** — 남의 사이트 사진은 원래
  부터 인터넷이 있어야 보이는 것이라 그대로 둔다. ⑵**못 받은 사진을
  지우지 않는다** — 원래 src 를 남기고 몇 장인지 `external` 로 알린다.
  조용히 넘기면 사용자가 반쪽 파일을 온전한 줄 안다. ⑶**토큰을 문서에
  저장하지 않는다** — 만료되므로 저장하면 어느 날 사진이 전부 깨진다.
  그릴 때마다 붙인다.
  **검증에서 잡은 것 둘.** HTML 내보내기에 **첨부가 없으면 일찍 반환하는
  길**이 있어서, 사진 되돌리기를 그 위에 두지 않으면 **사진만 있는 맵이
  서버 URL 로 나갔다**. 그리고 직렬화가 담을 수 있는 형식이 넷뿐이라,
  그 밖의 형식을 data URL 로 바꾸면 **사진이 통째로 빠진다** — 담을 수
  없으면 손대지 않는 쪽이 맞다.
  **별건 발견**: MD 내보내기가 **루트 노드 사진을 빠뜨린다**(B17). 검증
  중 기댓값이 3인데 2가 나와 알았다 — 내 변경 때문이 아니라 원래 그렇다.

- 2026-08-16 (72차): **사진 이관 설계 확정** (B16 ②) — e2e 없음(설계).
  조사에서 **계획을 바꾼 것 하나, 막는 것 둘**이 나왔다.
  **바꾼 것** — 참조 형식을 새로 만들려다 그만뒀다. 첨부가 이미 같은
  문제를 풀어 뒀다(`{API}/v1/attachments/<id>` + `attachmentFetchUrl()`
  이 쓸 때 토큰을 붙인다). 사진도 그 규약을 그대로 쓰면 **mmd 포맷이
  안 바뀐다** — 새 필드는 파서·직렬화·불러오기를 다 건드리고, 포맷
  변경은 **공개 표준의 문제**가 된다.
  **막는 것 ①** 직렬화가 `http(s)` 사진 src 를 URL 그대로 내보낸다.
  사진이 우리 서버 URL 이 되면 내보낸 ZIP·HTML 이 **서버가 살아 있어야
  열리는 파일**이 된다 — `content-permanence.md` 가 §1 에서 약속한
  "파일 하나로 온전히"가 깨진다.
  **막는 것 ②** 지운 사진이 저장소에 남아 **용량이 안 줄어든다.** 정리
  하려면 **현재 문서 + 그 맵의 모든 히스토리 버전**에서 참조를 모아야
  한다 — 현재 문서만 보고 지우면 **과거 버전이 깨진다.**
  그래서 슬라이스를 4단계로 나누고 **읽는 쪽을 쓰는 쪽보다 먼저** 두었다.
  순서를 바꾸면 그 순간부터 내보내기가 깨진 파일을 만든다.

- 2026-08-16 (71.5차): **작업 사본이 또 되돌아갔다** — 이번엔 **31커밋**.
  `claude/doc-images` 브랜치를 만들 때 `git fetch` 없이
  `git checkout -B <브랜치> origin/main` 을 써서, **낡은 remote-tracking
  ref** 를 기준으로 잡았다. 그 위에 커밋하고 **푸시까지 했다** — 병합
  했으면 #257~#287 이 통째로 되돌아갈 뻔했다.
  CLAUDE.md §2.3 이 `git fetch origin` 을 **먼저** 하라고 적어 둔 이유가
  이것이다. 이번엔 `origin/main` 이라고 썼으니 최신일 것이라 여겼는데,
  **remote-tracking ref 는 fetch 하기 전까지 낡은 채로 있다.** 브랜치를
  만들기 전이 아니라 **커밋하기 전에도** 한 번 더 봐야 한다는 것을
  이번에 배웠다(푸시 뒤에 알아챘다). 고친 방법: 변경분을 패치로 떠 두고
  최신 `origin/main` 에서 브랜치를 다시 잡아 재적용했다.

- 2026-08-16 (71차): **e2e157 — 협업맵이 편집 잠금을 비켜 간다** (B16 ①).
  `27-sync-model.md` 가 "협업의 첫 장애물은 CRDT 가 아니라 `map_edit_locks`"
  라고 짚은 그 자리를 고쳤다. `maps.kind` 를 보지 않아 두 사람이 열면
  **둘째가 읽기 전용**이 되던 것이다.
  **네 군데를 다 비켜 줘야 했다** — 저장 · 열기 · 하트비트 · 해제. 판정을
  `isCollabMap()` 하나로 모은 이유가 그것이다. 특히 **하트비트**가 조용하다:
  표를 그냥 두면 갱신 행이 0이라 `held:false` 가 나가고, 프런트는 그것을
  편집권 상실로 읽어 **맵과의 연결을 끊는다.** 25초마다 편집이 로컬 초안으로
  빠지는데 화면에는 "저장 안 됨"만 뜬다.
  열기에서는 `editLock` 을 **아예 주지 않는다** — `'acquired'` 로 답하면
  **잠근 적이 없는데 잠갔다고 말하는 것**이다.
  **검증에서 내 실수 둘을 잡았다.** ⑴`PUT /document` 는 `editSession` 을
  **본문**으로 받는데 쿼리에 넣어, 잠금 주인의 저장까지 409 가 났다 —
  코드가 아니라 검증이 틀렸다. ⑵두 맵에 같은 제목을 줘서 **제목 중복 409**
  가 났는데, 잠금 409 와 **상태 코드가 같아** 잠금이 깨진 것처럼 보였다.
  **409 는 코드가 아니라 문장으로 판정해야 한다** — 그러지 않으면 다른
  이유로 나는 409 를 "고쳐야 할 버그"로 착각하거나, 반대로 진짜 잠금 실패를
  놓친다.
  되돌려 깨뜨리기도 했다 — `kind` 를 `solo` 로 바꾸면 다시 잠긴다.

- 2026-08-16 (70차): **협업 동기화 모델 설계** (`27-sync-model.md`) —
  e2e 없음(설계 문서). 구현 전에 **무엇으로 합칠지**를 정했다.
  **먼저 확인한 것이 설계를 바꿨다.** 기존 `25-map-collaboration.md` 는
  Supabase Realtime · Redis · WebSocket Gateway 를 전제하는데 **셋 다
  코드에 없다**(Supabase 는 Auth 전용, Redis 의존성 없음,
  `@nestjs/websockets` 미사용). "이미 있는 것을 쓰면 공수가 준다"가 그
  설계의 근거였는데 그 '이미 있는 것'이 없다 — 없는 것을 전제로 세운
  계획은 착수하는 날 무너진다. 그 문서 머리에 경고를 붙이고 로드맵의
  같은 문장도 정정했다.
  결정 여섯. ⑴**LWW 대신 CRDT(Yjs)** — LWW 는 텍스트 동시 편집에서
  **한쪽 문장을 통째로 버리고**, 트리 이동·삭제가 얽히면 적용 순서에
  따라 결과가 달라진다. ⑵**CRDT 에는 구조와 텍스트만** — 이미지 바이트를
  넣으면 업데이트 로그에 영원히 남는다(CRDT 는 지운 것도 묘비로 든다).
  ⑶**트리 규칙은 우리가 지킨다** — CRDT 는 "모두 같은 결과"만 보장하지
  그 결과가 옳은지는 모른다. ⑷전송은 우리 WebSocket 하나(Redis 는 지금
  넣지 않는다 — 없어도 되는 부품을 넣으면 그것이 죽었을 때의 장애를
  공짜로 얻는다). ⑸**정본은 여전히 `map_documents.doc`** — 형식을 갈면
  내보내기·히스토리·문서함이 두 벌이 되고, **유료 모듈을 떼면 문서가
  남지 않는다.** ⑹Undo 는 자기 origin 한정(안 그러면 Ctrl+Z 가 남이 방금
  한 일을 되돌린다).
  **가장 값어치 있는 발견** — 협업의 첫 장애물은 CRDT 가 아니라
  `map_edit_locks` 다. 지금 `maps.kind` 를 보지 않아 **두 사람이 열면
  둘째가 읽기 전용**이 된다. 이것과 "이미지를 문서 밖으로"를 **B16(공개
  코어)** 으로 갈라냈다 — 둘 다 협업이 없어도 값어치가 있어, 협업을 안
  하기로 해도 버리는 일이 되지 않는다.
  **재지 않은 것을 재지 않았다고 적었다** — 이 선택들은 구조상의 이유로
  고른 것이지 벤치마크 결과가 아니다(§12).

- 2026-08-16 (69차): **e2e156 — 협업 자리가 서버에 물어본다** (B15).
  프런트 확장점(`@pro` 별칭 + 스텁)과 메뉴 자리를 붙였다. **`/v1/features`
  를 부르는 첫 소비자**가 생겼다 — 그전까지 서버는 답할 준비만 되어 있고
  아무도 듣지 않았다.
  화면이 **지어내지 않는 것 셋**이 이번의 핵심이다. ⑴이유를 우리가 고쳐
  쓰지 않는다 — 바꿔 쓰면 만료·미계약·서버 설정 누락이 화면에서 같은 말이
  되어, 서버에서 갈래를 나눈 이유가 사라진다. ⑵**서버에 못 물었을 때
  "꺼졌다"고 단정하지 않는다** — 백엔드가 잠깐 죽은 것을 "유료 기능입니다"로
  보여 주면 사용자는 **있지도 않은 결제를 의심한다.** ⑶서버는 켜졌다는데
  유료 UI 가 없으면 **그 사실을 말한다** — 조용히 빈 화면을 주면 배포에서
  UI 를 빠뜨린 것을 아무도 못 찾는다.
  **함께 지운 것** — 레일 아래에 읽지 않은 메시지를 뜻하는 **빨간 점**이
  붙은 "협업 채팅" 버튼이 있었다. 누르면 아무 일도 없었고, 점은 오지도
  않은 메시지를 왔다고 말하고 있었다. 자리를 살리면서 뺐다.
  배운 것: 콘솔의 `Failed to load resource` 는 **주소를 담지 않는다.**
  문자열로 걸러 통과시키면 **무엇이 실패했는지 모른 채** 초록불이 된다.
  `requestfailed` 로 URL 을 모아 판정하도록 고쳤고, 그 결과 남은 실패가
  외부 폰트 CDN(이 샌드박스의 프록시가 막는 것) 하나뿐임을 확인했다.

- 2026-08-16 (68차): **/v1/features 가 코어 카탈로그를 뼈대로 삼는다** (B15).
  e2e155 에 4항목 추가(→ 28항목). 유료 모듈이 목록을 **통째로** 답하게 두면,
  모듈이 코어보다 오래된 판일 때 **새 기능이 목록에서 통째로 사라진다.**
  화면은 빈 자리를 "그런 기능이 원래 없다"로 읽으므로 **사용자는 살 수 있는
  기능이 있는 줄도 모르게 된다** — 돈이 걸린 조용한 버그다. 뼈대를 코어가
  들고, 유료 모듈은 그 위에 상태만 얹도록 고쳤다.
  반대 방향도 막았다 — 모듈이 카탈로그에 없는 id 를 주면 **감추지 않고 뒤에
  붙인다.** 코어보다 새 모듈이 먼저 나올 수 있고, 그때 감추면 같은 문제가
  반대로 생긴다. 이름은 코어 것을 쓴다(화면 문구의 주인은 코어다).
  검증은 **dist 를 손으로 고쳐** 오래된 모듈을 흉내내 확인했다 — 코드를
  읽어서 "그럴 것이다"로 넘기면 이런 것은 안 잡힌다.

- 2026-08-16 (67차): **병합 정책 축소** — e2e 없음(규칙 문서).
  사용자 요청으로 §2.0 의 예외를 **스키마 파괴 하나만** 남겼다.
  가른 기준은 "되돌릴 수 있나" 하나다 — **코드는 revert 로 끝나지만
  지워진 데이터는 돌아오지 않는다.** 표·컬럼을 **더하는 것**은 파괴가
  아니므로 멈추지 않는다(지금까지의 멱등 델타 SQL 그대로).
  없앤 예외 셋은 **버린 것이 아니라 내 일로 옮겼다** — CI 빨간불은
  "멈춤"이 아니라 "고치고 병합", 검증 실패는 "못 했다고 적고 병합",
  설계 갈림길은 "내가 고르고 이유를 적기". 예외를 지우면서 그것들을
  그냥 없던 일로 하면 **빨간불을 병합해도 규칙상 문제없는** 상태가
  된다 — 그게 이번 변경의 유일한 함정이었다.

- 2026-08-16 (66차): **e2e155 — 유료 확장점을 하나의 이음매로 일반화** (B15).
  #279 의 협업 전용 확장점(`collab/`)을 `pro/` 로 바꾸고, 경로를
  `/v1/collab/*` 두 개에서 **`GET /v1/features` 하나**로 줄였다.
  **왜 지금인가** — 유료 범위가 MVP 이외 전부가 되면서, 기능마다 구멍을
  뚫으면 코어에 거의 똑같은 모듈이 8개 생기고 **기능이 하나 늘 때마다
  공개 코어를 고쳐야** 한다. 그러면 확장점을 만든 의미가 없다. 그리고
  `/v1/collab/*` 를 **쓰는 곳이 아직 하나도 없어서** 지금이 가장 쌌다.
  검증은 지난번처럼 **양방향**이다 — 스텁 10 + 가짜 유료 패키지 9 +
  **지우면 되돌아오는지** 5. 이번엔 유료 모듈이 **자기 경로를 가져오는
  것**(`/v1/collab/ping`)까지 확인했다. 이음매의 핵심이 "구현이 자기
  것을 통째로 들고 온다"이므로 그게 안 되면 일반화가 실패한 것이다.
  갈린 지점 셋. ⑴**주입 토큰을 문자열로** — 클래스·심볼이면 유료 패키지가
  코어의 값을 import 해야 같은 토큰이 되는데, 문자열은 값이 같으면 같은
  토큰이다. **두 저장소가 서로의 타입을 몰라도 DI 가 이어진다.**
  ⑵**기능 목록은 코어가 안다** — 로드맵에 이미 공개된 정보이고, 화면이
  꺼진 기능의 **자리도 그려야** 하기 때문이다. 비공개인 것은 무엇이
  있는가가 아니라 **어떻게 동작하는가**다. ⑶**스텁이 빈 목록을 주지
  않는다** — 비면 화면이 "그런 기능이 원래 없다"로 읽는다.
  배운 것: 가짜 패키지를 **순수 JS** 로 쓰면 데코레이터를 못 쓰는데,
  `@Module` 을 그냥 쓰면 `require` 가 문법 오류로 던지고 **try/catch 가
  그걸 삼켜 "패키지가 없다"로 조용히 오인**된다. 확장점의 try/catch 는
  이렇게 **실수를 감추는 성질**이 있어, 검증에서 로그를 반드시 본다.

- 2026-08-16 (65차): **private 저장소 이름 변경 마무리** — e2e 없음(문서만).
  `easymindmap-collab` → **`easymindmap-pro`**(사용자). 담는 것이 협업만이
  아니게 되면서 이름이 좁아졌다. **배포가 붙기 전이라 값이 거의 안 들었다** —
  고칠 것은 문서의 이름 언급뿐이었다. GitHub 이 옛 URL 을 리다이렉트로 살려
  두지만 **누가 옛 이름으로 저장소를 새로 만들면 끊기므로** 리다이렉트에
  기대지 않고 링크를 다 고쳤다. 남겨 둔 교훈: 이름을 바꿔야 할 것 같으면
  **배포가 붙기 전에** 한다 — 붙은 뒤에는 Coolify Source·배포 키·CI 까지
  따라 움직인다.

- 2026-08-16 (64차): **오픈코어 경계 재정의** (B15) — e2e 없음(문서만).
  유료 범위가 협업만이 아니라 **MVP 이외 제품 기능 전부**로 정해졌다
  (사용자 결정). 코드는 건드리지 않았고 다음 PR 로 미뤘다.
  **확인부터 했다** — 로드맵의 V1~V3 기능(WBS·Redmine·Obsidian·번역·
  대시보드·Workflow)이 공개 저장소에 **구현돼 있는지** 파일 목록으로
  훑었다. 전부 설계 문서만 있고 코드가 없다. 협업 관련 코드는
  `CollabAvatars`·`CollabCursor` **105줄**뿐이고 `COLLAB_PRESENCE_UI=false`
  로 꺼진 목데이터 껍데기라 경계상 올바른 쪽(자리는 공개)에 있다.
  **그래서 소급해서 지울 것이 없다** — 있었다면 지워도 회수되지 않으므로
  이 확인이 먼저였다.
  설계에서 갈린 지점 셋. ⑴**이음매를 하나로** — 유료 기능이 8개면 코어에
  똑같은 모듈이 8개 생기고 기능이 늘 때마다 코어를 고쳐야 한다. 코어는
  `@easymindmap/pro` 하나만 찾는다. ⑵**"MVP 에 없으면 유료"의 예외 셋을
  미리 박았다** — 운영 도구(관리자 콘솔·헬스체크·백업)는 파는 게 아니라
  돌리는 데 필요한 것이라 공개, **mmd 포맷·파서는 공개**(표준의 레퍼런스
  구현이라 비공개로 돌리면 표준이 아니게 되고 **파일 호환이 깨지면 사용자가
  자기 문서를 잃는다**), 화면의 자리는 공개. ⑶라이선스 판정은 비공개 쪽 —
  공개 코어에 두면 지우면 그만이다.
  **§7 을 정정했다** — 전에 "코어를 npm 의존성으로 당겨 태그로 고정한다"고
  적었는데, 확인해 보니 **코어에 태그가 하나도 없고**(0개) npm workspaces
  모노레포도 아니다(루트에 package.json 이 없다). 성립하지 않는 방식을
  적어 둔 것이라 "코어를 clone 해서 얹는다 · 커밋 SHA 로 고정"으로 고쳤다.

- 2026-08-15 (63차): **e2e154 추가 — 협업 확장점을 실제로 뚫었다** (B15).
  62차의 설계대로 서버 쪽 자리를 만들었다. 계약·스텁·모듈·컨트롤러.
  **가장 중요한 검증은 양방향이다.** 스텁이 404 를 주는 것만 보면 절반이다 —
  `node_modules` 에 가짜 유료 패키지를 만들어 **구현이 정말로 스텁을
  밀어내는지**(로그가 `설치됨` 으로 바뀌고, join 이 200 으로 성공하고,
  구현이 만든 세션이 그대로 오는지) 보고, **패키지를 지우면 다시 스텁으로
  돌아가는지**까지 확인했다. 확장점은 "구현이 꽂힌다"가 핵심인데 그걸
  검증하지 않으면 꽂히지 않는 확장점을 만들 수 있다.
  갈린 지점 셋. ⑴**경로를 공개 코어에 둔다** — 유료 모듈이 경로까지
  만들면 404 가 "원래 없는 기능"인지 "유료라서 없는 것"인지 구분되지 않는다.
  ⑵**`status` 는 로그인 없이 답한다** — 화면이 메뉴를 그릴지 정하는 데
  쓰므로 로그인 전에도 알아야 한다. ⑶**헬스체크에 협업 표를 넣지 않는다** —
  넣으면 공개판만 배포했을 때 영원히 `degraded` 가 된다.
  **화면 쪽은 일부러 미뤘다.** 협업 메뉴 자리는 에디터 탭 레지스트리를
  함께 건드려야 하고, 아무도 쓰지 않는 스텁은 죽은 코드가 된다. 서버가
  이미 "켜졌는지 + 왜 꺼졌는지"를 답하므로 화면은 그때 물어보면 된다.
  배운 것: **NestJS 의 POST 기본 응답은 201 이다.** 이 저장소 관례대로
  `@HttpCode(200)` 을 붙였다(검증에서 201 이 나와 알았다).

- 2026-08-15 (62차): **오픈코어 경계 설계** (B15) — e2e 없음(설계 문서).
  "Apache 2.0 으로 공개했는데 유료 협업 기능 소스는 어떻게 관리하나"에
  답한 결과다. 결정: **저장소는 공개 그대로, 구현만 private. 설계 문서는
  공개에 남긴다.**
  확인한 사실 셋.
  ⑴**법적으로는 나눌 필요가 없다.** Apache-2.0 은 허용적 라이선스라
  **독점 파생을 명시적으로 허용**하고, SaaS 공개 의무도 없다. 나누는
  이유는 **git 저장소가 통째로 public/private 이라 실수로 커밋되면
  되돌릴 수 없기 때문**이다 — 법이 아니라 사고 방지다.
  ⑵**이미 쓰고 있는 패턴이 있다.** 관리자 콘솔의 결제관리 탭이
  `준비 중` 자리만 차지하는 것(`TABS[].soon`)이 정확히 확장점이다.
  프런트 별칭도 `@emm` → `packages/emm-parser` 로 선례가 있다.
  ⑶**설계 문서는 이미 공개돼 있었다**(COLLAB-01~17, collaboration/).
  되돌릴 수 없으므로 "그대로 둔다"를 결정으로 못 박았다.
  갈린 지점: **코어는 유료 모듈의 타입을 import 하지 않는다** — 계약만
  보고 구현은 런타임에 꽂힌다. 그래야 공개 저장소만으로 타입체크가 통과한다.
  그리고 **스텁이 기본이다** — 유료 모듈이 없는 것이 오류가 아니라
  공개판의 정상 동작이다.
  적어 둔 원칙: **판단이 서지 않으면 private 에 둔다.** 공개로 옮기는 것은
  언제든 되지만 그 반대는 불가능하다.

- 2026-08-15 (61차): **e2e153 추가 — 헬스체크 감시** (B14 ⑤).
  "무언가 잘못돼도 사용자가 말해 줘야 안다"를 고쳤다.
  갈린 지점 셋. ⑴**API 안이 아니라 호스트에서 돈다** — API 안에 넣으면
  **API 가 죽었을 때 아무도 알리지 못한다**(배포 직후 기동 실패가 정확히
  그 경우다). ⑵**새로 넣을 설정이 없다** — 받는 사람은 `ADMIN_EMAILS`,
  메일 서버는 `SMTP_*` 를 **`docker inspect`** 로 읽는다. 컨테이너가 멈춰
  있어도 읽히기 때문에 API 가 죽은 상황에서도 보낼 수 있다.
  ⑶**알림 피로를 막는다** — 상태가 바뀔 때만, 계속 나쁘면 하루 한 번만.
  **검증에서 진짜 버그를 잡았다**: 첫 실행에서 정상인데도 `복구됨` 메일을
  보냈다(이전 상태가 없으니 "바뀐 것"으로 본 것이다). 설치하자마자 뜬금없는
  복구 메일이 온다 — 첫 실행 + 정상이면 조용하도록 고쳤다.
  배운 것: 메일 헤더는 **CRLF** 다. `base64 -d` 앞에서 `\r` 을 빼지 않으면
  제목 해독이 빈 문자열이 되고 **단언이 조용히 통과**한다.
  **작업 사본이 또 되돌아갔다** — 이번 턴에만 두 번(하루 세 번째). §2.3
  규칙대로 커밋 전에 확인해 두 번 다 잡았다.

- 2026-08-15 (60차): **DB 백업 — 확인해 보니 하나도 없었다** (B14 ④).
  Coolify → `easymindmap-db` → Backups 가
  `No scheduled backups configured.` 였다. **지금 서버가 죽으면 전부
  잃는다.** 런북 §2.1 에 즉시 1회 백업·자동 백업(cron)·복원 절차를 적었다.
  **가장 중요한 함정: Coolify 기본 백업으로는 로그인 계정이 빠진다.**
  GoTrue 는 별도 데이터베이스(`gotrue`)를 쓰는데 Coolify 는 기본적으로
  `POSTGRES_DB` **하나만** 담는다(Import 화면의
  `Backup includes all databases` 체크박스가 그 증거다). 그대로 복원하면
  **맵은 살아나는데 아무도 로그인할 수 없다.** 그래서 `pg_dumpall` 로
  인스턴스 전체를 담게 했고, 스크립트가 담긴 데이터베이스 목록을 먼저
  출력해 `gotrue` 가 있는지 눈으로 확인하게 했다.
  적어 둔 원칙: **백업은 "잡아 뒀다"가 아니라 "되돌려 봤다"여야 믿을 수
  있다.** 운영 인스턴스를 세울 때 dev 백업을 복원해 보는 것이 가장 싼
  리허설이다.
  **또 사고.** 이번 턴에도 컨테이너가 재시작되며 작업 사본이 `4ffdca1`
  로 되돌아가 있었다(58차와 같은 일, 하루에 두 번). 이번에는 §2.3 규칙대로
  **커밋 전에 확인해서** 잡았다 — 낡은 파일 위에 쓴 편집을 버리고
  `origin/main` 위에서 다시 했다. 규칙이 실제로 값을 했다.

- 2026-08-15 (59차): **개인정보 처리방침 초안** (B14 ⑥).
  법률 문서라 e2e 가 없다. 대신 **수집 항목을 기억이 아니라 코드에서**
  뽑았다 — `schema.sql` 의 컬럼과 `account.service.ts` 의 탈퇴 처리를
  읽어 항목·보유기간·파기 방식을 적었고, 각 절에 근거 파일을 달았다.
  확인하면서 나온 것 셋.
  ⑴**AI 는 우리 서버를 거치지 않는다.** 브라우저가 사용자 키로 AI
  제공자를 직접 부른다(`aiProviders.ts`) — 서버에는 AI 모듈이 없다.
  "맵 내용을 AI 에 보낸다"고 잘못 적을 뻔했고, 실제로는 **적을 수 있는
  가장 강한 문장**("회사 서버로 전송되지 않습니다")이 사실이었다.
  ⑵**휴대전화번호를 받아 두고 쓰지 않는다**(`phone_verified_at` 은 항상
  NULL). 쓰임새가 없으면 **수집 항목에서 빼는 것**이 맞다 — 안 쓰는
  개인정보는 위험만 남는다. 방침에 그렇게 적었다.
  ⑶**저장 버전 이력은 보유 기간이 없다.** 처리방침에 "무제한"이라고 적을
  수는 있지만 좋은 답이 아니다 — 기간·개수 상한을 정해야 한다.
  못 한 것: **법률 검토.** 나는 변호사가 아니고, 사업자 정보·보호책임자·
  시행일은 사용자만 채울 수 있다. 문서 맨 위에 그렇게 적었다.

- 2026-08-15 (58차): **백로그 현행화 + 안 하기로 한 것 세 가지.**
  "그럼 PG만 남았건가?"에 답하려고 백로그를 읽어 보니 **표가 낡아 있었다.**
  ⑴`B9 첨부` 는 "설계 완료·구현 대기"였지만 **P1 과 청크 업로드는 이미
  끝났다**(2026-08-02·08-06). 남은 것은 P2~P4 뿐이다.
  ⑵`B14 외부 공개 준비` 는 "구멍은 레이트 리밋과 가입 통제 둘"이라고
  적혀 있었지만 **둘 다 이미 막혔다** — 레이트 리밋(08-08)·가입 이메일
  인증(08-09). 남은 것은 **③별도 인스턴스 ④DB 백업 ⑤모니터링
  ⑥개인정보 처리방침** 넷이고, **오픈을 막고 있는 것은 결제(PG)가 아니라
  이쪽이다.**
  안 하기로 한 셋(C5 이어받기 · 캔버스 전역 드롭 · 되돌리기 영구 보관)은
  **이유까지** 백로그와 각 기능 문서에 적었다 — 적어 두지 않으면 다음에
  또 올라와 같은 논의를 반복한다.
  **작업 중 사고 하나.** 컨테이너가 재시작되면서 작업 사본이 **18커밋 뒤로**
  돌아가 있었는데(HEAD=4ffdca1) 그것을 모르고 브랜치를 만들어 커밋·푸시했다.
  병합했다면 #256~#274 를 통째로 되돌릴 뻔했다. `origin/main` 위로 다시
  만들어 바로잡았다. **규칙: 컨테이너 재시작 뒤에는 브랜치를 만들기 전에
  `git fetch && git log --oneline origin/main -1` 로 기준을 확인한다.**

- 2026-08-15 (57차): **e2e152 추가 — 칸은 늘 두고, 중복 창을 줄였다.**
  사용자 지적 둘.
  ⑴**"IP 값은 없더라도 IP 컬럼은 있어야 되지 않나?"** 맞다. 값이 없으면
  칸을 숨기던 것은 GoTrue 가 IP 를 **영원히** 안 주던 때의 판단이었다
  (그때는 칸이 통째로 `—` 라 "고장 났다"로 읽혔다). 이제 값이 채워지므로
  숨기면 **회원마다 표의 칸 수가 달라진다** — 관리자가 두 회원을 나란히
  볼 때 같은 화면을 다른 것으로 읽게 된다. 빈 값은 `—` 로 두고 이유는
  목록 아래 한 줄이 말한다.
  ⑵**스크린샷에서 잡은 것: 중복 방지 창이 실제 로그인을 삼켰다.**
  04:27:41 앱 로그인 → 04:28:20 관리자 콘솔 로그인(39초 차)에서 뒤엣것의
  IP 가 비어 있었다. 60초 창에 걸린 것이다. 그런데 **긴 창은 애초에 필요가
  없었다** — 기록은 `authStore` 의 로그인·가입에서만 부르고, 새로고침·탭
  복원은 로그인을 다시 하지 않아 부르지 않는다. 남는 위험은 같은 요청의
  중복 전송뿐이라 **5초**면 충분하다. 2초/6초 간격으로 눌러 두 경우가
  각각 막히고 기록되는 것을 확인했다.
  배운 것: **막는 규칙은 무엇을 막는지 정확히 알고 정해야 한다.** "새로고침
  때문에"라고 적어 놓고 실제로는 새로고침이 그 경로를 타지도 않았다 —
  그 사이 진짜 로그인만 잃고 있었다.

- 2026-08-14 (56차): **런북의 DB 찾기와 사설 IP 안내를 고쳤다.**
  둘 다 **실사용에서 깨진 것**을 고친 것이다.
  ⑴**델타 SQL 이 DB 를 못 찾았다.** 스크립트가 이미지 이름에 `postgres` 가
  든 컨테이너를 찾는데, 이 서버의 앱 DB 는 **이미지가 ID(`33f923b05f64`)로만**
  보여 걸리지 않았다. 대신 다른 앱의 DB 와 `coolify-db` 가 잡혀
  `role "postgres" does not exist` 로 끊겼다 — 계정 이름도 컨테이너마다
  다르다. **API 의 `DATABASE_URL` 을 그대로 따라가도록** 바꿨다(§1.5-0-A).
  추측이 없고 엉뚱한 DB 를 건드릴 위험도 없다.
  ⑵**`/v1/health/ip` 가 고칠 수 없는 자리를 고치라고 안내했다.** 사슬이
  `192.168.0.1, 192.168.0.74` 처럼 **둘 다 사설**일 때, 기존 판정은 사슬이
  하나일 때만 원인을 짚어서 "TRUST_PROXY 조정이 필요합니다"라고만 말했다.
  그런데 사슬에 공인 IP 가 없으면 그 설정으로는 아무것도 달라지지 않는다.
  이제 그 경우를 알아보고 **가르는 법**(휴대폰 LTE 로 다시 열어 보기)을
  알려 준다.
  배운 것: **"고칠 수 없다"와 "여기를 고쳐라"를 섞지 않는다.** 안내가
  틀리면 사용자가 엉뚱한 곳을 붙들고 시간을 쓴다.

- 2026-08-14 (55차): **e2e150 추가 — 안 보이는 이유를 갈라 말한다.**
  "이젠 이력화면에서 IP가 빠졌다"(사용자). 54차에서 IP 를 채우고도 화면은
  **왜 안 보이는지 한 가지로만** 말하고 있었다 — 원인이 둘인데.
  ⑴`login_events` 표가 없다(델타 SQL 미적용) ⑵표는 있는데 그 사람이
  **기록 시작 뒤로 아직 로그인하지 않았다.** 앞은 관리자가 SQL 을 넣어야
  하고, 뒤는 사용자가 다시 로그인하면 된다 — **할 일이 정반대**다.
  서버가 `ipSource` 로 갈라서 주고, 화면이 각각 무엇을 하면 되는지 짚는다.
  **표 유무는 캐시하지 않는다.** 델타 SQL 은 서버가 도는 중에 적용되므로,
  캐시하면 적용하고도 재기동 전까지 계속 "표가 없다"고 답한다.
  안내가 **거짓말이 아닌지**까지 봤다 — "다시 로그인하면 보인다"고 적어
  놓고 실제로 로그인 폼을 눌러 IP 가 나오는 것을 확인했다.

- 2026-08-14 (54차): **e2e149 추가 — 로그인 접속 IP 를 우리가 남긴다.**
  53차에서 "GoTrue 가 IP 를 기록하지 않아 보여 줄 수 없다"고 밝혔던 것을,
  **우리가 직접 기록해서** 채웠다. 로그인 성공 직후 `authStore` 가
  `POST /v1/account/login-event` 를 한 번 부르고 서버가 그때의 IP·기기를
  남긴다.
  갈린 지점 넷.
  ⑴**IP 는 본문으로 받지 않는다.** 클라이언트가 보낸 IP 는 위조할 수 있고,
  그러면 남의 접속인 척 심을 수 있다. 서버가 요청에서 직접 본다 — 본문에
  `ip` 를 실으면 400 이다.
  ⑵**우리 기록이 로그인 목록의 기준은 아니다.** 목록·횟수는 여전히 GoTrue
  감사 로그가 기준이고, 우리 것은 IP·기기를 **덧붙일** 뿐이다. 우리 것만
  보면 이 기능 이전의 로그인이 통째로 빠진다.
  ⑶**시각으로 맞추되 ±60초·일대일.** 두 기록은 같은 로그인인데 1~2초
  다르다. 창을 넓히면 1분 간격 로그인 둘의 IP 가 서로 바뀌고(실제로 그런
  기록이 있다), 일대일이 아니면 한 기록이 여러 줄에 번져 **실제보다 많은
  곳에서 들어온 것처럼** 읽힌다.
  ⑷**못 맺은 줄은 비워 둔다.** 8월 14일 이전 로그인이 그렇다. 화면이 왜
  비었는지 밝힌다 — 없는 접속을 지어내지 않는다.
  검증에서 배운 것: **`INET` 컬럼은 `::text` 가 `/32` 를 붙인다.** 화면에
  `203.0.113.9/32` 로 새어 나가는 것을 보고 기존 컬럼과 같은
  `VARCHAR(45)` 로 맞췄다. 한 저장소 안에서 IP 를 두 가지로 담을 이유가 없다.
  검증 방식: **진짜 로그인 폼을 눌러** 확인했다(가짜 GoTrue 로그인 서버).
  API 만 직접 부르면 "화면이 정말 부르는가"가 검증에서 빠진다.

- 2026-08-14 (53차): **e2e148 추가 — 가로 스크롤 · 건수 규칙 · IP.**
  사용자 지적 셋을 한 번에 다뤘다.
  ⑴**가로 스크롤.** 회원관리는 칸이 11개다. 곁들이 정보(`문서 33KB ·
  첨부 0`, `Windows 11 · Chrome 136 · IP`)를 같은 줄에 붙이면 표의 최소
  너비가 **1424px** 이 되어 그릇(1242px)을 넘는다. 아래 줄로 내리니
  들어왔다. 콘솔 폭도 1280 → 1560 으로 넓혔지만 **그건 고친 대목이
  아니다** — 되돌려 깨뜨려 구분했다.
  ⑵**"일부만 나온다"의 규칙.** 서버가 최근 50건까지 준다. 그런데 화면은
  "최근 N건입니다"라고만 써서 **그것이 전부인지 잘린 것인지 알 수 없었다.**
  서버가 `limit` 을 함께 주고, 화면이 `최근 50건까지만 (전체 141회)` 와
  `기록 전체 8건` 을 갈라 쓴다.
  ⑶**IP 가 비어 있다.** 우리 문제가 아니었다 — supabase/auth v2.194.0 이
  `token.go`·`logout.go` 에서 `NewAuditLogEntry(…, "" , …)` 로 **빈
  문자열**을 넣는다(소스에서 확인). payload 에도 IP 키가 없다. 그래서
  **칸을 아예 만들지 않고** 왜 없는지 한 줄로 말한다 — 줄줄이 `—` 는
  "기록이 없다"가 아니라 "고장 났다"로 읽힌다. 값이 있는 경우에는 칸이
  나오도록 읽기는 남겼다.
  검증에서 배운 것: **측정 대상을 잘못 잡으면 단언이 늘 통과한다.**
  처음에 `admin-members > div` 의 마지막 자식을 쟀는데 그건 표가 아니라
  **표 아래 안내 문구**였다(그릇=내용이라 항상 "안 넘침"). 손잡이를 붙여
  다시 쟀다.
  못 한 것: **진짜 접속 IP.** 우리가 직접 기록해야 한다(로그인 직후 우리
  API 를 부르는 방식) — 별도 작업으로 남긴다.

- 2026-08-14 (52차): **e2e147 추가 — 관리자 콘솔 스크롤.**
  "설정관리 화면이 스크롤이 안되어 하단의 내용이 짤린다" (사용자 지적).
  원인은 관리자 코드가 아니라 **에디터를 위한 전역 규칙**이었다 —
  `global.css` 의 `html, body { overflow: hidden }`. 캔버스가 페이지째
  구르면 안 되어 둔 것인데, `minHeight:100vh` 짜리 긴 문서인 관리자 화면이
  `#root` 밖으로 넘치자 body 가 그대로 잘라냈다.
  **전역 규칙을 풀지 않았다** — 풀면 에디터가 깨진다. 관리자 화면만
  `height:100vh + overflow-y:auto` 로 **자기 스크롤 그릇**이 되게 했고,
  탭 머리글은 `sticky` 로 붙여 긴 목록 아래에서 되올라오지 않게 했다.
  로그인 카드도 같이 고쳤다. 낮은 창에서 **`align-items: center` 는 넘칠 때
  위쪽을 잘라먹는다** — `margin: auto 0` 으로 바꿔야 위가 살아 있다.
  검증에서 배운 것: **`scrollTop` 을 프로그램으로 넣으면 이 버그가
  재현되지 않는다.** `overflow:hidden` 인 body 도 스크립트로는 움직이기
  때문이다. 사용자가 겪은 것은 "휠이 안 먹는다"이므로 **실제 휠 이벤트**로
  재현해야 했다 — 처음에 scrollTop 으로 재현하려다 통과해 버려 고쳤다.

- 2026-08-14 (51차): **e2e146 추가 — 설정관리 편집(DB 값만).**
  "DB 값만 편집 열고 나머지는 조회로" (사용자 결정). 열린 것은
  **요금제 한도 하나**다.
  **환경변수를 열지 않은 이유**: 관리자 콘솔이 서버를 멈출 수 있는 도구가
  된다. `CORS_ORIGIN` 하나만 잘못 넣어도 전원이 로그인하지 못하고, 콘솔도
  같은 API 를 쓰므로 **그 상태를 화면에서 되돌릴 수 없다.**
  갈린 지점 셋.
  ⑴**함수에서 표로 옮겼다.** 용량 숫자가 `plan_quota_bytes()` 본문에 박혀
  있어 바꾸려면 배포가 필요했다. 씨앗 INSERT 는 **`ON CONFLICT DO
  NOTHING`** 이다 — `DO UPDATE` 로 넣어 보니 `schema.sql` 재적용에
  **관리자 수정이 그대로 되돌아갔다.**
  ⑵**기존 회원을 어떻게 할 것인가.** `users.quota_bytes` 는 요금제가 바뀔
  때만 트리거가 따라오므로 표만 고치면 아무 일도 안 일어난다. 그렇다고
  전원을 덮으면 **특별 계약이 조용히 깎인다** — 실제로 덮어 50 GB 가
  20 GB 로 사라지는 것을 봤다. 그래서 **옛 한도와 정확히 같은 사람만**
  옮기고, 손대지 않은 인원수를 화면이 함께 밝힌다.
  ⑶**편집 가능 여부는 서버가 정한다.** 화면이 `source === 'db'` 로
  짐작하면, 표가 아직 없는 서버(델타 적용 전)에서 **입력칸이 먼저 생기고
  저장에서 터진다.** 그 상태를 재현해 입력칸이 0개인 것까지 확인했다.
  못 한 것: **편집 이력이 남지 않는다.** `plan_quotas.updated_by` 에
  마지막으로 바꾼 사람만 남는다 — 언제 누가 얼마로 바꿨는지의 목록은 없다.

- 2026-08-14 (50차): **e2e145 추가 — 관리자 도메인 분기와 환경 배지.**
  **개발은 경로(`pro-dev.mindmap.ai.kr/admin`), 운영은 도메인
  (`admin.easymindmap.org`)** 으로 간다(사용자 결정). 운영만 나누는
  이유는 하나다 — 그래야 프록시에서 **IP 제한**을 걸 수 있다. 경로로만
  갈려 있으면 에디터까지 같이 막힌다.
  갈린 지점 셋. ⑴**관리자 도메인에서는 경로와 무관하게 콘솔만 뜬다.**
  `?map=` 로도 에디터가 열리면 IP 제한을 우회하는 통로가 된다.
  ⑵**앞자리만 같은 주소를 관리자로 착각하지 않는다** — `/administrator`,
  `web.` 호스트를 실제로 열어 확인했다. ⑶**개발 콘솔과 운영 콘솔은 화면이
  똑같다.** 개발인 줄 알고 운영 회원의 요금제를 바꾸는 실수가 가능해져
  `로컬/개발/운영` 배지를 붙였다 — 판정은 **프런트 주소가 아니라 API
  주소**로 하고(실제로 건드리는 데이터가 거기 있다), **모르면 '운영'으로
  본다**(개발을 운영으로 잘못 부르면 조심할 뿐이지만 반대는 사고다).
  검증에서 배운 것: **호스트명 분기는 `localhost` 로 확인할 수 없다.**
  `/etc/hosts` 에 `admin.localhost` 를 심어 진짜 이름으로 열어야
  `startsWith('admin.')` 가 실제로 검증된다.
  못 한 것: **운영 콘솔은 실제로 세우지 못했다.** 운영 VM 과
  `easymindmap-prod` 프로젝트가 없다 — 코드와 순서(admin-console.md §7)만
  준비했고, 서버가 생긴 뒤 확인해야 한다.

- 2026-08-14 (49차): **e2e144 추가 — 로그인 이력 전체(횟수·시각·IP).**
  48차에서 못 한 것을 했다. GoTrue 관리자 API 는 마지막 시각만 주므로
  **감사 로그(`auth.audit_log_entries`) 를 직접 읽는다** — 앱 DB 가 아닌
  GoTrue DB 라 연결이 하나 더 필요하다(`GOTRUE_DATABASE_URL`).
  갈린 지점 셋. ⑴**설정이 없으면 빈 목록이 아니라 "볼 수 없다"** 고
  말한다 — 빈 목록은 "로그인한 적이 없다"로 읽힌다. 설정을 뺀 API 를
  따로 띄워 기동이 되는지, 200 에 `available:false` 가 실리는지 봤다.
  ⑵**목록에 함께 싣지 않는다** — 회원 200명이면 감사 로그를 200번
  뒤진다. 누른 사람 것만 그때 가져온다. ⑶**자동 토큰 갱신은 뺐다** —
  하루 수십 건이 섞이면 사람이 한 일이 묻힌다.
  사용자 쪽은 **경로에 id 를 두지 않았다**(`/v1/account/logins`).
  받을 자리가 없으면 남의 것을 넣어 볼 수도 없다 — 다른 사용자의
  토큰으로 자기 것만 나오는지 확인했다.
  못 한 것: **감사 로그 표의 실제 모양은 내가 만든 표로만 확인했다.**
  dev 의 진짜 GoTrue DB 를 열어 보지 못했으므로, 배포 후 관리자 콘솔에서
  실제 이력이 뜨는지 한 번 봐야 한다.
  덤으로 48차 때 **e2e143·142·141 세 줄이 리터럴 `\n` 으로 한 줄에
  뭉쳐 있던 것**을 풀었다(표가 한 칸으로 뭉개져 있었다).

- 2026-08-13 (48차): **e2e143 추가 — 진짜 로그인 이력.**
  그동안 회원관리의 '마지막 활동'은 **저장 기록**이었다(로그인 기록이
  우리 DB 에 없어서). GoTrue 관리자 API 로 **진짜 로그인 시각**을
  가져와 칸을 나눴다 — 회원탈퇴·비밀번호 재설정이 쓰는 것과 같은 길이라
  새 환경변수가 필요 없다.
  갈린 지점 둘. ⑴**로그인과 저장을 합치지 않는다** — 로그인만 하고
  저장하지 않을 수도, 오래 열어 둔 탭이 저장만 계속할 수도 있다.
  ⑵**못 가져와도 목록은 열린다** — 이력은 덤이다. 대신 응답의
  `loginHistoryAvailable` 로 화면이 왜 비었는지 밝힌다. GoTrue 를 실제로
  죽여서 이 두 가지를 확인했다.
  못 한 것: 로그인 **횟수**와 이력 목록. GoTrue 관리자 API 가 마지막
  시각만 준다 — 감사 로그를 읽으려면 그 DB 연결이 따로 필요하다.

- 2026-08-13 (47차): **e2e142 추가 — 비밀번호 재설정.**
  런북의 서버 명령(§1.5-0-D)으로만 가능하던 것을 화면으로 옮겼다.
  설계에서 갈린 지점 셋.
  ⑴**계정이 있는지 알려 주지 않는다** — 응답이 계정 유무에 따라
  달라지면 아무나 가입된 주소를 알아낼 수 있다. 없는 계정에도 같은
  모양으로 답하되 메일은 보내지 않고, 화면 문구도 "가입된 계정이라면"
  으로 단정하지 않는다.
  ⑵**표가 한 번만 쓰이게** — 재설정표는 HMAC 이라 DB 를 보지 않는다.
  검증에서 **같은 표로 두 번 바뀌는 것을 실제로 확인**하고, 인증번호
  줄을 GoTrue 호출 전에 지워 회수하도록 고쳤다(동시 요청까지 막으려면
  호출 뒤가 아니라 앞이어야 한다).
  ⑶**비밀번호의 주인은 GoTrue** — 우리 DB 는 손대지 않고 관리자 API 로
  바꾼다. 회원탈퇴가 계정을 지울 때와 같은 길이다.

- 2026-08-13 (46차): **e2e141 추가 — 로그인 라벨과 비밀번호 변경.**
  관리자 로그인의 두 번째 칸이 비밀번호인데 **라벨이 없었다**
  (사용자: 아이디 밑의 란은 무엇인가?). placeholder 만 두면 브라우저
  자동완성이 채우는 순간 사라져, 그 칸이 무엇인지 알 방법이 없어진다.
  두 로그인 화면 모두 `아이디 (이메일)`·`비밀번호` 라벨을 붙였다.
  이어서 **비밀번호 변경**을 붙였다. 관리자 콘솔에 초기 비밀번호가 따로
  없다는 점(1단계는 그 사람의 앱 계정으로 로그인한다)을 화면과 문서에
  분명히 적고, 폼은 **한 벌로** 두어 앱 아바타 메뉴와 관리자 콘솔이 같은
  것을 쓴다 — 최소 길이·확인 입력·오류 문구가 갈리지 않게.
  검증에서 배운 것: **메일 제목을 인코딩된 채로 비교하면 무엇을 넣어도
  통과한다.** 처음 쓴 단언이 그랬고, MIME 해독 후 비교하도록 고쳐서야
  진짜 검증이 됐다.

- 2026-08-13 (45차): **e2e140 추가 — 관리자 콘솔.**
  "admin 페이지를 만들자 — 2단계 로그인, 기본 계정 ok@baro.pro,
  회원관리·결제관리·설정관리." 설계에서 갈린 지점 넷.
  ⑴**비밀번호는 우리 서버를 지나가지 않는다** — 1단계는 프런트가 GoTrue
  로 직접 로그인하고, 우리는 그 토큰만 검증한다.
  ⑵**관리자 명단은 환경변수**다. DB 컬럼이면 DB 를 건드릴 수 있는 사람이
  스스로를 관리자로 올릴 수 있다. 명단에서 빼면 이미 발급된 표도 즉시
  무효가 되도록, 표 검증이 서명·만료를 통과한 뒤 명단을 다시 본다.
  ⑶**설정값을 베껴 적지 않는다** — env·DB·코드에서 살아 있는 값을
  가져온다. 베껴 적으면 원본이 바뀔 때 관리 화면이 조용히 거짓말을 한다.
  레이아웃 픽셀은 일부러 뺐다(정책 값이 묻힌다).
  ⑷**없는 데이터를 있는 척하지 않는다** — 로그인 이력이 없으므로
  '로그인 정보' 대신 '마지막 활동·최근 30일 저장'으로 적었다.
  검증에서는 **가짜 SMTP** 를 세워 실제로 발송된 메일에서 인증번호를
  읽었다 — 심어 넣으면 발송 경로가 검증에서 빠진다.

- 2026-08-11 (44차): **e2e139 추가 — 가입 화면의 돌아가기 버튼.**
  "가입하기 버튼 밑에 '이미 계정이 있습니다 — 로그인'이 **안내 메시지처럼**
  보인다. '로그인 화면으로 돌아가기'라고 하고 버튼으로 만들어 달라."
  요소는 처음부터 `<button>` 이었다 — 테두리·배경이 없어 그렇게 보이지
  않았을 뿐이다. **그래서 'button 인가'를 묻는 시험으로는 못 잡는다.**
  계산된 스타일(테두리·배경·굵기·높이)을 재고, **주된 행동보다 약한지**
  까지 함께 본다. 둘이 같아 보이면 무엇을 눌러야 할지 고민하게 된다.
  규칙으로 남긴 것: **누를 수 있는 것은 눌러 보이게, 문구는 상태가
  아니라 행동으로**(auth-session-ui.md §11.1-1).

- 2026-08-11 (43차): **e2e138 추가 — 회원탈퇴가 로그인 계정까지 지우는가.**
  e2e137 이 32항목을 통과했는데도 **운영에서는 반쪽**이었다. dev 서버는
  GoTrue 가 **별도 DB(`gotrue`)** 에 살고 앱 DB 의 `auth.users` 는
  껍데기(shim)인데, 검증 환경은 GoTrue 없이 shim 하나만 쓴다. 그래서
  껍데기를 지우고 "지웠다"고 답해도 시험은 통과했다 — 실제로는 자료만
  사라지고 **같은 이메일로 재가입이 막힌다.**
  **교훈: 검증 환경과 운영 환경이 다른 지점을 먼저 적어 두고 시작한다.**
  이번에는 배포 문서에 이미 적혀 있었는데 읽지 않았다.
  고친 방향 셋. ⑴GoTrue 관리자 API 로 **양쪽**을 지운다. ⑵관리자 토큰은
  이미 가진 JWT 비밀키로 **직접 서명한다** — 서비스 키를 따로 보관하지
  않는다. ⑶**모르면 모른다고 답한다**: 주소가 없는 supabase 배포는
  `loginAccountRemoved: false` 를 내고 화면도 그대로 알린다. 예전 이름
  `authRemoved` 는 껍데기만 보고 true 를 내서 오해를 줬다.

- 2026-08-11 (42차): **e2e137 추가 — 회원탈퇴.**
  "가입 후 회원탈퇴도 만들어 달라." 지우는 기능은 **지워지는지보다
  안 지워져야 할 것이 남는지**가 어렵다. 갈린 지점 셋.
  ⑴**남의 맵에 남긴 히스토리는 그 맵의 것**이다 — `created_by` 만
  비우고 행은 남긴다. 함께 지우면 남의 계정 히스토리에 구멍이 난다.
  ⑵**만료 전 토큰이 계정을 되살린다** — AuthGuard 의 JIT 프로비저닝이
  없는 사용자를 만들어 주기 때문이다. 되살아나면 그 이메일이 다시 잡혀
  **같은 주소로 재가입할 수 없게 된다.** 그래서 `deleted_accounts`
  묘비를 두고 가드가 먼저 본다. 이 검증은 **묘비를 지웠을 때 실제로
  되살아나는 것까지** 확인해 장치가 일한다는 것을 증명했다(⑭).
  ⑶**첨부는 메타와 파일이 따로 산다** — CASCADE 는 DB 행만 지운다.
  저장소 접두사(`u/<id>`·`tmp/<id>`)를 통째로 지우지 않으면 디스크에
  주인 없는 파일이 남는다.
  표가 없는 서버에서도 탈퇴가 되도록 낮춰 두고(경고 로그 + `/health`),
  그 상태까지 시험에 넣었다 — 배포와 델타 SQL 사이에는 반드시 틈이 있다.

- 2026-08-09 (41차): **e2e136 추가 — 회원가입.**
  "가입 버튼을 누르면 바로 가입되는 것 같은데, 이메일 인증·성명·휴대폰을
  받아 free 로 가입시켜 달라." 설계에서 갈린 지점 셋.
  ⑴**메일은 우리 API 가 보낸다** — 앞으로 나갈 메일이 여럿이라(재설정·
  초대·용량 알림) 문구·발신자·제한을 한 규칙으로 묶어야 한다. 통로는
  환경변수라 Workspace → SES 로 옮겨도 코드가 안 바뀐다.
  ⑵**인증표(HMAC)로 ②와 ③을 잇는다** — 가입은 GoTrue 에서 일어나 그 사이에
  세션이 새로 생긴다. 표가 "어느 이메일을 확인했는지" 스스로 말하게 만들어,
  세션에 이메일이 없는 dev 스텁에서도 가입이 끝난다.
  ⑶**설정이 없어도 앱은 죽지 않는다** — 개발 모드에서는 코드를 화면에
  보여 주고 그 사실을 밝힌다(운영에서는 절대 안 나간다).
  만들다 잡은 실수 하나: 인증번호 두 호출에 **토큰을 붙이고 있었다**.
  로그인 전에 부르는 요청이라, 인증이 켜진 배포에서는 401 이 나 **가입
  자체가 막힐** 뻔했다 — apiClient.req 에 anon 표시를 더해 고쳤다.

- 2026-08-09 (40차): **e2e135 추가 — 체크리스트 표시 파리티.**
  "지난번에는 문제 없던 것이 오류가 나는 일이 없게 해 달라"는 지적과 함께
  받은 3건. 정직하게 나누면 **내가 만든 것 하나, 원래 있던 것 셋**이다.
  ⑴뷰어 체크의 **취소선은 내가 넣었다**(#243) — 인스펙터를 보고 따라
  했는데, 정작 맵 노드의 체크는 취소선을 긋지 않아 규칙이 갈렸다.
  ⑵인스펙터의 9px ✓, ⑶머리글의 상시 ☑ 아이콘, ⑷팝업 제목의 원문 마커는
  **전부터 있던 것**이다. 다만 **뷰어의 체크를 누를 수 있게 만든 순간**
  아무도 누르지 않아 드러나지 않던 차이가 한꺼번에 보였다.
  그래서 개별 수정에 더해 **§5-1-6 을 규칙으로 세웠다** — 체크가 나타나는
  네 자리(맵 노드·아웃라인/칸반·인스펙터·팝업/뷰어)를 적고, 표시 규칙
  5개를 못 박고, "새 자리에 같은 개념을 그릴 때는 기존 자리를 먼저 보고
  맞춘다. 다르게 하려면 기존 자리도 함께 바꾼다"를 작업 규칙으로 남겼다.
  e2e135 는 **네 자리를 한 번에** 훑어, 한 곳만 바뀌면 실패한다.

- 2026-08-09 (39차): **e2e134 확장 — 내부 IP · 위장 브랜드.**
  실서버에 올린 뒤 두 가지가 드러났다. ⑴**IP 가 전부 내부 주소**(PC 도
  휴대폰도 192.168.x.x) — `trust proxy` 를 1단계로 뒀는데 실제 배포는
  nginx → Traefik **두 단계**라 nginx 의 IP 에서 멈췄다. 단계 수를 사람이
  세는 방식은 프록시가 늘거나 줄면 조용히 틀리므로 **"사설망 주소는 전부
  우리 프록시"**로 바꿨다(TRUST_PROXY 로 덮어쓸 수 있다). 레이트 리밋도
  같은 값을 쓰므로 **모든 사용자가 한 바구니에 담기던 것**까지 같이
  고쳐졌다. ⑵**브라우저가 `Not;A=Brand 8`** — 크로미움이 일부러 끼워 넣는
  위장(GREASE) 항목이 그대로 저장됐다. 구두점이 실행마다 달라
  (`Not)A;Brand`/`Not;A=Brand`/`Not_A Brand`…) 나열식 필터가 `=` 조합에서
  샜다 → **글자·숫자만 남겨** 비교한다.
  추측으로 고치지 않으려고 **`GET /v1/health/ip`** 를 함께 넣었다 —
  서버가 내 IP 를 무엇으로 보는지(사슬·헤더·trustProxy)와 무엇을 고쳐야
  하는지(`hint`)를 그대로 돌려준다.

- 2026-08-09 (38차): **e2e134 추가 — 저장한 자리(기기·브라우저·IP).**
  사용자 요청: "히스토리에 실행한 Platform(Windows 11··, Android V14,
  iOS…)·브라우저 종류·IP 도 같이 기록하고 보여 달라." 이어서 "내 문서에서도
  파일명에 호버링하면 상세하게 — 아니면 오른쪽에 상세정보 아이콘".
  설계에서 갈린 지점 둘. ⑴**IP 는 서버만 정한다** — 클라이언트가 보낸 값을
  쓰면 위조된다. `trust proxy: 1` 이 이미 걸려 있어(레이트 리밋과 같은 근거)
  프록시가 붙인 마지막 값만 믿는다. 몸통으로 `client.ip` 를 보내면 전역
  화이트리스트에 걸려 400 이다. ⑵**플랫폼은 클라이언트가 더 정확하다** —
  User-Agent 문자열로는 **Windows 10 과 11 이 갈리지 않는다**(둘 다
  'Windows NT 10.0'). Client Hints 의 platformVersion 이 13 이상이면
  Windows 11 이라는 규칙은 스크립트에서만 물어볼 수 있어, 프런트가 알아내
  보내고 서버는 못 받았을 때만 UA 로 추정한다.
  검색 기능에서 겪은 사고(새 컬럼을 무조건 SELECT → 스키마 미적용 서버
  503)를 되풀이하지 않으려고 `information_schema` 로 컬럼 유무를 보고
  **있을 때만** 넣는다. 캐시는 1분 **양방향** — 컬럼을 실제로 지워 보고
  (목록·저장·히스토리 200), 다시 넣어 재기동 없이 붙는 것까지 확인했다.

- 2026-08-09 (37차): **e2e133 확장 — 마커 개수 배지 · 줄마다 생긴 스크롤바.**
  #243 을 쓰신 뒤 두 가지 보고. ⑴**뷰어에 개수 숫자가 없다** — 에디터는
  인디케이터가 2개 이상이면 작은 숫자를 붙이는데 뷰어에는 그 코드가 아예
  없었다. 노트 종류별·링크·첨부·멀티미디어 **모든 마커**에 같은 자리·같은
  크기로 붙였고, 색은 다크에서도 따라 바뀌도록 `SKIN.accent` 로 뒀다.
  ⑵**체크 오른쪽에 상하 화살표(뷰어)·회색 바(에디터)가 생긴다** — 내가
  #243 에서 넣은 것이었다. 클릭 판정을 넓히려고 글리프에 위아래 padding
  2px 을 줬는데, 그 블록이 `overflow-x: auto` 라 CSS 가 `overflow-y` 도
  auto 로 계산해 **줄마다 세로 스크롤바**가 생겼다. 좌우 padding 만
  남겼다(높이는 이미 줄높이라 세로 판정은 그대로다). 규칙으로 적어 뒀다
  — coding-conventions.md §5-1-5 의 경고 문단.

- 2026-08-09 (36차): **e2e133 추가 — 체크박스 토글.**
  사용자 보고: "노드의 체크, 첨부의 체크 들이 모두 체크 및 체크해제가
  안 된다, HTML 뷰어에서도 마찬가지다." 확인한 사실은 셋으로 갈렸다.
  ⑴**뷰어는 정말 읽기 전용이었다** — 체크 글리프에 클릭 핸들러가 아예
  없었다(주석에도 "읽기 전용"이라 적혀 있었다). 이제 눌린다.
  ⑵**노트 뷰어 팝업(노드의 ✓ 인디케이터)도 읽기 전용이었다** — 체크는
  좌측 노트·태그 탭에서만 바꿀 수 있었다. 팝업이 화면에 크게 떠 있는데
  거기서 안 눌리니 "안 된다"로 보이는 게 당연하다. 이제 팝업에서도
  토글한다. ⑶**맵 노드 글자 안의 체크는 코드상 동작했다** — 다만 판정이
  13px 사각형뿐이라 조금만 빗나가면 노드가 선택돼 "안 눌린다"로 보인다.
  사방 6px 로 넓혔다(coding-conventions.md §5-1-5 로 규칙화).
  **뷰어 체크가 어디에 남는가**는 사용자 질문이기도 했다 — 내보낸 HTML
  은 정적 파일이라 스스로를 못 고친다. 파일별 localStorage 키에
  **원본과 다른 것만** 담아, 같은 브라우저에서 다시 열면 살아난다.
  맵 파일 자체는 바뀌지 않는다(그러려면 에디터에서 체크하고 다시 내보낸다).
  덤으로 체크 항목 **연속 입력**(Enter/Shift+Enter → 다음 항목)을 넣었다.

- 2026-08-08 (35차): **e2e132 추가 — 문서함 내용 검색.**
  사용자 질문: "폴더명·파일명만 검색하는데 파일 안(맵의 노드, 노트)
  내용에서도 검색 가능하나?" — 불가능했다. 프런트 판정이
  `name.includes(q)` 한 줄이었고 서버 `GET /maps` 에 검색 파라미터 자체가
  없었다. 저장 시 DB 트리거가 만드는 `map_documents.search_text` +
  pg_trgm 로 서버 검색을 넣었다. 결과 표시는 처음에 맞은 줄 미리보기
  문장이었으나, 같은 날 2차에 사용자 결정으로 **이름 글자 강조 +
  `맵(N건)` 배지**로 바꿨다 — 맵 하나에서 여러 노드·노트가 걸리면 대표
  문장을 고르는 문제가 끝없이 복잡해진다.
  실측으로 걸러낸 것 셋 — ⑴질의 형태(맵 3,000개×200노드·색인 42MB,
  3글자): 두 테이블에 걸친 OR 337ms → 하위 질의 276ms → **MATERIALIZED
  CTE 1.8ms**. 앞의 둘은 trigram 인덱스를 못 쓴다(OR 안의 hashed SubPlan).
  ⑵`search_text` 를 늘 SELECT 하면 **스키마 미적용 서버에서 문서함
  목록이 통째로 503** 이 된다 — 검색할 때만 고르도록 고쳤고, 그 상태의
  폴백(이름 검색 + 배너)도 실제로 컬럼을 지워 확인했다. ⑶첨부의 data URL
  을 색인에 넣으면 색인이 문서만큼 커진다 — 첨부는 **파일명만** 넣는다.
  2차에서 검색 범위에 **링크 이름·주소·첨부 파일명**도 더했다 (25항목).

- 2026-08-08 (34차): **e2e131 추가 — 뷰어 도형 파리티.**
  사용자 보고: "에디터에서는 도형 없음이 되는데 HTML 뷰어에서는 도형이
  있다." 원인은 내보내기가 노드 `style` 을 화이트리스트로 추리면서
  **`shapeType` 을 빠뜨린 것**이었다(PR #232). 뷰어에 `noShape` 분기
  코드는 있었지만 값이 온 적이 없어 늘 false 였다. 맵 설정(레벨별 기본
  도형)도 뷰어가 알 방법이 없어 `textAlign` 처럼 **실효 도형을 구워**
  보내도록 고쳤다. 값이 안 오니 분기할 일도 없어 가려져 있었을 뿐,
  **뷰어는 12종을 전부 사각형으로 그리고 있었다** — 에디터와 같은 좌표
  공식으로 이식했다(PR #235).
  교훈: **e2e129 ⑧은 문자열만 봐서 이 버그를 통과시켰다.** 내보내기
  테스트는 결과 HTML 을 실제로 **열어서** 확인해야 한다. e2e131 은
  내보내기 메뉴를 실제로 눌러 받은 파일을 file:// 로 열고, 회귀 실증도
  해 뒀다(수정 한 줄을 되돌리면 13항목 중 8개 FAIL).

- 2026-08-08 (33차): **e2e130 추가 — 레이트 리밋.**
  사용자 결정: B14 를 쪼개 **레이트 리밋만 먼저** 넣었다(가입 통제는
  MVP 시점). 넓게 공개하기 전에 넣어야 하는데, 공개 직전에 넣으면
  **한도가 적절한지 검증할 시간이 없다** — 지금 넣으면 몇 주 실사용으로
  저절로 검증된다.
  구현 중 두 가지를 실측으로 잡았다:
  ⑴ 기본 429 메시지가 `ThrottlerException: Too Many Requests` 라 화면에
    그대로 뜨면 "알 수 없는 오류"와 다를 게 없었다 → 한국어 안내 +
    `retryAfterSec` 로 교체(프런트가 서버 `message` 를 그대로 띄운다).
  ⑵ `Retry-After` 헤더는 **이미** 붙고 있었다 — 문서에 "향후 개선"으로
    적었다가 실측으로 정정.
  또 `app.set('trust proxy', 1)` 을 넣었다. 없으면 프록시 뒤에서 **모든
  사용자가 프록시 IP 하나로 묶여** 한 사람 때문에 전원이 막힌다.
  초보자용 설명은 [rate-limit.md](rate-limit.md) 에 따로 썼다.

- 2026-08-08 (32차): **e2e129 추가 — 도형 '없음'.**
  사용자 요청: *"스타일-도형에 도형 없음을 추가해줘, 노드에 도형없이
  텍스트만 입력하는 경우도 있다"*. 박스만 안 그리고 노드는 그대로 둔다.
  구현에서 걸린 곳 둘 다 **"도형을 안 그린다"의 부작용**이었다 —
  ⑴글자가 캔버스 배경 위에 놓여 **다크 모드에서 묻힌다**(테마 본문색으로
  전환) ⑵검색 강조가 노란 채움이라 **통째로 안 보인다**(그때만 박스를
  되살린다). 뷰어는 원래 도형을 통째로 무시하지만(기존 갭), **'없음'만은
  따르게** 했다 — "도형을 없앴는데 내보내면 박스가 생긴다"가 가장 눈에
  띄기 때문.
  ※ 이 회차도 컨테이너 재활용으로 스택이 내려가 있었다. 이 테스트는
  **서버가 필요 없어** vite 만 띄워 돌렸다 — 프런트 전용 검증은 그렇게
  하는 편이 빠르다.

- 2026-08-07 (31차): **e2e128 추가 — 로그아웃 시 로컬 초안 삭제.**
  사용자 결정: *"로그아웃할 때도 로컬 초안(IndexedDB)을 지워줘"*. 초안은
  계정이 아니라 **브라우저**에 붙어 있어서, 안 지우면 공용 PC 에서 다음
  사람이 로그인했을 때 앞사람 문서가 복구 배너로 뜬다.
  대가(실수 로그아웃 = 되돌릴 수 없음)는 **잃을 것이 있을 때만 묻는**
  확인 게이트로 갚았다 — '맵 닫기' 와 같은 규칙.
  구현 중 결함 하나를 e2e128 [1] 이 잡았다: 초안을 지운 **직후 화면
  리셋이 문서 변경으로 잡혀 곧바로 다시 적혔다**(지운 의미가 없어진다).
  시간으로 막으면 경계가 흐리므로 상태로 막았다 — `pauseLocalDrafts`.
  회귀: e2e127·126·125·124·123·122·121 전부 통과.
  ※ 이 회차에 컨테이너가 재활용되어 **로컬 DB 가 비어 있었다.** e2e124·
  125·127 이 처음엔 실패했는데 전부 데이터 부재였다 — dev 사용자 1행과
  문서함 고정 데이터(Guide·기획·2026 폴더 + 맵 6개)를 다시 심으니 통과.
  **회귀 실패를 보면 DB 상태부터 확인할 것.**

- 2026-08-07 (30차): **e2e127 추가 — 실사용 2건.**
  *"저장하지 않고 닫고 로그아웃한 뒤 다시 로그인하면 **항상** 복구 배너가
  뜬다"* — 초안을 지우는 자리가 **두 곳 비어 있었다**. 손으로 ☁ 저장해도
  (자동저장 경로만 지웠다), "저장 없이 닫기" 로 버려도 초안이 남았다.
  이제 **저장했으면 지우고, 버렸으면 지운다** — 로그아웃에서는 지우지
  않는다(실수 로그아웃 복구는 남긴다).
  시간축 화살촉이 **다른 가지의 노드 위에 얹히던** 것도 고쳤다 — 축 끝을
  "이 무리의 최대 x + 46" 으로만 잡던 것을, 축 높이와 겹치는 **가장 가까운
  남의 노드 앞**에서 멈추게 했다(자리가 없으면 아예 안 그린다).
- 2026-08-07 (29차): **e2e126 추가 — 시간배치 서브트리 5건.** 보고 5건이
  **한 뿌리**였다: 시간배치가 "축 위 노드 / 그 아래 스택"을 **깊이로만**
  갈라서, 서브트리에 걸면(축 시작점이 중심 주제가 아니다) 엣지·축·＋버튼이
  모두 어긋났다. 배치가 `_timelineRole` 을 심고 셋 다 그것을 보게 했다.
  덤으로 두 가지가 더 드러나 함께 고쳤다 — 축 노드의 **자식**은
  `from.layoutType` 이 비어 맵 레이아웃 엣지가 걸렸고(역할이 있으면 시간배치
  엣지를 쓰도록), `SubtreeStrategy` 의 '위 넘침 보정'이 **축을 무너뜨렸다**
  (시간배치는 그 보정에서 제외). 뷰어도 같은 규칙으로 맞췄다.
- 2026-08-07 (28차): **e2e125 추가 — 실사용 3건 (3차 보고).**
  **대용량 첨부가 재생되지 않던 진짜 원인**을 찾았다 — 서버가 HTTP Range
  를 지원하지 않았고(항상 200 전체), 프런트는 `fetch → blob()` 으로 **파일
  전체를 메모리에 받은 뒤** 열었다. 884MB 를 다 받을 때까지 창은
  `about:blank` 였고, 받아도 통짜 Blob 이라 구간 이동이 안 됐다. 이제
  서버는 `Accept-Ranges` + 206/416 을 제대로 주고, 프런트는 브라우저가 열
  수 있는 형식이면 **URL 을 그대로 넘겨** 스트리밍시킨다.
  시간배치 ＋버튼은 **depth 로 방향 규칙을 가르도록** 고쳤다(3레벨+ 는
  아웃라인과 같은 모양이라 자식=들여쓰기, 형제=쌓이는 축). 시간배치 2종의
  **중심 주제 전용 제한도 풀었다**(SubtreeStrategy).
  기존 테스트 2건은 **전제 조건을 보강**했다(제품 변경 아님) —
  e2e120 은 시작할 때 요금제를 basic 으로 세우고(9MB 업로드가 e2e119 가
  되돌린 free 10MB 에 막혔다), e2e124 는 **편집 잠금을 먼저 지운다**
  (잠긴 맵은 읽기 전용으로 열려 확인 버튼이 '저장하고 계속' 이 아니다).
- 2026-08-07 (27차): **e2e124 추가 — 실사용 6건 (2차 보고).**
  `timeline-center` 를 사용자 정의대로 다시 만들었다 — **중심 주제가 축
  왼쪽 끝, 2레벨 주제가 축 위에 일렬**(앞서 만든 '좌·우 분할'은 폐기).
  축은 노드 사이 토막으로 긋고 루트→주제 엣지는 그리지 않는다.
  레이아웃 아이콘 2개도 실제 배치에 맞춰 다시 그렸다.
  **첨부 유실의 진짜 원인**을 찾았다 — `새 맵 만들기 > 계속` 이 저장 없이
  문서를 갈아 끼웠고, 자동저장은 주기·50건·탭전환에만 올린다. 이제 서버
  맵이면 **먼저 저장하고** 닫는다(실패하면 안 닫는다).
  문서함은 **트리**가 됐다(폴더 클릭 = 그 자리에서 펼치기, 전체 검색).
  기존 테스트 4건은 **사양 변경을 따라가도록** 고쳤다 —
  e2e91[1b] 삭제된 'AI로 초안 만들기' 진입 → AI 탭 진입으로,
  e2e103[1] 폴더 토글 툴팁 규칙 유지 확인, e2e120[3b] 새 폴더 위치 기준을
  '홈 오른쪽' → '툴바 왼쪽 묶음'(홈 버튼이 없어짐), e2e120[2] 아웃라인
  접기 대상 맵을 **하위가 있는 샘플**로 고정(목록 첫 맵이 2레벨이면
  접을 것이 없어 0 이 나왔다 — 기능이 아니라 데이터 문제),
  e2e96 은 통계A 를 **테스트 안에서 NULL 로 되돌리고**(다른 e2e 가 첨부를
  올려 값을 채운다) 정렬 판정을 **통계 3개끼리의 상대 순서**로 완화했다.
- 2026-08-07 (26차): **e2e123 추가 — 실사용 9건.** 좌하단 상태바에서
  **하드코딩된 가짜 값**(`20 노드 · depth 2`, `x: 742, y: 358`,
  `Supabase 동기화됨`)을 걷어내고 **이 맵의 무게**(문서·첨부)로 바꿨다 —
  "정보가 반영되지 않는다"는 보고의 원인이 가짜 값이었다. 문서함 머리글을
  1줄로 정리(`이름`→`폴더/파일명`, 수량은 오른쪽, 합계는 열 이름 위)하고
  **이름 검색창**을 넣었다. 템플릿 이름을 **배치 모양**으로 통일하고
  (`브레인스토밍`→`방사형 양쪽`, `제품 로드맵`→`시간배치 (타임라인)`+
  레이아웃도 `timeline`, `WBS 프로젝트`→`계층형 오른쪽`), 시간축이 중심
  주제를 관통하는 **`timeline-center`** 레이아웃을 새로 넣었다.
  기존 테스트 2건은 **사양 변경을 따라가도록 기대값만** 고쳤다 —
  e2e103[3] 열 이름(`이름`→`폴더/파일명`), e2e106[2] `loadMap(map…)` →
  `loadMap(result.map…)` 정규식(호출 순서·옵션은 그대로 본다).
- 2026-08-06 (25차): **e2e122 추가 — API 키 모드의 적용 흐름을 웹 AI 와
  통일**(사장님 결정). AI 호출 결과를 **바로 열지 않고** 미리보기로 잡아
  두고, [② 새 맵 생성] / [선택 노드에 삽입] 중 하나를 눌러야 반영된다.
  확인 팝오버는 `AiConfirmPopover` 로 **공용화**해 두 모드가 같은 모양·
  같은 자리에 띄운다. "이전에는 이랬다"는 기억이 실재했음을 코드에서
  확인한 뒤(웹 AI 패널) 그쪽 규칙을 API 쪽으로 옮긴 것이다.
- 2026-08-06 (24차): **e2e120·e2e121 추가 — 실사용 3차 보고.** 업로드
  진행률을 **조각 수 → 보낸 바이트**로 바꿨다(`fetch` 에는 업로드
  진행률이 없어 XHR 로 교체) + 속도·남은 시간 + 멈춘 듯 보일 때
  "느립니다" 안내와 흐르는 줄무늬. 아웃라인에 모두 접기/펼치기,
  문서 목록 열 머리글 합계, [＋ 새 폴더] 위치 이동. **AI 두 건**:
  키가 없을 때 버튼이 AI 설정으로 데려가고, **선택 노드 확장이
  입력창 요청을 함께 보낸다**(예전에는 무시했다). 또 AI 새 맵 확인
  대화의 "Ctrl+Z 로 되돌릴 수 있습니다"가 #210 이후 **사실이 아니게
  됐는데 문구만 남아 있어** 사실대로 고쳤다.
  **e2e91 갱신**: 새 맵 확인 게이트(#211)를 먼저 통과하도록 — 사양
  변경에 따라가지 못한 낡은 테스트였다(e2e99·e2e103 과 같은 계열).
- 2026-08-06 (23차): **요금제 확정 — Free 10MB · Basic 10GB · Pro 30GB ·
  Team 20GB/사용자**(가격 미정). `users.plan` 컬럼을 신설하고 **용량 숫자는
  DB 함수 `plan_quota_bytes()` 한 곳**에만 두었다 — `users_sync_quota`
  트리거가 `plan` → `quota_bytes` 를 맞추므로 **결제 연동은 `plan` 만
  바꾸면 된다.** e2e119 를 그 모델에 맞춰 10항목으로 다시 썼다.
- 2026-08-06 (22차): e2e119 추가 — 저장 용량 정책(당시 Free 1GB).
  `schema.sql` 은 배포마다 다시 적용되므로 일회성 데이터 변경에는
  **고정 시각 조건**이 필수다 — 없으면 재적용할 때마다 그 사이 가입한
  무료 사용자까지 올라간다. 기준 시각을 실수로 **미래**로 잡았을 때 이
  테스트가 실제로 잡아냈다.
- 2026-08-06 (21차): **e2e117·e2e118 추가 — 대용량 첨부 청크 업로드
  구현**(C1~C4). 8MB 초과 파일은 조각(기본 8MB)으로 나뉘어 올라가고,
  서버는 조각을 **스트림 그대로** 디스크에 흘린다 — 서버 메모리가 파일
  크기와 무관해져 상한이 **1GB** 로 열렸다. 조각 PUT 은 **멱등**이라
  재시도가 안전하고, 쿼터는 **시작 시점에 예약**한다(다 올린 뒤 거절하지
  않는다). 사용자에게는 경로를 나누지 않았다 — 같은 드롭·같은 메뉴로
  올리고 큰 파일에만 진행률·[취소]가 붙는다. **두 테스트 모두 API 를
  `ATTACHMENT_PART_KB=64` 로 띄워야** 다중 조각 경로를 실제로 지난다
  (1GB 파일을 만들지 않기 위한 장치).
- 2026-08-06 (20차): e2e116 추가 — **엑셀 표가 "그림"으로 들어가던
  원인 확정**(사용자 MD 내보내기가 결정적 단서). 표가 있으면 그림보다
  표를 우선한다. 복구 배너 세션 1회 가드, 첨부 오류를 그 오류가 난
  섹션에 표시, 첨부 1개 상한 20MB → 200MB(1GB 는 스트리밍 업로드 필요).
- 2026-08-06 (19차): e2e115 추가 — 확인 게이트를 **"화면에 맵이 있으면
  묻는다"** 하나로 단순화(읽기 전용·로컬 파일까지 포함), 복구 배너가
  **이번 세션에 쓴 초안**을 되묻지 않게, 표 변환에 텍스트가 섞이지 않도록
  가드. 사양 변경에 맞춰 e2e99·e2e103 이 확인 단계를 통과하도록 갱신.
  **엑셀 표 중복 보고는 재현하지 못했다** — 실제 클립보드 HTML 필요.
- 2026-08-06 (18차): e2e114 추가 — PR#209 후속 2건. **새 문서를 만드는
  `loadMap` 은 전부 `resetHistory`**(템플릿 새 맵·AI 새 맵 2종)로 통일했고,
  새 맵 확인 게이트를 "편집했는가"에서 **"닫을 맵이 열려 있는가"** 로
  바꿨다. e2e106 [2] 의 정적 검사도 문자열 일치 → **호출 순서 + 정규식**
  으로 견고하게 고쳤다(주석 한 줄에 거짓 실패했다).
- 2026-08-06 (17차): e2e113 추가 — **되돌리기가 문서 경계를 넘던 버그**.
  `closeMap`/`newMap` 이 past/future 를 안 비웠고, 비우더라도 zustand
  구독이 전환 자체를 도로 쌓았다. `asDocumentSwap` 한 곳으로 모아 해결.
  맵 닫기는 이제 Ctrl+Z 로 되살아나지 않는다(그 편의가 증상의 통로였다).
- 2026-08-06 (16차): e2e112 추가 — **"사용자가 인식 못하는 유실"의 마지막
  사각지대**. 초안 쓰기 실패(쿼터 초과)를 조용히 삼키고 있었다.
  `withStore` 가 성공/실패를 구분하고(`onabort` 포함) `putDraft` 가
  반환하며, 실패는 화면에 알린다(R8 신설).
- 2026-08-06 (15차): e2e111 추가 — **"편집"의 경계**를 확정했다.
  접기/펴기(`collapsed`)는 되돌리기·미저장 편집 카운트·로컬 초안에서
  모두 제외(`documentStore.asViewOnly`). 좌우(`side`)·스타일·아이콘·
  태그·정렬·크기는 **내용 쪽**이라 포함. 기준: "다시 만들어야 하는 것"은
  포함, "다시 보면 되는 것"은 제외.
- 2026-08-06 (14차): e2e110 추가 — **저장 모델 개편**. 실시간 저장
  (디바운스 1.5초 + maxWait 5초)을 없애고 주기(3·5·10분) + 미저장 편집
  50개 + 안전 3시점으로 바꿨다. 히스토리는 명시 저장에서만. 배지는
  "미저장 편집 N개". 되돌리기 배지 클릭 = 최신 확정.
  **낡은 기대값 정리**: e2e102 [5]·e2e107 [3] 은 편집 직후 `saved` 를
  기대했는데 새 모델에서는 `dirty` 가 정상이라 "탭 숨김 → saved" 로
  바꿨고, e2e108 [4](maxWait)·[5](버전 간격)는 e2e110 으로 이관했다.
- 2026-08-06 (13차): e2e109 추가 — 남은 유실 위험을 **끝까지** 막았다.
  구조 변경·화면 이탈 시 **즉시** 초안(마지막 1초 제거) · 백그라운드
  진입 시 자동저장 즉시 발사(R6) · 오프라인 무기한 재시도 + `online`
  즉시 재개(R2) · 편집권 상실 시 연결 해제 + 초안 보관 + 새 이름 저장
  유도(R3) · 초안 여러 건 순차 처리 · 복구 후 재보관 · IndexedDB 사용
  불가 안내(R7 신설).
- 2026-08-05 (12차): e2e108 추가 — 로컬 초안 백업(IndexedDB 1초) ·
  자동저장 **최대 대기 한도 5초**(디바운스가 계속 리셋돼 무한정 미뤄지던
  것을 새로 발견) · 자동저장 주기 버전(개인 설정 3·5·10분).
- 2026-08-05 (11차): e2e107 추가 — "저장 안 됨" 정직 표시. 같은 문서에
  **남은 유실 위험 목록(14-save.md §7.6)** 을 함께 적었다 — 로컬 초안
  백업(R1·R2)이 없는 한 "100% 안전"이라고 말하지 않는다.
- 2026-08-05 (10차): e2e106 추가 — **저장 경로 전수 감사**에서 나온 두
  번째 유실(엉뚱한 맵에 다른 문서가 저장됨)의 재현·구조적 차단, 그리고
  접기 아이콘을 연결선 시작점으로 옮긴 검증. 같은 변경으로 **e2e45
  [A][C] 의 기대값을 갱신**했다 — 토글이 '아래 변 한가운데'에서 '아래 변
  **왼쪽 스파인**'으로 바뀌었다(사양 변경). e2e46 [A] 는 접힘 +N 칩이
  노드를 파고드는 것을 잡아냈다 → 밀어내는 거리를 **칩 반지름+1** 로.
- 2026-08-05 (9차): e2e105 추가 — **세 번째 유실**(맵이 통째로 비워짐)의
  재현·3중 방어. 같은 날 ThinkWise 표시 제거를 e2e104 [4b] 로 확장했다
  (표시만 온 경우 = 그림 복사 → 안내 / 표시 + 내용 = 표시만 지우고 붙기).
  `guard5.mjs` ② 의 기대값도 바뀌었다 — 확인 없는 명시 저장의 빈 문서는
  이제 **거부**되고, allowEmpty 를 실은 ②b 만 반영된다.
- 2026-08-05 (8차): e2e104 추가 — 패널 ✕ 닫기·빈 텍스트 저장·다른 탭
  노드 붙여넣기·ThinkWise 자리표시 안내. **고정물 주의**: 기본 정렬이
  이름순이 되면서 문서함 첫 행이 `통계A-작음`(= e2e96 [1] 의 "구저장분
  통계 NULL" 고정물)이 됐고, e2e102 [5] 가 그 맵을 편집·자동저장해
  통계를 채워 버렸다 → e2e102 [5] 는 **`통계C-큼`을 열도록** 바꾸고
  통계A 는 `reseedA.mjs` + SQL(NULL 통계·원래 타임스탬프)로 복원했다.
- 2026-08-05 (7차): e2e103 추가 — 목록 툴팁 제거·기본 정렬(이름 ▲)·
  템플릿 선택 단계 ✕ 취소. **새 맵은 템플릿을 고른 뒤에 만들어진다**로
  흐름이 바뀌면서 e2e85 [2] 의 문구 기대값을 '새 맵을 시작했습니다' →
  '새 맵을 시작합니다'(시제) 로 갱신했다. 참고: e2e62 는 뒷부분이
  **2026-08-02 부터 이미 낡아** 있다(없어진 '새 맵 제목' 입력창을
  기다린다) — 앞 4항목(새 맵 메뉴 구조)만 유효하다.
- 2026-08-05 (6차): e2e102 추가 — 목록 행 호버 강조(`.mm-list-row`)와
  저장 배지 문구, 그리고 **되돌리기 중 "저장 실패"의 진짜 원인**
  (자동저장이 편집 세션 키를 싣지 않아 자기 잠금에 막혀 409) 회귀 가드.
  드롭존 테두리를 3px → **2px** 로 얇게 하면서 e2e101 [2] 의
  stroke-width 기대값도 갱신했다.
- 2026-08-05 (5차): e2e101 추가 — 드롭존을 "축"이 아니라 "영역"으로
  판정하도록 바꾼 검증. 같은 변경으로 **e2e95 [1] 의 드롭 지점을 노드
  안쪽(w*0.9) → 바깥 마진(+15px)** 으로 옮겼다(안쪽은 이제 하위다).
  인디케이터가 <g pointer-events="none"> 로 감싸이면서 rect 자체에는
  그 속성이 없어 바 셀렉터도 rx 만 보도록 갱신했다.
- 2026-08-05 (4차): e2e100 추가 — 불러오기 실패 안내(일반 HTML·구조 없는
  MD). 첨부 있는 맵의 내보내기 포장은 zipcheck.cjs 로 실측 확인했다 —
  MD·HTML **둘 다 ZIP**(맵 파일 + files/)으로 나간다.
- 2026-08-05 (3차): e2e99 추가 — 잘라내기·템플릿 3레벨 레이아웃·자동저장
  가드. e2e97 [3] 의 전용 GPT 기대값을 '?q= 주제만' → '파라미터 없음
  (클립보드 경로)'으로 갱신했다 — 전용 GPT 페이지가 ?q= 를 무시하는 것을
  실사용에서 확인했다. 함정: 이 회귀 세트는 같은 DB 를 쓰므로 검증용
  임시 맵(가드테스트 등)을 남기면 e2e96 [2] 정렬 기대값이 흔들린다.
- 2026-08-05 (2차): e2e98 추가 — 코드 블록 격자 배치(폰트 무관 정렬) +
  도식 평문화 버그 수정 + 템플릿 v4.2(AI 제한 해제). e2e95 [3] 의
  템플릿 기대값을 'ASCII 금지' → '도식 허용'으로 갱신했다.
- 2026-08-05: e2e97 추가 — 문서함 관리 아이콘·머리글 정렬, AI 바로가기
  일반/전용 GPT 분리 + ?q= 자동 입력, 붙여넣기 자동 실행 제거. 같은
  변경으로 **e2e91 [3]~[3d] 는 '새 맵 생성' 클릭 + 확인**으로,
  **e2e95 [2] 는 [2a](미선택 삽입 안내)/[2b](선택 후 팝오버 삽입)** 로
  갈라 갱신했다 — 적용 대상 토글(`data-webai-target-opt`)과 자동 실행
  체크(`data-webai-autogen`)는 코드에서 사라졌다.
- 2026-08-04 (6차): e2e96 추가 — 문서함 상세 컬럼·정렬, 자동저장 유실
  가드, 웹AI 확인 팝오버. e2e91·e2e95 의 확인 흐름을 native dialog →
  `[data-webai-confirm-ok]` 클릭으로 갱신 (회귀 e2e91·e2e94·e2e95 통과).
- 2026-08-04 (5차): e2e95 추가 — 진행트리 드롭존 방향 인지·웹AI 적용
  대상 토글·템플릿 v4.1(ASCII 도식 금지). 회귀 e2e91·e2e94 통과.
- 2026-08-04 (4차): 문서 정리 — e2e79~e2e94 를 §2.11 "서버 저장·
  문서함·세션" 절로 분리 신설하고, §3 회귀 가이드에 "저장·히스토리"
  행을 추가했다 (테스트 내용 변경 없음).
- 2026-08-04 (3차): 기본 기능 5건으로 **e2e94 추가** — 골격 축소가 걸릴
  수 있는 회귀 e2e73(칸반 상호작용)·89·90·91·92·93 전부 green (기존
  테스트는 노드 수를 상대값으로 재서 골격 축소에 안 깨졌다).
- 2026-08-04 (2차): 단일 세션 편집 잠금으로 **e2e93 추가** + e2e92 [7]
  현행화(Guest 메뉴 = 로그아웃, 설정 항목 숨김). 회귀 e2e85/89/90 green.
- 2026-08-04: 로그인 UX 4건 + Guest 체험으로 **e2e92 추가** — 회귀
  e2e81/84/89/90/91 green (로그인 UI·세션 전환·새맵 패널을 건드리는
  변경이라 로그인 계열 전부 재실행).
- 2026-08-03 (3차): 웹 AI 클립보드 왕복(방법 A)으로 **e2e91 추가** —
  클립보드 실측(grantPermissions) + 합성 paste 이벤트 패턴 확립.
- 2026-08-03 (2차): dev 보고 2건 + 첨부 상세로 **e2e90 추가** — 템플릿
  선택 중 메뉴 숨김 · 무변경 저장/닫기 스킵(jsonb 등가 + 스냅샷 정규화) ·
  히스토리 첨부 개수·총 용량. 스냅샷 정규화(buildSnapshot)가 모든 저장
  경로에 걸리므로 e2e79~89 전 회귀 재실행 green.
- 2026-08-03: UI·히스토리 5건으로 **e2e89 추가**. 새 맵 패널 평탄화로
  기존 테스트의 `'+ 새 맵 만들기'` 내부 버튼 셀렉터를 menuHeader
  텍스트 포함 검색으로, 로그인(:5198) 흐름의 '서버 맵 불러오기' 클릭을
  `crumb-docs`(상단 '내 문서')로 일괄 갱신했다 (e2e82/84/85/86/87/88).
- 2026-08-03: 맵당 내장 첨부 합계 상한 10MB(초과분 서버 우회)와 단수
  첨부 클릭 토큰 통일로 e2e88 에 ⑥⑦ 추가.
- 2026-08-02: B9 첨부 저장소(방식 A)로 **e2e88 추가**. e2e87 ③④의 큰
  파일 시나리오는 로그인 안 한 :5199 로 이동 — 로그인 상태에서는 2MB
  초과도 서버 업로드로 유지되기 때문.
- 2026-08-02: 첨부 원본 생존성(≤2MB data URL 내장 + 내보내기 안내)으로
  **e2e87 추가**. 구식 스크립트(e2e32·e2e49b)는 `SP=$PWD` 환경변수를
  줘야 돌아간다 (미지정 시 file://상대경로 오류 — 회귀 아님).
- 2026-08-02: UI 4건 + 뷰어 파리티로 **e2e86 추가**. e2e85 ③의 레이아웃
  변경 경로를 't' 패널 → 레일 '레이아웃' 탭으로 갱신했다 (Tweaks 시안
  패널은 초기 개발 잔재 정리로 코드째 삭제 — App.tsx/EditorCanvas/
  InlineNodeEditor/LayoutPicker/FreeformStrategy/meta·kanban·outline
  샘플, documentStore.kanban 필드 포함).
- 2026-07-25: 최초 작성 — e2e7~e2e50 카탈로그화 (PR #1~#98 범위).
  이후 새 E2E 추가/변경 시 이 문서의 해당 영역 표와 회귀 세트를 갱신.
- 2026-08-02: dev 실사용 보고 4건 수정으로 **e2e85 추가**. e2e82 는 유형
  선택 제거(배지 표시 전용)로, e2e81 [12] 는 "편집 중 맵 클릭 = 편집
  화면 복귀"로 기대값을 갱신했다.
- 2026-08-02: 로그인 후 빈 화면·폴더 선택창으로 **e2e84 추가**.
- 2026-08-02: 스키마 미적용 진단(503 + 안내 배너)으로 **e2e83 추가**.
- 2026-08-02: 문서함(폴더·저장 규칙·문서 브라우저) 도입으로 **e2e82 추가**.
  같은 변경으로 e2e79·e2e80·e2e81·e2e-cloud2 를 문서함 셀렉터로 갱신했다 —
  첫 저장은 `save-map-dialog`(폴더·이름), 목록은 `map-browser`/
  `browser-map-open`, 미저장 맵 닫기는 `unsaved-warning` 이다.
- 2026-08-02: 로그인 UI 정리로 e2e81 추가. 같은 변경으로 **e2e79·e2e80·
  e2e-cloud2 의 셀렉터·기대값을 갱신**했다 — 저장은 `map-save`,
  닫기는 `map-close`, 열기는 좌측 '서버 맵 불러오기'(옛 `cloud-menu`/
  `cloud-save`/`cloud-open` 은 사라졌다).

## e2e356 · 표 레이아웃 및 방향별 메뉴 (2026-12-16)

- 메뉴: 레이아웃 탭이 지정된 8행·2열 순서를 따른다(`layoutOptions.test.ts`).
- 전체 표: 실제 30노드 맵에서 제목 1개·셀 29개, 병합 셀과 빈 칸, 내부 가지선 0개를 확인했다.
- 부분 표: 한 가지에만 적용하면 셀 8개·표 1개, 바깥의 가지선 21개가 유지된다.
- 셀 조작: 셀 더블클릭·텍스트 편집 및 Ctrl+Enter 저장, 자식 추가(8→9셀), 실행 취소로 복원했다.
- 접기: 부모 행을 접으면 보이는 셀 8→6개, 펼치면 8개로 복구되며 전체 노드 수는 30으로 유지된다.
- 실행 취소·재실행: 표 적용 취소 시 셀 0개, 재실행 시 8개. 기존 하위 레이아웃은 표 모드에서 보존한다.
- 자동 회귀: 전체 test:unit의 117 실행 항목 통과 후 추가 메뉴·상태표시 테스트와 최종 표 엔진·렌더 보조·저장/실행 취소·HTML 내보내기 회귀를 재실행했다. TypeScript 검사와 Vite 배포 빌드 통과.
- 관련 테스트: `tableLayout.test.ts`, `tableFrameGeometry.test.ts`, `layoutOptions.test.ts`, `layoutBulk.test.ts`, `layoutStatus.test.ts`, `exportHtmlTable.test.ts`.

## e2e357 · 표 스타일·연결선·빈 셀 편집 (2026-12-16)

- 표 안의 실제 셀은 사각형 외 도형 선택을 비활성화한다. 제목 노드는 일반 도형을 계속 지원하며, 혼합 선택에서는 표 셀을 보호한다.
- 내용 셀과 빈 셀에 채움색·테두리색·실선/파선/점선/이중선을 적용한다. 인접 셀 및 병합 셀의 파선 위상을 맞춰 겹친 선이 틈을 메우는 현상을 방지한다.
- 표 본문 전체에 제목에서 연결선 하나를 적용한다. 곡선·직선·직각·굽은 직선·나팔형과 두께·색상을 검사한다.
- 빈 셀 더블클릭 시 편집창이 즉시 열린다. 중간 열이 비어 있으면 필요한 노드를 한 번에 만들며, 원본 행 스타일을 유지한다. 브라우저에서 2열 생성과 텍스트 입력, 실행 취소로 두 셀 복원을 확인했다.
- 읽기 전용·숨겨진 자식·잘못된 표/행·범위 밖 열은 생성하지 않는다. 저장·실행 취소·재실행은 기존 문서 기록을 사용한다.
- 회귀 테스트 전체 123개 실행 명령(실패 0), TypeScript 검사 및 Vite 빌드 통과. 기존 번들 크기·동적 import 경고는 남아 있다.
- 추가 테스트: `resolveNodePaint.test.ts`, `materializeTableCell.test.ts`, `tableBodyEdge.test.ts`, `TableGridLayer.test.tsx`. 확장 테스트: `tableFrameGeometry.test.ts`, `exportHtmlTable.test.ts`.

## e2e358 · 기본 새 노드 이름 자동 번호 (2026-12-16)

- `defaultNodeNames.test.ts`: 자식·형제·상위 노드 생성이 `새 노드`, `새 노드 (1)`부터 문서별로 증가한다. 기존 중복 이름은 수정하지 않으며, 기존 `(8)`은 다음 `(9)`로 이어진다.
- 문서 전환·재열기·숨겨진 자식·여러 중심·언어 전환·전체 서버 갱신을 검사한다. 삭제·실행 취소/재실행은 현재 세션의 다음 번호를 되감지 않는다.
- 단일 붙여넣기는 초기 내용을 `addChildNode`에 직접 전달해 기본 이름 번호와 불필요한 중간 텍스트 변경을 만들지 않는다. 일괄 입력·AI 추가·개요 삽입·표 빈 칸 생성은 명시된 내용을 유지한다.
- 수동 이름 변경·새로 들어온 노드의 기본 이름 형식은 최댓값을 갱신한다. 읽기 전용·존재하지 않는 대상·깊이 제한 때문에 거부한 기본 노드 요청은 번호를 쓰지 않는다.
- 성능 회귀: 기존 루트·노드 2,001개를 한 번 읽은 후 10,001회 번호 배정에서 추가 이름 조회 0회. 실제 스토어에서도 일반 생성·스타일 편집 100회가 기존 가지의 텍스트를 추가 조회하지 않음을 확인했다.
- 전체 회귀 124개 실행 명령 실패 0. 카운터는 메모리 전용이며 DB·문서 형식은 변경하지 않는다. 다시 열면 남은 이름을 기준으로 복원하고, 협업 클라이언트 간 동시 번호 예약은 하지 않는다.
- TypeScript 빌드 검사(`tsc -b`)·Vite 프로덕션 빌드 통과. Windows npm 명령 래퍼의 경로 오류는 로컬 설치된 CLI를 Node로 직접 실행해 검증했다. 기존 청크 크기·동적 import 경고는 유지된다.
