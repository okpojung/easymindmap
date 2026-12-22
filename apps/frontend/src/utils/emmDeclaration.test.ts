// resolveDeclaration 단위 테스트.
//
// 이 파일이 지키는 것은 두 가지다.
//   ① **template 과 levels 는 둘 중 하나다** — 섞이지 않는다
//   ② 상속은 **속성마다 따로** 흐른다
//
// 둘 다 실제로 틀렸던 적이 있어서 여기 있다. 처음에는 template 이 채워 둔
// 깊은 레벨을 얕은 레벨 선언 하나가 함께 덮어썼고, 다음에는 3레벨의 도형만
// 비고 4레벨부터 다시 채워졌다. 읽어서가 아니라 **돌려봐서** 나온 것들이다.
//
//   npx tsx src/utils/emmDeclaration.test.ts

import { applyDeclaredConnectors, declareFromMap, deriveLevelLayouts, resolveDeclaration } from './emmDeclaration';
import { useLangStore } from '@/i18n';

// 한국어 문구(만드는 순간의 언어로 저장되는 글)를 확인한다 — 언어를 한국어로 고정
useLangStore.getState().setLang('ko');

let failed = 0;
function check(name: string, got: unknown, want: unknown): void {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  const ok = g === w;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n      받음 ${g}\n      기대 ${w}`}`);
}

// ── ① template — levels 가 없을 때만 ─────────────────────────────────
{
  const r = resolveDeclaration({ template: 'progtree-tree' });
  check('① 패턴 — 1레벨은 맵 전체 레이아웃', r.editor?.layoutType, 'process-tree-right');
  // 색인은 branches 기준 depth — [1] 이 "2레벨"이다 (utils/levelLayouts)
  check('① 패턴 — 2레벨부터 levelLayouts', r.settings?.levelLayouts, [
    null, 'tree-right', 'tree-right', 'tree-right', 'tree-right',
  ]);
}
{
  const r = resolveDeclaration({ template: 'kanban' });
  check('① 레이아웃 이름 그대로 — 맵 전체 하나', r.editor?.layoutType, 'kanban');
  check('① 레벨별 정책은 건드리지 않는다', r.settings, undefined);
}
{
  check('① 모르는 이름은 조용히 무시한다', resolveDeclaration({ template: '없는이름' }), {});
}
{
  check('① 빈 선언은 빈 결과', resolveDeclaration({}), {});
}

// ── ② levels 가 있으면 template 은 읽지 않는다 ───────────────────────
{
  const r = resolveDeclaration({
    template: 'progtree-tree',
    levels: { 2: { layout: 'hierarchy-right' } },
  });
  check('② template 의 1레벨 레이아웃이 새어 나오지 않는다', r.editor, undefined);
  check('② levels 만 반영된다', r.settings?.levelLayouts, [
    null, 'hierarchy-right', 'hierarchy-right', 'hierarchy-right', 'hierarchy-right',
  ]);
}

// ── ③ 상속은 속성마다 따로 흐른다 ────────────────────────────────────
{
  // 2레벨은 도형만, 3레벨은 레이아웃만 정했다. 3레벨의 도형은 2레벨 것을
  // 물려받아야 한다 — 3레벨만 비고 4레벨부터 채워지면 설명할 수 없다.
  const r = resolveDeclaration({
    levels: { 2: { shape: 'rounded' }, 3: { layout: 'hierarchy-right' } },
  });
  check('③ 도형은 2레벨에서 흘러 3레벨을 지나 끝까지', r.settings?.levelShapes, [
    null, 'rounded', 'rounded', 'rounded', 'rounded',
  ]);
  check('③ 레이아웃은 3레벨부터', r.settings?.levelLayouts, [
    null, null, 'hierarchy-right', 'hierarchy-right', 'hierarchy-right',
  ]);
  // ★ 두 배열의 같은 칸이 같은 레벨을 뜻한다 — [1]=2레벨, [2]=3레벨.
  //   levelLayouts 만 레벨 번호로 색인해 한 칸 밀려 있던 것을 맞췄다.
  check('③ 도형과 레이아웃의 색인 기준이 같다',
    [r.settings?.levelShapes?.[2], r.settings?.levelLayouts?.[2]],
    ['rounded', 'hierarchy-right']);
}
{
  // 1레벨 레이아웃은 맵 전체 몫이다 (levelLayouts[0] 은 쓰이지 않는다)
  const r = resolveDeclaration({ levels: { 1: { layout: 'tree-right', font: '18' } } });
  check('③ 1레벨 레이아웃은 editor 로 간다', r.editor?.layoutType, 'tree-right');
  check('③ 폰트는 levelFonts 색인 1', r.settings?.levelFonts?.[1], { size: 18 });
}
{
  const r = resolveDeclaration({ levels: { 2: { shape: '없는도형', layout: '없는레이아웃' } } });
  check('③ 모르는 값은 버린다', r, {});
}


