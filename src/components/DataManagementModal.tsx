import { AnimatePresence, motion } from 'framer-motion';
import { Database, Download, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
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
  onClearAll: () => Promise<void>;
  onNotify: (message: string, variant?: ToastVariant) => void;
}

type PendingAction =
  | { type: 'clear' }
  | { type: 'sample' }
  | { type: 'import'; records: BetRecord[] };

/**
 * データ管理・JSON バックアップ／復元・初期化モーダル
 */
export function DataManagementModal({
  isOpen,
  records,
  onClose,
  onImport,
  onClearAll,
  onNotify,
}: DataManagementModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);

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

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = parseBackupJson(text);
      if (!parsed.ok) {
        onNotify(parsed.error, 'error');
        return;
      }
      setPendingAction({ type: 'import', records: parsed.records });
    } catch {
      onNotify('ファイルの読み込みに失敗しました。', 'error');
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
    return {
      title: `${pendingAction.records.length}件のデータを復元しますか？`,
      description:
        '現在この端末に保存されている履歴は、読み込んだ JSON ファイルの内容で上書きされます。',
      confirmLabel: '復元を実行',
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
            aria-label="データ管理・バックアップ"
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

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <Database className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      データ管理・バックアップ
                    </h2>
                    <p className="text-xs font-medium text-slate-500">
                      現在の保存件数：{records.length}件（IndexedDB）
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

              <p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
                データはこの端末のブラウザ内に保存されています。機種変更やキャッシュ削除に備えて、JSON
                ファイルでの定期的な書き出し・復元が可能です。
              </p>

              <div className="mt-4 space-y-2.5">
                <button
                  type="button"
                  onClick={handleExport}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 px-4 text-sm font-bold text-white transition-transform active:scale-[0.98]"
                >
                  <Download className="h-4 w-4" />
                  JSON バックアップを書き出す
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-800 hover:bg-slate-50 active:scale-[0.98]"
                >
                  <Upload className="h-4 w-4 text-indigo-600" />
                  JSON ファイルから復元する
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => void handleFileChange(e)}
                  className="hidden"
                />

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
