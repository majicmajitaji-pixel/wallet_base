import { getBetTypeDefinition } from '../constants/betTypes';
import type { SportType, Ticket } from '../types/bet';

/** 買い目展開モード */
export type ExpandMode = 'box' | 'nagashi' | 'formation';

/** BOX 展開パラメータ */
export interface BoxExpandParams {
  mode: 'box';
  betType: string;
  sport?: SportType;
  numbers: number[];
  /** 1点あたりの購入額（円） */
  stakePerTicket: number;
  /** 枠連などで同一番号のゾロ目を含めるか（デフォルト false） */
  includeSameNumber?: boolean;
}

/** 1着・軸流し展開パラメータ */
export interface NagashiExpandParams {
  mode: 'nagashi';
  betType: string;
  sport?: SportType;
  /** 軸となる番号配列（1着軸は1件、3連単/3連複の2頭軸は2件） */
  axis: number[];
  /** 相手となる番号配列 */
  opponents: number[];
  /** 1点あたりの購入額（円） */
  stakePerTicket: number;
  /** マルチ展開するか（順序あり賭式のみ有効、デフォルト false） */
  multi?: boolean;
}

/** フォーメーション展開パラメータ */
export interface FormationExpandParams {
  mode: 'formation';
  betType: string;
  sport?: SportType;
  /** 各着順（1着・2着・3着…）の候補番号配列 */
  slots: number[][];
  /** 1点あたりの購入額（円） */
  stakePerTicket: number;
}

export type ExpandTicketsParams =
  | BoxExpandParams
  | NagashiExpandParams
  | FormationExpandParams;

/** 番号を2桁ゼロ埋め文字列に正規化（例: 7 -> "07"） */
export function formatTicketNumber(num: number): string {
  return String(num).padStart(2, '0');
}

/**
 * 番号配列を賭式のルールに従って正規化文字列へ変換する
 * - 1頭/1艇（単勝・複勝）: "07"
 * - 順不同: 昇順ハイフン区切り（例: "01-03-07"）
 * - 順序あり: 矢印区切り（例: "01>03>07"）
 */
export function normalizeCombination(numbers: readonly number[], ordered: boolean): string {
  if (numbers.length === 0) return '';
  if (numbers.length === 1) {
    return formatTicketNumber(numbers[0]);
  }
  if (ordered) {
    return numbers.map(formatTicketNumber).join('>');
  }
  return [...numbers]
    .sort((a, b) => a - b)
    .map(formatTicketNumber)
    .join('-');
}

/** 正の整数のみ抽出し、重複排除＋昇順ソートする */
function sanitizeUniqueSorted(numbers: readonly number[], maxNumber?: number): number[] {
  const valid = numbers.filter(
    (n) => Number.isInteger(n) && n >= 1 && (maxNumber === undefined || n <= maxNumber),
  );
  return Array.from(new Set(valid)).sort((a, b) => a - b);
}

/** 正の整数のみ抽出し、入力順を保ったまま重複排除する（軸順の維持用） */
function sanitizeUniquePreserveOrder(numbers: readonly number[], maxNumber?: number): number[] {
  const seen = new Set<number>();
  const result: number[] = [];
  for (const n of numbers) {
    if (
      Number.isInteger(n) &&
      n >= 1 &&
      (maxNumber === undefined || n <= maxNumber) &&
      !seen.has(n)
    ) {
      seen.add(n);
      result.push(n);
    }
  }
  return result;
}

/** 重複を排除し、文字列辞書順で安定ソートする */
function dedupeAndSortCombinations(combinations: string[]): string[] {
  return Array.from(new Set(combinations)).sort();
}

/** 配列の全順列を生成する（長さ 2〜3 用） */
function permuteAll(nums: number[]): number[][] {
  if (nums.length <= 1) return [nums];
  const result: number[][] = [];
  for (let i = 0; i < nums.length; i++) {
    const current = nums[i];
    const rest = [...nums.slice(0, i), ...nums.slice(i + 1)];
    for (const perm of permuteAll(rest)) {
      result.push([current, ...perm]);
    }
  }
  return result;
}

