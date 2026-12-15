// '도형 없음' 노드의 연결선 (2026-10-23).   npx tsx src/editor/edge-renderer/edgePaths.test.ts
// markmap·ThinkWise 처럼 도형이 없는 노드는 아래 밑줄에 선이 붙어야 한다.
import { treeEdgePath, sideLinkY, resolveBranchEdge } from './edgePaths';
import { branchGeometry } from './branchGeometry';
import type { BranchShape, LayoutType, NodeStyle } from '@/editor/__samples__/types';
import { collapseAnchor } from '../canvas/collapseAnchor';
import { setLevelShapeConfig, sizeNodeForText, NO_SHAPE_PAD_X, NO_SHAPE_PAD_Y } from '../node-renderer/sizeNodeForText';
import { isNoShapeNode } from '../node-renderer/noShapeNode';
import type { LaidOutNode } from '@/layout/types';

let failed = 0;
function check(name: string, got: unknown, want: unknown): void {
  const g = JSON.stringify(got), w = JSON.stringify(want); const ok = g === w; if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n      받음 ${g}\n      기대 ${w}`}`);
}
const node = (o: Partial<LaidOutNode>): LaidOutNode =>
  ({ id: 'n', text: '', x: 0, y: 0, w: 100, h: 40, depth: 1, parent: null, ...o }) as LaidOutNode;

const P = node({ id: 'p', x: 0, y: 0, depth: 0 });                   // 루트(둥근)
const C = node({ id: 'c', x: 200, y: 100, depth: 1, side: 'right' }); // 자식(둥근)
const Pn = node({ id: 'p', x: 0, y: 0, depth: 1, style: { shapeType: 'none' } });
const Cn = node({ id: 'c', x: 200, y: 100, depth: 2, side: 'right', style: { shapeType: 'none' } });

// ① 도형이 있으면 예전과 같다 — 노드 가운데 높이
check('① 방사형: 도형 있음 = 가운데', treeEdgePath(P, C, 'radial'), 'M 50 0 C 100 0, 100 100, 150 100');
// ② 도형 없음 — 부모 밑줄 끝(오른쪽 아래) → 자식 밑줄 시작(왼쪽 아래)
check('② 방사형: 도형 없음 = 밑줄 끝 → 밑줄 시작', treeEdgePath(Pn, Cn, 'radial'), 'M 50 20 C 100 20, 100 120, 150 120');
// ③ 루트에 도형이 있고 자식만 도형 없음 — 루트 가운데 → 자식 밑줄
check('③ 방사형: 루트 둥근 → 자식 밑줄', treeEdgePath(P, Cn, 'radial'), 'M 50 0 C 100 0, 100 120, 150 120');
// ④ 계층형도 같은 규칙
check('④ 계층형: 밑줄 높이로 꺾인다', treeEdgePath(Pn, Cn, 'hierarchy-right'), 'M 50 20 H 100 V 120 H 150');
// ⑤ 아웃라인(트리·오른쪽): 자식 밑줄로 들어간다
check('⑤ 아웃라인: 자식 밑줄 높이', treeEdgePath(Pn, Cn, 'tree-right'), 'M -38 20 V 120 H 150');
check('⑤ 아웃라인: 도형 있음은 가운데', treeEdgePath(P, C, 'tree-right'), 'M -38 20 V 100 H 150');
// ⑥ 왼쪽 가지도 거울상
const CnL = node({ id: 'c', x: -200, y: 100, depth: 2, side: 'left', style: { shapeType: 'none' } });
check('⑥ 방사형 왼쪽: 밑줄 끝(왼쪽 아래) → 자식 밑줄(오른쪽 아래)', treeEdgePath(Pn, CnL, 'radial'), 'M -50 20 C -100 20, -100 120, -150 120');
// ⑦ 레벨 기본 도형(맵 설정)이 '도형 없음'이어도 같다
setLevelShapeConfig(['none', 'none']);
const Cl = node({ id: 'c', x: 200, y: 100, depth: 1, side: 'right' });
check('⑦ 레벨 기본 도형 없음 인식', [isNoShapeNode(Cl), sideLinkY(Cl)], [true, 120]);
setLevelShapeConfig([]);
check('⑦ 설정 해제 후 둥근', isNoShapeNode(Cl), false);
// ⑧ 접기 칩도 선이 나가는 높이(밑줄)에 놓인다
check('⑧ 접기 칩: 도형 없음 = 아래 변 높이', collapseAnchor(Pn, 'radial-right', 'right', 8.5, true), { x: 59.5, y: 20 });
check('⑧ 접기 칩: 도형 있음 = 가운데', collapseAnchor(Pn, 'radial-right', 'right', 8.5, false), { x: 59.5, y: 0 });

