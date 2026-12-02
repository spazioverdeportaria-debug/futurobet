import React from 'react';
import {
  Layers,
  Trophy,
  Crown,
  Headphones,
  Flame,
  Tv,
  Bomb,
  Gamepad2,
  Gift,
  LayoutGrid,
  Zap,
  ShieldCheck,
  Sparkles,
  ArrowDownCircle,
  ArrowUpCircle,
} from 'lucide-react';
import { NavTab } from './BottomNav';
import { GAMES_CATALOG } from '../data/gamesConfig';

interface DesktopSidebarProps {
  currentTab: NavTab;
  selectedCategory: string;
  onTabChange: (tab: NavTab) => void;
  onSelectCategory: (category: string) => void;
  onOpenDeposit: () => void;
  onOpenWithdraw: () => void;
  onOpenWheel: () => void;
}

export default function DesktopSidebar({
  currentTab,
  selectedCategory,
  onTabChange,
  onSelectCategory,
  onOpenDeposit,
  onOpenWithdraw,
  onOpenWheel,
}: DesktopSidebarProps) {
  const mainNav: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'cassino', label: 'Cassino', icon: Layers },
    { id: 'futebol', label: 'Apostas Esportivas', icon: Trophy },
    { id: 'promocoes', label: 'Convide & Ganhe', icon: Crown },
    { id: 'suporte', label: 'Suporte 24h', icon: Headphones },
  ];

  const categories = [
    { id: 'Todos', label: 'Todos os Jogos', count: GAMES_CATALOG.length, icon: LayoutGrid },
    { id: 'Slots', label: 'Slots PG', count: GAMES_CATALOG.filter((g) => g.category === 'Slots').length, icon: Flame },
    { id: 'Ao Vivo', label: 'Cassino Ao Vivo', count: GAMES_CATALOG.filter((g) => g.category === 'Ao Vivo').length, icon: Tv },
    { id: 'Mines', label: 'Crash & Mines', count: GAMES_CATALOG.filter((g) => g.category === 'Mines').length, icon: Bomb },
    { id: 'Novos', label: 'Lançamentos', count: GAMES_CATALOG.filter((g) => g.badge === 'NOVO').length, icon: Gamepad2 },
    { id: 'Bônus', label: 'Promoções', count: null, icon: Gift },
  ];

  return (
    <aside className="hidden lg:flex flex-col w-60 xl:w-64 shrink-0 bg-[#070b15] border-r border-[#131d33] sticky top-[60px] h-[calc(100vh-60px)] overflow-y-auto no-scrollbar select-none">
      <div className="p-4 space-y-6 flex-1">
        {/* Quick Wallet Actions */}
        <div className="space-y-2">
          <button
            onClick={onOpenDeposit}
            className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-300 hover:brightness-105 text-[#0a0702] font-black text-xs uppercase tracking-wider shadow-[0_0_20px_rgba(251,191,36,0.28)] flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer whitespace-nowrap"
          >
            <ArrowDownCircle className="w-4 h-4 stroke-[2.5]" />
            <span>Depositar PIX</span>
          </button>
          <button
            onClick={onOpenWithdraw}
            className="w-full py-2 px-4 rounded-xl bg-[#0c1426] hover:bg-[#131f38] border border-[#1b2944] text-slate-200 hover:text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowUpCircle className="w-4 h-4 text-emerald-400" />
            <span>Solicitar Saque</span>
          </button>
        </div>

        {/* Main Sections */}
        <div className="space-y-1">
          <div className="px-2.5 pb-1 text-[11px] font-bold text-slate-500 tracking-wide">
            Navegação
          </div>
          {mainNav.map((item) => {
            const Icon = item.icon;
            const isActive = currentTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onTabChange(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-amber-400/15 text-amber-300 border border-amber-400/35 shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-[#0d1527] border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-amber-400' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Casino Categories */}
        <div className="space-y-1 pt-2 border-t border-[#131d33]">
          <div className="px-2.5 pb-1 text-[11px] font-bold text-slate-500 tracking-wide">
            Categorias do Cassino
          </div>
          {categories.map((cat) => {
            const Icon = cat.icon;
            const isActive = currentTab === 'cassino' && selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => {
                  onTabChange('cassino');
                  onSelectCategory(cat.id);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-[#121d33] text-white border border-[#233559]'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-[#0c1322] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-amber-400' : 'text-slate-500'}`} />
                  <span className="truncate">{cat.label}</span>
                </span>
                {cat.count !== null && cat.count > 0 && (
                  <span className="text-[11px] font-mono tabular-nums text-slate-500">
                    {cat.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Roleta Shortcut */}
        <div className="pt-2 border-t border-[#131d33]">
          <button
            onClick={onOpenWheel}
            className="w-full p-3 rounded-xl bg-gradient-to-br from-[#0b1736] to-[#060d20] border border-amber-500/35 hover:border-amber-400 text-left transition-all cursor-pointer group space-y-1"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                Roleta de Prêmios
              </span>
              <Zap className="w-3.5 h-3.5 text-amber-400 group-hover:scale-110 transition-transform" />
            </div>
            <p className="text-[11px] text-slate-400 leading-snug">
              Gire por R$ 2,50 e concorra a iPhones e PIX na hora.
            </p>
          </button>
        </div>
      </div>

      {/* Sidebar Compliance Footer */}
      <div className="p-4 border-t border-[#131d33] text-[11px] text-slate-500 space-y-1.5">
        <div className="flex items-center gap-1.5 text-slate-400 font-semibold">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>PIX SyncPay 24h · SSL 256-Bit</span>
        </div>
        <p className="text-[10px] text-slate-600 leading-relaxed">
          +18 Anos · Jogue com responsabilidade.
        </p>
      </div>
    </aside>
  );
}
