import type { SportFilter } from '../types/bet';

/** 競技切替に対応する動的テーマ定義 */
export interface SportTheme {
  /** 表示ラベル */
  label: string;
  /** ヘッダーのグラデーション背景（CSS linear-gradient） */
  headerGradient: string;
  /** アクセントボタンのグラデーション背景 */
  buttonGradient: string;
  /** アクティブなナビ・ピルのテキスト色 */
  accentText: string;
  /** アクティブタブの薄い背景色 */
  accentSoftBg: string;
  /** グラフのライン色（HEX） */
  chartStroke: string;
  /** グラフの塗りつぶし色（HEX） */
  chartFill: string;
  /** リング色クラス */
  ringClass: string;
}

/** 競技フィルタごとのテーママップ */
export const SPORT_THEMES: Record<SportFilter, SportTheme> = {
  all: {
    label: 'すべて',
    headerGradient: 'linear-gradient(135deg, #4F46E5 0%, #0EA5E9 100%)',
    buttonGradient: 'linear-gradient(135deg, #4F46E5 0%, #06B6D4 100%)',
    accentText: 'text-indigo-600',
    accentSoftBg: 'bg-indigo-50',
    chartStroke: '#4F46E5',
    chartFill: '#6366F1',
    ringClass: 'ring-indigo-500',
  },
  keiba: {
    label: '競馬',
    headerGradient: 'linear-gradient(135deg, #059669 0%, #14B8A6 100%)',
    buttonGradient: 'linear-gradient(135deg, #059669 0%, #0D9488 100%)',
    accentText: 'text-emerald-600',
    accentSoftBg: 'bg-emerald-50',
    chartStroke: '#059669',
    chartFill: '#10B981',
    ringClass: 'ring-emerald-500',
  },
  kyotei: {
    label: '競艇',
    headerGradient: 'linear-gradient(135deg, #0284C7 0%, #2563EB 100%)',
    buttonGradient: 'linear-gradient(135deg, #0284C7 0%, #2563EB 100%)',
    accentText: 'text-sky-600',
    accentSoftBg: 'bg-sky-50',
    chartStroke: '#0284C7',
    chartFill: '#0EA5E9',
    ringClass: 'ring-sky-500',
  },
};

/** 現在の競技フィルタに対応するテーマを取得 */
export function getSportTheme(filter: SportFilter): SportTheme {
  return SPORT_THEMES[filter];
}
