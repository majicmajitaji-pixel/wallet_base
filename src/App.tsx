import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useState } from 'react';
import { BetInputSheet } from './components/BetInputSheet';
import { BottomNav, type ActiveTab } from './components/BottomNav';
import { ConfirmModal } from './components/ConfirmModal';
import { DataManagementModal } from './components/DataManagementModal';
import { QuickSettleSheet } from './components/QuickSettleSheet';
import {
  ResultStampOverlay,
  type StampTriggerEvent,
} from './components/ResultStampOverlay';
import {
  ToastContainer,
  type ToastMessage,
  type ToastVariant,
} from './components/ToastContainer';
import { SPORT_THEMES } from './constants/theme';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { CalendarPage } from './pages/CalendarPage';
import { HomePage } from './pages/HomePage';
import { autoSettleKyoteiRecords } from './services/boatraceApi';
import { getOcrConnectionMode, type OcrConnectionMode } from './services/ocrService';
import { useBetStore } from './store/useBetStore';
import type { BetRecord, NewBetRecordInput, SportFilter, Ticket } from './types/bet';
import { judgeBetRecord } from './utils/calcStats';
import { createSampleRecords } from './utils/sampleData';

const SPORT_TABS: { id: SportFilter; label: string }[] = [
  { id: 'all', label: 'すべて' },
  { id: 'keiba', label: '🐎 競馬' },
  { id: 'kyotei', label: '🚤 競艇' },
];

/**
 * TURF & WAVE ルートアプリケーション
 * モバイルファースト設計（PC 閲覧時は中央最大幅 440px のスマホフレーム表示）
 */
