// 노드에 새 MD 문서를 만들어 오른쪽 칸 편집기로 연다 — 떠다니는 메뉴 · 왼쪽 MD 탭 · 칸의 [새로 쓰기] 가 함께 쓴다.
import { beginAttachBatch } from '@/components/attachments/attachTarget';
import { flattenNodeText } from '@/editor/node-renderer/RichTextHtml';
import { authEnabled, useAuthStore } from '@/stores/authStore';
import { useCloudStore } from '@/stores/cloudStore';
import { findNodeInMap, useDocumentStore } from '@/stores/documentStore';
import { newMdDocument } from './newMdDocument';
import { openAttachment } from './openAttachment';

/** 이 노드에 문서를 만들 수 있나 — 읽기 전용·게스트는 못 만든다 */
export function canCreateMd(nodeId: string | null): boolean {
  return !useCloudStore.getState().readOnlyInfo && !(authEnabled && useAuthStore.getState().guest)
    && !!findNodeInMap(useDocumentStore.getState().map, nodeId);
}

/** false = 만들지 않았다(취소·대상이 바뀜). 올리기 실패는 던진다 */
export async function createMdDoc(nodeId: string, untitled: string): Promise<boolean> {
  const epoch = useDocumentStore.getState().docEpoch;
  const ok = () => useDocumentStore.getState().docEpoch === epoch && canCreateMd(nodeId);
  if (!ok()) return false;
  const attachments = () => findNodeInMap(useDocumentStore.getState().map, nodeId)?.attachments ?? [];
  const text = findNodeInMap(useDocumentStore.getState().map, nodeId)?.text || '';
  const doc = newMdDocument(flattenNodeText(text), attachments().map((a) => a.name), untitled);
  const file = new File([doc.markdown], doc.name, { type: 'text/markdown' });
  let url: string, name: string;
  try {
    const one = await beginAttachBatch([file]);
    if (!one || !ok()) return false;
    ({ url, name } = await one(file, 0));
  } catch (e) {
    if ((e as Error)?.name === 'UploadAborted') return false;
    throw e;
  }
  if (!ok()) return false;
  const before = new Set(attachments().map((a) => a.id));
  useDocumentStore.getState().addNodeAttachment(nodeId, { name, kind: 'file', size: file.size, url, autoTitle: doc.title });
  const made = attachments().find((a) => !before.has(a.id) && a.name === name);
  if (!made) return false;
  openAttachment(made.name, made.url, { nodeId, attachmentId: made.id }, { edit: true });
  return true;
}
