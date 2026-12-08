import { AnimatePresence, motion } from 'framer-motion';
import { Camera, KeyRound, Loader2, Pencil, Sparkles, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  parseResultScreenshot,
  runDemoResultOcr,
  settleTicketsByPayoutList,
  type OcrConnectionMode,
} from '../services/ocrService';
import type { BetRecord, Ticket } from '../types/bet';
import type { ToastVariant } from './ToastContainer';

interface QuickSettleSheetProps {
  record: BetRecord | null;
  ocrMode?: OcrConnectionMode;
  onClose: () => void;
  onSettle: (record: BetRecord, payout: number, settledTickets?: Ticket[]) => Promise<void>;
  onEdit: (record: BetRecord) => void;
  onRequestDelete: (record: BetRecord) => void;
  onNotify?: (message: string, variant?: ToastVariant) => void;
  onOpenSettings?: () => void;
}

const PAYOUT_QUICK_ADDS = [
  { label: '+500', value: 500 },
  { label: '+1千', value: 1000 },
  { label: '+5千', value: 5000 },
  { label: '+1万', value: 10000 },
] as const;

/**
 * 結果待ちカードタップ時に起動する軽量クイック精算ボトムシート
 * 払戻スクショ自動精算・ワンタップハズレ・手動入力に対応
 */