/**
 * BOX 展開（純粋関数）
 * 選択した番号集合から賭式に応じたすべての組み合わせ・順列を返す
 */
export function expandBox(
  betType: string,
  numbers: readonly number[],
  options?: { sport?: SportType; includeSameNumber?: boolean },
): string[] {
  const def = getBetTypeDefinition(betType, options?.sport);
  if (!def) return [];

  const sorted = sanitizeUniqueSorted(numbers, def.maxNumber);
  if (sorted.length === 0) return [];

  // 単勝・複勝（1頭/1艇）
  if (def.pickCount === 1) {
    return sorted.map((n) => normalizeCombination([n], false));
  }

  const allowSame = Boolean(options?.includeSameNumber && def.allowDuplicate);

  // 2頭/2艇系（枠連・馬連・ワイド・馬単・2連単・2連複・拡連複）
  if (def.pickCount === 2) {
    const combos: string[] = [];
    if (def.ordered) {
      for (const a of sorted) {
        for (const b of sorted) {
          if (!allowSame && a === b) continue;
          combos.push(normalizeCombination([a, b], true));
        }
      }
    } else {
      for (let i = 0; i < sorted.length; i++) {
        const startJ = allowSame ? i : i + 1;
        for (let j = startJ; j < sorted.length; j++) {
          combos.push(normalizeCombination([sorted[i], sorted[j]], false));
        }
      }
    }
    return dedupeAndSortCombinations(combos);
  }

  // 3頭/3艇系（3連複・3連単）
  if (def.pickCount === 3) {
    if (sorted.length < 3) return [];
    const combos: string[] = [];
    if (def.ordered) {
      for (const a of sorted) {
        for (const b of sorted) {
          if (a === b) continue;
          for (const c of sorted) {
            if (c === a || c === b) continue;
            combos.push(normalizeCombination([a, b, c], true));
          }
        }
      }
    } else {
      for (let i = 0; i < sorted.length; i++) {
        for (let j = i + 1; j < sorted.length; j++) {
          for (let k = j + 1; k < sorted.length; k++) {
            combos.push(normalizeCombination([sorted[i], sorted[j], sorted[k]], false));
          }
        }
      }
    }
    return dedupeAndSortCombinations(combos);
  }

  // WIN5 などは BOX 非対応
  return [];
}

/**
 * 1着・軸流し展開（純粋関数）
 * - 2頭系: 軸（複数可）× 相手（順序ありは 1着軸→相手、multi: true で裏表展開）
 * - 3頭系（軸1頭）: 軸1頭 × 相手2頭（3連単は 1着軸固定、multi: true で全着順展開）
 * - 3頭系（軸2頭）: 軸2頭 × 相手1頭（3連単は 1・2着軸固定、multi: true で全着順展開）
 */
