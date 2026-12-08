import type { SportType } from '../types/bet';

/** 賭式メタ情報 */
export interface BetTypeDefinition {
  /** 賭式名 */
  name: string;
  /** 1点あたりの選択数（単勝=1, 馬連=2, 3連単=3, WIN5=5） */
  pickCount: number;
  /** 順序を区別するか（true: 矢印 ">" 区切り / false: 昇順ハイフン "-" 区切り） */
  ordered: boolean;
  /** 同一番号の重複を許容するか（枠連のゾロ目・WIN5 など） */
  allowDuplicate: boolean;
  /** マークシートで選択可能な最大番号 */
  maxNumber: number;
}

/** 競艇 1〜6 号艇の公式艇色定義 */
export interface BoatColorDefinition {
  /** 艇番（1〜6） */
  number: 1 | 2 | 3 | 4 | 5 | 6;
  /** 色名（日本語） */
  label: string;
  /** 背景色（HEX） */
  bgHex: string;
  /** 文字色（HEX） */
  textHex: string;
  /** 枠線色（HEX） */
  borderHex: string;
}

/** 競馬：賭式 9 種 */
export const KEIBA_BET_TYPES: readonly BetTypeDefinition[] = [
  { name: '単勝', pickCount: 1, ordered: false, allowDuplicate: false, maxNumber: 18 },
  { name: '複勝', pickCount: 1, ordered: false, allowDuplicate: false, maxNumber: 18 },
  { name: '枠連', pickCount: 2, ordered: false, allowDuplicate: true, maxNumber: 8 },
  { name: '馬連', pickCount: 2, ordered: false, allowDuplicate: false, maxNumber: 18 },
  { name: 'ワイド', pickCount: 2, ordered: false, allowDuplicate: false, maxNumber: 18 },
  { name: '馬単', pickCount: 2, ordered: true, allowDuplicate: false, maxNumber: 18 },
  { name: '3連複', pickCount: 3, ordered: false, allowDuplicate: false, maxNumber: 18 },
  { name: '3連単', pickCount: 3, ordered: true, allowDuplicate: false, maxNumber: 18 },
  { name: 'WIN5', pickCount: 5, ordered: true, allowDuplicate: true, maxNumber: 18 },
] as const;

/** 競艇：賭式 7 種 */
export const KYOTEI_BET_TYPES: readonly BetTypeDefinition[] = [
  { name: '単勝', pickCount: 1, ordered: false, allowDuplicate: false, maxNumber: 6 },
  { name: '複勝', pickCount: 1, ordered: false, allowDuplicate: false, maxNumber: 6 },
  { name: '2連単', pickCount: 2, ordered: true, allowDuplicate: false, maxNumber: 6 },
  { name: '2連複', pickCount: 2, ordered: false, allowDuplicate: false, maxNumber: 6 },
  { name: '拡連複', pickCount: 2, ordered: false, allowDuplicate: false, maxNumber: 6 },
  { name: '3連単', pickCount: 3, ordered: true, allowDuplicate: false, maxNumber: 6 },
  { name: '3連複', pickCount: 3, ordered: false, allowDuplicate: false, maxNumber: 6 },
] as const;

/** 競艇：1〜6 号艇の公式艇色定義（1白・2黒・3赤・4青・5黄・6緑） */
export const BOAT_COLORS: readonly BoatColorDefinition[] = [
  { number: 1, label: '白', bgHex: '#FFFFFF', textHex: '#0F172A', borderHex: '#CBD5E1' },
  { number: 2, label: '黒', bgHex: '#1E293B', textHex: '#FFFFFF', borderHex: '#0F172A' },
  { number: 3, label: '赤', bgHex: '#EF4444', textHex: '#FFFFFF', borderHex: '#DC2626' },
  { number: 4, label: '青', bgHex: '#3B82F6', textHex: '#FFFFFF', borderHex: '#2563EB' },
  { number: 5, label: '黄', bgHex: '#FACC15', textHex: '#0F172A', borderHex: '#EAB308' },
  { number: 6, label: '緑', bgHex: '#22C55E', textHex: '#FFFFFF', borderHex: '#16A34A' },
] as const;

/** 競技種別の賭式一覧を取得 */
export function getBetTypesBySport(sport: SportType): readonly BetTypeDefinition[] {
  return sport === 'keiba' ? KEIBA_BET_TYPES : KYOTEI_BET_TYPES;
}

/** 賭式名からメタ情報を取得（sport 指定がない場合は両競技から検索） */
export function getBetTypeDefinition(
  betTypeName: string,
  sport?: SportType,
): BetTypeDefinition | undefined {
  if (sport) {
    return getBetTypesBySport(sport).find((b) => b.name === betTypeName);
  }
  return (
    KEIBA_BET_TYPES.find((b) => b.name === betTypeName) ??
    KYOTEI_BET_TYPES.find((b) => b.name === betTypeName)
  );
}

/** 艇番（1〜6）から公式艇色定義を取得 */
export function getBoatColor(boatNumber: number): BoatColorDefinition | undefined {
  return BOAT_COLORS.find((c) => c.number === boatNumber);
}
