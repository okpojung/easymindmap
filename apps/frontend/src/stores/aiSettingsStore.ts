// aiSettingsStore — AI 생성 설정 (API 키·모델·우선순위·시스템 프롬프트)
// + 생성 기록.
//
// localStorage에 영속된다(zustand persist). API 키는 이 브라우저에만
// 저장되며 어디로도 전송되지 않는다 (호출 시 해당 AI 사에만 전달).
// 시스템 프롬프트 기본값 = EMM 템플릿(emmSystemPrompt.ts) — 질문할 때
// 항상 이 템플릿이 시스템 프롬프트로 사용된다.
//
// 우선순위(priority): 키를 여러 개 등록했을 때 어떤 AI를 먼저 쓸지의
// 순서. 생성 뷰의 '자동' 선택은 이 순서에서 키가 등록된 첫 회사를 쓴다.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AiProvider } from '@/utils/aiProviders';
import { DEFAULT_MODELS, PROVIDERS } from '@/utils/aiProviders';
import {
  EMM_SYSTEM_PROMPT,
  EMM_SYSTEM_PROMPT_PREVIOUS,
} from '@/utils/emmSystemPrompt';

export interface AiHistoryEntry {
  /** 기록에 보이는 글 (생성 = 질문 그대로, 확장 = '[확장] 노드') */
  prompt: string;
  at: string; // ISO
  nodes: number;
  provider: AiProvider;
  /**
   * AI 답변 원문(mmd) (2026-12-14) — 생성 직후, 새 맵·삽입·확장으로 반영하기 **전에** 저장한다.
   * 기록을 누르면 질문과 함께 이 답변이 다시 올라와 노드에 다시 붙일 수 있다.
   */
  md?: string;
  /** 기록을 눌렀을 때 입력청에 다시 채울 글 (비우면 prompt) */
  request?: string;
  kind?: 'generate' | 'expand';
}

/** 기록에 남기는 답변 한 개의 글자 수 상한 — localStorage 보호 (10개 × 200k) */
export const AI_HISTORY_MD_MAX = 200_000;

// 'auto' = 우선순위 순서에서 키가 등록된 첫 회사를 자동 선택
export type AiProviderChoice = AiProvider | 'auto';

// 생성 모드 (2026-08-03 방법 A) — 'web' = 클립보드 왕복(키 불필요),
// 'api' = 기존 API 키 호출. null = 아직 선택 안 함 → 키가 하나라도
// 등록돼 있으면 'api', 아니면 'web' 이 기본.
export type AiGenMode = 'web' | 'api';

/**
 * **계정 보관 상태** (2026-09-04) — 서버가 키를 맡아 주는지, 각 회사 키가
 * 계정에 있는지(끝자리), 지금 저장 중인지. localStorage 에 **적지 않는다**
 * (partialize) — 로그인할 때마다 서버에서 다시 안다.
 *   enabled: null = 아직 모름/로그인 전(브라우저 보관만) · true · false(+reason)
 */
export interface AiKeyServerState {
  enabled: boolean | null;
  reason?: 'secret' | 'schema' | 'offline';
  hints: Partial<Record<AiProvider, string>>;
  status: Partial<Record<AiProvider, 'saving' | 'saved' | 'error'>>;
  error?: string;
}

interface AiSettingsState {
  server: AiKeyServerState;
  setServer: (patch: Partial<AiKeyServerState>) => void;
  /**
   * **이 브라우저의 키가 계정과 맞춰진 적이 있는가** (영속). 로그인 시
   * 계정에 그 회사 키가 없을 때 — 맞춰진 적이 있으면 "다른 곳에서
   * 지운 것"이라 여기서도 지우고, 없으면 "예전부터 브라우저에만 있던
   * 키"라 계정으로 올린다. 이 표시가 없으면 지운 키가 되살아난다(e2e192 ⑦).
   */
  synced: Partial<Record<AiProvider, boolean>>;
  setSynced: (p: AiProvider, v: boolean) => void;
  provider: AiProviderChoice;
  priority: AiProvider[];
  keys: Record<AiProvider, string>;
  models: Record<AiProvider, string>;
  /** '지금 키로 사용 가능한 모델 불러오기' 결과 (이 브라우저에만, 2026-12-13) */
  modelLists: Partial<Record<AiProvider, string[]>>;
  /** AI 생성 패널에서 고른 모델 — 비우면 설정(프로필)의 기본 모델 (2026-12-13) */
  panelModels: Partial<Record<AiProvider, string>>;
  systemPrompt: string;
  history: AiHistoryEntry[];
  genMode: AiGenMode | null;
  /** 선택 노드 확장 질문에 노드 노트(문단·코드·표)를 포함할지 (2026-12-14, 기본 true) */
  expandIncludeNotes: boolean;
  setExpandIncludeNotes: (v: boolean) => void;

  setGenMode: (m: AiGenMode) => void;
  setProvider: (p: AiProviderChoice) => void;
  movePriority: (p: AiProvider, dir: -1 | 1) => void;
  setKey: (p: AiProvider, key: string) => void;
  setModel: (p: AiProvider, model: string) => void;
  setModelList: (p: AiProvider, list: string[]) => void;
  setPanelModel: (p: AiProvider, model: string | null) => void;
  setSystemPrompt: (s: string) => void;
  resetSystemPrompt: () => void;
  pushHistory: (e: AiHistoryEntry) => void;
}

// '자동' 선택 해석 — 우선순위 순서에서 키가 등록된 첫 회사
export function resolveProvider(
  choice: AiProviderChoice,
  priority: AiProvider[],
  keys: Record<AiProvider, string>,
): AiProvider {
  if (choice !== 'auto') return choice;
  return priority.find((p) => keys[p]?.trim()) ?? priority[0] ?? 'anthropic';
}