// ⑨ 도형 없음 박스는 글자에 딱 맞는다 — 최소 폭 없음, 여백 1/3 (markmap 처럼 촘촘하게)
const boxed = sizeNodeForText('Links', 2, { minW: 130, maxW: 320 });
const bare = sizeNodeForText('Links', 2, { minW: 130, maxW: 320, shape: 'none' });
check('⑨ 도형 있음은 최소 폭 130 유지', boxed.w, 130);
check('⑨ 도형 없음은 최소 폭을 무시하고 글자 폭 + 여백', bare.w < 60 && bare.w > 24, true);
check('⑨ 도형 없음 높이 = 줄 높이 + 위아래 3', bare.h, bare.lineHeight + NO_SHAPE_PAD_Y * 2);
check('⑨ 도형 없음 여백 값', [bare.padX, bare.padY], [NO_SHAPE_PAD_X, NO_SHAPE_PAD_Y]);
check('⑨ 도형 있음 높이는 예전 그대로(위아래 9)', boxed.h, boxed.lineHeight + 18);

// ⑩ 부모가 정한 가지 모양, 색, 굵기만 자식으로 가는 선에 적용한다.
const theme = 'var(--edge)';
const resolve = (style: NodeStyle, to = C, layout: LayoutType = 'radial') =>
  resolveBranchEdge({ ...P, style }, to, layout, theme);
check('⑩ 자식 스타일은 들어오는 선에 적용하지 않음', resolve({}, {
  ...C, style: { branchShape: 'straight', branchColor: '#000', branchWidth: 20 },
}), { d: 'M 50 0 C 100 0, 100 100, 150 100', stroke: theme, strokeWidth: 2.3, fill: 'none' });
check('⑩ 1레벨 아래 기본 굵기', resolveBranchEdge(Pn, Cn, 'radial', theme).strokeWidth, 1.6);
check('⑩ 색·굵기만 바꾸면 배치 기본 경로 유지', resolve({ branchColor: '#aBc', branchWidth: 4.5 }, C, 'tree-down'),
  { d: 'M 0 20 V 50 H 200 V 80', stroke: '#aBc', strokeWidth: 4.5, fill: 'none' });
check('⑩ 안전한 hex', ['#123', '#1234', '#BEEF00', '#abcdef80'].every(branchColor =>
  resolve({ branchColor }).stroke === branchColor), true);
check('⑩ 잘못된 색은 테마로', ['red', '#12', '#12345', '#aaaaaaa', '#123456789', 'url(#foo)', '#fff;stroke:red'].every(
  branchColor => resolve({ branchColor }).stroke === theme), true);
check('⑩ 굵기 제한', [-1, 0.5, 4, 20, 80, NaN, Infinity].map(branchWidth => resolve({ branchWidth }).strokeWidth),
  [0.5, 0.5, 4, 20, 20, 2.3, 2.3]);
check('⑩ 알 수 없는 모양', resolve({ branchShape: 'bad' as BranchShape }), resolve({}));

// ⑪ 기본 경로와 방향별 접점. 시간배치는 맵 배치보다 역할이 우선한다.
const left = { ...C, x: -200, side: 'left' as const };
const up = { ...C, y: -100, side: 'up' as const };
const cases: [LayoutType, LaidOutNode, string, string][] = [
  ['radial-left', left, 'M -50 0 C -100 0, -100 100, -150 100', 'M -50 0 L -150 100'],
  ['hierarchy-right', C, 'M 50 0 H 100 V 100 H 150', 'M 50 0 L 150 100'],
  ['hierarchy-left', left, 'M -50 0 H -100 V 100 H -150', 'M -50 0 L -150 100'],
  ['tree-right', C, 'M -38 20 V 100 H 150', 'M -38 20 L 150 100'],
  ['tree-left', left, 'M 38 20 V 100 H -150', 'M 38 20 L -150 100'],
  ['tree-down', C, 'M 0 20 V 50 H 200 V 80', 'M 0 20 L 200 80'],
  ['tree-up', up, 'M 0 -20 V -50 H 200 V -80', 'M 0 -20 L 200 -80'],
  ['process-tree-right', C, 'M -36 20 V 50 H 164 V 80', 'M -36 20 L 164 80'],
  ['process-tree-left', left, 'M 36 20 V 50 H -164 V 80', 'M 36 20 L -164 80'],
  ['radial', { ...C, _timelineRole: 'axis' }, 'M 50 0 H 200 V 80', 'M 50 0 L 200 80'],
  ['tree-down', { ...up, _timelineRole: 'stack' }, 'M -38 -20 V -100 H 150', 'M -38 -20 L 150 -100'],
];
const shapes: BranchShape[] = ['curve', 'straight', 'bent', 'orthogonal', 'tapered'];
for (const [layout, to, legacy, straight] of cases) {
  check(`⑪ ${layout} ${to._timelineRole ?? ''} 기본·직선`, [resolve({}, to, layout).d,
    resolve({ branchShape: 'straight' }, to, layout).d], [legacy, straight]);
  check(`⑪ ${layout} 모든 모양 유한 경로`, shapes.every(branchShape => {
    const style = { branchShape, branchWidth: 20 };
    const edge = resolve(style, to, layout);
    const center = treeEdgePath({ ...P, style }, to, layout);
    return !/NaN|Infinity|undefined/.test(edge.d + center) && (branchShape === 'tapered'
      ? edge.d.endsWith(' Z') && center === resolve({ branchShape: 'curve' }, to, layout).d
      : edge.d === center);
  }), true);
}
check('⑪ 서브트리 부모 배치 우선', resolveBranchEdge({ ...P, layoutType: 'tree-left', style: { branchShape: 'straight' } },
  { ...CnL, layoutType: 'tree-up' }, 'radial', theme).d, 'M 38 20 L -150 120');
