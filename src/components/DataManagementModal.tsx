import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  PlugZap,
  PlusCircle,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  GEMINI_MODEL_OPTIONS,
  clearGeminiApiKey,
  getOcrConnectionMode,
  getStoredGeminiApiKey,
  getStoredGeminiModel,
  sanitizeGeminiApiKey,
  saveGeminiApiKey,
  saveGeminiModel,
  testGeminiApiConnection,
  validateGeminiApiKeyFormat,
} from '../services/ocrService';
import type { BetRecord } from '../types/bet';
import { exportBackupJson, parseBackupJson } from '../utils/backup';
import { formatLocalDate } from '../utils/calcStats';
import { createSampleRecords } from '../utils/sampleData';
import { ConfirmModal } from './ConfirmModal';
import type { ToastVariant } from './ToastContainer';

interface DataManagementModalProps {
  isOpen: boolean;
  records: BetRecord[];
  onClose: () => void;
  onImport: (records: BetRecord[]) => Promise<void>;
  onMerge: (records: BetRecord[]) => Promise<{ addedCount: number; skippedCount: number }>;
  onClearAll: () => Promise<void>;
  onNotify: (message: string, variant?: ToastVariant) => void;
  onOcrSettingsChange?: () => void;
}

type PendingAction =
  | { type: 'clear' }
  | { type: 'sample' }
  | { type: 'merge'; records: BetRecord[] }
  | { type: 'import'; records: BetRecord[] };

type ConnectionTestState =
  | { status: 'idle' }
  | { status: 'testing' }
  | { status: 'ok'; message: string }
  | { status: 'error'; message: string };

/**
 * 設定（Gemini API キー）・データ管理・JSON バックアップ／復元モーダル
 */
