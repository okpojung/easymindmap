// @easymindmap/emm-parser — EasyMindMap Markdown(EMM) 레퍼런스 파서.
//
// EMM = 본문 100% CommonMark/GFM + 제목 아래 ```emm 선언 블록(맵 정책).
//       파일 끝 메타데이터 주석(easymindmap:v1)은 2026-09-15 폐기 — meta.ts 는
//       HTML 내보내기(#easymindmap-map)만 담당한다.
// 스펙: docs/04-extensions/emm-spec.md · 변환 규칙: docs/04-extensions/
// markdown-export.md · 적합성 코퍼스: packages/emm-parser/conformance/

export * from './model';
// 트리 모양 규칙 — 정규화·협업·화면이 **같은 판정**을 쓰게 한다
export * from './tree-rules';
// 평평한 노드 목록 → 중첩 트리. 유료 물질화가 부른다 (28-sync-prework-plan §2.3 A-5)
export * from './build-tree';
export * from './meta';
// 로그인 사이트 연결·노드 바로 열기 — 밖으로 내보낼 때 연결 번호를 뺀다
export * from './login-link';
// 코드 펜스 길이 규칙 — 코드 안의 ``` 를 살려 내보내고 되읽는다 (2026-09-29)
export * from './fence';
export { wrapTableCells, wrapLine, textEm, TABLE_MAX_EM, TABLE_MIN_COL_EM } from './table-wrap';
// 리치 노트 HTML 속 <img> 의 주소를 읽고 바꾼다 — 노드 사진(`image`·`images`)과
// **같은 자리에서** 다루기 위한 것 (28-sync-prework-plan §3.5 셋째 줄)
export * from './note-images';
// 문서 맨 앞 `---` 블록 — 불러오기 힌트(템플릿·레벨 선언). 걷어내지 않으면
// 표준 파서가 수평선 + setext 헤딩으로 읽어 가짜 노드를 만든다
export { readFrontMatter, type FrontMatterResult } from './frontMatter';

// 맵 선언 — 문서의 `emm` 코드블록에서 읽는다. front matter 가 아닌 이유는
// declaration.ts 머리말 참조: 코드블록은 진짜 CommonMark 이므로 표준이
// 이 선언을 알 필요가 없고, 왕복 보존도 표준이 이미 보장한다.
export {
  readDeclaration,
  unknownDeclarationKeys,
  buildDeclaration,
  TEMPLATE_IDS,
  expandTemplateId,
  type EmmDeclaration,
  type EmmLevelSpec,
} from './declaration';
export {
  parseMarkdownToMap,
  parseEmm,
  NODE_A4_CHARS,
  NODE_IMAGE_CHARS,
  REMOTE_IMAGE_PLACEHOLDER_W,
  REMOTE_IMAGE_PLACEHOLDER_H,
  type ParseEmmOptions,
} from './parse';
export {
  buildEmmBody,
  safeFileName,
  dataUrlToBytes,
  splitNodeBody,
  type BuildEmmBodyOptions,
  type EmmImageFile,
  type NodeBodyBlock,
} from './serialize';