// 위쪽 시간축에 걸린 왼쪽 트리는 모양을 따로 고르지 않아도 위로 나가야 한다.
const upperChild = { ...up, x: -200, depth: 2 };
for (const [layoutType, d] of [
  ['tree-left', 'M 38 -20 V -100 H -150'],
  ['process-tree-left', 'M 36 -20 V -50 H -164 V -80'],
] as const) {
  const anchor = node({ layoutType, side: 'up', _timelineRole: 'axis' });
  check(`⑪ ${layoutType} 시간축 위 기본`, resolveBranchEdge(anchor, upperChild, 'timeline', theme),
    { d, stroke: theme, strokeWidth: 1.6, fill: 'none' });
  const style = { branchWidth: 5, branchColor: '#12ab34' };
  check(`⑪ ${layoutType} 시간축 위 굵기·색만 변경`, resolveBranchEdge({ ...anchor, style }, upperChild, 'timeline', theme),
    { d, stroke: '#12ab34', strokeWidth: 5, fill: 'none' });
}
check('⑪ 왼쪽 시간배치 아래의 가지', resolve({ branchShape: 'straight' },
  { ...left, _timelineRole: 'stack', _timelineDir: 'left' }).d, 'M 38 20 L -150 100');
check('⑪ 그림만 있는 노드는 가운데', resolve({ branchShape: 'straight', shapeType: 'none' },
  { ...Cn, _media: ['photo'] }).d, 'M 50 20 L 150 100');
check('⑪ 세로 진행트리 축 일치', resolve({}, { ...C, x: 0 }, 'process-tree-right').d, 'M -36 20 V 80');

// ⑫ 사선 구간과 직각 구간은 달라야 하고 리본은 닫힌 채움 도형이어야 한다.
check('⑫ 꺾은선', resolve({ branchShape: 'bent' }).d, 'M 50 0 H 66 L 134 100 H 150');
check('⑫ 직각선', resolve({ branchShape: 'orthogonal' }).d, 'M 50 0 H 100 V 100 H 150');
check('⑫ 세로 곡선', resolve({ branchShape: 'curve' }, up, 'tree-up').d, 'M 0 -20 C 0 -50, 200 -50, 200 -80');
const ribbon: NodeStyle = { branchShape: 'tapered', branchColor: '#0af', branchWidth: 10 };
const { d, ...paint } = resolve(ribbon);
check('⑫ 리본 채움', paint, { stroke: 'none', strokeWidth: 0, fill: '#0af' });
check('⑫ 부모 쪽 폭 10, 자식 쪽 한 점', /^M 50 5 C .+, 150 100 C .+, 50 -5 Z$/.test(d), true);
check('⑫ 겹친 끝점도 유한한 좌표', /NaN|Infinity/.test(resolve(ribbon, { ...C, x: 100, y: 0 }).d), false);
// HTML 내보내기는 같은 함수를 독립된 스크립트로 실행한다.
const viewer = new Function(`return (${branchGeometry.toString()})`)() as typeof branchGeometry;
check('⑫ HTML 내보내기 경로 일치', viewer({ ...P, style: ribbon }, C, 'radial', theme, 0, 100).d, d);

if (failed) { console.log(`\n${failed}개 실패`); process.exit(1); }
console.log('\n모두 통과');
