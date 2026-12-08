import { AnimatePresence, motion } from 'framer-motion';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  KeyRound,
  Loader2,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { getBetTypesBySport } from '../constants/betTypes';
import {
  KEIBA_JRA_VENUES,
  KEIBA_NAR_VENUES,
  KYOTEI_VENUES,
} from '../constants/venues';
import {
  parseTicketScreenshot,
  runDemoTicketOcr,
  type OcrConnectionMode,
  type OcrTicketExtraction,
} from '../services/ocrService';
import type {
  BetRecord,
  BetSource,
  NewBetRecordInput,
  SportType,
  Ticket,
} from '../types/bet';
import { formatLocalDate } from '../utils/calcStats';
import { calcTicketsTotalStake } from '../utils/ticketExpander';
import { MarkSheetPicker } from './MarkSheetPicker';
import type { ToastVariant } from './ToastContainer';

interface BetInputSheetProps {
  isOpen: boolean;
  /** 初期選択する競技（ホームのフィルタに合わせる） */
  defaultSport: SportType;
  /** よく使う開催場トップ 4 */
  topVenues: Record<SportType, string[]>;
  /** 編集対象レコード（新規時は null） */
  editingRecord?: BetRecord | null;
  /** 現在の OCR 接続状態 */
  ocrMode?: OcrConnectionMode;
  onClose: () => void;
  onSave: (input: NewBetRecordInput, editingId?: string) => Promise<void>;
  onNotify?: (message: string, variant?: ToastVariant) => void;
  onOpenSettings?: () => void;
}

const STAKE_QUICK_ADDS = [
  { label: '+100', value: 100 },
  { label: '+500', value: 500 },
  { label: '+1千', value: 1000 },
  { label: '+5千', value: 5000 },
  { label: '+1万', value: 10000 },
] as const;

const PAYOUT_QUICK_ADDS = [
  { label: '+500', value: 500 },
  { label: '+1千', value: 1000 },
  { label: '+5千', value: 5000 },
  { label: '+1万', value: 10000 },
] as const;

/**
 * 買い目・収支登録ボトムシート（明細スクショ AI 読取 / マークシート / かんたん金額 / 2ステップ登録対応）
 */
