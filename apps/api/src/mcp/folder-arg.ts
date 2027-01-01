/**
 * **폴더 인자 풀기** — `create_map`·`import_github_docs`·`import_pdf` 의 `folder` 와
 * `list_maps` 의 `folder`, 문서의 ```emm `folder:` 가 모두 이 한 벌을 쓴다 (2027-01-01).
 * 설계: docs/04-extensions/ai/mcp-connector.md §9.18
 *
 * 순수 함수만 있다 — 폴더 목록을 받아 "어느 폴더인가" 를 답하고, DB 에 만들고
 * 지우는 일은 mcp-tools.ts 가 FoldersService 로 한다.
 *
 * 받는 말: 폴더 이름 · "상위 > 하위" 경로 · 폴더 id(UUID) · home/홈/root.
 * 이름 비교는 대소문자·앞뒤 공백을 무시한다(FoldersService 의 중복 판정과 같다).
 */

export interface FolderRef {
  folderId: string;
  parentId: string | null;
  name: string;
}

/** 부르는 쪽이 고칠 수 있는 실패 — 문장이 그대로 대화에 나간다 */
export class FolderArgError extends Error {}

export const HOME_LABEL = '홈';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** map_folders.name 의 길이 — REST 의 CreateFolderDto 와 같다 */
const MAX_NAME = 255;

// NFC — 맥에서 온 한글 이름은 자모가 풀려(NFD) 있어 눈에는 같아도 다른 글자열이다
const fold = (s: string): string => s.normalize('NFC').trim().toLowerCase();

export function isHomeWord(v: string): boolean {
  return /^(home|홈|root)$/i.test(v.trim());
}

