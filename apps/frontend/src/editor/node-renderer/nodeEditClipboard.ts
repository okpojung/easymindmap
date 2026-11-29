import { hasForeignMapMarker, stripForeignMapMarkers } from '@/utils/foreignClipboard';
import { isNodeClipToken } from '@/utils/nodeClipboard';

export type PasteData = Pick<DataTransfer, 'getData'> & { files: ArrayLike<File> };
type Reader = {
  read?: () => Promise<ReadonlyArray<{ types: readonly string[]; getType: (type: string) => Promise<Blob> }>>;
  readText?: () => Promise<string>;
};

// Menu actions request clipboard access directly. Keyboard shortcuts keep using native paste events.
export async function readNodeEditClipboard(clipboard: Reader | undefined, plainOnly: boolean): Promise<PasteData> {
  const values = new Map<string, string>();
  const files: File[] = [];
  if (clipboard?.readText && (plainOnly || !clipboard.read)) {
    values.set('text/plain', await clipboard.readText());
  } else if (clipboard?.read) {
    const items = await clipboard.read();
    for (const type of plainOnly ? ['text/plain'] : ['text/plain', 'text/html']) {
      const item = items.find((it) => it.types.includes(type));
      if (item) values.set(type, await (await item.getType(type)).text());
    }
    if (!plainOnly) {
      const image = items.map((it) => ({ it, type: it.types.includes('image/png') ? 'image/png' : it.types.find((type) => type.startsWith('image/')) })).find(({ type }) => type);
      if (image?.type) files.push(new File([await image.it.getType(image.type)], 'clipboard-image', { type: image.type }));
    }
  } else {
    throw new Error('Clipboard API unavailable');
  }
  return { files, getData: (type) => values.get(type) ?? '' };
}

export function nodeEditPasteSource(data: PasteData, plainOnly = false) {
  const raw = data.getData('text/plain').replace(/\r\n?/g, '\n');
  const internal = isNodeClipToken(raw.trim());
  const foreign = hasForeignMapMarker(raw);
  const text = internal ? '' : foreign ? stripForeignMapMarkers(raw) : raw;
  const html = plainOnly ? '' : data.getData('text/html');
  const table = /<table[\s>]/i.test(html);
  const bitmap = !plainOnly && Array.from(data.files).some((file) => file.type.startsWith('image/'));
  // Office may attach a rendered bitmap alongside the copied text. Do not paste both.
  const textOnly = plainOnly || internal || foreign || (bitmap && !!text.trim() && !table);
  return { text, html: textOnly ? '' : html, table: !textOnly && table, bitmap: !textOnly && bitmap };
}

export function spliceNodeEditText(value: string, start: number, end: number, inserted: string) {
  return { value: value.slice(0, start) + inserted + value.slice(end), caret: start + inserted.length };
}
