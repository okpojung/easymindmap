// 연결 완료 규칙 — 중복 생성 방지, 가지 위의 끝점, mmd 왕복.
//   npx tsx src/stores/completeConnection.test.ts
import { buildDeclaration, readDeclaration } from '@emm/declaration';
import { useDocumentStore } from '@/stores/documentStore';
import { useInteractionStore } from '@/stores/interactionStore';
import { applyDeclaredConnectors, declareFromMap } from '@/utils/emmDeclaration';
import type { Connector, MindNode, SampleMap } from '@/editor/__samples__/types';
import { completeConnection } from './completeConnection';

let failed = 0;
function check(name: string, got: unknown, want: unknown): void {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  const ok = g === w; if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n      받음 ${g}\n      기대 ${w}`}`);
}

const N = (id: string, children: MindNode[] = []): MindNode => ({ id, text: id, children });
const base = (): SampleMap => ({
  title: 't',
  root: { id: 'root', text: 'root' },
  branches: [{ ...N('A', [N('A1')]), colorKey: 'l1A' }, { ...N('B'), colorKey: 'l1B' }],
  centers: [{ root: { id: 'c2', text: 'c2' }, branches: [] }],
} as unknown as SampleMap);

const doc = () => useDocumentStore.getState();
const mode = () => useInteractionStore.getState().connectMode;
const start = (fromId: string, fromBranch?: number) =>
  useInteractionStore.getState().setConnectMode({ fromId, fromBranch });
const reset = () => { doc().loadMap(base(), { resetHistory: true }); useInteractionStore.getState().setConnectMode(null); };
const ends = (list: Connector[] | undefined = doc().map.connectors) =>
  (list ?? []).map((c) => [c.from, c.fromBranch ?? null, c.to, c.toBranch ?? null]);

// ① 선을 만드는 도중에 다시 불려도 하나만 생긴다
{
  reset(); start('A');
  let again: string | null = 'unset';
  const off = useDocumentStore.subscribe((s, p) => {
    const added = s.map.connectors?.[0];
    if (added && s.map.connectors !== p.map.connectors) again = completeConnection(added.id);
  });
  const cid = completeConnection('B');
  off();
  check('① 만든 id 를 돌려준다', typeof cid, 'string');
  check('① 재진입은 null', again, null);
  check('① 직후 선을 골라도 더 생기지 않는다', [completeConnection(cid!), ends()], [null, [['A', null, 'B', null]]]);
  check('① 모드는 꺼진다', mode(), null);
}

// ② 시작점을 다시 누르면 모드 유지
{
  reset(); start('A');
  check('② 같은 노드', [completeConnection('A'), mode()?.fromId], [null, 'A']);
  start('A', 0.4);
  check('② 같은 가지 점', [completeConnection('A', 0.4), mode()?.fromBranch], [null, 0.4]);
}

// ③ 연결선 끝
{
  reset(); start('A');
  const line = completeConnection('B')!;
  start('A1');
  const toLine = completeConnection(line);
  check('③ 노드 → 선', [typeof toLine, doc().map.connectors?.[1].to === line], ['string', true]);
  start(line);
  check('③ 선 → 노드', typeof completeConnection('A1'), 'string');
  start('A');
  check('③ 선에는 가지 점이 없다', completeConnection(line, 0.5), null);
}

// ④ 가지 ↔ 노드, 자기 가지, 중복 판정
{
  reset();
  start('A', 0.25); completeConnection('B');
  start('B'); completeConnection('A', 0.25);
  start('A'); completeConnection('A', 0.5);
  start('A', 0); completeConnection('A', 1);
  check('④ 양방향·자기 가지', ends(), [
    ['A', 0.25, 'B', null], ['B', null, 'A', 0.25], ['A', null, 'A', 0.5], ['A', 0, 'A', 1],
  ]);
  const plain = doc().addConnector('A', 'B');
  check('④ 가지 값이 다르면 다른 선', [doc().map.connectors?.length, doc().addConnector('A', 'B') === plain], [5, true]);
  check('④ 같은 가지 값은 같은 선', doc().addConnector('A', 'B', { fromBranch: 0.25 }) === doc().map.connectors![0].id, true);
}

// ⑤ 잘못된 끝점
{
  reset();
  const bad = [NaN, Infinity, -0.1, 1.1].map((r) => doc().addConnector('A', 'B', { toBranch: r }));
  check('⑤ 범위 밖 비율', bad, [null, null, null, null]);
  check('⑤ 루트에는 가지가 없다', [
    doc().addConnector('root', 'B', { fromBranch: 0.5 }),
    doc().addConnector('A', 'c2', { toBranch: 0.5 }),
  ], [null, null]);
  check('⑤ 같은 끝점', [doc().addConnector('A', 'A'), doc().addConnector('A', 'A', { fromBranch: 0.5, toBranch: 0.5 })], [null, null]);
  check('⑤ 아무것도 안 생겼다', doc().map.connectors, undefined);
}

// ⑥ 노드를 지우면 가지 끝점의 선도 (그 선에 붙은 선까지) 걷고, 되돌리면 돌아온다
{
  reset();
  const first = doc().addConnector('A1', 'B', { fromBranch: 0.5 })!;
  doc().addConnector('B', first);
  doc().deleteNode('A');
  check('⑥ 연쇄 삭제', doc().map.connectors, undefined);
  doc().undo();
  check('⑥ 되돌리기', [ends().length, doc().map.connectors?.[0].fromBranch], [2, 0.5]);
}

// ⑦ mmd 왕복
{
  reset();
  doc().addConnector('A1', 'B', { fromBranch: 0, toBranch: 0.375 });
  doc().addConnector('A', 'A', { toBranch: 1 });
  const md = buildDeclaration(declareFromMap(doc().map));
  const back = applyDeclaredConnectors(base(), readDeclaration(md).connectors);
  check('⑦ 가지 값 보존', ends(back.connectors), [['A1', 0, 'B', 0.375], ['A', null, 'A', 1]]);
  const odd = applyDeclaredConnectors(base(), [
    { from: 'root', to: 'root > B', fromBranch: '0.5', toBranch: '2' },
    { from: 'root > A', to: 'root > A', toBranch: 'x' },
  ]);
  check('⑦ 이상한 값은 버리고 루트의 올바른 값은 지킨다', ends(odd.connectors), [['root', 0.5, 'B', null]]);

  // 둘째 중심 루트처럼 지금 가지가 없는 끝도 왕복에서 노드 연결로 바뀌지 않는다
  const promoted = { ...base(), connectors: [{ id: 'p', from: 'c2', to: 'B', fromBranch: 0.5 }] } as SampleMap;
  const again = applyDeclaredConnectors(base(), readDeclaration(buildDeclaration(declareFromMap(promoted))).connectors);
  check('⑦ 중심으로 올라간 끝의 가지 값 보존', ends(again.connectors), [['c2', 0.5, 'B', null]]);
}

if (failed) { console.error(`${failed} failed`); process.exit(1); }