export function App() {
  const {
    records,
    isLoading,
    sportFilter,
    periodFilter,
    topVenues,
    loadRecords,
    addRecord,
    updateRecord,
    settleRecord,
    deleteRecord,
    importRecords,
    mergeRecords,
    clearAllRecords,
    setSportFilter,
    setPeriodFilter,
  } = useBetStore();

  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [isInputOpen, setIsInputOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<BetRecord | null>(null);
  const [settlingRecord, setSettlingRecord] = useState<BetRecord | null>(null);
  const [deletingRecord, setDeletingRecord] = useState<BetRecord | null>(null);
  const [isDataModalOpen, setIsDataModalOpen] = useState(false);
  const [ocrMode, setOcrMode] = useState<OcrConnectionMode>(() => getOcrConnectionMode());
  const [isSyncingKyotei, setIsSyncingKyotei] = useState(false);
  const [stampEvent, setStampEvent] = useState<StampTriggerEvent | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  // アプリ内トースト通知
  const showToast = useCallback((message: string, variant: ToastVariant = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-2), { id, message, variant }]);
    const duration = variant === 'error' ? 6500 : 3500;
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, duration);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // スタンプ演出の発火
  const triggerStamp = useCallback(
    (stake: number, payout: number, raceLabel: string) => {
      const judged = judgeBetRecord({ stake, payout });
      if (judged === 'pending') return;
      setStampEvent({
        id: Date.now(),
        status: judged,
        payout,
        netProfit: payout - stake,
        raceLabel,
      });
    },
    [],
  );

  // 新規登録 / 編集保存
  const handleSaveRecord = useCallback(
    async (input: NewBetRecordInput, editingId?: string) => {
      if (editingId) {
        await updateRecord(editingId, input);
        showToast('レコードを更新しました。', 'success');
        return;
      }

      const saved = await addRecord(input);
      if (saved.payout !== null) {
        triggerStamp(
          saved.stake,
          saved.payout,
          `${saved.venue} ${saved.raceNumber}R`,
        );
      } else {
        showToast(
          `${saved.venue} ${saved.raceNumber}R を結果待ちで登録しました。`,
          'success',
        );
      }
    },
    [addRecord, updateRecord, showToast, triggerStamp],
  );

  // 結果待ちレコードのクイック精算（払戻スクショ自動精算の tickets 更新にも対応）
  const handleQuickSettle = useCallback(
    async (record: BetRecord, payout: number, settledTickets?: Ticket[]) => {
      await settleRecord(record.id, payout, settledTickets);
      triggerStamp(record.stake, payout, `${record.venue} ${record.raceNumber}R`);
    },
    [settleRecord, triggerStamp],
  );

  // 競艇 Open API 自動照合
  const handleAutoSyncKyotei = useCallback(async () => {
    if (isSyncingKyotei) return;

    const kyoteiPending = records.filter(
      (r) => r.sport === 'kyotei' && r.payout === null,
    );
    if (kyoteiPending.length === 0) {
      showToast('照合対象となる結果待ちの競艇データがありません。', 'info');
      return;
    }

    setIsSyncingKyotei(true);
    try {
      const summary = await autoSettleKyoteiRecords(kyoteiPending);

      if (summary.settled.length > 0) {
        for (const item of summary.settled) {
          await settleRecord(item.record.id, item.totalPayout, item.tickets);
        }

        // 最も払戻が大きいレコードでスタンプ演出を発火
        const best = [...summary.settled].sort(
          (a, b) => b.totalPayout - a.totalPayout,
        )[0];
        triggerStamp(
          best.record.stake,
          best.totalPayout,
          `${best.record.venue} ${best.record.raceNumber}R`,
        );

        const totalSettledPayout = summary.settled.reduce(
          (acc, s) => acc + s.totalPayout,
          0,
        );
        showToast(
          `競艇APIで ${summary.settled.length}件を自動精算しました（総払戻 ¥${totalSettledPayout.toLocaleString('ja-JP')}）`,
          'success',
        );
        return;
      }

      if (summary.skippedNoTicketsCount > 0 && summary.unmatchedCount === 0) {
        showToast(
          '買い目が登録された競艇データがありません。手動精算をご利用ください。',
          'info',
        );
        return;
      }

      if (summary.errorMessage) {
        showToast(summary.errorMessage, 'error');
        return;
      }

      showToast('まだ結果が反映されていません', 'info');
    } finally {
      setIsSyncingKyotei(false);
    }
  }, [isSyncingKyotei, records, settleRecord, triggerStamp, showToast]);

  // レコード削除確定
  const handleConfirmDelete = useCallback(async () => {
    if (!deletingRecord) return;
    const target = deletingRecord;
    setDeletingRecord(null);
    await deleteRecord(target.id);
    showToast(`${target.venue} ${target.raceNumber}R の記録を削除しました。`, 'info');
  }, [deletingRecord, deleteRecord, showToast]);

  // 初回空画面からのサンプルデータ投入
  const handleQuickLoadSample = useCallback(async () => {
    const sample = createSampleRecords();
    await importRecords(sample);
    showToast(`デモ用サンプルデータ（${sample.length}件）を投入しました。`, 'success');
  }, [importRecords, showToast]);

  return (
    <div className="min-h-dvh w-full bg-slate-200/70 sm:py-4 flex justify-center">
      {/* スマホフレームコンテナ（PC 閲覧時は max-w-[440px] 中央表示） */}
      <div className="mobile-shell-shadow relative flex min-h-dvh sm:min-h-[calc(100dvh-2rem)] w-full max-w-[440px] flex-col overflow-x-hidden bg-[#F8FAFC] sm:rounded-[32px]">
        {/* 動的グラデーションヘッダー（3層クロスフェードで 60fps 滑らか遷移） */}
        <header className="relative overflow-hidden px-4 pb-4 pt-5 text-white">
          {(['all', 'keiba', 'kyotei'] as const).map((key) => (
            <motion.div
              key={key}
              aria-hidden="true"
              initial={false}
              animate={{ opacity: sportFilter === key ? 1 : 0 }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
              style={{ backgroundImage: SPORT_THEMES[key].headerGradient }}
              className="pointer-events-none absolute inset-0"
            />
          ))}

          <div className="relative z-10">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold tracking-wider text-white/85">
                  競馬・競艇 収支トラッカー
                </p>
                <h1 className="text-xl font-black tracking-tight">
                  TURF &amp; WAVE
                </h1>
              </div>
              <span className="rounded-full bg-white/18 px-3 py-1 text-[11px] font-bold backdrop-blur-xs">
                {SPORT_THEMES[sportFilter].label}表示
              </span>
            </div>

            {/* 競技切替セグメント */}
            <div
              role="tablist"
              aria-label="競技切替"
              className="mt-3.5 grid grid-cols-3 gap-1 rounded-2xl bg-black/18 p-1 backdrop-blur-xs"
            >
              {SPORT_TABS.map((tab) => {
                const active = sportFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSportFilter(tab.id)}
                    className={`relative min-h-[40px] rounded-xl text-xs font-extrabold transition-colors ${
                      active ? 'text-slate-900' : 'text-white/90 hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="sport-filter-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-xl bg-white shadow-sm"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </header>

        {/* メイン画面コンテンツ */}
        <main className="pb-nav-safe flex-1 px-4 pt-4">
          {isLoading && records.length === 0 ? (
            <div className="rounded-2xl bg-white p-8 text-center text-sm font-semibold text-slate-400 shadow-xs">
              収支データを読み込み中...
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
              >
                {activeTab === 'home' && (
                  <HomePage
                    records={records}
                    sportFilter={sportFilter}
                    periodFilter={periodFilter}
                    isSyncingKyotei={isSyncingKyotei}
                    onChangePeriod={setPeriodFilter}
                    onOpenInput={() => {
                      setEditingRecord(null);
                      setIsInputOpen(true);
                    }}
                    onOpenSettle={(rec) => setSettlingRecord(rec)}
                    onAutoSyncKyotei={() => void handleAutoSyncKyotei()}
                    onEditRecord={(rec) => {
                      setEditingRecord(rec);
                      setIsInputOpen(true);
                    }}
                    onRequestDelete={(rec) => setDeletingRecord(rec)}
                    onLoadSampleData={() => void handleQuickLoadSample()}
                  />
                )}

                {activeTab === 'calendar' && (
                  <CalendarPage
                    records={records}
                    sportFilter={sportFilter}
                    onOpenSettle={(rec) => setSettlingRecord(rec)}
                    onEditRecord={(rec) => {
                      setEditingRecord(rec);
                      setIsInputOpen(true);
                    }}
                    onRequestDelete={(rec) => setDeletingRecord(rec)}
                  />
                )}

                {activeTab === 'analytics' && (
                  <AnalyticsPage records={records} sportFilter={sportFilter} />
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </main>

        {/* 下部固定ナビゲーション */}
        <BottomNav
          activeTab={activeTab}
          sportFilter={sportFilter}
          onSelectTab={setActiveTab}
          onOpenInput={() => {
            setEditingRecord(null);
            setIsInputOpen(true);
          }}
          onOpenDataModal={() => setIsDataModalOpen(true)}
        />
      </div>

      {/* 買い目・収支登録（編集）ボトムシート */}
      <BetInputSheet
        isOpen={isInputOpen}
        defaultSport={sportFilter === 'kyotei' ? 'kyotei' : 'keiba'}
        topVenues={topVenues}
        editingRecord={editingRecord}
        ocrMode={ocrMode}
        onClose={() => {
          setIsInputOpen(false);
          setEditingRecord(null);
        }}
        onSave={handleSaveRecord}
        onNotify={showToast}
        onOpenSettings={() => setIsDataModalOpen(true)}
      />

      {/* 結果待ちクイック精算ボトムシート */}
      <QuickSettleSheet
        record={settlingRecord}
        ocrMode={ocrMode}
        onClose={() => setSettlingRecord(null)}
        onSettle={handleQuickSettle}
        onEdit={(rec) => {
          setEditingRecord(rec);
          setIsInputOpen(true);
        }}
        onRequestDelete={(rec) => setDeletingRecord(rec)}
        onNotify={showToast}
        onOpenSettings={() => setIsDataModalOpen(true)}
      />

      {/* 設定・データ管理モーダル */}
      <DataManagementModal
        isOpen={isDataModalOpen}
        records={records}
        onClose={() => setIsDataModalOpen(false)}
        onImport={importRecords}
        onMerge={mergeRecords}
        onClearAll={clearAllRecords}
        onNotify={showToast}
        onOcrSettingsChange={() => setOcrMode(getOcrConnectionMode())}
      />

      {/* レコード削除確認モーダル */}
      <ConfirmModal
        isOpen={deletingRecord !== null}
        title="この収支記録を削除しますか？"
        description={
          deletingRecord
            ? `${deletingRecord.date} ${deletingRecord.venue} ${deletingRecord.raceNumber}R（投資 ¥${deletingRecord.stake.toLocaleString('ja-JP')}）を削除します。`
            : ''
        }
        confirmLabel="削除する"
        tone="danger"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeletingRecord(null)}
      />

      {/* スタンプ演出オーバーレイ */}
      <ResultStampOverlay
        event={stampEvent}
        onComplete={() => setStampEvent(null)}
      />

      {/* アプリ内トースト */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default App;