/** 최상위부터의 이름들. 부모가 목록에 없거나 꼬여 있으면 거기서 멈춘다 */
function segmentsOf(f: FolderRef, byId: Map<string, FolderRef>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (let cur: FolderRef | undefined = f; cur && !seen.has(cur.folderId);) {
    seen.add(cur.folderId);
    out.unshift(cur.name);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return out;
}

/** 폴더 id → "상위 > 하위" */
export function folderPaths(folders: FolderRef[]): Map<string, string> {
  const byId = new Map(folders.map((f) => [f.folderId, f] as const));
  return new Map(folders.map((f) => [f.folderId, segmentsOf(f, byId).join(' > ')] as const));
}

/** "홈 > A > B" 처럼 홈에서 시작하면 anchored — 최상위부터 정확히 그 경로만 */
function parsePath(spec: string): { segs: string[]; anchored: boolean } {
  const segs = spec.split('>').map((s) => s.trim());
  const anchored = segs.length > 1 && isHomeWord(segs[0]);
  return { segs: anchored ? segs.slice(1) : segs, anchored };
}

/**
 * 말에 맞는 폴더 **전부**. 차례대로 — id → 이름 그대로 → 최상위부터의 전체 경로 →
 * 끝이 맞는 경로("기획 > 2027" 이 "회사 > 기획 > 2027" 에). 앞 단계에서 찾으면 멈춘다.
 */
export function matchFolders(folders: FolderRef[], spec: string): FolderRef[] {
  const raw = spec.trim();
  if (UUID.test(raw)) return folders.filter((f) => f.folderId.toLowerCase() === raw.toLowerCase());
  // 이름에 ">" 가 든 폴더도 있을 수 있다 — 경로로 쪼개기 전에 통째로 먼저 본다
  const byName = folders.filter((f) => fold(f.name) === fold(raw));
  if (byName.length || !raw.includes('>')) return byName;

  const byId = new Map(folders.map((f) => [f.folderId, f] as const));
  const { segs, anchored } = parsePath(raw);
  const want = segs.map(fold);
  const paths = folders.map((f) => ({ f, segs: segmentsOf(f, byId).map(fold) }));
  const endsWith = (have: string[]) => have.length >= want.length
    && want.every((w, i) => have[have.length - want.length + i] === w);
  const full = paths.filter((p) => p.segs.length === want.length && endsWith(p.segs));
  if (full.length || anchored) return full.map((p) => p.f);
  return paths.filter((p) => endsWith(p.segs)).map((p) => p.f);
}

/** 두 글자씩 겹치는 정도(Dice) 0~1 — 오타·띄어쓰기 차이를 잡는 데 충분하다 */
function similarity(a: string, b: string): number {
  const grams = (s: string) => {
    const t = fold(s).replace(/[\s._-]+/g, '');
    return t.length < 2 ? [t] : Array.from({ length: t.length - 1 }, (_, i) => t.slice(i, i + 2));
  };
  const x = grams(a);
  const y = grams(b);
  const rest = [...y];
  let hit = 0;
  for (const g of x) {
    const at = rest.indexOf(g);
    if (at >= 0) { rest.splice(at, 1); hit++; }
  }
  return (2 * hit) / (x.length + y.length);
}

/** 비슷한 이름의 폴더 경로 — 많아야 다섯 */
export function similarFolders(folders: FolderRef[], spec: string): string[] {
  const last = parsePath(spec).segs.at(-1) ?? spec;
  const paths = folderPaths(folders);
  return folders
    .map((f) => {
      const a = fold(f.name);
      const b = fold(last);
      const contains = a.length > 1 && b.length > 1 && (a.includes(b) || b.includes(a));
      return { path: paths.get(f.folderId)!, score: Math.max(similarity(f.name, last), contains ? 0.6 : 0) };
    })
    .filter((x) => x.score >= 0.4)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((x) => x.path);
}

/** 맵을 저장할 자리. `create` 는 아직 없어서 만들어야 할 폴더 이름들(위에서 아래로) */
export interface FolderPlan {
  /** 이미 있는 폴더 id — `create` 가 있으면 그 첫 폴더의 부모. null = 최상위 */
  folderId: string | null;
  create: string[];
  /** 결과 문장에 보일 이름 */
  label: string;
}

export const HOME_PLAN: FolderPlan = { folderId: null, create: [], label: HOME_LABEL };

/** 폴더 하나로 정한다. 없거나 여럿이면 FolderArgError(후보를 싣는다) */
export function planFolder(folders: FolderRef[], spec: string | undefined, allowCreate: boolean): FolderPlan {
  const raw = (spec ?? '').trim();
  if (!raw || isHomeWord(raw)) return HOME_PLAN;
  const paths = folderPaths(folders);

  const one = (s: string): FolderRef | null => {
    const hits = matchFolders(folders, s);
    if (hits.length > 1) {
      // 최상위 폴더는 이름만으로는 다시 부를 수 없다 — "홈 > 이름" 으로 적어 준다
      const list = hits.map((f) => `- ${f.parentId ? '' : `${HOME_LABEL} > `}${paths.get(f.folderId)} (id: ${f.folderId})`);
      throw new FolderArgError(
        `"${s}" 폴더가 ${hits.length}개라 어디에 저장할지 정할 수 없습니다 — 아래 경로나 id 를 folder 에 그대로 넣어 다시 불러 주세요.\n${list.join('\n')}`,
      );
    }
    return hits[0] ?? null;
  };

  const hit = one(raw);
  if (hit) return { folderId: hit.folderId, create: [], label: paths.get(hit.folderId)! };

  if (UUID.test(raw)) {
    throw new FolderArgError(`id 가 ${raw} 인 폴더가 없습니다 — list_folders 로 폴더를 확인해 주세요.`);
  }
  if (!allowCreate) {
    const near = similarFolders(folders, raw);
    const hint = near.length ? `비슷한 폴더: ${near.map((p) => `"${p}"`).join(', ')}.`
      : folders.length ? '비슷한 이름의 폴더도 없습니다 — list_folders 로 폴더를 확인할 수 있습니다.'
        : '문서함에 폴더가 하나도 없습니다.';
    throw new FolderArgError(
      `"${raw}" 폴더가 없어 맵을 만들지 않았습니다. ${hint} ` +
      '새 폴더를 만들어 저장하려면 create_folder:true 를 함께 넣어 주세요(사용자가 새 폴더를 원할 때만).',
    );
  }

  // 새로 만든다 — 앞쪽 경로 중 있는 데까지는 그 폴더를 쓰고 나머지만 만든다
  const { segs, anchored } = parsePath(raw);
  for (const s of segs) {
    if (!s) throw new FolderArgError(`폴더 경로 "${raw}" 에 빈 이름이 있습니다 — "상위 > 하위" 꼴로 적어 주세요.`);
    if (/[/\\]/.test(s)) throw new FolderArgError(`폴더 이름에 / \\ 는 쓸 수 없습니다: "${s}". 하위 폴더는 "상위 > 하위" 로 적어 주세요.`);
    if (s.length > MAX_NAME) throw new FolderArgError(`폴더 이름은 ${MAX_NAME}자까지입니다.`);
  }
  for (let n = segs.length - 1; n >= 1; n--) {
    const parent = one([...(anchored ? [HOME_LABEL] : []), ...segs.slice(0, n)].join(' > '));
    if (parent) {
      const create = segs.slice(n);
      return { folderId: parent.folderId, create, label: [paths.get(parent.folderId)!, ...create].join(' > ') };
    }
  }
  return { folderId: null, create: segs, label: segs.join(' > ') };
}
