import { mapCenters, type MindNode, type SampleMap } from '@emm/model';
import { LANGS, tr, translate } from '@/i18n';

/** 열린 문서 한 개의 기본 이름별 다음 번호. 저장본과 undo 스냅샷에는 넣지 않는다. */
export class DefaultNodeNames {
  private readonly next = new Map<string, bigint>(
    LANGS.map(lang => [translate(lang, 'editor.doc.newNode'), 0n]),
  );

  /** 문서 교체 때만 새로 시작한다. 같은 문서의 전체 갱신은 번호를 낮추지 않는다. */
  observeMap(map: SampleMap, reset = false): void {
    if (reset) for (const base of this.next.keys()) this.next.set(base, 0n);
    for (const { root, branches } of mapCenters(map)) {
      this.observeText(root.text);
      this.observeNodes(branches);
    }
  }

  observeNodes(nodes: MindNode[]): void {
    for (const node of nodes) {
      this.observeText(node.text);
      if (node.children?.length) this.observeNodes(node.children);
    }
  }

  observeText(text: string): void {
    if (typeof text !== 'string') return;
    for (const [base, next] of this.next) {
      if (text === base) {
        if (next === 0n) this.next.set(base, 1n);
        return;
      }
      if (!text.startsWith(base + ' (')) continue;
      // 생성하는 표기와 정확히 일치하는 양의 정수만. 긴 본문을 큰 정수로 파싱하지 않는다.
      const match = /^ \(([1-9]\d{0,31})\)$/.exec(text.slice(base.length));
      if (match) {
        const used = BigInt(match[1]);
        if (used >= next) this.next.set(base, used + 1n);
      }
      return;
    }
  }

  forNewNode(text?: string): string {
    if (text !== undefined) {
      this.observeText(text);
      return text;
    }
    const base = tr('editor.doc.newNode');
    const n = this.next.get(base) ?? 0n;
    this.next.set(base, n + 1n);
    return n === 0n ? base : `${base} (${n})`;
  }
}