export function BetInputSheet({
  isOpen,
  defaultSport,
  topVenues,
  editingRecord = null,
  ocrMode = 'mock',
  onClose,
  onSave,
  onNotify,
  onOpenSettings,
}: BetInputSheetProps) {
  const [sport, setSport] = useState<SportType>(defaultSport);
  const [date, setDate] = useState<string>(() => formatLocalDate(new Date()));
  const [raceNumber, setRaceNumber] = useState<number>(11);
  const [venue, setVenue] = useState<string>('東京');
  const [showAllVenues, setShowAllVenues] = useState(false);
  const [keibaCategory, setKeibaCategory] = useState<'jra' | 'nar'>('jra');

  const [inputMode, setInputMode] = useState<'marksheet' | 'simple'>('marksheet');
  const [markSheetBetType, setMarkSheetBetType] = useState<string>('3連複');
  const [simpleBetTypes, setSimpleBetTypes] = useState<string[]>(['馬連']);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [ocrExtractedTickets, setOcrExtractedTickets] = useState<Ticket[]>([]);
  const [source, setSource] = useState<BetSource>('manual');
  const [isParsingOcr, setIsParsingOcr] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);

  const [stakeInput, setStakeInput] = useState<number>(1000);
  const [isSettled, setIsSettled] = useState<boolean>(false);
  const [payoutInput, setPayoutInput] = useState<number>(0);
  const [raceCondition, setRaceCondition] = useState<string>('');
  const [raceResult, setRaceResult] = useState<string>('');
  const [memo, setMemo] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  // シートを開くたびにフォーム状態を初期化
  useEffect(() => {
    if (!isOpen) return;
    setValidationError(null);
    setOcrError(null);
    setShowAllVenues(false);
    setIsParsingOcr(false);

    if (editingRecord) {
      setSport(editingRecord.sport);
      setDate(editingRecord.date);
      setRaceNumber(editingRecord.raceNumber);
      setVenue(editingRecord.venue);
      setInputMode('simple');
      setSimpleBetTypes(
        editingRecord.betTypes.length > 0 ? editingRecord.betTypes : ['単勝'],
      );
      setMarkSheetBetType(editingRecord.betTypes[0] ?? '単勝');
      setTickets(editingRecord.tickets);
      setOcrExtractedTickets(editingRecord.tickets);
      setSource(editingRecord.source);
      setStakeInput(editingRecord.stake);
      setIsSettled(editingRecord.payout !== null);
      setPayoutInput(editingRecord.payout ?? 0);
      setRaceCondition(editingRecord.raceCondition ?? '');
      setRaceResult(editingRecord.raceResult ?? '');
      setMemo(editingRecord.memo ?? '');
      return;
    }

    const initSport = defaultSport;
    setSport(initSport);
    setDate(formatLocalDate(new Date()));
    setRaceNumber(initSport === 'kyotei' ? 12 : 11);
    const preferredVenue =
      topVenues[initSport][0] ?? (initSport === 'kyotei' ? '住之江' : '東京');
    setVenue(preferredVenue);
    setInputMode('marksheet');
    setMarkSheetBetType(initSport === 'kyotei' ? '3連単' : '3連複');
    setSimpleBetTypes([initSport === 'kyotei' ? '3連単' : '馬連']);
    setTickets([]);
    setOcrExtractedTickets([]);
    setSource('manual');
    setStakeInput(1000);
    setIsSettled(false);
    setPayoutInput(0);
    setRaceCondition('');
    setRaceResult('');
    setMemo('');
  }, [isOpen, editingRecord, defaultSport, topVenues]);

  // 競技切替時に開催場と賭式を適切なデフォルトへ合わせる
  const handleSportSwitch = (nextSport: SportType) => {
    if (nextSport === sport) return;
    setSport(nextSport);
    setVenue(topVenues[nextSport][0] ?? (nextSport === 'kyotei' ? '住之江' : '東京'));
    setRaceNumber(nextSport === 'kyotei' ? 12 : 11);
    setMarkSheetBetType(nextSport === 'kyotei' ? '3連単' : '3連複');
    setSimpleBetTypes([nextSport === 'kyotei' ? '3連単' : '馬連']);
    setTickets([]);
    setOcrExtractedTickets([]);
    setValidationError(null);
    setOcrError(null);
  };

  /** OCR 解析結果をフォーム全体へ反映する */
  const applyOcrExtraction = (extraction: OcrTicketExtraction) => {
    setSport(extraction.sport);
    setDate(extraction.date);
    setVenue(extraction.venue);
    setRaceNumber(extraction.raceNumber);
    setInputMode('simple');
    setSimpleBetTypes(extraction.betTypes);
    setMarkSheetBetType(extraction.betTypes[0] ?? '単勝');
    setOcrExtractedTickets(extraction.tickets);
    setTickets(extraction.tickets);
    setStakeInput(extraction.stake);
    setIsSettled(extraction.totalPayout !== null);
    setPayoutInput(extraction.totalPayout ?? 0);
    setSource('ocr');
    if (extraction.memo) {
      setMemo(extraction.memo);
    }
    setValidationError(null);
    setOcrError(null);
    onNotify?.(
      extraction.isMock
        ? `モック解析で ${extraction.venue} ${extraction.raceNumber}R（${extraction.tickets.length}点・¥${extraction.stake.toLocaleString('ja-JP')}）を読み取りました。`
        : `スクショから ${extraction.venue} ${extraction.raceNumber}R（${extraction.tickets.length}点）を読み取りました。`,
      'success',
    );
  };

  const handleOcrFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file) return;

    setOcrError(null);
    setIsParsingOcr(true);
    try {
      const extraction = await parseTicketScreenshot(file, sport);
      applyOcrExtraction(extraction);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : '明細スクショの解析に失敗しました。';
      setOcrError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setIsParsingOcr(false);
      // 読み込み完了後にクリア（iOS Safari で読み込み前にクリアすると File が無効化されるのを防止）
      inputEl.value = '';
    }
  };

  const handleDemoOcr = (demoSport: SportType) => {
    setOcrError(null);
    const extraction = runDemoTicketOcr(demoSport);
    applyOcrExtraction(extraction);
  };

  const handleMarkSheetTicketsChange = useCallback((nextTickets: Ticket[]) => {
    setTickets(nextTickets);
    const sum = calcTicketsTotalStake(nextTickets);
    if (sum > 0) {
      setStakeInput(sum);
    }
  }, []);

  const betTypeDefs = getBetTypesBySport(sport);

  // よく使う場 + デフォルト候補を先頭に並べる
  const quickVenueList = (() => {
    const defaults =
      sport === 'keiba'
        ? ['東京', '中山', '京都', '阪神', '大井']
        : ['住之江', '平和島', '大村', '蒲郡', '戸田'];
    return Array.from(new Set([...topVenues[sport], ...defaults])).slice(0, 6);
  })();

  const effectiveStake =
    inputMode === 'marksheet' && tickets.length > 0
      ? calcTicketsTotalStake(tickets)
      : stakeInput;

  const handleSubmit = async () => {
    setValidationError(null);

    if (!venue.trim()) {
      setValidationError('開催場を選択してください。');
      return;
    }

    if (inputMode === 'marksheet' && tickets.length === 0) {
      setValidationError(
        '買い目を1点以上選択するか、「かんたん金額のみ」へ切り替えてください。',
      );
      return;
    }

    if (effectiveStake <= 0) {
      setValidationError('購入額は 1 円以上を入力してください。');
      return;
    }

    const finalBetTypes =
      inputMode === 'marksheet'
        ? [markSheetBetType]
        : simpleBetTypes.length > 0
          ? simpleBetTypes
          : [betTypeDefs[0].name];

    const rawTickets =
      inputMode === 'marksheet' ? tickets : ocrExtractedTickets;
    const finalTickets = isSettled
      ? rawTickets
      : rawTickets.map((t) => ({ ...t, payout: null }));

    const payload: NewBetRecordInput = {
      date,
      sport,
      venue: venue.trim(),
      raceNumber,
      betTypes: finalBetTypes,
      tickets: finalTickets,
      stake: Math.floor(effectiveStake),
      payout: isSettled ? Math.max(0, Math.floor(payoutInput)) : null,
      source,
      raceCondition: raceCondition.trim() || undefined,
      raceResult: raceResult.trim() || undefined,
      memo: memo.trim() || undefined,
    };

    setIsSubmitting(true);
    try {
      await onSave(payload, editingRecord?.id);
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="買い目・収支を登録"
          className="fixed inset-0 z-50 flex items-end justify-center"
        >
          {/* 背景オーバーレイ */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-[2px]"
          />

          {/* ボトムシート本体 */}
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 320 }}
            className="relative z-10 flex max-h-[92dvh] w-full max-w-[440px] flex-col rounded-t-3xl bg-white shadow-2xl"
          >
            {/* ドラッグハンドル＋ヘッダー */}
            <div className="shrink-0 border-b border-slate-100 px-5 pb-3 pt-2.5">
              <div className="mx-auto mb-2.5 h-1.5 w-11 rounded-full bg-slate-200" />
              <div className="flex items-center justify-between">
                <h2 className="text-base font-extrabold text-slate-900">
                  {editingRecord ? '収支レコードを編集' : '買い目・収支を登録'}
                </h2>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="閉じる"
                  className="flex h-11 w-11 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* スクロール可能なフォーム本文 */}
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {/* 明細スクショ AI 自動登録カード（新規登録時） */}
              {!editingRecord && (
                <div className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50/80 to-cyan-50/60 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-xs font-extrabold text-indigo-950">
                          📸 明細スクショから自動登録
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
                          ? '即PAT・テレボート・紙馬券を Gemini AI で解析'
                          : '無料 Gemini API キーを設定すると実画像を読み取れます'}
                      </p>
                    </div>
                    <label
                      className={`inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-xs font-extrabold text-white shadow-xs active:scale-95 ${
                        isParsingOcr ? 'pointer-events-none opacity-60' : ''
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
                        disabled={isParsingOcr}
                        onChange={(e) => void handleOcrFileChange(e)}
                        className="sr-only"
                      />
                    </label>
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
                      className="mt-2 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 text-xs font-extrabold text-indigo-700 hover:bg-indigo-50 active:scale-[0.98]"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      Gemini API キーを設定して実画像解析を ON にする
                    </button>
                  )}
                  <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleDemoOcr('keiba')}
                      className="min-h-[36px] rounded-xl border border-emerald-200 bg-white/90 px-2 text-[11px] font-bold text-emerald-700 hover:bg-emerald-50 active:scale-95"
                    >
                      🐎 即PAT明細デモ読取
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDemoOcr('kyotei')}
                      className="min-h-[36px] rounded-xl border border-sky-200 bg-white/90 px-2 text-[11px] font-bold text-sky-700 hover:bg-sky-50 active:scale-95"
                    >
                      🚤 テレボートデモ読取
                    </button>
                  </div>
                </div>
              )}

              {/* 競技切替 */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleSportSwitch('keiba')}
                  className={`min-h-[44px] rounded-xl border-2 text-sm font-extrabold transition-all ${
                    sport === 'keiba'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  🐎 競馬
                </button>
                <button
                  type="button"
                  onClick={() => handleSportSwitch('kyotei')}
                  className={`min-h-[44px] rounded-xl border-2 text-sm font-extrabold transition-all ${
                    sport === 'kyotei'
                      ? 'border-sky-500 bg-sky-50 text-sky-700'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  🚤 競艇
                </button>
              </div>

              {/* 開催日 ＋ レース番号 */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="bet-date-input"
                    className="mb-1 block text-xs font-bold text-slate-600"
                  >
                    開催日
                  </label>
                  <input
                    id="bet-date-input"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-bold text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <span className="mb-1 block text-xs font-bold text-slate-600">
                    レース番号
                  </span>
                  <div className="flex min-h-[44px] items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-1">
                    <button
                      type="button"
                      onClick={() => setRaceNumber((r) => Math.max(1, r - 1))}
                      aria-label="レース番号を減らす"
                      className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-200/70 active:scale-95"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="tabular-nums text-base font-extrabold text-slate-900">
                      {raceNumber}R
                    </span>
                    <button
                      type="button"
                      onClick={() => setRaceNumber((r) => Math.min(12, r + 1))}
                      aria-label="レース番号を増やす"
                      className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-200/70 active:scale-95"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* 開催場選択（よく使う場 + 全場一覧展開） */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-600">
                    開催場（タップ選択）
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAllVenues((prev) => !prev)}
                    className="flex items-center gap-0.5 text-xs font-bold text-indigo-600"
                  >
                    {showAllVenues ? '一覧を閉じる' : 'すべての場を見る'}
                    {showAllVenues ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                {/* よく使う場クイックチップ */}
                <div className="flex flex-wrap gap-1.5">
                  {quickVenueList.map((v) => {
                    const active = venue === v;
                    return (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setVenue(v)}
                        className={`min-h-[40px] rounded-xl border px-3 text-xs font-bold transition-all active:scale-95 ${
                          active
                            ? sport === 'kyotei'
                              ? 'border-sky-600 bg-sky-600 text-white shadow-xs'
                              : 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {v}
                      </button>
                    );
                  })}
                </div>

                {/* 全場展開ピッカー */}
                {showAllVenues && (
                  <div className="mt-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                    {sport === 'keiba' ? (
                      <>
                        <div className="mb-2 grid grid-cols-2 gap-1 rounded-lg bg-slate-200/70 p-1">
                          <button
                            type="button"
                            onClick={() => setKeibaCategory('jra')}
                            className={`min-h-[34px] rounded-md text-xs font-bold ${
                              keibaCategory === 'jra'
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600'
                            }`}
                          >
                            中央 10場
                          </button>
                          <button
                            type="button"
                            onClick={() => setKeibaCategory('nar')}
                            className={`min-h-[34px] rounded-md text-xs font-bold ${
                              keibaCategory === 'nar'
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600'
                            }`}
                          >
                            地方 14場
                          </button>
                        </div>
                        <div className="grid grid-cols-4 gap-1.5">
                          {(keibaCategory === 'jra'
                            ? KEIBA_JRA_VENUES
                            : KEIBA_NAR_VENUES
                          ).map((item) => (
                            <button
                              key={item.name}
                              type="button"
                              onClick={() => {
                                setVenue(item.name);
                                setShowAllVenues(false);
                              }}
                              className={`min-h-[38px] rounded-lg border text-xs font-bold ${
                                venue === item.name
                                  ? 'border-emerald-600 bg-emerald-600 text-white'
                                  : 'border-slate-200 bg-white text-slate-700'
                              }`}
                            >
                              {item.name}
                            </button>
                          ))}
                        </div>
                      </>
                    ) : (
                      <div className="grid grid-cols-4 gap-1.5">
                        {KYOTEI_VENUES.map((item) => (
                          <button
                            key={item.code}
                            type="button"
                            onClick={() => {
                              setVenue(item.name);
                              setShowAllVenues(false);
                            }}
                            className={`min-h-[38px] rounded-lg border px-1 text-xs font-bold ${
                              venue === item.name
                                ? 'border-sky-600 bg-sky-600 text-white'
                                : 'border-slate-200 bg-white text-slate-700'
                            }`}
                          >
                            <span className="mr-0.5 text-[10px] opacity-60">
                              {item.code}
                            </span>
                            {item.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 入力方式切替（マークシート / かんたん金額のみ） */}
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setInputMode('marksheet')}
                  className={`min-h-[40px] rounded-lg text-xs font-extrabold transition-colors ${
                    inputMode === 'marksheet'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  🎯 マークシート買い目
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode('simple')}
                  className={`min-h-[40px] rounded-lg text-xs font-extrabold transition-colors ${
                    inputMode === 'simple'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  ⚡ かんたん金額のみ
                </button>
              </div>

              {/* 賭式選択 */}
              <div>
                <span className="mb-1.5 block text-xs font-bold text-slate-600">
                  賭式{inputMode === 'simple' && '（複数選択可）'}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {betTypeDefs.map((b) => {
                    const active =
                      inputMode === 'marksheet'
                        ? markSheetBetType === b.name
                        : simpleBetTypes.includes(b.name);
                    return (
                      <button
                        key={b.name}
                        type="button"
                        onClick={() => {
                          if (inputMode === 'marksheet') {
                            setMarkSheetBetType(b.name);
                          } else {
                            setSimpleBetTypes((prev) =>
                              prev.includes(b.name)
                                ? prev.length > 1
                                  ? prev.filter((x) => x !== b.name)
                                  : prev
                                : [...prev, b.name],
                            );
                          }
                        }}
                        className={`min-h-[38px] rounded-xl border px-3 text-xs font-bold transition-colors ${
                          active
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {b.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* マークシート入力 or かんたん金額入力 */}
              {inputMode === 'marksheet' ? (
                <MarkSheetPicker
                  sport={sport}
                  betType={markSheetBetType}
                  onTicketsChange={handleMarkSheetTicketsChange}
                />
              ) : (
                <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                  {ocrExtractedTickets.length > 0 && (
                    <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/60 p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-extrabold text-indigo-900">
                          読取済みの買い目（{ocrExtractedTickets.length}点）
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setOcrExtractedTickets([]);
                            setSource('manual');
                          }}
                          className="text-[11px] font-bold text-indigo-600 hover:underline"
                        >
                          買い目を解除
                        </button>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {ocrExtractedTickets.map((t, idx) => (
                          <span
                            key={`${t.combination}-${idx}`}
                            className="tabular-nums rounded-md bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 shadow-2xs"
                          >
                            {t.betType} {t.combination} (¥{t.stake})
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label
                        htmlFor="simple-stake-input"
                        className="text-xs font-bold text-slate-600"
                      >
                        購入額（投資合計）
                      </label>
                      <button
                        type="button"
                        onClick={() => setStakeInput(0)}
                        className="text-xs font-bold text-slate-500 hover:text-slate-800"
                      >
                        クリア
                      </button>
                    </div>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-base font-bold text-slate-400">
                        ¥
                      </span>
                      <input
                        id="simple-stake-input"
                        type="number"
                        min={0}
                        step={100}
                        inputMode="numeric"
                        value={stakeInput}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setStakeInput(Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
                        }}
                        className="tabular-nums min-h-[48px] w-full rounded-xl border border-slate-200 bg-white pl-8 pr-4 text-right text-lg font-extrabold text-slate-900 focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                    <div className="mt-2 grid grid-cols-5 gap-1.5">
                      {STAKE_QUICK_ADDS.map((btn) => (
                        <button
                          key={btn.label}
                          type="button"
                          onClick={() => setStakeInput((v) => v + btn.value)}
                          className="min-h-[38px] rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 active:scale-95 active:bg-slate-100"
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* 2ステップ登録トグル（発走前 vs 結果確定済み） */}
              <div>
                <span className="mb-1.5 block text-xs font-bold text-slate-600">
                  ステータス
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIsSettled(false)}
                    className={`min-h-[44px] rounded-xl border-2 px-2 text-xs font-extrabold transition-all ${
                      !isSettled
                        ? 'border-amber-400 bg-amber-50 text-amber-800'
                        : 'border-slate-200 bg-white text-slate-500'
                    }`}
                  >
                    ⏳ 発走前（あとで結果）
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsSettled(true)}
                    className={`min-h-[44px] rounded-xl border-2 px-2 text-xs font-extrabold transition-all ${
                      isSettled
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                        : 'border-slate-200 bg-white text-slate-500'
                    }`}
                  >
                    ✅ 結果確定済み
                  </button>
                </div>
              </div>

              {/* 確定済み選択時のみ払戻入力を表示 */}
              {isSettled && (
                <div className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3.5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      htmlFor="settled-payout-input"
                      className="text-xs font-bold text-slate-700"
                    >
                      払戻額（回収）
                    </label>
                    <button
                      type="button"
                      onClick={() => setPayoutInput(0)}
                      className="rounded-lg bg-slate-200/80 px-2.5 py-1 text-xs font-bold text-slate-700 active:scale-95"
                    >
                      ハズレ (¥0)
                    </button>
                  </div>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-base font-bold text-slate-400">
                      ¥
                    </span>
                    <input
                      id="settled-payout-input"
                      type="number"
                      min={0}
                      step={10}
                      inputMode="numeric"
                      value={payoutInput}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setPayoutInput(Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
                      }}
                      className="tabular-nums min-h-[48px] w-full rounded-xl border border-slate-200 bg-white pl-8 pr-4 text-right text-lg font-extrabold text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div className="mt-2 grid grid-cols-4 gap-1.5">
                    {PAYOUT_QUICK_ADDS.map((btn) => (
                      <button
                        key={btn.label}
                        type="button"
                        onClick={() => setPayoutInput((v) => v + btn.value)}
                        className="min-h-[38px] rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 active:scale-95"
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* クラス・条件 / レース名（任意） */}
              <div>
                <label
                  htmlFor="bet-condition-input"
                  className="mb-1 block text-xs font-bold text-slate-600"
                >
                  クラス・条件 / レース名（任意）
                </label>
                <input
                  id="bet-condition-input"
                  type="text"
                  maxLength={80}
                  placeholder={
                    sport === 'keiba'
                      ? '例：天皇賞（秋）GI 芝2000m / 勝島王冠'
                      : '例：SGグランプリ 優勝戦'
                  }
                  value={raceCondition}
                  onChange={(e) => setRaceCondition(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>

              {/* 着順結果（任意・結果確定済みまたは入力済み時に表示） */}
              {(isSettled || raceResult !== '') && (
                <div>
                  <label
                    htmlFor="bet-result-input"
                    className="mb-1 block text-xs font-bold text-slate-600"
                  >
                    着順結果（任意）
                  </label>
                  <input
                    id="bet-result-input"
                    type="text"
                    maxLength={60}
                    placeholder={sport === 'keiba' ? '例：17-10-3' : '例：1-3-5'}
                    value={raceResult}
                    onChange={(e) => setRaceResult(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
                  />
                </div>
              )}

              {/* メモ（任意） */}
              <div>
                <label
                  htmlFor="bet-memo-input"
                  className="mb-1 block text-xs font-bold text-slate-600"
                >
                  メモ（任意）
                </label>
                <input
                  id="bet-memo-input"
                  type="text"
                  maxLength={120}
                  placeholder="例：1枠逃げ本線・重賞G1"
                  value={memo}
                  onChange={(e) => setMemo(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>

              {validationError && (
                <p
                  role="alert"
                  className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-600"
                >
                  {validationError}
                </p>
              )}
            </div>

            {/* 固定フッター（送信ボタン） */}
            <div className="pb-safe shrink-0 border-t border-slate-100 bg-white px-5 pt-3">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void handleSubmit()}
                className="min-h-[48px] w-full rounded-2xl bg-gradient-to-r from-indigo-600 to-cyan-500 px-5 text-sm font-extrabold text-white shadow-md transition-transform active:scale-[0.98] disabled:opacity-60"
              >
                {editingRecord
                  ? '変更を保存する'
                  : isSettled
                    ? `確定済みで登録（投資 ¥${effectiveStake.toLocaleString('ja-JP')}）`
                    : `結果待ちで登録する（¥${effectiveStake.toLocaleString('ja-JP')}）`}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