// ── ④ 2레벨 이상에는 서브트리로 그릴 수 있는 것만 ────────────────────
//
// 엔진(SubtreeStrategy)이 노드 오버라이드로 그릴 줄 아는 레이아웃은 정해져
// 있다. 칸반·프리폼처럼 맵 전체를 전제하는 것은 노드에 박아 봐야 무시된다 —
// 예전에는 그렇게 **아무 말 없이 사라졌다**(2026-09-03 사용자 보고).
{
  const r = resolveDeclaration({ levels: { 2: { layout: 'kanban' } } });
  check('④ 2레벨 칸반은 건너뛴다', r.settings?.levelLayouts, undefined);
  check('④ 건너뛴 것을 말해 준다', r.skipped, ["2레벨의 'kanban'"]);
}
{
  // 1레벨은 맵 전체라 칸반도 된다 — 실제로 그렇게 그려진다
  const r = resolveDeclaration({ levels: { 1: { layout: 'kanban' } } });
  check('④ 1레벨 칸반은 맵 전체로 간다', r.editor?.layoutType, 'kanban');
  check('④ 그 값을 2레벨 이하로 물려주지 않는다', r.settings?.levelLayouts, undefined);
  check('④ 1레벨은 건너뛴 것이 아니다', r.skipped, undefined);
}
{
  // 못 쓰는 값이 더 깊은 레벨의 상속을 끊지는 않는다 — 3레벨은 제 몫을 한다
  const r = resolveDeclaration({
    levels: { 2: { layout: 'kanban' }, 3: { layout: 'tree-right' } },
  });
  check('④ 건너뛴 레벨 다음이 제대로 채워진다', r.settings?.levelLayouts, [
    null, null, 'tree-right', 'tree-right', 'tree-right',
  ]);
  check('④ 건너뛴 것만 알린다', r.skipped, ["2레벨의 'kanban'"]);
}
{
  // 정식 이름(tree)도 정규화 뒤에 판정한다 — tree → tree-right
  const r = resolveDeclaration({ levels: { 2: { layout: 'tree' } } });
  check('④ 정규화 뒤에 판정한다', r.settings?.levelLayouts, [
    null, 'tree', 'tree', 'tree', 'tree',
  ]);
  check('④ 통과했으면 알릴 것이 없다', r.skipped, undefined);
}

// ── ④ 짧은 ID (2026-09-06) — API map-template.test.mjs 와 같은 기대값 ────
{
  check('④ template: PT → 진행트리-트리맵', resolveDeclaration({ template: 'PT' }).editor, { layoutType: 'process-tree-right' });
  check('④ template: tp (소문자) → 기본 템플릿 2레벨부터', resolveDeclaration({ template: 'tp' }).settings?.levelLayouts,
    [null, 'process-tree-right', 'tree-right', 'process-tree-right', 'process-tree-right']);
  check('④ template: KB → 맵 전체 칸반', resolveDeclaration({ template: 'KB' }), { editor: { layoutType: 'kanban' } });
  check('④ levels layout: HR', resolveDeclaration({ levels: { 2: { layout: 'HR' } } }).settings?.levelLayouts,
    [null, 'hierarchy-right', 'hierarchy-right', 'hierarchy-right', 'hierarchy-right']);
  check('④ 모르는 ID 는 조용히 무시', resolveDeclaration({ template: 'ZZ' }), {});
}