export function DataManagementModal({
  isOpen,
  records,
  onClose,
  onImport,
  onMerge,
  onClearAll,
  onNotify,
  onOcrSettingsChange,
}: DataManagementModalProps) {
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [hasSavedApiKey, setHasSavedApiKey] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [selectedModel, setSelectedModel] = useState(getStoredGeminiModel);
  const [testState, setTestState] = useState<ConnectionTestState>({ status: 'idle' });

  useEffect(() => {
    if (!isOpen) return;
    const saved = getStoredGeminiApiKey();
    setApiKeyInput(saved ?? '');
    setHasSavedApiKey(saved !== null);
    setShowApiKey(false);
    setSelectedModel(getStoredGeminiModel());
    setTestState({ status: 'idle' });
  }, [isOpen]);

  const connectionMode = getOcrConnectionMode();

  const handleSaveApiKey = () => {
    const formatError = validateGeminiApiKeyFormat(apiKeyInput);
    if (formatError) {
      setTestState({ status: 'error', message: formatError });
      onNotify(formatError, 'error');
      return;
    }
    const sanitized = sanitizeGeminiApiKey(apiKeyInput);
    saveGeminiApiKey(sanitized);
    saveGeminiModel(selectedModel);
    setApiKeyInput(sanitized);
    setHasSavedApiKey(true);
    setTestState({ status: 'idle' });
    onOcrSettingsChange?.();
    onNotify('Gemini API キーを端末内に保存しました。実スクショ解析が利用できます。', 'success');
  };

  const handleTestConnection = async () => {
    const formatError = validateGeminiApiKeyFormat(apiKeyInput);
    if (formatError) {
      setTestState({ status: 'error', message: formatError });
      return;
    }
    const sanitized = sanitizeGeminiApiKey(apiKeyInput);

    setTestState({ status: 'testing' });
    const result = await testGeminiApiConnection(sanitized, selectedModel);
    if (!result.ok) {
      setTestState({ status: 'error', message: result.error });
      return;
    }

    saveGeminiApiKey(sanitized);
    saveGeminiModel(result.activeModel);
    setApiKeyInput(sanitized);
    setHasSavedApiKey(true);
    setSelectedModel(result.activeModel);
    onOcrSettingsChange?.();

    const msg = result.switched
      ? `接続成功！利用可能なモデル（${result.activeModel}）へ自動切替して保存しました。`
      : `接続成功！（使用モデル: ${result.activeModel}）実スクショ解析が使えます。`;
    setTestState({ status: 'ok', message: msg });
    onNotify(msg, 'success');
  };

  const handleClearApiKey = () => {
    clearGeminiApiKey();
    setApiKeyInput('');
    setHasSavedApiKey(false);
    setTestState({ status: 'idle' });
    onOcrSettingsChange?.();
    onNotify('Gemini API キーを削除しました（デモモードに戻りました）。', 'info');
  };

  const handleModelChange = (nextModel: string) => {
    setSelectedModel(nextModel);
    saveGeminiModel(nextModel);
    setTestState({ status: 'idle' });
    onOcrSettingsChange?.();
  };

  const handleExport = () => {
    const json = exportBackupJson(records);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `turf-and-wave-backup-${formatLocalDate(new Date())}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    onNotify(`${records.length}件のデータを JSON で書き出しました。`, 'success');
  };

  const handleFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    mode: 'merge' | 'import',
  ) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = parseBackupJson(text);
      if (!parsed.ok) {
        onNotify(parsed.error, 'error');
        return;
      }
      setPendingAction({ type: mode, records: parsed.records });
    } catch {
      onNotify('ファイルの読み込みに失敗しました。', 'error');
    } finally {
      inputEl.value = '';
    }
  };

  const handleConfirmAction = async () => {
    if (!pendingAction) return;
    const action = pendingAction;
    setPendingAction(null);

    if (action.type === 'clear') {
      await onClearAll();
      onNotify('すべての収支データを初期化しました。', 'info');
      onClose();
      return;
    }

    if (action.type === 'sample') {
      const sample = createSampleRecords();
      await onImport(sample);
      onNotify(`デモ用サンプルデータ（${sample.length}件）を復元しました。`, 'success');
      onClose();
      return;
    }

    if (action.type === 'merge') {
      const { addedCount, skippedCount } = await onMerge(action.records);
      if (addedCount === 0 && skippedCount > 0) {
        onNotify(
          `読み込み対象 ${skippedCount}件はすべて登録済みのためスキップしました。`,
          'info',
        );
      } else if (skippedCount > 0) {
        onNotify(
          `${addedCount}件を追加しました（重複 ${skippedCount}件をスキップ）。`,
          'success',
        );
      } else {
        onNotify(`${addedCount}件のデータを追加しました。`, 'success');
      }
      onClose();
      return;
    }

    await onImport(action.records);
    onNotify(`${action.records.length}件のデータを復元しました。`, 'success');
    onClose();
  };

  const confirmConfig = (() => {
    if (!pendingAction) return null;
    if (pendingAction.type === 'clear') {
      return {
        title: 'すべてのデータを初期化しますか？',
        description:
          '保存されているすべての収支履歴が完全に削除されます。この操作は元に戻せません。',
        confirmLabel: '削除を実行',
        tone: 'danger' as const,
      };
    }
    if (pendingAction.type === 'sample') {
      return {
        title: 'デモ用サンプルデータを復元しますか？',
        description:
          '現在の保存データは上書きされ、競馬・競艇のサンプル履歴（結果待ち含む）が投入されます。',
        confirmLabel: 'サンプルを投入',
        tone: 'primary' as const,
      };
    }
    if (pendingAction.type === 'merge') {
      return {
        title: `${pendingAction.records.length}件を追加インポートしますか？`,
        description:
          '既存の収支履歴を保持したまま追加します。すでに登録済みの重複レースは自動でスキップされます。',
        confirmLabel: '追加を実行',
        tone: 'primary' as const,
      };
    }
    return {
      title: `${pendingAction.records.length}件のデータで上書き復元しますか？`,
      description:
        '現在この端末に保存されている履歴は、読み込んだ JSON ファイルの内容で全件上書きされます。',
      confirmLabel: '上書き復元を実行',
      tone: 'primary' as const,
    };
  })();

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="設定・データ管理"
            className="fixed inset-0 z-[60] flex items-end justify-center"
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
              className="pb-safe relative z-10 flex max-h-[90dvh] w-full max-w-[440px] flex-col rounded-t-3xl bg-white pt-2.5 shadow-2xl"
            >
              <div className="mx-auto mb-3 h-1.5 w-11 shrink-0 rounded-full bg-slate-200" />

              <div className="flex shrink-0 items-center justify-between px-5 pb-3">
                <div className="flex items-center gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <Settings className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      設定・データ管理
                    </h2>
                    <p className="text-xs font-medium text-slate-500">
                      スクショ AI 解析 / 保存件数：{records.length}件
                    </p>
                  </div>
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

              <div className="flex-1 space-y-5 overflow-y-auto px-5 pb-5">
                {/* スクショ AI 解析（Gemini API キー設定） */}
                <section className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50/70 to-sky-50/50 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <KeyRound className="h-4 w-4 shrink-0 text-indigo-600" />
                      <h3 className="text-sm font-extrabold text-indigo-950">
                        スクショ AI 解析（Gemini API）
                      </h3>
                    </div>
                    {connectionMode === 'worker' ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" />
                        Worker接続済
                      </span>
                    ) : hasSavedApiKey ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" />
                        AI解析 ON
                      </span>
                    ) : (
                      <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-800">
                        デモモード
                      </span>
                    )}
                  </div>

                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">
                    Google AI Studio の無料 API
                    キーを設定すると、即PAT・テレボート・払戻一覧の実スクショを AI
                    で自動読み取りできます。
                  </p>

                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-indigo-200 bg-white px-3 text-xs font-bold text-indigo-700 hover:bg-indigo-50"
                  >
                    Google AI Studio で無料キーを取得
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>

                  {connectionMode === 'worker' ? (
                    <p className="mt-2.5 rounded-xl bg-white/80 p-2.5 text-[11px] font-medium text-emerald-700">
                      Cloudflare Workers プロキシ（VITE_OCR_WORKER_URL）が設定済みのため、端末側キーなしで実スクショ解析が動作します。
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2.5">
                      <div>
                        <label
                          htmlFor="gemini-api-key-input"
                          className="mb-1 block text-[11px] font-bold text-slate-700"
                        >
                          Gemini API キー
                        </label>
                        <div className="relative">
                          <input
                            id="gemini-api-key-input"
                            type={showApiKey ? 'text' : 'password'}
                            value={apiKeyInput}
                            onChange={(e) => setApiKeyInput(e.target.value)}
                            placeholder="AIza... または認証キーを貼り付け"
                            autoComplete="off"
                            spellCheck={false}
                            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pl-3 pr-11 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowApiKey((prev) => !prev)}
                            aria-label={showApiKey ? 'API キーを隠す' : 'API キーを表示'}
                            className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                          >
                            {showApiKey ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="gemini-model-select"
                          className="mb-1 block text-[11px] font-bold text-slate-700"
                        >
                          使用モデル
                        </label>
                        <select
                          id="gemini-model-select"
                          value={selectedModel}
                          onChange={(e) => handleModelChange(e.target.value)}
                          className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 focus:border-indigo-500 focus:outline-none"
                        >
                          {!GEMINI_MODEL_OPTIONS.some((opt) => opt.id === selectedModel) && (
                            <option value={selectedModel}>{selectedModel}（自動検出）</option>
                          )}
                          {GEMINI_MODEL_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={handleSaveApiKey}
                          className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-xs font-extrabold text-white shadow-xs transition-transform active:scale-[0.98]"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          保存
                        </button>
                        <button
                          type="button"
                          disabled={testState.status === 'testing'}
                          onClick={() => void handleTestConnection()}
                          className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 text-xs font-extrabold text-indigo-700 hover:bg-indigo-50 active:scale-[0.98] disabled:opacity-60"
                        >
                          {testState.status === 'testing' ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <PlugZap className="h-3.5 w-3.5" />
                          )}
                          {testState.status === 'testing' ? '確認中...' : '接続テスト'}
                        </button>
                        {hasSavedApiKey && (
                          <button
                            type="button"
                            onClick={handleClearApiKey}
                            className="flex min-h-[44px] items-center justify-center rounded-xl border border-rose-200 bg-white px-3 text-xs font-bold text-rose-600 hover:bg-rose-50 active:scale-[0.98]"
                          >
                            解除
                          </button>
                        )}
                      </div>

                      {testState.status === 'ok' && (
                        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-bold leading-relaxed text-emerald-800">
                          {testState.message}
                        </p>
                      )}
                      {testState.status === 'error' && (
                        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-bold leading-relaxed text-rose-700">
                          {testState.message}
                        </p>
                      )}

                      <p className="text-[10px] leading-relaxed text-slate-500">
                        ※ キーはこの端末のブラウザ内（localStorage）のみに保存され、JSON
                        バックアップファイルには含まれません。
                      </p>
                    </div>
                  )}
                </section>

                {/* データ管理・バックアップ */}
                <section>
                  <div className="mb-2.5 flex items-center gap-1.5">
                    <Database className="h-4 w-4 text-slate-600" />
                    <h3 className="text-sm font-extrabold text-slate-900">
                      データ管理・バックアップ
                    </h3>
                  </div>

                  <p className="rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
                    収支データはこの端末のブラウザ内（IndexedDB）に保存されています。アプリ標準のバックアップ
                    JSON のほか、JRA・地方競馬の「明細」形式 JSON
                    も自動で変換して読み込めます。
                  </p>

                  <div className="mt-3 space-y-2.5">
                    <button
                      type="button"
                      onClick={handleExport}
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 px-4 text-sm font-bold text-white transition-transform active:scale-[0.98]"
                    >
                      <Download className="h-4 w-4" />
                      JSON バックアップを書き出す
                    </button>

                    <label className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 text-sm font-bold text-emerald-800 hover:bg-emerald-100/70 active:scale-[0.98]">
                      <PlusCircle className="h-4 w-4 text-emerald-600" />
                      <span>JSON から追加インポート（既存を保持）</span>
                      <input
                        type="file"
                        accept=".json,application/json"
                        onChange={(e) => void handleFileChange(e, 'merge')}
                        className="sr-only"
                      />
                    </label>

                    <label className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-800 hover:bg-slate-50 active:scale-[0.98]">
                      <Upload className="h-4 w-4 text-indigo-600" />
                      <span>JSON から全件上書き復元</span>
                      <input
                        type="file"
                        accept=".json,application/json"
                        onChange={(e) => void handleFileChange(e, 'import')}
                        className="sr-only"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => setPendingAction({ type: 'sample' })}
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-indigo-200 bg-indigo-50/70 px-4 text-sm font-bold text-indigo-700 hover:bg-indigo-100/70 active:scale-[0.98]"
                    >
                      <Sparkles className="h-4 w-4" />
                      デモ用サンプルデータを投入
                    </button>

                    <button
                      type="button"
                      onClick={() => setPendingAction({ type: 'clear' })}
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50/70 px-4 text-sm font-bold text-rose-600 hover:bg-rose-100/70 active:scale-[0.98]"
                    >
                      <Trash2 className="h-4 w-4" />
                      すべてのデータを初期化
                    </button>
                  </div>
                </section>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <ConfirmModal
        isOpen={confirmConfig !== null}
        title={confirmConfig?.title ?? ''}
        description={confirmConfig?.description ?? ''}
        confirmLabel={confirmConfig?.confirmLabel}
        tone={confirmConfig?.tone}
        onConfirm={() => void handleConfirmAction()}
        onCancel={() => setPendingAction(null)}
      />
    </>
  );
}
