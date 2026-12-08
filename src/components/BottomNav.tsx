import { BarChart3, CalendarDays, Home, Plus, Settings } from 'lucide-react';
import { getSportTheme } from '../constants/theme';
import type { SportFilter } from '../types/bet';

/** アプリの主要画面タブ */
export type ActiveTab = 'home' | 'calendar' | 'analytics';

interface BottomNavProps {
  activeTab: ActiveTab;
  sportFilter: SportFilter;
  onSelectTab: (tab: ActiveTab) => void;
  onOpenInput: () => void;
  onOpenDataModal: () => void;
}

/**
 * 片手親指で操作しやすい下部固定ナビゲーションバー
 * env(safe-area-inset-bottom) と最小 44x44px タップ領域に対応
 */
export function BottomNav({
  activeTab,
  sportFilter,
  onSelectTab,
  onOpenInput,
  onOpenDataModal,
}: BottomNavProps) {
  const theme = getSportTheme(sportFilter);

  const navBtnClass = (isActive: boolean) =>
    `flex min-h-[48px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-1 text-[11px] font-bold transition-colors ${
      isActive ? theme.accentText : 'text-slate-400 hover:text-slate-600'
    }`;

  return (
    <nav
      aria-label="メインナビゲーション"
      className="pb-safe fixed bottom-0 left-1/2 z-40 w-full max-w-[440px] -translate-x-1/2 border-t border-slate-200/80 bg-white/92 px-3 pt-1.5 backdrop-blur-md"
    >
      <div className="grid grid-cols-5 items-center">
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          aria-current={activeTab === 'home' ? 'page' : undefined}
          className={navBtnClass(activeTab === 'home')}
        >
          <Home className="h-5 w-5" />
          <span>ホーム</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('calendar')}
          aria-current={activeTab === 'calendar' ? 'page' : undefined}
          className={navBtnClass(activeTab === 'calendar')}
        >
          <CalendarDays className="h-5 w-5" />
          <span>カレンダー</span>
        </button>

        {/* 中央 登録アクション FAB */}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={onOpenInput}
            aria-label="買い目・収支を登録"
            style={{ backgroundImage: theme.buttonGradient }}
            className="-mt-6 flex h-14 w-14 items-center justify-center rounded-full text-white shadow-lg ring-4 ring-white transition-transform active:scale-92"
          >
            <Plus className="h-7 w-7 stroke-[2.6]" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onSelectTab('analytics')}
          aria-current={activeTab === 'analytics' ? 'page' : undefined}
          className={navBtnClass(activeTab === 'analytics')}
        >
          <BarChart3 className="h-5 w-5" />
          <span>分析</span>
        </button>

        <button
          type="button"
          onClick={onOpenDataModal}
          aria-label="設定・データ管理"
          className={navBtnClass(false)}
        >
          <Settings className="h-5 w-5" />
          <span>設定</span>
        </button>
      </div>
    </nav>
  );
}
