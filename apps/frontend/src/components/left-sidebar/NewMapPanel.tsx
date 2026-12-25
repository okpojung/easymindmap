import { flushMdExits } from '@/utils/mdExitGuard';
// NewMapPanel — 좌측 '새 맵' 메뉴 (2026-07 2차 재편 — 깔끔한 3단 구성).
//
//   · 새 맵 만들기        → 만든 직후 "적용할 템플릿 선택" 단계가 뜬다.
//                          여기서 고르면 그 템플릿의 골격(4레벨 자리
//                          표시)+속성으로 시작 (templateSkeletonMap) —
//                          별도의 '등록된 템플릿에서 시작' 섹션은 이
//                          단계로 통합되어 제거됐다.
//   · 서버 맵 불러오기    (서버 연결 후)
//   · Local 파일 불러오기
//       · MD 파일 불러오기   (블록 배치 옵션 — 버튼 바로 아래)
//       · HTML 파일 불러오기 (EasyMindMap이 생성한 HTML만)
//       · ZIP 파일 불러오기  (EasyMindMap HTML/MD + files/ 첨부)
//
// 파일을 불러온 직후의 템플릿 선택은 내용을 유지한 채 속성만 입힌다
// (applyTemplateStyles). 어느 경우든 실행 전에 "현재 편집 중인 맵을
// 닫고 진행할까요?" 확인 단계를 거친다.
// '맵 닫기'(= 저장 후 닫기)는 2026-08-02 정리에서 **상단 툴바의 ✕** 로
// 옮겼다 — 이 패널은 '맵을 시작/불러오는' 곳으로 역할을 좁혔다.

import { useEffect, useRef, useState } from 'react';
import type { ThemeTokens } from '@/components/design-tokens/theme';
import { I } from '@/components/icons';
import type { LayoutType, SampleMap } from '@/editor/__samples__/types';
import { driveConfigured, driveErrorText, pickDriveMapFile, warmUpDrive } from '@/services/drive/driveFlow';
import { parseHtmlMapFile, parseMarkdownMapFile, parseZipMapFile, looksLikeHtmlFile, isProtectedArchiveViewerHtml } from '@/utils/importMapFile';
import { resolveRemoteImages } from '@/utils/remoteImages';
import { isEncryptedHtml, decryptStandaloneHtml } from '@/export/encryptedHtml';
import { validateProtectedMapImport } from '@/export/protectedMapAssets';
import { PROTECTED_ARCHIVE_PASSWORD_REQUIRED } from '@/export/protectedArchive';
import { HTML_ALL_LIMIT, hasSeparatedHtmlAssets } from '@/export/htmlAssetPolicy';
import { withHtmlPassword } from '@/components/ui/htmlPasswordDialog';
import { isDocumentEmpty, NEW_MAP_TITLE, useDocumentStore } from '@/stores/documentStore';
import { authEnabled, useAuthStore } from '@/stores/authStore';
import { useAiSettingsStore } from '@/stores/aiSettingsStore';
import { detachFromServer, saveCurrentMap } from '@/services/cloud/mapSession';
import { CloudError } from '@/services/cloud/apiClient';
import { useCloudStore } from '@/stores/cloudStore';
import { useEditorUiStore } from '@/stores/editorUiStore';
import { openingLabelFor, withOpening } from '@/utils/opening';
import { countMapNodes } from '@/utils/userTemplates';
import { useInteractionStore } from '@/stores/interactionStore';
import {
  loadUserTemplates,
  templateSkeletonMap,
  applyTemplateStyles,
  type UserTemplate,
} from '@/utils/userTemplates';
import { createNewMap, libraryTemplates } from '@/utils/libraryTemplates';
import { useTr } from '@/i18n';
import { rich } from '@/i18n/rich';

// 손가락 기기의 입력칸 16px·누를 자리 40px (data-mm-touch) — 불러오기만 하면 CSS 가 들어간다
import '@/components/ui/mobileCss';
type ImportKind = 'md' | 'html' | 'zip';

interface TplChoice {
  key: string;
  name: string;
  meta: string;
  map: SampleMap;
  editor?: { layoutType?: LayoutType; spacingX?: number; spacingY?: number };
}

/**
 * @param inBrowser 문서함 상단 [＋ 새 맵 ▾] 에서 열렸다 (2026-09-07). 이때는
 *   '서버 맵 불러오기' 를 숨기고(이미 문서함이다), 새 맵이 시작되면
 *   `onDone` 을 불러 팝오버와 문서함을 닫는다. 왼쪽 레일에서는 둘 다 없다.
 */
