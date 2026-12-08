import { Check, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { BOAT_COLORS, getBetTypeDefinition } from '../constants/betTypes';
import type { SportType, Ticket } from '../types/bet';
import {
  calcTicketsTotalStake,
  expandTickets,
  type ExpandMode,
} from '../utils/ticketExpander';

interface MarkSheetPickerProps {
  sport: SportType;
  betType: string;
  onTicketsChange: (tickets: Ticket[]) => void;
}

const STAKE_PRESETS = [100, 200, 500, 1000] as const;

/** 配列内の番号をトグルする純粋ヘルパー */
function toggleNumber(list: number[], num: number): number[] {
  return list.includes(num) ? list.filter((n) => n !== num) : [...list, num];
}

/**
 * マークシート買い目入力コンポーネント
 * BOX / 1着・軸流し / フォーメーション に対応し、競艇は公式艇色ボタンで表示
 */
export function MarkSheetPicker({
  sport,
  betType,
  onTicketsChange,
}: MarkSheetPickerProps) {
  const def = getBetTypeDefinition(betType, sport);
  const pickCount = def?.pickCount ?? 1;
  const maxNumber = def?.maxNumber ?? (sport === 'kyotei' ? 6 : 18);
  const ordered = def?.ordered ?? false;

  const [mode, setMode] = useState<ExpandMode>('box');
  const [boxNumbers, setBoxNumbers] = useState<number[]>([]);
  const [axisNumbers, setAxisNumbers] = useState<number[]>([]);
  const [opponentNumbers, setOpponentNumbers] = useState<number[]>([]);
  const [multiNagashi, setMultiNagashi] = useState(false);
  const [formationSlots, setFormationSlots] = useState<number[][]>([[], [], []]);
  const [stakePerTicket, setStakePerTicket] = useState<number>(100);

  // 競技または賭式変更時に選択をリセット（WIN5 は自動でフォーメーションへ）
  useEffect(() => {
    setBoxNumbers([]);
    setAxisNumbers([]);
    setOpponentNumbers([]);
    setMultiNagashi(false);
    if (pickCount === 5) {
      setMode('formation');
      setFormationSlots([[], [], [], [], []]);
    } else {
      setMode('box');
      setFormationSlots([[], [], []]);
    }
  }, [sport, betType, pickCount]);

  // リアルタイムで買い目を展開
  const expandedTickets = useMemo(() => {
    if (pickCount === 1) {
      return expandTickets({
        mode: 'box',
        betType,
        sport,
        numbers: boxNumbers,
        stakePerTicket,
      });
    }
    if (mode === 'box') {
      return expandTickets({
        mode: 'box',
        betType,
        sport,
        numbers: boxNumbers,
        stakePerTicket,
      });
    }
    if (mode === 'nagashi') {
      return expandTickets({
        mode: 'nagashi',
        betType,
        sport,
        axis: axisNumbers,
        opponents: opponentNumbers,
        stakePerTicket,
        multi: multiNagashi,
      });
    }
    return expandTickets({
      mode: 'formation',
      betType,
      sport,
      slots: formationSlots.slice(0, pickCount),
      stakePerTicket,
    });
  }, [
    pickCount,
    mode,
    betType,
    sport,
    boxNumbers,
    axisNumbers,
    opponentNumbers,
    multiNagashi,
    formationSlots,
    stakePerTicket,
  ]);

  useEffect(() => {
    onTicketsChange(expandedTickets);
  }, [expandedTickets, onTicketsChange]);

  const totalStake = calcTicketsTotalStake(expandedTickets);

  const handleClear = () => {
    setBoxNumbers([]);
    setAxisNumbers([]);
    setOpponentNumbers([]);
    setFormationSlots(Array.from({ length: Math.max(3, pickCount) }, () => []));
  };

  /** 番号グリッドを描画（競艇: 1〜6号艇公式艇色 / 競馬: 1〜18番 or 1〜8枠） */
  const renderNumberGrid = (
    selected: number[],
    onToggle: (num: number) => void,
    disabledSet?: Set<number>,
  ) => {
    if (sport === 'kyotei') {
      return (
        <div className="grid grid-cols-6 gap-2">
          {BOAT_COLORS.map((boat) => {
            const isSelected = selected.includes(boat.number);
            const isDisabled = disabledSet?.has(boat.number) ?? false;
            return (
              <button
                key={boat.number}
                type="button"
                disabled={isDisabled}
                onClick={() => onToggle(boat.number)}
                style={{
                  backgroundColor: boat.bgHex,
                  color: boat.textHex,
                  borderColor: isSelected ? '#0F172A' : boat.borderHex,
                }}
                className={`relative flex min-h-[48px] flex-col items-center justify-center rounded-xl border-2 text-base font-black transition-transform active:scale-95 ${
                  isSelected
                    ? 'ring-2 ring-sky-500 ring-offset-2 shadow-md'
                    : 'opacity-85 hover:opacity-100'
                } ${isDisabled ? 'cursor-not-allowed opacity-30' : ''}`}
              >
                <span>{boat.number}</span>
                <span className="text-[9px] font-bold opacity-80">{boat.label}</span>
                {isSelected && (
                  <span className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-sky-600 text-white shadow">
                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      );
    }

    const numbers = Array.from({ length: maxNumber }, (_, idx) => idx + 1);
    return (
      <div className="grid grid-cols-6 gap-1.5">
        {numbers.map((num) => {
          const isSelected = selected.includes(num);
          const isDisabled = disabledSet?.has(num) ?? false;
          return (
            <button
              key={num}
              type="button"
              disabled={isDisabled}
              onClick={() => onToggle(num)}
              className={`min-h-[44px] rounded-xl border text-sm font-bold tabular-nums transition-all active:scale-95 ${
                isSelected
                  ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              } ${isDisabled ? 'cursor-not-allowed opacity-30' : ''}`}
            >
              {num}
            </button>
          );
        })}
      </div>
    );
  };

  const slotLabels =
    pickCount === 5
      ? ['1R目', '2R目', '3R目', '4R目', '5R目']
      : ordered
        ? ['1着候補', '2着候補', '3着候補']
        : ['1頭目', '2頭目', '3頭目'];

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
      {/* 展開方式タブ（単勝・複勝・WIN5 以外で表示） */}
      {pickCount >= 2 && pickCount <= 3 && (
        <div className="flex items-center justify-between gap-2">
          <div className="grid flex-1 grid-cols-3 gap-1 rounded-xl bg-slate-200/70 p-1">
            {(
              [
                { id: 'box', label: 'BOX' },
                { id: 'nagashi', label: '1着/軸流し' },
                { id: 'formation', label: 'フォーメーション' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className={`min-h-[36px] rounded-lg px-2 text-xs font-bold transition-colors ${
                  mode === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleClear}
            className="flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-500 hover:bg-slate-200/60 hover:text-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            クリア
          </button>
        </div>
      )}

      {(pickCount === 1 || pickCount === 5) && (
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-600">
            {pickCount === 1
              ? `${sport === 'kyotei' ? '艇番' : '馬番'}をタップ選択`
              : 'WIN5 各レースの勝馬を選択'}
          </span>
          <button
            type="button"
            onClick={handleClear}
            className="flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-500 hover:bg-slate-200/60"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            選択クリア
          </button>
        </div>
      )}

      {/* 番号選択エリア */}
      {(pickCount === 1 || mode === 'box') && (
        <div>
          {renderNumberGrid(boxNumbers, (n) => setBoxNumbers((prev) => toggleNumber(prev, n)))}
        </div>
      )}

      {pickCount >= 2 && pickCount <= 3 && mode === 'nagashi' && (
        <div className="space-y-3">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">
                {ordered
                  ? pickCount === 3
                    ? '1着（または1・2着）軸'
                    : '1着軸'
                  : pickCount === 3
                    ? '軸（1〜2頭まで）'
                    : '軸'}
              </span>
              {ordered && (
                <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-600">
                  <input
                    type="checkbox"
                    checked={multiNagashi}
                    onChange={(e) => setMultiNagashi(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-indigo-600"
                  />
                  マルチ
                </label>
              )}
            </div>
            {renderNumberGrid(axisNumbers, (n) => {
              const maxAxis = pickCount === 3 ? 2 : 1;
              setAxisNumbers((prev) => {
                if (prev.includes(n)) return prev.filter((x) => x !== n);
                if (prev.length >= maxAxis) {
                  return [...prev.slice(1), n];
                }
                return [...prev, n];
              });
              // 軸に選んだ番号は相手から自動除外（枠連以外）
              if (!def?.allowDuplicate) {
                setOpponentNumbers((prev) => prev.filter((x) => x !== n));
              }
            })}
          </div>

          <div>
            <p className="mb-1.5 text-xs font-bold text-slate-700">相手（ヒモ）</p>
            {renderNumberGrid(
              opponentNumbers,
              (n) => setOpponentNumbers((prev) => toggleNumber(prev, n)),
              def?.allowDuplicate ? undefined : new Set(axisNumbers),
            )}
          </div>
        </div>
      )}

      {pickCount >= 2 && mode === 'formation' && (
        <div className="space-y-3">
          {Array.from({ length: pickCount }, (_, slotIdx) => (
            <div key={slotIdx}>
              <p className="mb-1.5 text-xs font-bold text-slate-700">
                {slotLabels[slotIdx] ?? `${slotIdx + 1}列目`}
              </p>
              {renderNumberGrid(formationSlots[slotIdx] ?? [], (n) => {
                setFormationSlots((prev) =>
                  prev.map((slot, idx) => (idx === slotIdx ? toggleNumber(slot, n) : slot)),
                );
              })}
            </div>
          ))}
        </div>
      )}

      {/* 1点あたり金額設定 */}
      <div className="border-t border-slate-200/80 pt-3">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-xs font-bold text-slate-600">1点あたり購入額</span>
          <div className="flex items-center gap-1">
            <span className="text-xs font-bold text-slate-400">¥</span>
            <input
              type="number"
              min={100}
              step={100}
              inputMode="numeric"
              value={stakePerTicket}
              onChange={(e) => {
                const v = Number(e.target.value);
                setStakePerTicket(Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
              }}
              aria-label="1点あたり購入額"
              className="tabular-nums w-24 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-right text-sm font-bold text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {STAKE_PRESETS.map((amount) => (
            <button
              key={amount}
              type="button"
              onClick={() => setStakePerTicket(amount)}
              className={`min-h-[38px] rounded-lg border text-xs font-bold tabular-nums transition-colors ${
                stakePerTicket === amount
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              ¥{amount.toLocaleString('ja-JP')}
            </button>
          ))}
        </div>
      </div>

      {/* 展開結果プレビュー */}
      <div className="rounded-xl bg-white p-3 border border-slate-200/80">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-600">展開された買い目</span>
          <span className="tabular-nums text-sm font-extrabold text-slate-900">
            {expandedTickets.length}点・¥{totalStake.toLocaleString('ja-JP')}
          </span>
        </div>

        {expandedTickets.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {expandedTickets.slice(0, 24).map((ticket) => (
              <span
                key={ticket.combination}
                className="tabular-nums rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700"
              >
                {ticket.combination}
              </span>
            ))}
            {expandedTickets.length > 24 && (
              <span className="rounded-md bg-slate-200/70 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                ほか +{expandedTickets.length - 24}点
              </span>
            )}
          </div>
        ) : (
          <p className="mt-1.5 text-xs text-slate-400">
            番号を選択すると自動で買い目が展開されます
          </p>
        )}
      </div>
    </div>
  );
}
