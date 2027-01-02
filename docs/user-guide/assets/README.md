# 사용자 가이드 스크린샷

이 폴더에 사용자 가이드용 화면 캡처를 넣는다. 각 가이드 문서의
`TODO(스크린샷)` 표시 위치에 대응하는 이미지를 파일명으로 참조한다.

## ★ 캡처는 사람이 아니라 코드가 만든다 (2026-09-13 사용자 결정)

가이드에 `TODO(스크린샷)` 가 있으면 **AI(Claude Code)가 실제 프런트엔드를
vite + Playwright 로 띄워 그 장면을 만들어 찍는다.** 사용자가 손으로
캡처하는 것은 우리 화면이 아닌 것(claude.ai 대화상자 등)뿐이다.
스크립트와 요령은 [`apps/frontend/scripts/doc-shots/`](../../../apps/frontend/scripts/doc-shots/README.md)
에 있다. 진짜 컴포넌트를 렌더하므로 **캡처가 곧 동작 확인**이다 — 그림과
코드가 어긋나면 그 자리에서 드러난다(가이드 03 의 `+` 방향 12장, 201차).

| 그림 | 만든 스크립트 |
|---|---|
| `mcp-connector-consent.png` | `mcp-consent.mjs` |
| `mcp-token.png` | `mcp-token.mjs` |
| `mcp-cloud-env.png` | (claude.ai 화면 — 사용자 캡처, #475) |
| `node-add-*.png` (12) | `node-add.mjs` |
| `mark-toolbar.png` · `node-drag-*.png` (4) · `paste-article.png` | `guide03.mjs` |
| `mark-toolbar.png`(⊞ 포함, 2026-09-17 재촬영) · `03-table-grid.png` · `03-table-dialog.png` · `03-table-dialog-md.png` · `03-table-node.png` · `03-code-dialog.png` · `03-code-node.png` | `guide03-table.mjs` (동작 검증 13항목도 함께 돈다) |
| `03-table-cell-br-dialog.png` · `03-table-cell-br-node.png` (2026-10-15) | `guide03-table-br.mjs` — 표 셀 줄바꿈(`<br>`). 팝업 셀 Enter 줄바꿈·캔버스 행 높이·아웃라인·노트 표·노트 뷰어 팝업 **검증 13항목**도 함께 돈다 |
| `03-style-copy-button.png` · `03-style-copy-brush.png` · `03-style-copy-after.png` (2026-09-19) | `guide03-style-copy.mjs` (붓 동작 검증 27항목도 함께 돈다) |
| `05-note-table-picker.png` · `05-note-table.png` (2026-09-19) | `guide05-note-table.mjs` (노트 표 격자·팝업·✎ 검증 16항목도 함께 돈다) |
| `04-layout-nested.png` (2026-09-22) | `guide04-layout-nested.mjs` (3레벨 노드 레이아웃 변경 · 엔진·화면 겹침 0 검증 17항목도 함께 돈다) |
| `05-note-multi-badges.png` (2026-09-22) | `guide05-note-multi.mjs` (문단·코드·표 여러 개 + 배지 개수 검증 14항목도 함께 돈다) |
| `04-minimap.png` · `04-minimap-window.png` (2026-09-21) | `guide04-minimap.mjs` (미니맵 토글·사각형 크기·끌기·클릭·창 모드·따라오기·휠·대비·열 때 100% 검증 35항목도 함께 돈다) |
| `01-browser-refresh.png` (2026-09-21) | `guide01-browser-refresh.mjs` — 인증 모드 vite (문서함 새로고침 검증 9항목도 함께 돈다) |
| `03-add-menu.png` · `03-calendar-dialog.png` · `03-calendar-dialog-month.png` · `03-calendar-weeks.png` · `03-calendar-holiday.png` · `03-calendar-dialog-table.png` · `03-calendar-table.png` · `03-two-tables.png` · `03-two-codes.png` (2026-09-22) | `guide03-calendar.mjs` (+ 메뉴·여러 노드 추가·달력 노드·표로 붙여넣기·표 2개·코드 2개·HTML 내보내기 검증 55항목도 함께 돈다) |
| `03-connector-canvas.png` · `03-connector-panel.png` · `03-connector-elbow.png` · `03-connector-viewer.png` (2026-09-22) · `03-connector-sides.png` (2026-09-23) | `guide03-connector.mjs` (연결선 만들기·패널·라벨·접힘·삭제·되돌리기·닿는 면·줄기 끌기·mmd/HTML 왕복 검증 58항목도 함께 돈다) |
| `13-dashboard-map.png` · `13-dashboard-card.png` · `13-dashboard-key.png` · `13-dashboard-browser.png` (2026-09-30) | **pro** `test/dashboard.ui.e2e.mjs` — pro PR 검사(`pr-check.yml`)가 코어에 유료 화면을 얹어 빌드·기동하고 찍는다(대시보드 화면 검증 26항목도 함께 돈다). 그림은 `ci/dashboard-shots` 가지로 받아 `finish.py` 규칙(폭 1000 이하 + 연회색 테두리)으로 다듬었다 |
| `13-dashboard-card.png` 은 Windows PowerShell 모양(`dashboard-card-ps.png`)으로 다시 찍었다 · `13-dashboard-key.png` 은 [환경 변수 줄로 복사] 로 다시 찍었다 (2026-09-30, 같은 스크립트) | 〃 |
| `13-dashboard-embed-code.png` · `13-dashboard-embed.png` (2026-09-30) | **pro** `test/dashboard.ui.e2e.mjs` ⑨ — 퍼블리싱 창의 [사내 시스템에 붙이기] 칸, 그리고 **사내 포털 흉내 페이지**(시험이 만든 가짜 페이지 — 실제 사내 시스템이 아니다)에 iframe 으로 끼운 대시보드. 값 갱신·링크 닫힘까지 함께 돈다 |
| `13-dashboard-browser.png` 다시 · `13-dashboard-card-add.png` (2026-10-01) | **pro** `test/dashboard.ui.e2e.mjs` ⑧ — 문서함의 **📊 대시보드 구역**과 맵 아래 **연결 주소 줄**([🔗 연결 주소 만들기]를 누른 직후), 카드의 **③ 노드 추가 — 노드와 내용을 함께** 칸(카드를 그 칸까지 내려 찍음). 같은 스크립트 49항목이 함께 돈다 |
| `13-dashboard-browser.png` · `13-dashboard-embed.png` 다시 (2026-10-01, #606) | 같은 스크립트 — 문서함은 연결 주소 줄을 뺀 모양, 포털 iframe 은 맨 위 `📊 대시보드` 막대(🟢 시각 · ⟳ · 10초)가 보이는 모양 |
| `13-dashboard-embed.png` · `13-dashboard-embed-code.png` 다시 · `13-dashboard-newtab.png` (2026-10-02, #612) | 같은 스크립트 — 갱신 표시가 바닥글 줄 가운데로 옮긴 모양(포털 iframe · 새 탭 1280×760), 붙이기 칸은 "닫으려면 일반맵으로 되돌린 뒤" 문구 |
| `13-dashboard-newtab.png` 다시 (2026-10-03, #615) | 같은 스크립트 — 퍼블리싱 창 [새 탭에서 열기]를 눌러 연 popup, 제목 줄 가운데 `🟢 연결됨 📊 시각 ⟳ 10초` |
| `13-dashboard-newtab.png` 다시 (2026-10-03, #616) | 같은 스크립트 — 제목 줄 없이 뷰어 머리말 한 줄(제목 · 알약 · 검색 · 보기 단추 · ✕ 닫기) |
| `04-layout-multi.png` · `04-layout-multi-collapsed.png` (2026-09-21) | `guide04-layout-multi.mjs` (다중 선택 레이아웃·접힘 배지·다크 칩 검증 13항목도 함께 돈다) |
| `01-overview.png` · `01-theme-toggle.png` · `01-dark.png` · `02-newmap-menu.png` · `02-template-choose.png` · `02-template-register.png` | `guide01-02.mjs` |
| `04-layout-tab.png` · `04-collapse-badge.png` · `04-outline-split.png` · `04-mainview-toggle.png` · `04-outline-mode.png` | `guide04.mjs` |
| `05-note-tab.png` · `05-note-popup.png` · `05-tags.png` · `06-search-panel.png` · `06-search-hit.png` | `guide05-06.mjs` |
| `07-ai-settings.png` · `07-ai-result.png` · `07-ai-expand.png` | `guide07.mjs` (AI 제공사 HTTP 스텁) |
| `08-export-menu.png` · `08-viewer-header.png` · `08-viewer-full.png` · `08-import-buttons.png` | `guide08.mjs` (뷰어는 실제 내보내기 함수로 만든 HTML) |
| `11-version-history.png` | `guide11.mjs` (`/versions` 스텁) |
| `11-transfer-ownership.png` | (유료 모듈 화면 — 사용자가 운영에서 캡처, 이름·이메일은 모자이크) |

## 넣는 규칙 (2026-09-13)

- **크기**는 마크다운 `![]()` 가 아니라 `<img src="assets/…" width="400" alt="…">`
  로 준다 — GitHub 는 `![]()` 에 크기를 못 주고 `style` 속성은 지운다.
  본문 폭(약 900px)에 맞춰 대화상자는 340~480 정도가 읽기 좋다.
- **테두리**는 그림 파일 자체에 넣는다(연회색 `#bfbfbf`, 표시 배율로 나눠
  화면에서 1px). 어느 렌더러에서 열어도 같게 보이게 하려는 것이다.
  ```bash
  python3 -c "from PIL import Image,ImageOps;im=Image.open('x.png').convert('RGB');ImageOps.expand(im,border=round(im.width/400),fill=(191,191,191)).save('x.png',optimize=True)"
  ```
- 배경 여백이 넓은 캡처는 **대상 주변 40px 만 남기고 자른다** — 폭을 줄였을
  때 대상이 너무 작아진다.
- 토큰·이메일 같은 값은 넣기 전에 가리거나 예시 값으로 바꾼다.

## 2026-12-14 추가 (개발 서버 pro-dev 에서 Playwright 로 촬영)

- `03-calendar-menu.png` — [첨부 추가] 메뉴 맨 아래 캘린더 추가….
- `03-calendar-dialog-2026-12.png` — 새 캘린더 추가 창(단위·날짜·넣는 방식·주 시작·미리보기).
- `03-map-background.png` — 노드 미선택 시 스타일 탭의 맵 바탕 패널(색·무늬·묶음 타일·기본값).
- `07-webai-panel.png` — 웹 AI 패널(EMM 지침 설정 펼침 · 질문 복사 · 노드 노트 포함 체크).

이전 `03-add-menu.png`·`03-calendar-dialog*.png` 는 2026-12-13 이전의 + 메뉴 시절 화면이라 문서에서 참조를 뺐다.

## 2027-01-02 추가 (실제 화면을 브라우저로 띄워 촬영)

- `03-variable-count.png` · `03-variable-value.png` — 변수 패널(노드 수 · 특정 글자색)과 값으로 보기.
- `05-md-edit.png` · `05-md-read.png` — MD 칸의 편집 모드 · 읽기 모드.
- `08-trash.png` — 문서함 휴지통(개발 서버 pro-dev, 시험 맵 두 개. 촬영 뒤 영구 삭제).