export function expandNagashi(
  betType: string,
  axis: readonly number[],
  opponents: readonly number[],
  options?: { sport?: SportType; multi?: boolean },
): string[] {
  const def = getBetTypeDefinition(betType, options?.sport);
  if (!def) return [];

  const cleanAxis = sanitizeUniquePreserveOrder(axis, def.maxNumber);
  const cleanOpponents = sanitizeUniqueSorted(opponents, def.maxNumber);

  // 単勝・複勝は選択番号をそのまま展開
  if (def.pickCount === 1) {
    const merged = sanitizeUniqueSorted([...cleanAxis, ...cleanOpponents], def.maxNumber);
    return merged.map((n) => normalizeCombination([n], false));
  }

  if (cleanAxis.length === 0 || cleanOpponents.length === 0) return [];

  const isMulti = Boolean(options?.multi && def.ordered);

  // 2頭/2艇系
  if (def.pickCount === 2) {
    const combos: string[] = [];
    for (const a of cleanAxis) {
      for (const o of cleanOpponents) {
        if (!def.allowDuplicate && a === o) continue;
        if (def.ordered) {
          combos.push(normalizeCombination([a, o], true));
          if (isMulti && a !== o) {
            combos.push(normalizeCombination([o, a], true));
          }
        } else {
          combos.push(normalizeCombination([a, o], false));
        }
      }
    }
    return dedupeAndSortCombinations(combos);
  }

  // 3頭/3艇系
  if (def.pickCount === 3) {
    const combos: string[] = [];

    if (cleanAxis.length === 1) {
      // 軸1頭流し
      const a = cleanAxis[0];
      const ops = cleanOpponents.filter((o) => o !== a);
      if (ops.length < 2) return [];

      if (def.ordered) {
        if (isMulti) {
          for (let i = 0; i < ops.length; i++) {
            for (let j = i + 1; j < ops.length; j++) {
              for (const perm of permuteAll([a, ops[i], ops[j]])) {
                combos.push(normalizeCombination(perm, true));
              }
            }
          }
        } else {
          for (const o1 of ops) {
            for (const o2 of ops) {
              if (o1 === o2) continue;
              combos.push(normalizeCombination([a, o1, o2], true));
            }
          }
        }
      } else {
        for (let i = 0; i < ops.length; i++) {
          for (let j = i + 1; j < ops.length; j++) {
            combos.push(normalizeCombination([a, ops[i], ops[j]], false));
          }
        }
      }
      return dedupeAndSortCombinations(combos);
    }

    if (cleanAxis.length === 2) {
      // 軸2頭流し
      const [a1, a2] = cleanAxis;
      const ops = cleanOpponents.filter((o) => o !== a1 && o !== a2);
      if (ops.length < 1) return [];

      for (const o of ops) {
        if (def.ordered) {
          if (isMulti) {
            for (const perm of permuteAll([a1, a2, o])) {
              combos.push(normalizeCombination(perm, true));
            }
          } else {
            combos.push(normalizeCombination([a1, a2, o], true));
          }
        } else {
          combos.push(normalizeCombination([a1, a2, o], false));
        }
      }
      return dedupeAndSortCombinations(combos);
    }
  }

  return [];
}

/**
 * フォーメーション展開（純粋関数）
 * 各着順スロットの直積から有効な組み合わせを生成し、重複を排除する
 */
export function expandFormation(
  betType: string,
  slots: readonly (readonly number[])[],
  options?: { sport?: SportType },
): string[] {
  const def = getBetTypeDefinition(betType, options?.sport);
  if (!def) return [];
  if (slots.length < def.pickCount) return [];

  const targetSlots = slots
    .slice(0, def.pickCount)
    .map((slot) => sanitizeUniqueSorted(slot, def.maxNumber));

  if (targetSlots.some((slot) => slot.length === 0)) {
    return [];
  }

  const combos: string[] = [];

  const walk = (depth: number, picked: number[]) => {
    if (depth === def.pickCount) {
      combos.push(normalizeCombination(picked, def.ordered));
      return;
    }
    for (const num of targetSlots[depth]) {
      if (!def.allowDuplicate && picked.includes(num)) continue;
      picked.push(num);
      walk(depth + 1, picked);
      picked.pop();
    }
  };

  walk(0, []);
  return dedupeAndSortCombinations(combos);
}

/**
 * 統合エントリポイント：選択条件から展開済み Ticket 配列を生成する（純粋関数）
 */
export function expandTickets(params: ExpandTicketsParams): Ticket[] {
  const safeStake =
    Number.isFinite(params.stakePerTicket) && params.stakePerTicket >= 0
      ? Math.floor(params.stakePerTicket)
      : 0;

  let combinations: string[] = [];
  switch (params.mode) {
    case 'box':
      combinations = expandBox(params.betType, params.numbers, {
        sport: params.sport,
        includeSameNumber: params.includeSameNumber,
      });
      break;
    case 'nagashi':
      combinations = expandNagashi(params.betType, params.axis, params.opponents, {
        sport: params.sport,
        multi: params.multi,
      });
      break;
    case 'formation':
      combinations = expandFormation(params.betType, params.slots, {
        sport: params.sport,
      });
      break;
  }

  return combinations.map((combination) => ({
    betType: params.betType,
    combination,
    stake: safeStake,
    payout: null,
  }));
}

/** 買い目配列の総投資額（円）を算出する */
export function calcTicketsTotalStake(tickets: readonly Ticket[]): number {
  return tickets.reduce((sum, ticket) => sum + (ticket.stake > 0 ? ticket.stake : 0), 0);
}
