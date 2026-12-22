// completeConnection — 연결 모드를 끝점 하나로 마무리한다 (노드·가지 위의 점·연결선 공용).
//
// **모드를 먼저 끄고** 선을 만든다. 캔버스가 선을 만든 직후 그 선을 고르는데, 그때
// 옛 connectMode 가 남아 있으면 "방금 만든 선으로 가는 선"이 하나 더 생긴다.
// 렌더 시점의 값이 아니라 스토어의 **지금** 값을 읽는 것도 같은 이유다.
//
// 권한(기본 요금제·읽기 전용) 검사는 부르는 쪽의 몫이다.

import { useDocumentStore } from '@/stores/documentStore';
import { useInteractionStore } from '@/stores/interactionStore';

/**
 * `targetBranch` 가 있으면 끝점은 `targetId` 노드로 들어오는 가지 위의 점이다.
 * 반환: 만들어진(또는 이미 있던) 연결선 id. 만들지 않았으면 null.
 * 시작점을 다시 고른 것은 무시한다(모드 유지).
 */
export function completeConnection(targetId: string, targetBranch?: number): string | null {
  const { connectMode, setConnectMode } = useInteractionStore.getState();
  if (!connectMode) return null;
  const { fromId, fromBranch } = connectMode;
  if (targetId === fromId && targetBranch === fromBranch) return null;
  setConnectMode(null);
  return useDocumentStore.getState().addConnector(fromId, targetId, { fromBranch, toBranch: targetBranch });
}
