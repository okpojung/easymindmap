// MCP JSON-RPC 계층 단위 테스트 (2026-09-04, MCP 1단계).
//
//   npm run build && npm run test:mcp
//
// 왜 시험하나: 이 계층이 틀리면 **Claude 가 서버에 붙지도 못한다.** 그때
// 사용자가 보는 것은 "연결할 수 없습니다" 한 줄이라, 무엇이 틀렸는지
// 알아낼 방법이 없다. 규격이 못 박은 자리 — 버전 협상 · 통지에는 응답을
// 보내지 않는 것 · 잘못된 봉투 판정 — 을 여기서 고정한다.
//
// 설계: docs/04-extensions/ai/mcp-connector.md §4

import {
  LATEST_PROTOCOL_VERSION, SUPPORTED_PROTOCOL_VERSIONS, RPC,
  isNotification, isValidRpc, negotiateProtocol, initializeResult, rpcError, rpcResult,
} from '../dist/mcp/jsonrpc.js';
import { TOOL_DEFS } from '../dist/mcp/mcp-tools.js';

let failed = 0;
function check(name, got, want) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  const ok = g === w;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n      받음 ${g}\n      기대 ${w}`}`);
}

// ── ① 버전 협상 — 아는 버전이면 **그대로 돌려준다** ────────────────
check('최신은 2025-06-18', LATEST_PROTOCOL_VERSION, '2025-06-18');
for (const v of SUPPORTED_PROTOCOL_VERSIONS) {
  check(`아는 버전은 그대로: ${v}`, negotiateProtocol(v), v);
}
check('모르는 버전 → 우리 최신', negotiateProtocol('1999-01-01'), LATEST_PROTOCOL_VERSION);
check('버전이 없어도 죽지 않는다', negotiateProtocol(undefined), LATEST_PROTOCOL_VERSION);
check('문자열이 아니어도 죽지 않는다', negotiateProtocol({ x: 1 }), LATEST_PROTOCOL_VERSION);

// ── ② initialize 응답 — 없는 능력을 알리지 않는다 ───────────────────
{
  const r = initializeResult('2025-03-26', '안내');
  check('요청한 버전으로 답한다', r.protocolVersion, '2025-03-26');
  check('알리는 능력은 tools 뿐', Object.keys(r.capabilities), ['tools']);
  check('serverInfo 이름', r.serverInfo.name, 'easymindmap');
  check('instructions 를 싣는다', r.instructions, '안내');
}

// ── ③ 통지에는 응답을 보내지 않는다 (id 없음) ───────────────────────
check('id 없으면 통지', isNotification({ jsonrpc: '2.0', method: 'x' }), true);
check('id 가 null 이면 요청', isNotification({ jsonrpc: '2.0', id: null, method: 'x' }), false);
check('id 가 0 이어도 요청', isNotification({ jsonrpc: '2.0', id: 0, method: 'x' }), false);

// ── ④ 봉투 판정 ────────────────────────────────────────────────────
check('정상 봉투', isValidRpc({ jsonrpc: '2.0', id: 1, method: 'ping' }), true);
check('jsonrpc 없음', isValidRpc({ id: 1, method: 'ping' }), false);
check('1.0 은 거절', isValidRpc({ jsonrpc: '1.0', id: 1, method: 'ping' }), false);
check('method 없음', isValidRpc({ jsonrpc: '2.0', id: 1 }), false);
check('null 은 거절', isValidRpc(null), false);
check('문자열은 거절', isValidRpc('ping'), false);

// ── ⑤ 응답 모양 ────────────────────────────────────────────────────
check('result 봉투', rpcResult(7, { ok: 1 }), { jsonrpc: '2.0', id: 7, result: { ok: 1 } });
check('error 봉투', rpcError(null, RPC.METHOD_NOT_FOUND, '없음'),
  { jsonrpc: '2.0', id: null, error: { code: -32601, message: '없음' } });

// ── ⑥ 도구는 여섯 — create_map(1단계) + list_maps·get_map(2단계, §7) + get_open_map · append_to_map · check_items ──
const byNameEarly = () => Object.fromEntries(TOOL_DEFS.map((t) => [t.name, t]));
check('도구는 열둘 (2027-01-01 list_folders §9.18)', TOOL_DEFS.map((t) => t.name), ['create_map', 'list_maps', 'list_folders', 'get_map', 'get_open_map', 'append_to_map', 'check_items', 'import_github_docs', 'update_map_from_github', 'push_map_to_github', 'get_youtube_transcript', 'import_pdf']);
check('import_pdf: 필수 인자 없음 (attachment · url · data_base64 · map_id 중 하나)', byNameEarly().import_pdf.inputSchema.required, undefined);
check('import_pdf: 받는 인자', Object.keys(byNameEarly().import_pdf.inputSchema.properties).sort(), ['attachment', 'create_folder', 'data_base64', 'file_name', 'folder', 'images', 'long_text_to_note', 'map_id', 'node', 'pages', 'structure', 'template', 'title', 'url']);
check('import_pdf: 구조 기준', byNameEarly().import_pdf.inputSchema.properties.structure.enum, ['auto', 'outline', 'fontsize', 'numbering', 'pages']);
check('get_youtube_transcript: url 만 필수', byNameEarly().get_youtube_transcript.inputSchema.required, ['url']);
check('get_youtube_transcript: 받는 인자는 넷', Object.keys(byNameEarly().get_youtube_transcript.inputSchema.properties).sort(), ['lang', 'max_chars', 'start_at', 'url']);
const byName = Object.fromEntries(TOOL_DEFS.map((t) => [t.name, t]));
check('import_github_docs: 폴더 인자도 받는다', ['folder', 'create_folder'].every((k) => k in byName.import_github_docs.inputSchema.properties), true);
check('get_open_map: 인자 없음', Object.keys(byName.get_open_map.inputSchema.properties), []);
check('create_map: markdown 은 필수', byName.create_map.inputSchema.required, ['markdown']);
check('create_map: 받는 인자는 여덟', Object.keys(byName.create_map.inputSchema.properties).sort(),
  ['block_placement', 'code_to_note', 'create_folder', 'folder', 'long_text_to_note', 'markdown', 'template', 'title']);
