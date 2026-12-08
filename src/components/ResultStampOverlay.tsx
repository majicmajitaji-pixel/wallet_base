import confetti from 'canvas-confetti';
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect } from 'react';
import type { ResultStatus } from '../types/bet';

export interface StampTriggerEvent {
  /** 一意な発火 ID */
  id: number;
  /** 判定区分（的中 / トリガミ / ハズレ） */
  status: Exclude<ResultStatus, 'pending'>;
  /** 純収支（円） */
  netProfit: number;
  /** 払戻額（円） */
  payout: number;
  /** レース見出し（例: 東京 11R） */
  raceLabel?: string;
}

interface ResultStampOverlayProps {
  event: StampTriggerEvent | null;
  onComplete: () => void;
}

/**
 * 精算確定・自動照合時に画面中央へハンコを押印するフルスクリーン演出オーバーレイ
 * 約 1.55 秒で自動消去、画面タップで即スキップ可能
 */
export function ResultStampOverlay({ event, onComplete }: ResultStampOverlayProps) {
  useEffect(() => {
    if (!event) return;

    // 的中時は紙吹雪（canvas-confetti）を発火
    if (event.status === 'hit') {
      try {
        confetti({
          particleCount: 70,
          spread: 72,
          origin: { y: 0.56 },
          colors: ['#EF4444', '#F59E0B', '#10B981', '#0EA5E9', '#6366F1'],
          disableForReducedMotion: true,
        });
      } catch {
        // ヘッドレス環境などで canvas が無効な場合は安全に無視
      }
    }

    const timer = window.setTimeout(() => {
      onComplete();
    }, 1550);

    return () => {
      window.clearTimeout(timer);
    };
  }, [event, onComplete]);

  return (
    <AnimatePresence>
      {event && (
        <motion.div
          key={event.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onComplete}
          role="status"
          aria-live="assertive"
          className="fixed inset-0 z-[80] flex cursor-pointer items-center justify-center bg-slate-900/35 px-6 backdrop-blur-[2px]"
        >
          {/* 的中時のライトフラッシュ */}
          {event.status === 'hit' && (
            <motion.div
              initial={{ opacity: 0.85 }}
              animate={{ opacity: 0 }}
              transition={{ duration: 0.45, ease: 'easeOut' }}
              className="pointer-events-none absolute inset-0 bg-white"
            />
          )}

          {/* 中央カード（ハズレ時は軽く左右に1回シェイク） */}
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={
              event.status === 'miss'
                ? { opacity: 1, scale: 1, x: [0, -10, 10, -5, 5, 0] }
                : { opacity: 1, scale: 1, x: 0 }
            }
            exit={{ opacity: 0, scale: 0.92 }}
            transition={
              event.status === 'miss'
                ? {
                    opacity: { duration: 0.16 },
                    scale: { duration: 0.16 },
                    x: { delay: 0.14, duration: 0.34, ease: 'easeInOut' },
                  }
                : { duration: 0.2 }
            }
            className="relative flex w-full max-w-[320px] flex-col items-center rounded-3xl bg-white/95 px-6 py-8 text-center shadow-2xl"
          >
            {event.raceLabel && (
              <p className="mb-3 text-xs font-semibold tracking-wide text-slate-500">
                {event.raceLabel}
              </p>
            )}

            {/* 的中!!（朱赤二重枠・scale 3.0 -> 0.9 -> 1.0 / rotate -12deg） */}
            {event.status === 'hit' && (
              <motion.div
                initial={{ opacity: 0, scale: 3.0, rotate: -22 }}
                animate={{
                  opacity: 1,
                  scale: [3.0, 0.9, 1.0],
                  rotate: -12,
                }}
                transition={{
                  duration: 0.42,
                  times: [0, 0.72, 1],
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="relative my-2 select-none rounded-2xl border-[4px] border-red-600 bg-red-50/90 p-1.5 shadow-lg"
              >
                <div className="rounded-xl border-2 border-red-600/80 px-7 py-3">
                  <div className="text-3xl font-black tracking-widest text-red-600">
                    的中!!
                  </div>
                  <div className="mt-0.5 text-xs font-extrabold tracking-[0.35em] text-red-500">
                    HIT
                  </div>
                </div>
              </motion.div>
            )}

            {/* トリガミ（アンバー枠・ポコンと押印） */}
            {event.status === 'torigami' && (
              <motion.div
                initial={{ opacity: 0, scale: 2.1, rotate: -14 }}
                animate={{
                  opacity: 1,
                  scale: [2.1, 0.92, 1.0],
                  rotate: -6,
                }}
                transition={{
                  duration: 0.38,
                  times: [0, 0.7, 1],
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="my-2 select-none rounded-2xl border-[3px] border-amber-500 bg-amber-50/90 px-7 py-3.5 shadow-md"
              >
                <div className="text-2xl font-black tracking-wider text-amber-600">
                  トリガミ
                </div>
                <div className="mt-0.5 text-[11px] font-bold tracking-[0.22em] text-amber-500">
                  TORIGAMI
                </div>
              </motion.div>
            )}

            {/* ハズレ（ブルーグレー・rotate 10deg） */}
            {event.status === 'miss' && (
              <motion.div
                initial={{ opacity: 0, scale: 2.2, rotate: 18 }}
                animate={{
                  opacity: 1,
                  scale: [2.2, 0.94, 1.0],
                  rotate: 10,
                }}
                transition={{
                  duration: 0.36,
                  times: [0, 0.72, 1],
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="my-2 select-none rounded-2xl border-[3px] border-slate-500 bg-slate-100/95 px-8 py-3.5 shadow-md"
              >
                <div className="text-2xl font-black tracking-widest text-slate-600">
                  ハズレ
                </div>
                <div className="mt-0.5 text-xs font-bold tracking-[0.32em] text-slate-400">
                  MISS
                </div>
              </motion.div>
            )}

            {/* 払戻・収支サマリー */}
            <div className="mt-4">
              <p className="text-xs font-medium text-slate-500">
                払戻 ¥{event.payout.toLocaleString('ja-JP')}
              </p>
              <p
                className={`tabular-nums mt-0.5 text-xl font-extrabold ${
                  event.netProfit > 0
                    ? 'text-emerald-600'
                    : event.netProfit < 0
                      ? 'text-rose-600'
                      : 'text-slate-700'
                }`}
              >
                {event.netProfit >= 0 ? '+' : '-'}¥
                {Math.abs(event.netProfit).toLocaleString('ja-JP')}
              </p>
            </div>

            <p className="mt-3 text-[11px] text-slate-400">タップしてスキップ</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