export function NewMapPanel({ t, inBrowser = false, onDone }: {
  t: ThemeTokens; inBrowser?: boolean; onDone?: () => void;
}) {
  const tr = useTr();
  const loadMap = useDocumentStore((s) => s.loadMap);
  const setLayoutType = useEditorUiStore((s) => s.setLayoutType);
  const setSpacingX = useEditorUiStore((s) => s.setSpacingX);
  const setSpacingY = useEditorUiStore((s) => s.setSpacingY);
  const resetSpacing = useEditorUiStore((s) => s.resetSpacing);
  const setSelectedId = useInteractionStore((s) => s.setSelectedId);

  const [userTpls, setUserTpls] = useState<UserTemplate[]>([]);
  // 안내 문구 — 실패는 **빨간 오류 스타일 + 오래 표시 + 스크롤**로
  // 구분한다. 이전에는 성공과 같은 작은 주황 글씨였고 패널 맨 위에만
  // 떠서, 아래쪽 '불러오기' 버튼을 쓴 사용자에게는 화면 밖이라
  // "아무 반응이 없다"로 보였다 (2026-08-05 보고).
  const [notice, setNotice] =
    useState<{ msg: string; error: boolean } | null>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  // 문서함은 편집 영역에 연다 (2026-08-02 — 팝업 모달에서 이동)
  const setBrowserOpen = useEditorUiStore((s) => s.setBrowserOpen);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [importKind, setImportKind] = useState<ImportKind>('md');
  // MD 블록 배치 옵션 (리치 노드 P3) — 문단·코드·표·체크를 노드 본문에
  // 넣을지(기본), 기존처럼 노트로 넣을지. 선택은 기억된다.
  const [blockPlacement, setBlockPlacement] = useState<'node' | 'note'>(() => {
    try {
      return window.localStorage.getItem('emm.import.blockPlacement') === 'note'
        ? 'note' : 'node';
    } catch { return 'node'; }
  });
  const chooseBlockPlacement = (v: 'node' | 'note') => {
    setBlockPlacement(v);
    try { window.localStorage.setItem('emm.import.blockPlacement', v); } catch { /* 무시 */ }
  };
  const mapTitle = useDocumentStore((s) => s.map.title);
  // 실행 대기 중인 동작 — 확인(현재 맵 닫기 승인) 후에 실행된다
  const [pending, setPending] = useState<{ label: string; run: () => void } | null>(null);
  /** 확인 게이트에서 '저장하고 계속'을 누른 뒤 저장이 끝나기를 기다리는 중 */
  const [closing, setClosing] = useState(false);
  // 아코디언 펼침 상태 — 새 맵 만들기는 기본 펼침, Local 파일은 접힘
  // (선택 시 하위 메뉴가 트리 형태로 펼쳐진다)
  const [openLocal, setOpenLocal] = useState(false);
  // 로그인 상태 — 서버 맵 메뉴 숨김 판단 (2026-08-03).
  // Guest 체험(2026-08-04)도 서버 맵이 없으므로 함께 숨긴다.
  const session = useAuthStore((s) => s.session);
  const guest = useAuthStore((s) => s.guest);
  // 새 맵/불러오기 직후 — 적용할 템플릿 선택 단계.
  //   mode 'new'   : 템플릿 골격+속성으로 새 맵 시작 (templateSkeletonMap)
  //   mode 'import': 불러온 내용은 유지, 속성만 입힘 (applyTemplateStyles)
  const [chooseTpl, setChooseTpl] =
    useState<{ msg: string; mode: 'new' | 'import' } | null>(null);

  useEffect(() => {
    setUserTpls(loadUserTemplates());
    warmUpDrive();
  }, []);

  const flash = (msg: string, error = false) => {
    setNotice({ msg, error });
    window.setTimeout(() => setNotice(null), error ? 8000 : 2500);
    // 실패 문구는 패널이 스크롤돼 있어도 눈에 들어오게 끌어올린다
    if (error) {
      window.setTimeout(() => {
        noticeRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }, 0);
    }
  };

  // 실제로 문서를 갈아 끼우는 부분 — **템플릿을 고르거나 건너뛴 뒤에만**
  // 부른다 (2026-08-05 보고: 선택 단계에서 취소할 수 있어야 한다).
  // 예전에는 '새 맵 만들기'를 누른 순간 곧바로 갈아 끼우고 나서 템플릿을
  // 물었기 때문에, 그 단계의 취소는 "이미 지운 맵을 되살리기"가 됐다.
  const replaceWithBlankDoc = async () => {
    if (!await flushMdExits()) { flash(tr('panel.newMap.saveFailed'), true); return false; }
    // 기본 새 맵은 방사형-오른쪽. 선택을 확정하기 전에는 문서를 바꾸지 않는다.
    // 2026-08-02: **여기서 제목을 묻지 않는다.** 항상 'NEW_MAP_TITLE'로
    // 시작하고, 편집을 마치고 ☁ 저장할 때 폴더와 이름을 정한다(규칙 3).
    // 새 문서다 — 조금 전까지 열려 있던 서버 맵과의 연결을 끊는다.
    // (끊지 않으면 자동저장이 그 서버 맵을 이 새 맵으로 덮어쓴다)
    detachFromServer();
    setBrowserOpen(false); // 문서함이 열려 있었다면 닫고 편집 화면으로
    loadMap(createNewMap(NEW_MAP_TITLE), { resetHistory: true });
    setLayoutType('radial-right');
    resetSpacing();
    setSelectedId('root');
    return true;
  };

  // 확인 게이트 — 현재 맵을 닫는 것을 사용자가 승인한 뒤 실행.
  //
  // **묻지 않는 경우는 하나뿐이다 — 잃을 것이 정말 없을 때.**
  //  · **문서가 비어 있다** ('문서 없음' — 맵 닫기 직후·로그인 직후).
  //    화면에 닫을 맵이 없는데 "현재 맵을 닫고 진행할까요?" 는 무의미하다
  //    (2026-08-02 사용자 보고).
  //
  // **그 밖에는 무조건 묻는다** (2026-08-06 사용자 결정) — 편집 여부도,
  // 서버 맵인지 로컬 파일인지도, 편집 모드인지 읽기 전용인지도 보지
  // 않는다. *화면에 맵이 열려 있으면* 닫아도 되는지 먼저 묻는다.
  //
  // 여기까지 오는 데 두 번 헛짚었다.
  //  · `past.length === 0` 만 보던 판정 → 되돌리기 경계를 고치자(§6.6-1)
  //    서버 맵을 연 직후 past 가 0 이 되어 **확인이 사라졌다.**
  //  · `cloudMapId` 를 더했더니 **읽기 전용으로 연 맵**(링크 없음)과
  //    로컬 파일로 불러온 맵이 여전히 빠졌다.
  // 조건을 하나씩 더하는 방식이 계속 구멍을 남겨, **"닫을 맵이 화면에
  // 있는가" 하나로** 규칙을 단순화한다.
  /**
   * 지금 열린 맵을 **서버에 저장할 수 있는가** — 서버 맵으로 연결돼 있고
   * 읽기 전용이 아닐 때만.
   */
  const savableServerMap = (): boolean => {
    const c = useCloudStore.getState();
    return !!c.cloudMapId && !c.readOnlyInfo;
  };

  /**
   * 확인 게이트의 "저장하고 계속" — **닫기 전에 먼저 서버에 저장한다.**
   *
   * 2026-08-07 유실 보고: 노드에 대용량 첨부를 올린 직후 `새 맵 만들기 >
   * 현재 맵 닫고 계속` 을 하면, 다시 열었을 때 **첨부가 없었다**(간헐).
   * 원인은 여기였다 — 이 게이트는 저장 없이 문서를 갈아 끼웠고,
   * 자동저장은 **주기(기본 5분)·편집 50건·탭 전환** 에만 올린다
   * (useCloudAutosave). 첨부를 붙이고 곧바로 새 맵을 만들면 그 사이
   * 어느 조건도 걸리지 않아 **서버에는 첨부 이전 스냅샷**만 남았다.
   * "두 번째엔 됐다"는 것도 같은 이야기다 — 그땐 주기가 지났을 뿐이다.
   *
   * 상단 `✕ 맵 닫기`(saveAndCloseMap)는 원래 저장하고 닫는다. 이 문을
   * 그 규칙에 맞춘다.
   */
  const closeThenRun = async () => {
    if (!pending) return;
    if (!await flushMdExits()) { flash(tr('panel.newMap.saveFailed'), true); return; }
    const run = pending.run;
    if (!savableServerMap()) { setPending(null); run(); return; }
    setClosing(true);
    try {
      await saveCurrentMap({ keepVersion: true });
    } catch (err) {
      // **저장에 실패하면 닫지 않는다** — 닫으면 그대로 유실이다.
      setClosing(false);
      flash('⚠ ' + (err instanceof CloudError ? err.message
        : tr('panel.newMap.saveFailed')), true);
      return;
    }
    setClosing(false);
    setPending(null);
    run();
  };

  const confirmThen = async (label: string, run: () => void) => {
    if (!await flushMdExits()) { flash(tr('panel.newMap.saveFailed'), true); return; }
    setChooseTpl(null);
    if (isDocumentEmpty(useDocumentStore.getState().map)) {
      run();
      return;
    }
    setPending({ label, run });
  };

  // 현재 맵을 닫아도 되는지 확인한 다음 **템플릿 선택 단계만** 연다.
  // 문서는 아직 그대로다 — 여기서 ✕(취소)를 누르면 아무 일도 없었던
  // 것이 된다.
  const startBlank = () => confirmThen(tr('panel.newMap.create'), () =>
    setChooseTpl({ msg: tr('panel.newMap.starting'), mode: 'new' }));
  const startImportFile = (kind: ImportKind) =>
    confirmThen(
      kind === 'md' ? tr('panel.newMap.importMd')
        : kind === 'html' ? tr('panel.newMap.importHtml')
          : tr('panel.newMap.importZip'),
      () => {
        setImportKind(kind);
        // accept가 state 반영된 뒤 열리도록 다음 틱에
        window.setTimeout(() => fileRef.current?.click(), 0);
      },
    );

  // Google Drive 에서 열기 — 고른 파일을 내려받아 컴퓨터에서 고른 파일과 같은 길(importFile)로 연다.
  // 현재 맵 닫기 확인 뒤 같은 클릭 흐름 안에서 Google 연결 창을 연다.
  const startImportDrive = () =>
    confirmThen(tr('io.drive.open'), () => {
      setNotice(null);
      pickDriveMapFile().then((picked) => {
        if (picked) importFile(picked.file, picked.kind);
      }).catch((e) => flash(driveErrorText(e), true));
    });

  // 새 맵/불러오기 직후 — 템플릿 선택.
  //   'new'   : 템플릿 골격(4레벨 자리 표시)+속성으로 시작 — 기존
  //             '등록된 템플릿에서 시작' 기능이 이 단계로 통합됐다
  //   'import': 불러온 내용은 유지, 속성(레이아웃·스타일·맵 설정)만
  const applyChosenTpl = async (tpl: TplChoice) => {
    if (chooseTpl?.mode === 'new') {
      if (!await replaceWithBlankDoc()) return; // 고른 순간에 비로소 새 문서로 갈아 끼운다
      const curTitle = useDocumentStore.getState().map.title;
      // Only the built-in empty diagram bypasses skeleton conversion. User templates retain their own content/centers contract.
      const map = tpl.key === 'lib-freeform'
        ? createNewMap(curTitle, 'freeform')
        : templateSkeletonMap(tpl.map);
      map.title = curTitle;
      map.root = { ...map.root, text: curTitle }; // 제목 = 중심 주제
      // **되돌리기 경계** — 이 loadMap 은 replaceWithBlankDoc() 의 기본
      // 골격을 템플릿 골격으로 **갈아 끼우는** 동작이다. resetHistory 를
      // 빼면 "기본 골격 → 템플릿 골격" 전환이 되돌리기에 한 건 남아,
      // 새 맵에서 Ctrl+Z 를 하면 **고르지도 않은 기본 골격(트리-진행트리
      // 11노드)** 이 튀어나온다 (2026-08-06 실사용 보고).
      loadMap(map, { resetHistory: true });
      const lt0 = tpl.editor?.layoutType ?? tpl.map.root.layoutType;
      if (lt0) setLayoutType(lt0);
      if (tpl.editor?.spacingX) setSpacingX(tpl.editor.spacingX);
      if (tpl.editor?.spacingY) setSpacingY(tpl.editor.spacingY);
      setSelectedId('root');
      setChooseTpl(null);
      flash(tr('panel.newMap.startedFromTpl', { name: tpl.name }));
      onDone?.();
      return;
    }
    const cur = useDocumentStore.getState().map;
    // 불러온 문서에 스타일만 입힌다 — 출처 유지 (보통 출처 없음)
    loadMap(applyTemplateStyles(cur, tpl.map), { keepOrigin: true });
    const lt = tpl.editor?.layoutType ?? tpl.map.root.layoutType;
    if (lt) setLayoutType(lt);
    if (tpl.editor?.spacingX) setSpacingX(tpl.editor.spacingX);
    if (tpl.editor?.spacingY) setSpacingY(tpl.editor.spacingY);
    setChooseTpl(null);
    flash(tr('panel.newMap.appliedTpl', { name: tpl.name }));
  };

  const tplChoices: TplChoice[] = [
    ...userTpls.map((tpl) => ({
      key: tpl.id,
      name: tpl.name,
      meta: tr('panel.newMap.metaMine', { n: tpl.nodeCount }),
      map: tpl.map,
      editor: tpl.editor,
    })),
    // 기본 제공 템플릿 — 그릴 때마다 지금 언어로 짓는다 (이름·설명·노드 내용)
    ...libraryTemplates()
      // An empty diagram starts a new document; it is not an import styling preset.
      .filter((tpl) => chooseTpl?.mode !== 'import' || tpl.id !== 'lib-freeform')
      .sort((a, b) => Number(b.id === 'lib-meeting') - Number(a.id === 'lib-meeting'))
      .map((tpl) => ({
      key: tpl.id,
      name: tpl.name,
      meta: tr('panel.newMap.metaLibrary', { desc: tpl.desc }),
      map: tpl.map,
      editor: tpl.editor,
    })),
  ];

  // 로컬 MD/HTML/ZIP 파일 불러오기.
  //  · EasyMindMap이 내보낸 HTML/MD: 내장 메타데이터로 원본 맵을 복원
  //    (MD는 본문에서 고친 구조·텍스트도 반영 — importMapFile.ts)
  //  · 일반 MD: # 견출/리스트 구조를 맵으로 변환
  const applyImported = async (imported: {
    map: Parameters<typeof loadMap>[0];
    editor?: { layoutType?: Parameters<typeof setLayoutType>[0]; spacingX?: number; spacingY?: number };
    source: string;
  } & { relinked?: number; skipped?: string[]; restoredNotes?: boolean }, movedToNote = 0) => {
    // MD의 원격 이미지 URL(![](https://…png))을 다운로드해 내장 —
    // 실패분은 원격 참조 유지 또는 링크 폴백 (remoteImages.ts)
    const { map: resolvedMap, stats: img } = await resolveRemoteImages(imported.map);
    // 큰 맵은 그리는 데 수 초~수십 초 걸린다 — "여는 중" 안내를 먼저 그린 뒤
    // 무거운 일을 시작하고, 다 그려진 뒤에 지운다 (utils/opening.ts, 2026-09-30)
    await withOpening(openingLabelFor(tr('panel.newMap.opening', { title: imported.map.title }), countMapNodes(resolvedMap)), async () => {
      if (!await flushMdExits()) throw new Error(tr('panel.newMap.saveFailed'));
      // 불러온 파일도 새 문서다 — 서버 맵 연결을 끊는다 (위 doStartBlank 주석)
      detachFromServer();
      setBrowserOpen(false);
      onDone?.();
      // 불러오기도 문서 경계 — 되돌리기가 이전 문서로 넘어가지 않게 한다.
      // 레이아웃·간격·선택까지 **한 동기 블록**에서 바꿔 React 가 한 번에 그리게 한다.
      loadMap(resolvedMap, { resetHistory: true });
      if (imported.editor?.layoutType) setLayoutType(imported.editor.layoutType);
      else setLayoutType('radial-right');
      if (imported.editor?.spacingX) setSpacingX(imported.editor.spacingX);
      else resetSpacing();
      if (imported.editor?.spacingY) setSpacingY(imported.editor.spacingY);
      setSelectedId('root');
    });
    const extra = imported.relinked ? tr('panel.newMap.relinked', { n: imported.relinked }) : '';
    // A4 분량 초과로 노트로 옮긴 블록 안내 (데이터는 잃지 않는다 — P3)
    const moved = movedToNote > 0
      ? tr('panel.newMap.movedToNote', { n: movedToNote })
      : '';
    const imgNote = [
      img.embedded ? tr('panel.newMap.imgEmbedded', { n: img.embedded }) : '',
      img.kept ? tr('panel.newMap.imgKept', { n: img.kept }) : '',
      img.linked ? tr('panel.newMap.imgLinked', { n: img.linked }) : '',
    ].filter(Boolean).join(' · ');
    const imgMsg = imgNote ? ` · ${imgNote}` : '';
    // easymindmap 이 내보낸 MD — 블록 배치 옵션과 상관없이 노트를 그대로 복원했다
    const notesMsg = imported.restoredNotes ? tr('panel.newMap.notesRestored') : '';
    // EMM 선언에서 건너뛴 것 — **아는 값인데 그 자리에서만 못 쓰는** 경우다.
    // 모르는 이름처럼 조용히 버리면 문서를 쓴 사람이 왜 안 되는지 모른다.
    const skipMsg = imported.skipped?.length
      ? tr('panel.newMap.skipped', { names: imported.skipped.join(', ') })
      : '';
    setChooseTpl({
      msg: imported.source === 'plain-md'
        ? tr('panel.newMap.fromMd', { title: imported.map.title, extra: `${moved}${imgMsg}${notesMsg}${skipMsg}` })
        : tr('panel.newMap.fromEmm', { title: imported.map.title, extra: `${extra}${imgMsg}` }),
      mode: 'import',
    });
  };

  const importFile = (file: File, kind: ImportKind) => {
    // 블록 배치 옵션 + 이동 통계 (일반 MD에만 적용 — importMapFile.ts)
    const stats = { movedToNote: 0 };
    const parseOpts = { blockPlacement, stats };
    // ZIP(맵 + files/) — 안의 맵 파일 + 첨부를 함께 복원
    if (kind === 'zip' || /\.zip$/i.test(file.name)) {
      setNotice(null);
      if (file.size > 144 * 1024 * 1024) { flash(tr('io.assets.zipTooLarge'), true); return; }
      const reader = new FileReader();
      reader.onerror = () => flash(tr('io.assets.zipImportFailed'), true);
      reader.onload = () => {
        void (async () => {
          try {
            const bytes = new Uint8Array(reader.result as ArrayBuffer);
            let imported;
            try { imported = await parseZipMapFile(bytes, parseOpts); }
            catch (error) {
              if (!(error instanceof Error) || error.message !== PROTECTED_ARCHIVE_PASSWORD_REQUIRED) throw error;
              imported = await withHtmlPassword({
                confirm: false,
                title: tr('io.assets.openProtectedZip'),
                protectText: tr('io.assets.protectedHint'),
                run: async password => {
                  const result = await parseZipMapFile(bytes, parseOpts, password);
                  if (!result) throw new Error('INVALID_PROTECTED_MAP');
                  return result;
                },
              });
              if (!imported) return;
            }
            if (!imported) { flash(tr('panel.newMap.zipNoMap', { file: file.name }), true); return; }
            await applyImported(imported, stats.movedToNote);
          } catch { flash(tr('io.assets.zipImportFailed'), true); }
        })();
      };
      try { reader.readAsArrayBuffer(file); }
      catch { flash(tr('io.assets.zipImportFailed'), true); }
      return;
    }
    setNotice(null); // 새 파일을 고르면 이전 안내(특히 8초 오류)는 치운다
    // Bound local HTML/MD input before FileReader allocates its text buffer.
    // Keep the ordinary ZIP path above unchanged.
    if (file.size > 92 * 1024 * 1024) {
      flash(tr('io.encrypted.fileTooLarge'), true);
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => flash(tr('io.encrypted.importFailed'), true);
    reader.onload = async () => {
      try {
        let text = String(reader.result ?? '');
        if (isProtectedArchiveViewerHtml(file.name, text)) { flash(tr('io.assets.zipRequired'), true); return; }
        let encrypted = false;
        if (isEncryptedHtml(text)) {
          encrypted = true;
          const decrypted = await withHtmlPassword({
            confirm: false,
            run: (password) => decryptStandaloneHtml(text, password),
          });
          if (!decrypted) return;
          if (decrypted.kind !== 'map') {
            flash(tr('io.encrypted.markdown'), true);
            return;
          }
          text = decrypted.html;
        }
        const name = file.name.replace(/\.(md|markdown|txt|html?)$/i, '');
        // HTML 판별은 확장자 + 내용의 **시작** — 확장자가 바뀐 파일도 인식하되, 본문
        // 어딘가에 뷰어 문자열이 적힌 .md 를 HTML 로 오인하지 않는다 (looksLikeHtmlFile)
        const isHtml = encrypted || kind === 'html' || looksLikeHtmlFile(file.name, text);
        const imported = isHtml
          ? parseHtmlMapFile(text)
          : parseMarkdownMapFile(text, name, parseOpts);
        if (!imported) {
          flash(isHtml
            ? tr('panel.newMap.notViewerHtml', { file: file.name })
            : tr('panel.newMap.noStructure', { file: file.name }),
            true);
          return;
        }
        if (isHtml && hasSeparatedHtmlAssets(imported.map)) { flash(tr('io.assets.zipRequired'), true); return; }
        if (encrypted) {
          try { validateProtectedMapImport(imported.map, HTML_ALL_LIMIT); }
          catch { flash(tr('io.encrypted.importFailed'), true); return; }
        }
        await applyImported(imported, stats.movedToNote);
      } catch {
        // FileReader does not consume rejected async event-handler promises.
        flash(tr('io.encrypted.importFailed'), true);
      }
    };
    try { reader.readAsText(file); }
    catch { flash(tr('io.encrypted.importFailed'), true); }
  };

  // 상위 메뉴 행 (아코디언 헤더) — 아이콘 + 라벨 + 펼침 표시(▸/▾)
  const menuHeader = (opts: {
    icon: string; label: string; open?: boolean;
    onClick?: () => void; disabled?: boolean; badge?: string; tip?: string;
  }) => (
    <button
      onClick={opts.onClick}
      disabled={opts.disabled}
      title={opts.tip}
      style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 8,
        fontSize: 12.5, fontWeight: 700, padding: '9px 11px',
        borderRadius: 8, marginBottom: 6, textAlign: 'left',
        border: opts.disabled ? `1px dashed ${t.border}` : `1px solid ${t.border}`,
        background: opts.open ? t.primarySoft : opts.disabled ? 'transparent' : t.surface,
        color: opts.disabled ? t.textSubtle : opts.open ? t.primary : t.text,
        cursor: opts.disabled ? 'default' : 'pointer',
      }}
    >
      <span style={{ fontSize: 14, lineHeight: 1 }}>{opts.icon}</span>
      <span style={{ flex: 1 }}>{opts.label}</span>
      {opts.badge && (
        <span style={{
          fontSize: 9.5, fontWeight: 600, color: t.textSubtle,
          border: `1px solid ${t.border}`, borderRadius: 8, padding: '1px 7px',
        }}>{opts.badge}</span>
      )}
      {opts.onClick && !opts.disabled && (
        <span style={{ fontSize: 10, color: t.textMuted }}>{opts.open ? '▾' : '▸'}</span>
      )}
    </button>
  );

  // 하위(트리) 영역 — 세로 안내선 + 들여쓰기 (아웃라인 느낌)
  const treeBoxStyle = {
    margin: '0 0 8px 10px',
    paddingLeft: 10,
    borderLeft: `2px solid ${t.border}`,
  } as const;

  const fileBtnStyle = {
    width: '100%', fontSize: 11.5, padding: '7px 9px', borderRadius: 6,
    border: `1px solid ${t.border}`, background: t.surfaceAlt,
    color: t.text, cursor: 'pointer', fontWeight: 600, marginBottom: 5,
    textAlign: 'left',
  } as const;

  return (
    <div data-mm-touch="" style={{ padding: 12 }}>
      {notice && (
        <div
          ref={noticeRef}
          data-testid="newmap-notice"
          data-notice-kind={notice.error ? 'error' : 'info'}
          style={notice.error ? {
            fontSize: 11.5, color: '#B91C1C', fontWeight: 600, marginBottom: 8,
            padding: '8px 10px', borderRadius: 6, lineHeight: 1.6,
            background: '#FEF2F2', border: '1px solid #FECACA',
          } : {
            fontSize: 10.5, color: t.primary, fontWeight: 600, marginBottom: 8,
            padding: '5px 8px', borderRadius: 5, background: t.primarySoft,
          }}
        >{notice.msg}</div>
      )}

      {/* 현재 맵 닫기 확인 — 새 맵/템플릿/파일 불러오기 공통 게이트 */}
      {pending && (
        <div style={{
          border: `1px solid ${t.primaryBorder}`, borderRadius: 8,
          background: t.primarySoft, padding: '10px 12px', marginBottom: 10,
        }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: t.text, marginBottom: 4 }}>
            {tr('panel.newMap.closeConfirm', { title: mapTitle })}
          </div>
          <div style={{ fontSize: 10.5, color: t.textMuted, lineHeight: 1.55, marginBottom: 8 }}>
            {pending.label} — {rich(savableServerMap()
              ? tr('panel.newMap.closeSavable')
              : tr('panel.newMap.closeUnsaved'))}
          </div>
          <div style={{ display: 'flex', gap: 5 }}>
            <button
              disabled={closing}
              onClick={() => { void closeThenRun(); }}
              style={{
                flex: 1, fontSize: 11.5, padding: '6px 0', borderRadius: 6,
                border: 'none', background: t.primary, color: '#FFF',
                cursor: closing ? 'default' : 'pointer', fontWeight: 700,
                opacity: closing ? 0.6 : 1,
              }}>{closing ? tr('common.saving') : (savableServerMap() ? tr('panel.newMap.saveAndContinue') : tr('panel.newMap.closeAndContinue'))}</button>
            <button
              disabled={closing}
              onClick={() => setPending(null)}
              style={{
                flex: 1, fontSize: 11.5, padding: '6px 0', borderRadius: 6,
                border: `1px solid ${t.border}`, background: t.surface,
                color: t.text, cursor: 'pointer', fontWeight: 600,
              }}>{tr('common.cancel')}</button>
          </div>
        </div>
      )}

      {/* 새 맵/불러오기 직후 — 적용할 템플릿 선택 단계 */}
      {chooseTpl && (
        <div data-testid="tpl-choose" style={{
          border: `1px solid ${t.primaryBorder}`, borderRadius: 8,
          background: t.surface, padding: '10px 12px', marginBottom: 10,
        }}>
          {/* 머리줄: 안내 + ✕ 취소. 아이콘만 있는 버튼이라 툴팁을 남긴다
              (글자가 붙은 목록 행과 달리 여기선 툴팁이 유일한 설명) */}
          <div style={{
            display: 'flex', alignItems: 'flex-start', gap: 6, marginBottom: 3,
          }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: t.primary, flex: 1 }}>
              {chooseTpl.msg}
            </div>
            <button
              data-testid="tpl-cancel"
              onClick={() => {
                setChooseTpl(null);
                if (chooseTpl.mode === 'new') flash(tr('panel.newMap.cancelled'));
              }}
              title={chooseTpl.mode === 'new'
                ? tr('panel.newMap.cancelNewTip')
                : tr('panel.newMap.closeImportTip')}
              aria-label={chooseTpl.mode === 'new' ? tr('panel.newMap.cancelNewAria') : tr('common.close')}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                width: 22, height: 22, flexShrink: 0,
                borderRadius: 5, border: `1px solid ${t.border}`,
                background: t.surface, color: t.textMuted, cursor: 'pointer', padding: 0,
              }}><I.X size={13} /></button>
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, color: t.text, marginBottom: 4 }}>
            {tr('panel.newMap.chooseTitle')}
          </div>
          <div style={{ fontSize: 10.5, color: t.textMuted, lineHeight: 1.55, marginBottom: 8 }}>
            {chooseTpl.mode === 'new'
              ? tr('panel.newMap.chooseHelpNew')
              : tr('panel.newMap.chooseHelpImport')}
          </div>
          <div style={{ maxHeight: 210, overflowY: 'auto', marginBottom: 8 }}>
            {tplChoices.map((tpl) => (
              <button key={tpl.key} onClick={() => applyChosenTpl(tpl)}
                style={{
                  display: 'block', width: '100%', textAlign: 'left',
                  fontSize: 11.5, padding: '6px 9px', borderRadius: 6,
                  border: `1px solid ${t.border}`, background: t.surfaceAlt,
                  color: t.text, cursor: 'pointer', marginBottom: 4,
                }}>
                <b>{tpl.name}</b>
                <span style={{ color: t.textSubtle, marginLeft: 6, fontSize: 10 }}>{tpl.meta}</span>
              </button>
            ))}
          </div>
          {/* **AI 진입점을 여기 두지 않는다** (2026-08-07 사용자 결정).
              AI 관련 메뉴가 여러 곳에 흩어져 있으면 산만하고 혼란스럽다 —
              AI 로 만드는 길은 **오른쪽 `AI` 탭 한 곳**으로 모은다.
              (예전에는 여기에 '🌐 AI로 초안 만들기' 버튼이 있었다) */}
          {/* 건너뛰기 = "템플릿 없이" 진행. 새 맵 모드에서는 이때
              기본 골격으로 문서를 갈아 끼운다 (취소 ✕ 와 다른 동작) */}
          <button
            data-testid="tpl-skip"
            onClick={async () => {
              if (chooseTpl.mode === 'new') {
                if (!await replaceWithBlankDoc()) return;
                setChooseTpl(null);
                flash(tr('panel.newMap.startedBlank'));
                onDone?.();
                return;
              }
              setChooseTpl(null);
            }}
            style={{
              width: '100%', fontSize: 11.5, padding: '6px 0', borderRadius: 6,
              border: `1px solid ${t.border}`, background: t.surface,
              color: t.text, cursor: 'pointer', fontWeight: 600,
            }}>{tr('panel.newMap.skip')}</button>
        </div>
      )}

      {/* 템플릿 선택·맵 닫기 확인 단계가 떠 있는 동안에는 아래 메뉴를
          숨긴다 (2026-08-03 보고 — 선택 카드 밑에 '새 맵 만들기'가 또
          보여 이중으로 오해). 건너뛰기/취소를 누르면 다시 나타난다. */}
      {!chooseTpl && !pending && (<>

      {/* ═══ 1. 새 맵 만들기 — 단일 버튼 (2026-08-03: 트리 하위에 같은
          버튼이 한 번 더 있던 이중 구조 제거) ═══ */}
      {menuHeader({
        icon: '＋', label: tr('panel.newMap.create'),
        onClick: startBlank,
        tip: tr('panel.newMap.createTip', { title: NEW_MAP_TITLE }),
      })}

      {/* ═══ 2. 서버 맵 불러오기 ═══
          로그인 상태에서는 숨긴다 (2026-08-03) — 로그인 직후·맵 닫기 후
          문서함이 자동으로 열리고, 상단의 '내 문서'를 눌러도 열리므로
          왼쪽 메뉴는 중복이다. 인증 꺼진 개발 빌드에서만 유지. */}
      {!inBrowser && !(authEnabled && (session || guest)) && menuHeader({
        icon: '☁', label: tr('panel.newMap.serverMaps'),
        onClick: () => setBrowserOpen(true),
        tip: tr('panel.newMap.serverMapsTip'),
      })}

      {/* ═══ 3. Google Drive에서 열기 (2026-12-25) — 맵 HTML·ZIP·MD 를 Drive 에서 골라 연다 ═══ */}
      {menuHeader({
        icon: '△', label: tr('io.drive.open'),
        onClick: driveConfigured() ? startImportDrive : undefined,
        disabled: !driveConfigured(),
        tip: driveConfigured() ? tr('io.drive.openTip') : tr('io.drive.noConfig'),
      })}

      {/* ═══ 4. Local 파일 불러오기 — 선택하면 하위 메뉴가 트리로 ═══ */}
      {menuHeader({
        icon: '📂', label: tr('panel.newMap.local'), open: openLocal,
        onClick: () => setOpenLocal((v) => !v),
        tip: tr('panel.newMap.localTip'),
      })}

      </>)}
      <input
        ref={fileRef}
        type="file"
        accept={importKind === 'md' ? '.md,.markdown,.txt'
          : importKind === 'html' ? '.html,.htm' : '.zip'}
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) importFile(f, importKind);
          e.target.value = '';
        }}
      />
      {!chooseTpl && !pending && openLocal && (
        <div style={treeBoxStyle}>
      <button onClick={() => startImportFile('md')}
        title={tr('panel.newMap.importMdTip')}
        style={{ ...fileBtnStyle, marginBottom: 3 }}>📄 {tr('panel.newMap.importMd')}</button>
      {/* MD 블록 배치 옵션 (일반 MD 전용) — MD 항목의 하위 트리 */}
      <div data-testid="block-placement" style={{
        border: `1px solid ${t.border}`, borderRadius: 6,
        padding: '5px 8px', margin: '0 0 6px 12px', background: t.surface,
      }}>
        <div style={{ fontSize: 10, color: t.textSubtle, fontWeight: 600, marginBottom: 3 }}>
          {tr('panel.newMap.blockPlacement')}
        </div>
        {([
          ['node', 'panel.newMap.placeNode', 'panel.newMap.placeNodeTip'],
          ['note', 'panel.newMap.placeNote', 'panel.newMap.placeNoteTip'],
        ] as const).map(([v, label, tip]) => (
          <label key={v} title={tr(tip)} style={{
            display: 'flex', alignItems: 'center', gap: 6,
            fontSize: 11, color: t.text, cursor: 'pointer', padding: '2px 0',
          }}>
            <input
              type="radio"
              name="block-placement"
              checked={blockPlacement === v}
              onChange={() => chooseBlockPlacement(v)}
              style={{ accentColor: t.primary }}
            />
            {tr(label)}
          </label>
        ))}
      </div>
      <button onClick={() => startImportFile('html')}
        title={tr('panel.newMap.importHtmlTip')}
        style={fileBtnStyle}>🌐 {tr('panel.newMap.importHtml')}</button>
      <button onClick={() => startImportFile('zip')}
        title={tr('panel.newMap.importZipTip')}
        style={fileBtnStyle}>🗜 {tr('panel.newMap.importZip')}</button>
      <div style={{ fontSize: 10, color: t.textSubtle, lineHeight: 1.5, margin: '2px 0 4px' }}>
        {tr('panel.newMap.localHelp')}
      </div>
        </div>
      )}

    </div>
  );
}
