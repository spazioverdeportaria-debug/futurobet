import React from 'react';
import { Flame, Gamepad2, Tv, Bomb, Gift, LayoutGrid, Search, X } from 'lucide-react';

interface CategoryNavProps {
  selectedCategory: string;
  onSelectCategory: (category: string) => void;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
}

export default function CategoryNav({
  selectedCategory,
  onSelectCategory,
  searchQuery = '',
  onSearchChange,
}: CategoryNavProps) {
  const categories = [
    { id: 'Todos', label: 'Todos os Jogos', icon: LayoutGrid },
    { id: 'Slots', label: 'Slots PG', icon: Flame },
    { id: 'Ao Vivo', label: 'Cassino Ao Vivo', icon: Tv },
    { id: 'Mines', label: 'Crash & Mines', icon: Bomb },
    { id: 'Novos', label: 'Lançamentos', icon: Gamepad2 },
    { id: 'Bônus', label: 'Promoções', icon: Gift },
  ];

  return (
    <div className="w-full px-3 lg:px-6 pt-2.5 lg:pt-4 select-none">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
        <div className="flex items-center gap-1.5 lg:gap-2 overflow-x-auto no-scrollbar pb-1 lg:pb-0">
          {categories.map((cat) => {
            const Icon = cat.icon;
            const isActive = selectedCategory === cat.id;

            return (
              <button
                key={cat.id}
                onClick={() => onSelectCategory(cat.id)}
                className={`flex items-center gap-1.5 px-3 py-2 lg:px-4 lg:py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all duration-150 cursor-pointer border shrink-0 ${
                  isActive
                    ? 'bg-amber-400 text-black font-black border-amber-300 shadow-sm'
                    : 'bg-[#0b1220] hover:bg-[#121c30] text-slate-300 hover:text-white border-[#1b2844]'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-black stroke-[2.5]' : 'text-amber-400'}`} />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>

        {/* Desktop Game Search Bar */}
        {onSearchChange && (
          <div className="hidden lg:flex items-center w-64 xl:w-72 bg-[#0b1220] border border-[#1b2844] focus-within:border-amber-400/70 rounded-xl px-3 py-2 transition-colors shrink-0">
            <Search className="w-3.5 h-3.5 text-slate-400 mr-2 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Buscar jogo ou provedor..."
              className="w-full bg-transparent text-xs text-white placeholder-slate-500 focus:outline-none font-medium"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="text-slate-400 hover:text-white ml-1 cursor-pointer"
                aria-label="Limpar busca"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
