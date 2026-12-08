import { create } from 'zustand';
import type { BetRepository } from '../repositories/betRepository';
import { indexedDbBetRepository } from '../repositories/indexedDbRepo';
import type {
  BetRecord,
  NewBetRecordInput,
  PeriodFilter,
  SportFilter,
  SportType,
  Ticket,
  UpdateBetRecordInput,
} from '../types/bet';
import { mergeBackupRecords } from '../utils/backup';

/** レコード用 UUID を生成する */
function generateRecordId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `bet-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Zustand ストアの状態とアクション */
export interface BetStoreState {
  /** 全収支レコード一覧 */
  records: BetRecord[];
  /** 読み込み中フラグ */
  isLoading: boolean;
  /** エラーメッセージ */
  error: string | null;
  /** 競技フィルタ（すべて / 競馬 / 競艇） */
  sportFilter: SportFilter;
  /** 期間フィルタ（今日 / 今週 / 今月 / 今年 / 全期間） */
  periodFilter: PeriodFilter;
  /** 競技別のよく使う開催場トップ 4 */
  topVenues: Record<SportType, string[]>;

  /** DB から全レコードと頻出開催場を読み込む */
  loadRecords: () => Promise<void>;
  /** 新規レコードを追加する */
  addRecord: (input: NewBetRecordInput) => Promise<BetRecord>;
  /** 既存レコードを更新する */
  updateRecord: (id: string, patch: UpdateBetRecordInput) => Promise<BetRecord>;
  /** 結果待ちレコードを精算確定する */
  settleRecord: (id: string, payout: number, tickets?: Ticket[]) => Promise<BetRecord>;
  /** レコードを削除する */
  deleteRecord: (id: string) => Promise<void>;
  /** バックアップから全レコードを上書き復元する */
  importRecords: (records: BetRecord[]) => Promise<void>;
  /** 既存レコードを保持しつつ重複スキップで追加インポートする */
  mergeRecords: (
    records: BetRecord[],
  ) => Promise<{ addedCount: number; skippedCount: number }>;
  /** 全レコードを初期化する */
  clearAllRecords: () => Promise<void>;
  /** 競技フィルタを切り替える */
  setSportFilter: (filter: SportFilter) => void;
  /** 期間フィルタを切り替える */
  setPeriodFilter: (filter: PeriodFilter) => void;
  /** エラー状態をクリアする */
  clearError: () => void;
}

/**
 * 任意の BetRepository を注入して Zustand ストアを生成するファクトリ
 * （テスト時のリポジトリ差し替えや将来の Supabase 移行に対応）
 */
export function createBetStore(repository: BetRepository) {
  const fetchTopVenues = async (): Promise<Record<SportType, string[]>> => {
    const [keiba, kyotei] = await Promise.all([
      repository.getTopVenues('keiba', 4),
      repository.getTopVenues('kyotei', 4),
    ]);
    return { keiba, kyotei };
  };

  return create<BetStoreState>((set, get) => ({
    records: [],
    isLoading: false,
    error: null,
    sportFilter: 'all',
    periodFilter: 'month',
    topVenues: { keiba: [], kyotei: [] },

    loadRecords: async () => {
      set({ isLoading: true, error: null });
      try {
        const [records, topVenues] = await Promise.all([
          repository.getAll(),
          fetchTopVenues(),
        ]);
        set({ records, topVenues, isLoading: false });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'データの読み込みに失敗しました。';
        set({ error: message, isLoading: false });
      }
    },

    addRecord: async (input) => {
      set({ error: null });
      const newRecord: BetRecord = {
        ...input,
        id: input.id ?? generateRecordId(),
        createdAt: input.createdAt ?? new Date().toISOString(),
      };
      try {
        await repository.create(newRecord);
        const [records, topVenues] = await Promise.all([
          repository.getAll(),
          fetchTopVenues(),
        ]);
        set({ records, topVenues });
        return newRecord;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'レコードの保存に失敗しました。';
        set({ error: message });
        throw err;
      }
    },

    updateRecord: async (id, patch) => {
      set({ error: null });
      try {
        const updated = await repository.update(id, patch);
        const [records, topVenues] = await Promise.all([
          repository.getAll(),
          fetchTopVenues(),
        ]);
        set({ records, topVenues });
        return updated;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'レコードの更新に失敗しました。';
        set({ error: message });
        throw err;
      }
    },

    settleRecord: async (id, payout, tickets) => {
      const safePayout = Number.isFinite(payout) && payout >= 0 ? Math.floor(payout) : 0;
      const patch: UpdateBetRecordInput = tickets
        ? { payout: safePayout, tickets }
        : { payout: safePayout };
      return get().updateRecord(id, patch);
    },

    deleteRecord: async (id) => {
      set({ error: null });
      try {
        await repository.delete(id);
        const [records, topVenues] = await Promise.all([
          repository.getAll(),
          fetchTopVenues(),
        ]);
        set({ records, topVenues });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'レコードの削除に失敗しました。';
        set({ error: message });
        throw err;
      }
    },

    importRecords: async (recordsToImport) => {
      set({ isLoading: true, error: null });
      try {
        await repository.replaceAll(recordsToImport);
        const [records, topVenues] = await Promise.all([
          repository.getAll(),
          fetchTopVenues(),
        ]);
        set({ records, topVenues, isLoading: false });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'バックアップの復元に失敗しました。';
        set({ error: message, isLoading: false });
        throw err;
      }
    },

    mergeRecords: async (recordsToMerge) => {
      set({ isLoading: true, error: null });
      try {
        const current = await repository.getAll();
        const { merged, addedCount, skippedCount } = mergeBackupRecords(
          current,
          recordsToMerge,
        );
        await repository.replaceAll(merged);
        const [records, topVenues] = await Promise.all([
          repository.getAll(),
          fetchTopVenues(),
        ]);
        set({ records, topVenues, isLoading: false });
        return { addedCount, skippedCount };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'データの追加インポートに失敗しました。';
        set({ error: message, isLoading: false });
        throw err;
      }
    },

    clearAllRecords: async () => {
      set({ isLoading: true, error: null });
      try {
        await repository.clearAll();
        set({
          records: [],
          topVenues: { keiba: [], kyotei: [] },
          isLoading: false,
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'データの初期化に失敗しました。';
        set({ error: message, isLoading: false });
        throw err;
      }
    },

    setSportFilter: (sportFilter) => set({ sportFilter }),
    setPeriodFilter: (periodFilter) => set({ periodFilter }),
    clearError: () => set({ error: null }),
  }));
}

/** アプリ全体で使用するデフォルトの Zustand ストア */
export const useBetStore = createBetStore(indexedDbBetRepository);