check('list_maps: 필수 인자 없음', byName.list_maps.inputSchema.required, undefined);
check('list_maps: 받는 인자는 셋', Object.keys(byName.list_maps.inputSchema.properties).sort(),
  ['folder', 'limit', 'query']);
check('get_map: map_id 만 필수', byName.get_map.inputSchema.required, ['map_id']);
check('append_to_map: map_id·markdown 필수', byName.append_to_map.inputSchema.required, ['map_id', 'markdown']);
check('append_to_map: 받는 인자는 여섯', Object.keys(byName.append_to_map.inputSchema.properties).sort(),
  ['block_placement', 'code_to_note', 'long_text_to_note', 'map_id', 'markdown', 'parent']);
check('check_items: map_id·nodes 필수', byName.check_items.inputSchema.required, ['map_id', 'nodes']);
check('check_items: 받는 인자는 넷', Object.keys(byName.check_items.inputSchema.properties).sort(),
  ['checked', 'item', 'map_id', 'nodes']);
check('push_map_to_github: map_id 만 필수', byName.push_map_to_github.inputSchema.required, ['map_id']);
check('push_map_to_github: 받는 인자는 다섯', Object.keys(byName.push_map_to_github.inputSchema.properties).sort(),
  ['confirm', 'map_id', 'message', 'mode', 'node']);
check('push_map_to_github: mode 는 pr·commit', byName.push_map_to_github.inputSchema.properties.mode.enum, ['pr', 'commit']);
check('check_items: nodes 는 문자열 배열', [byName.check_items.inputSchema.properties.nodes.type, byName.check_items.inputSchema.properties.nodes.items.type], ['array', 'string']);
// ── 도구 힌트(annotations, 2026-09-21 §12) — ChatGPT 는 readOnlyHint 없는 도구를 전부 쓰기로 보고 매번 묻는다 ──
check('읽기 전용 다섯만 readOnlyHint (유튜브 읽기·폴더 목록 포함)', TOOL_DEFS.filter((t) => t.annotations?.readOnlyHint === true).map((t) => t.name), ['list_maps', 'list_folders', 'get_map', 'get_open_map', 'get_youtube_transcript']);
check('쓰는 도구는 전부 readOnlyHint:false', TOOL_DEFS.filter((t) => t.annotations?.readOnlyHint === false).map((t) => t.name),
  ['create_map', 'append_to_map', 'check_items', 'import_github_docs', 'update_map_from_github', 'push_map_to_github', 'import_pdf']);
check('있는 내용을 바꾸는 셋만 destructiveHint — 체크박스·GitHub 갱신·GitHub 반영 (#534 Codex: false 는 "덧붙이기만" 약속)', TOOL_DEFS.filter((t) => t.annotations?.destructiveHint === true).map((t) => t.name), ['check_items', 'update_map_from_github', 'push_map_to_github']);
check('새로 만들거나 덧붙이기만 하는 넷은 destructiveHint:false', TOOL_DEFS.filter((t) => t.annotations?.destructiveHint === false).map((t) => t.name), ['create_map', 'append_to_map', 'import_github_docs', 'import_pdf']);
check('밖(GitHub·YouTube·PDF 주소)으로 나가는 다섯만 openWorldHint', TOOL_DEFS.filter((t) => t.annotations?.openWorldHint === true).map((t) => t.name), ['import_github_docs', 'update_map_from_github', 'push_map_to_github', 'get_youtube_transcript', 'import_pdf']);
check('힌트 없는 도구는 없다', TOOL_DEFS.filter((t) => !t.annotations).map((t) => t.name), []);
// **지우거나 바꾸는 도구가 없다**(§2-3) — 이름으로 못 박는다. append 는 덧붙이기만,
// check_items 는 체크박스 한 글자만 바꾸는 예외(§9.12)라 허용
// 삭제·수정 도구는 두지 않는다(§2-3) — 예외는 `update_map_from_github` 하나(2026-09-21
// 사용자 결정, §9.14): 이 도구가 **스스로 만든** 노드(GitHub 링크·생성 id)만 저장소에
// 맞춰 더하고·바꾸고·지우며, 사용자가 손으로 붙인 노드·노트는 남기고, 히스토리 버전으로 남는다.
// push_map_to_github(2026-10-14, §9.15)는 맵이 아니라 GitHub 을 바꾼다 — 미리보기 + 확인 코드, 파일은 지우지 않는다.
check('삭제·수정 도구 없음 (github 갱신 하나만 예외)', TOOL_DEFS.filter((t) => /delete|remove|update|replace|set_/.test(t.name)).map((t) => t.name), ['update_map_from_github']);

console.log(failed ? `\n${failed}개 실패` : '\n전부 통과');
process.exit(failed ? 1 : 0);