// ── ⑤ 노드에 적힌 레이아웃에서 레벨별 레이아웃을 읽어 낸다 (2026-09-30) ──────────
// import_github_docs 처럼 settings 없이 노드 layoutType 만 바꾼 맵 — 내보내기가
// `levels: 1` 만 적어 되읽은 맵이 전부 맵 레이아웃이 되던 것.
{
  const doc = (i: number) => ({ id: `d${i}`, text: `doc${i}`, layoutType: 'tree-right' as const, children: [{ id: `h${i}`, text: 'h' }] });
  const branches = [
    { id: 'f1', text: 'f1', layoutType: 'tree-right' as const, children: [doc(1), doc(2)] },
    { id: 'f2', text: 'f2', layoutType: 'tree-right' as const, children: [doc(3), { id: 'leaf', text: '자식 없음(레이아웃 없어도 무관)' }] },
  ];
  check('⑤ 깊이 1·2 전부 tree-right → [ , tree-right, tree-right]', deriveLevelLayouts(branches), [undefined, 'tree-right', 'tree-right']);
  const decl = declareFromMap({ settings: undefined, branches } as never, 'process-tree-right', 'mapX');
  check('⑤ 선언: 1=맵 레이아웃, 2=tree-right, 3은 2와 같아 생략', decl.levels, { 1: { layout: 'process-tree-right' }, 2: { layout: 'tree-right' } });
  check('⑤ 선언에 blocks: note', decl.blocks, 'note');
  const mixed = [{ id: 'a', text: 'a', layoutType: 'tree-right' as const, children: [doc(1)] }, { id: 'b', text: 'b', layoutType: 'radial-right' as const, children: [doc(2)] }];
  check('⑤ 깊이 1 이 서로 다르면 말하지 않는다(깊이 2 는 같다)', deriveLevelLayouts(mixed), [undefined, undefined, 'tree-right']);
  check('⑤ 설정이 있으면 설정이 이긴다 (설정이 말하지 않는 3레벨은 노드에서)', declareFromMap({ settings: { levelLayouts: [null, 'hierarchy-right'] }, branches } as never, 'process-tree-right').levels, { 1: { layout: 'process-tree-right' }, 2: { layout: 'hierarchy-right' }, 3: { layout: 'tree-right' } });
  check('⑤ 레이아웃 없는 노드만 → 아무 말 없음', deriveLevelLayouts([{ id: 'x', text: 'x', children: [{ id: 'y', text: 'y' }] }]), []);
}

// ── 연결선의 가지 위 끝점 — 선언에 적고 되읽는다 ─────────────────────
{
  const map = {
    title: 't',
    root: { id: 'root', text: 'R' },
    branches: [{ id: 'a', text: 'A', colorKey: 'l1A' }],
    connectors: [{ id: 'c1', from: 'a', to: 'a', fromBranch: 0.5 }, { id: 'c2', from: 'root', to: 'a', fromBranch: 0.5, toBranch: 0 }],
  } as unknown as Parameters<typeof declareFromMap>[0];
  check('가지 끝점 → 선언 (루트의 값도 지킨다)', declareFromMap(map).connectors, [
    { from: 'R > A', to: 'R > A', fromBranch: '0.5' },
    { from: 'R', to: 'R > A', fromBranch: '0.5', toBranch: '0' },
  ]);
  const back = applyDeclaredConnectors({ ...map, connectors: undefined } as never, declareFromMap(map).connectors);
  check('선언 → 가지 끝점', back.connectors?.map((c) => [c.from, c.fromBranch, c.to, c.toBranch]), [
    ['a', 0.5, 'a', undefined],
    ['root', 0.5, 'a', 0],
  ]);
}

console.log(failed ? `\n${failed}건 실패` : '\n전부 통과');
process.exit(failed ? 1 : 0);