export function QuickSettleSheet({
  record,
  ocrMode = 'mock',
  onClose,
  onSettle,
  onEdit,
  onRequestDelete,
  onNotify,
  onOpenSettings,
}: QuickSettleSheetProps) {
  const [payoutInput, setPayoutInput] = useState<number>(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isParsingOcr, setIsParsingOcr] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);

  useEffect(() => {
    if (record) {
      setPayoutInput(0);
      setOcrError(null);
    }
  }, [record]);

  const handleConfirm = async (amount: number, settledTickets?: Ticket[]) => {
    if (!record || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onSettle(record, Math.max(0, Math.floor(amount)), settledTickets);
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  /** 払戻一覧（実画像 OCR またはデモ照合）を買い目と突合して自動精算 */
  const applyPayoutExtraction = async (
    payouts: Array<{ betType: string; combination: string; payoutPer100: number }>,
    isMock: boolean,
  ) => {
    if (!record) return;
    if (record.tickets.length === 0) {
      // 買い目未展開（かんたん金額のみ）の場合は先頭払戻額を参考入力
      const sampleAmount = payouts[0]?.payoutPer100 ?? 0;
      setPayoutInput(sampleAmount);
      onNotify?.(
        '買い目未登録のため参考払戻額を入力欄へ反映しました。金額を確認して確定してください。',
        'info',
      );
      return;
    }

    const matched = settleTicketsByPayoutList(record.tickets, payouts, record.sport);
    onNotify?.(
      isMock
        ? `デモ照合で ${matched.hitTicketCount}点的中（払戻 ¥${matched.totalPayout.toLocaleString('ja-JP')}）を自動精算しました。`
        : `払戻スクショから自動精算しました（払戻 ¥${matched.totalPayout.toLocaleString('ja-JP')}）。`,
      'success',
    );
    await handleConfirm(matched.totalPayout, matched.tickets);
  };

  const handleScreenshotSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file || !record) return;

    setOcrError(null);
    setIsParsingOcr(true);
    try {
      const extraction = await parseResultScreenshot(file, record);
      await applyPayoutExtraction(extraction.payouts, extraction.isMock);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : '払戻スクショの解析に失敗しました。';
      setOcrError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setIsParsingOcr(false);
      // 読み込み完了後にクリア（iOS Safari で読み込み前にクリアすると File が無効化されるのを防止）
      inputEl.value = '';
    }
  };

  const handleDemoOcrSettle = async () => {
    if (!record || isParsingOcr || isSubmitting) return;
    setOcrError(null);
    setIsParsingOcr(true);
    try {
      const extraction = runDemoResultOcr(record);
      await applyPayoutExtraction(extraction.payouts, true);
    } finally {
      setIsParsingOcr(false);
    }
  };

  return (
    <AnimatePresence>
      {record && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="結果待ちを精算"
          className="fixed inset-0 z-50 flex items-end justify-center"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-[2px]"
          />

          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 330 }}
            className="pb-safe relative z-10 w-full max-w-[440px] rounded-t-3xl bg-white px-5 pt-2.5 shadow-2xl"
          >
            <div className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-slate-200" />

            {/* レース概要ヘッダー */}
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-base">
                    {record.sport === 'keiba' ? '🐎' : '🚤'}
                  </span>
                  <h2 className="text-base font-extrabold text-slate-900">
                    {record.venue} {record.raceNumber}R の精算
                  </h2>
                </div>
                <p className="mt-0.5 text-xs font-medium text-slate-500">
                  {record.date}・{record.betTypes.join(' / ')}・投資 ¥
                  {record.stake.toLocaleString('ja-JP')}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="閉じる"
                className="flex h-11 w-11 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* 登録済み買い目チップ */}
            {record.tickets.length > 0 && (
              <div className="mt-3 rounded-2xl bg-slate-50 p-3">
                <p className="text-[11px] font-bold text-slate-500">
                  登録済みの買い目（{record.tickets.length}点）
                </p>
                <div className="mt-1.5 flex max-h-20 flex-wrap gap-1.5 overflow-y-auto">
                  {record.tickets.map((t, idx) => (
                    <span
                      key={`${t.combination}-${idx}`}
                      className="tabular-nums rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-bold text-slate-700"
                    >
                      {t.combination}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* 払戻スクショ AI 自動精算セクション */}
            <div className="mt-3 rounded-2xl border border-indigo-100 bg-indigo-50/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-xs font-extrabold text-indigo-900">
                      📸 払戻スクショで自動精算
                    </p>
                    {ocrMode !== 'mock' ? (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700">
                        AI解析 ON
                      </span>
                    ) : (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
                        デモ動作中
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[10px] font-medium text-indigo-700/80">
                    {ocrMode !== 'mock'
                      ? '払戻一覧画像から買い目を自動突合'
                      : '無料 Gemini API キー設定で実画像を自動突合'}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <label
                    className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-xl bg-indigo-600 px-3 text-xs font-bold text-white shadow-xs active:scale-95 ${
                      isParsingOcr || isSubmitting ? 'pointer-events-none opacity-60' : ''
                    }`}
                  >
                    {isParsingOcr ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Camera className="h-3.5 w-3.5" />
                    )}
                    <span>{isParsingOcr ? '解析中...' : '画像選択'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={isParsingOcr || isSubmitting}
                      onChange={(e) => void handleScreenshotSelected(e)}
                      className="sr-only"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={isParsingOcr || isSubmitting}
                    onClick={() => void handleDemoOcrSettle()}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-indigo-200 bg-white px-2.5 text-xs font-bold text-indigo-700 active:scale-95 disabled:opacity-60"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    デモ照合
                  </button>
                </div>
              </div>
              {ocrError && (
                <p className="mt-2 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-[11px] font-semibold leading-relaxed text-rose-700">
                  {ocrError}
                </p>
              )}
              {ocrMode === 'mock' && onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="mt-2 flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 text-[11px] font-extrabold text-indigo-700 hover:bg-indigo-50 active:scale-[0.98]"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Gemini API キーを設定して実画像精算を ON にする
                </button>
              )}
            </div>

            {/* 払戻額の手動入力 */}
            <div className="mt-3.5">
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="quick-settle-payout"
                  className="text-xs font-bold text-slate-700"
                >
                  払戻額を手動入力
                </label>
                <button
                  type="button"
                  onClick={() => setPayoutInput(0)}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  クリア
                </button>
              </div>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-base font-bold text-slate-400">
                  ¥
                </span>
                <input
                  id="quick-settle-payout"
                  type="number"
                  min={0}
                  step={10}
                  inputMode="numeric"
                  value={payoutInput}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setPayoutInput(Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
                  }}
                  className="tabular-nums min-h-[50px] w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-4 text-right text-xl font-extrabold text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {PAYOUT_QUICK_ADDS.map((btn) => (
                  <button
                    key={btn.label}
                    type="button"
                    onClick={() => setPayoutInput((prev) => prev + btn.value)}
                    className="min-h-[40px] rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 active:scale-95 active:bg-slate-100"
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 確定ボタン群 */}
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void handleConfirm(0)}
                className="min-h-[48px] rounded-2xl border border-slate-300 bg-slate-100 px-4 text-sm font-extrabold text-slate-700 transition-transform active:scale-[0.98]"
              >
                ハズレ（¥0）
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void handleConfirm(payoutInput)}
                className="min-h-[48px] rounded-2xl bg-gradient-to-r from-indigo-600 to-cyan-500 px-4 text-sm font-extrabold text-white shadow-md transition-transform active:scale-[0.98]"
              >
                この金額で確定
              </button>
            </div>

            {/* 補助アクション（編集・削除） */}
            <div className="mt-3 flex items-center justify-center gap-4 border-t border-slate-100 pt-2.5">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(record);
                }}
                className="flex min-h-[40px] items-center gap-1.5 px-3 text-xs font-bold text-slate-500 hover:text-slate-800"
              >
                <Pencil className="h-3.5 w-3.5" />
                内容を編集
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRequestDelete(record);
                }}
                className="flex min-h-[40px] items-center gap-1.5 px-3 text-xs font-bold text-rose-500 hover:text-rose-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                この記録を削除
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