export const useAiSettingsStore = create<AiSettingsState>()(
  persist(
    (set) => ({
      server: { enabled: null, hints: {}, status: {} },
      setServer: (patch) => set((s) => ({ server: { ...s.server, ...patch } })),
      synced: {},
      setSynced: (p, v) => set((s) => ({ synced: { ...s.synced, [p]: v } })),
      provider: 'auto',
      priority: [...PROVIDERS],
      keys: { anthropic: '', openai: '', gemini: '' },
      models: { ...DEFAULT_MODELS },
      modelLists: {},
      panelModels: {},
      systemPrompt: EMM_SYSTEM_PROMPT,
      history: [],
      genMode: null,
      expandIncludeNotes: true,
      setExpandIncludeNotes: (expandIncludeNotes) => set({ expandIncludeNotes }),

      setGenMode: (genMode) => set({ genMode }),
      setProvider: (p) => set({ provider: p }),
      movePriority: (p, dir) =>
        set((s) => {
          const order = [...s.priority];
          const i = order.indexOf(p);
          const j = i + dir;
          if (i < 0 || j < 0 || j >= order.length) return {};
          [order[i], order[j]] = [order[j], order[i]];
          return { priority: order };
        }),
      setKey: (p, key) =>
        set((s) => ({ keys: { ...s.keys, [p]: key } })),
      setModel: (p, model) =>
        set((s) => ({ models: { ...s.models, [p]: model } })),
      setModelList: (p, list) =>
        set((s) => ({ modelLists: { ...s.modelLists, [p]: list } })),
      setPanelModel: (p, model) =>
        set((s) => { const next = { ...s.panelModels }; if (model) next[p] = model; else delete next[p]; return { panelModels: next }; }),
      setSystemPrompt: (systemPrompt) => set({ systemPrompt }),
      resetSystemPrompt: () => set({ systemPrompt: EMM_SYSTEM_PROMPT }),
      pushHistory: (e) =>
        set((s) => {
          const md = e.md && e.md.length > AI_HISTORY_MD_MAX ? undefined : e.md;
          return { history: [{ ...e, md }, ...s.history].slice(0, 10) };
        }),
    }),
    {
      name: 'easymindmap-ai-settings',
      version: 7,
      // 계정 보관 상태는 세션마다 서버가 말해 준다 — 브라우저에 남기지 않는다
      partialize: (s) => {
        const { server: _server, setServer: _setServer, ...rest } = s as AiSettingsState;
        return rest as unknown as AiSettingsState;
      },
      // v6 → v7: 기본 템플릿 v4.2 승격 — **ASCII 도식 금지 규칙을 도로
      // 뺐다.** 앱이 코드 블록을 글자 격자에 앉히도록 바뀌어
      // (utils/monoGrid) 한글이 섞여도 칸이 어긋나지 않으므로, AI 답변을
      // 제한할 이유가 없어졌다 (금지하면 도식이 필요한 자리에도 안 나온다).
      // v5 → v6: 기본 템플릿 v4.1 승격 (규칙 6에 ASCII 아트 도식 금지 —
      // AI가 코드 펜스에 상자 문자 계통도를 그려 넣어 노드에서 깨져
      // 보이던 실사용 보고). v4 기본값 그대로인 사용자만 자동 승격.
      // v4 → v5: 기본 템플릿 v4 승격 (헤딩 6레벨 + 블록=노드 본문·A4
      // 안내 — 4레벨 제한이 정보량 보존과 충돌해 내용을 눌러 담던
      // 문제). v3 기본값을 그대로 쓰던 사용자만 자동 승격.
      // v1 → v2: 우선순위 필드 추가.
      // v2 → v3: 기본 템플릿 v3(2단계 작업 + 정보량 보존 규칙) 승격 +
      // 예전 "기본 모델"(gpt-4o-mini·gemini-2.0-flash)을 그대로 쓰던
      // 사용자는 새 기본 모델로 자동 승격 — 웹 채팅 대비 답변이 짧던
      // 원인. 사용자가 직접 고른 템플릿/모델은 건드리지 않는다.
      // v3 → v4: gemini-2.5-flash가 신규 사용자 404로 은퇴 —
      // 상시 별칭(gemini-flash-latest)으로 재승격.
      migrate: (persisted: unknown) => {
        const s = (persisted ?? {}) as Partial<AiSettingsState>;
        if (!Array.isArray(s.priority) || s.priority.length === 0) {
          s.priority = [...PROVIDERS];
        }
        if (!s.provider) s.provider = 'auto';
        if (!s.synced || typeof s.synced !== 'object') s.synced = {};
        if (typeof s.expandIncludeNotes !== 'boolean') s.expandIncludeNotes = true;
        if (
          typeof s.systemPrompt === 'string' &&
          EMM_SYSTEM_PROMPT_PREVIOUS.some((prev) => s.systemPrompt === prev)
        ) {
          s.systemPrompt = EMM_SYSTEM_PROMPT;
        }
        const OLD_DEFAULT_MODELS: Partial<Record<AiProvider, string[]>> = {
          openai: ['gpt-4o-mini'],
          gemini: ['gemini-2.0-flash', 'gemini-2.5-flash'],
        };
        if (s.models) {
          for (const p of PROVIDERS) {
            if ((OLD_DEFAULT_MODELS[p] ?? []).includes(s.models[p])) {
              s.models[p] = DEFAULT_MODELS[p];
            }
          }
        }
        return s as AiSettingsState;
      },
    },
  ),
);
