import React, { useState, useMemo, useEffect } from 'react';
import Header from './components/Header';
import DesktopSidebar from './components/DesktopSidebar';
import BannerCarousel from './components/BannerCarousel';
import RoletaBanner from './components/RoletaBanner';
import LiveWinnersBar from './components/LiveWinnersBar';
import CategoryNav from './components/CategoryNav';
import GameCard from './components/GameCard';
import MiddleBannerCarousel from './components/MiddleBannerCarousel';
import SupportScreen from './components/SupportScreen';
import BottomNav, { NavTab } from './components/BottomNav';
import DepositModal from './components/DepositModal';
import CashierModal from './components/CashierModal';
import FortuneOxGame from './components/FortuneOxGame';
import SportsBetting from './components/SportsBetting';
import PromotionsSection from './components/PromotionsSection';
import DailyPrizeWheel from './components/DailyPrizeWheel';
import AuthModal from './components/AuthModal';
import UserProfileModal from './components/UserProfileModal';
import FloatingBonusPrompt from './components/FloatingBonusPrompt';
import WelcomePromoPopups from './components/WelcomePromoPopups';
import AdminPanel from './components/AdminPanel';
import MaintenanceScreen from './components/MaintenanceScreen';
import AppDownloadLanding from './components/AppDownloadLanding';
import { AuthProvider, useAuth } from './context/AuthContext';
import { db, doc, onSnapshot } from './lib/firebase';

import { GAMES_CATALOG, GameConfig } from './data/gamesConfig';
import { getOrFetchFootballMatches } from './data/footballCache';
import { Sparkles, Trophy, Flame, ShieldCheck, Headphones, Zap, Gift, Smartphone } from 'lucide-react';

function FuturoBetContent() {
  const { account, isLoggedIn, updateBalance, logout } = useAuth();
  
  // Route check for /admin
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() => {
    const p = window.location.pathname.toLowerCase();
    const h = window.location.hash.toLowerCase();
    return p === '/admin' || p.startsWith('/admin/') || h === '#admin' || h.startsWith('#/admin');
  });

  // Maintenance state
  const [isMaintenanceActive, setIsMaintenanceActive] = useState<boolean>(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState<string>(
    'Estamos realizando melhorias programadas em nossos servidores. Voltamos em instantes!'
  );

  // 📱 Pré-Landing Page Presell (Anti-Bloqueio Meta Ads / App Store Presell)
  const [showPresellLanding, setShowPresellLanding] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const urlParams = new URLSearchParams(window.location.search);
    const hash = window.location.hash.toLowerCase();
    const path = window.location.pathname.toLowerCase();

    // 1. REGRA ABSOLUTA: Se o usuário já possui conta/sessão salva no dispositivo, NUNCA exibe a LP
    const hasActiveSession = 
      Boolean(localStorage.getItem('futurobet_auth_session')) ||
      Boolean(sessionStorage.getItem('futurobet_auth_session')) ||
      Boolean(localStorage.getItem('futurobet_current_user')) ||
      Boolean(localStorage.getItem('vegas_cpf_data'));

    let hasLocalUser = false;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('futurobet_user_') || k.startsWith('vegasbet_user_'))) {
          hasLocalUser = true;
          break;
        }
      }
    } catch (e) {
      // ignore
    }

    if (hasActiveSession || hasLocalUser) {
      return false;
    }

    // 2. REGRA ABSOLUTA: Se já passou pela LP (clicou em jogar ou adicionar), NUNCA reabre ao reiniciar a tela
    const alreadyDismissed = 
      localStorage.getItem('fb_presell_dismissed') === 'true' ||
      sessionStorage.getItem('fb_presell_dismissed') === 'true';

    // Suporte a parâmetro explícito de teste/preview para desenvolvedor
    const isExplicitPreview = urlParams.get('preview_lp') === '1' || urlParams.get('test_lp') === '1';
    if (alreadyDismissed && !isExplicitPreview) {
      return false;
    }

    // 3. Checagem de primeiro acesso vindo de tráfego pago (Meta Ads, Google, TikTok) ou links de download
    const isDownloadUrl = 
      urlParams.get('download') === '1' || 
      urlParams.get('lp') === '1' || 
      urlParams.get('playstore') === '1' || 
      urlParams.get('play') === '1' || 
      path === '/download' || 
      path === '/app' || 
      path === '/playstore' || 
      hash.includes('#download') || 
      hash.includes('#/download') ||
      hash.includes('#app') ||
      hash.includes('#/app') ||
      hash.includes('#playstore') ||
      hash.includes('#/playstore');

    const hasCampaignParam = 
      urlParams.has('src') || 
      urlParams.has('utm_source') || 
      urlParams.has('utm_campaign') || 
      urlParams.has('fbclid') || 
      urlParams.has('ref') || 
      urlParams.has('ad');

    return isExplicitPreview || isDownloadUrl || hasCampaignParam;
  });

  const [campaignGameParam] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get('app') || urlParams.get('game') || 'fortune-tiger';
  });

  // Garante que se o usuário já estiver logado, a presell seja ocultada imediatamente
  useEffect(() => {
    if (isLoggedIn) {
      setShowPresellLanding(false);
      localStorage.setItem('fb_presell_dismissed', 'true');
      sessionStorage.setItem('fb_presell_dismissed', 'true');
    }
  }, [isLoggedIn]);

  // Atualiza exibição caso o usuário teste via hash (#download) - apenas se não estiver logado ou dispensado
  useEffect(() => {
    const handleHash = () => {
      const h = window.location.hash.toLowerCase();
      const p = window.location.pathname.toLowerCase();
      const q = new URLSearchParams(window.location.search);
      const dismissed = localStorage.getItem('fb_presell_dismissed') === 'true' || sessionStorage.getItem('fb_presell_dismissed') === 'true';
      const hasAuth = Boolean(localStorage.getItem('futurobet_auth_session')) || isLoggedIn;

      if (!dismissed && !hasAuth) {
        if (h.includes('#download') || h.includes('#/download') || p === '/download' || q.get('download') === '1' || q.get('preview_lp') === '1') {
          setShowPresellLanding(true);
        }
      }
    };
    window.addEventListener('hashchange', handleHash);
    return () => window.removeEventListener('hashchange', handleHash);
  }, [isLoggedIn]);

  useEffect(() => {
    const checkPath = () => {
      const p = window.location.pathname.toLowerCase();
      const h = window.location.hash.toLowerCase();
      setIsAdminRoute(p === '/admin' || p.startsWith('/admin/') || h === '#admin' || h.startsWith('#/admin'));
    };

    window.addEventListener('popstate', checkPath);
    window.addEventListener('hashchange', checkPath);
    return () => {
      window.removeEventListener('popstate', checkPath);
      window.removeEventListener('hashchange', checkPath);
    };
  }, []);

  // Real-time maintenance status sync
  useEffect(() => {
    // Check API
    fetch('/api/system/status')
      .then((r) => r.json())
      .then((data) => {
        if (typeof data.maintenanceMode === 'boolean') {
          setIsMaintenanceActive(data.maintenanceMode);
        }
        if (data.maintenanceMessage) {
          setMaintenanceMessage(data.maintenanceMessage);
        }
      })
      .catch(() => null);

    // Check Firestore
    try {
      const unsub = onSnapshot(doc(db, 'system_settings', 'config'), (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (typeof data.maintenanceMode === 'boolean') {
            setIsMaintenanceActive(data.maintenanceMode);
          }
          if (data.maintenanceMessage) {
            setMaintenanceMessage(data.maintenanceMessage);
          }
        }
      });
      return () => unsub();
    } catch (e) {
      console.warn('System settings listener notice:', e);
    }
  }, []);

  const [localBalance, setLocalBalance] = useState<number>(() => {
    const saved = localStorage.getItem('vegas_local_balance');
    if (saved !== null) {
      const parsed = parseFloat(saved);
      // Se era o antigo saldo inicial de demonstração (50.00), zera para a nova regra da conta zerada
      if (parsed === 50) return 0.00;
      return Math.max(0, isNaN(parsed) ? 0.00 : parsed);
    }
    return 0.00;
  });
  
  const [currentTab, setCurrentTab] = useState<NavTab>('cassino');
  const [selectedCategory, setSelectedCategory] = useState<string>('Todos');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedGame, setSelectedGame] = useState<string | null>(null);
  const [isDepositOpen, setIsDepositOpen] = useState<boolean>(false);
  const [isCashierOpen, setIsCashierOpen] = useState<boolean>(false);
  const [cashierTab, setCashierTab] = useState<'deposit' | 'withdraw'>('deposit');
  const [isWheelOpen, setIsWheelOpen] = useState<boolean>(false);
  const [isProfileOpen, setIsProfileOpen] = useState<boolean>(false);
  const [isExitCasinoModalOpen, setIsExitCasinoModalOpen] = useState<boolean>(false);

  // Modal de Autenticação / Cadastro
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('register');
  const [authActionName, setAuthActionName] = useState<string | undefined>(undefined);
  const [showFloatingBonusPrompt, setShowFloatingBonusPrompt] = useState<boolean>(false);

  const [depositBonusAlert, setDepositBonusAlert] = useState<{
    deposited: number;
    bonus: number;
    total: number;
  } | null>(null);

  // 📱 Estado para adicionar o ícone à tela inicial do celular após cadastro
  const [pendingAddIcon, setPendingAddIcon] = useState<boolean>(() => {
    return localStorage.getItem('fb_pending_add_icon') === 'true';
  });
  const [showIconAddedSuccess, setShowIconAddedSuccess] = useState<boolean>(false);
  const [showIosAddGuide, setShowIosAddGuide] = useState<boolean>(false);

  // Efeito disparado quando o usuário realiza o cadastro com pendência de adicionar ícone
  useEffect(() => {
    if (isLoggedIn && pendingAddIcon) {
      setPendingAddIcon(false);
      localStorage.removeItem('fb_pending_add_icon');

      // Garante que o jogador permaneça na TELA HOME do cassino
      setSelectedGame(null);
      setCurrentTab('cassino');

      // 1. Tenta acionar o prompt nativo PWA para adicionar o ícone à tela inicial
      const prompt = (window as any).deferredInstallPrompt;
      if (prompt && typeof prompt.prompt === 'function') {
        try {
          prompt.prompt().then((res: any) => {
            console.log('PWA Install Outcome:', res?.outcome);
            (window as any).deferredInstallPrompt = null;
          }).catch(() => null);
        } catch (e) {
          console.warn('Install prompt note:', e);
        }
      }

      // 2. Feedback visual de sucesso ou instrução amigável para iOS
      const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as any).MSStream;
      if (isIos) {
        setShowIosAddGuide(true);
      } else {
        setShowIconAddedSuccess(true);
        const timer = setTimeout(() => setShowIconAddedSuccess(false), 6000);
        return () => clearTimeout(timer);
      }
    }
  }, [isLoggedIn, pendingAddIcon]);

  // Pre-fetch live football matches in background as soon as app opens
  useEffect(() => {
    getOrFetchFootballMatches().catch(() => null);
  }, []);

  // 📱 Proteção contra fechamento / saída acidental no celular (Botão Voltar)
  useEffect(() => {
    // Adiciona entrada no histórico para interceptar botão 'Voltar' do navegador/celular
    window.history.pushState({ page: 'futurobet-home' }, '', window.location.href);

    const handlePopState = (e: PopStateEvent) => {
      // Se tiver jogo aberto, o próprio jogo lida ou fecha para o lobby
      if (selectedGame) {
        setSelectedGame(null);
        window.history.pushState({ page: 'futurobet-home' }, '', window.location.href);
        return;
      }
      
      // Se qualquer modal estiver aberto, apenas fecha o modal
      if (isProfileOpen || isCashierOpen || isDepositOpen || isWheelOpen || isAuthModalOpen) {
        setIsProfileOpen(false);
        setIsCashierOpen(false);
        setIsDepositOpen(false);
        setIsWheelOpen(false);
        setIsAuthModalOpen(false);
        window.history.pushState({ page: 'futurobet-home' }, '', window.location.href);
        return;
      }

      // Caso contrário, pergunta antes de sair do cassino
      setIsExitCasinoModalOpen(true);
      window.history.pushState({ page: 'futurobet-home' }, '', window.location.href);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [selectedGame, isProfileOpen, isCashierOpen, isDepositOpen, isWheelOpen, isAuthModalOpen]);

  // 🎁 POP-UP COMPACTO DE BÔNUS 100% (Permanece ativo até a pessoa realizar o login/cadastro)
  useEffect(() => {
    if (isLoggedIn) {
      setShowFloatingBonusPrompt(false);
      return;
    }

    // Se o usuário não estiver logado, garante que o pop-up apareça
    if (!showFloatingBonusPrompt && !isAuthModalOpen && !selectedGame) {
      const timer = setTimeout(() => {
        if (!isLoggedIn) {
          setShowFloatingBonusPrompt(true);
        }
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [isLoggedIn, showFloatingBonusPrompt, isAuthModalOpen, selectedGame]);

  // Sync account balance from Firestore / AuthContext, else use local state
  const balance = account ? account.balance : localBalance;

  const handleUpdateBalance = (newBal: number) => {
    const cleanBal = Math.max(0, parseFloat(newBal.toFixed(2)));
    setLocalBalance(cleanBal);
    localStorage.setItem('vegas_local_balance', cleanBal.toString());
    if (account) {
      updateBalance(cleanBal);
    }
  };

  // 🛡️ GUARDIÃO DE AUTENTICAÇÃO: Intercepta qualquer ação restrita
  const requireAuth = (actionName: string, onAllowed: () => void) => {
    if (!isLoggedIn) {
      setAuthModalMode('register');
      setAuthActionName(actionName);
      setIsAuthModalOpen(true);
      return false;
    }
    onAllowed();
    return true;
  };

  // Filter games based on category tab & search query
  const filteredGames = useMemo(() => {
    return GAMES_CATALOG.filter((game) => {
      const matchesSearch =
        game.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        game.provider.toLowerCase().includes(searchQuery.toLowerCase());

      if (selectedCategory === 'Todos') return matchesSearch;
      if (selectedCategory === 'Novos') return matchesSearch && game.badge === 'NOVO';
      if (selectedCategory === 'Mines') return matchesSearch && (game.category === 'Mines' || game.id === 'aviator');
      if (selectedCategory === 'Ao Vivo') return matchesSearch && (game.category === 'Ao Vivo' || game.category === 'Popular' || game.badge === 'HOT');
      if (selectedCategory === 'Bônus') return matchesSearch && (game.badge === 'HOT' || game.badge === 'TURBO');
      return matchesSearch && game.category === selectedCategory;
    });
  }, [selectedCategory, searchQuery]);

  const handleDepositSuccess = (amount: number) => {
    const bonus = amount; // 100% Deposit Bonus
    const totalAdded = amount + bonus;
    const newTotalBalance = balance + totalAdded;
    handleUpdateBalance(newTotalBalance);
    setDepositBonusAlert({ deposited: amount, bonus, total: newTotalBalance });
  };

  // Abrir Jogo com trava de login
  const handleSelectGame = (gameName: string) => {
    requireAuth('jogar no cassino', () => {
      setSelectedGame(gameName);
      if (typeof window !== 'undefined' && (window as any).fbq) {
        (window as any).fbq('track', 'ViewContent', {
          content_name: gameName,
          content_category: 'Cassino',
        });
      }
    });
  };

  // Abrir Depósito / Carteira com trava de login
  const handleOpenDeposit = () => {
    requireAuth('adicionar saldo via PIX', () => {
      setCashierTab('deposit');
      setIsCashierOpen(true);
    });
  };

  // Abrir Saque com trava de login
  const handleOpenWithdraw = () => {
    requireAuth('solicitar saque via PIX', () => {
      setCashierTab('withdraw');
      setIsCashierOpen(true);
    });
  };

  // Abrir Roleta com trava de login
  const handleOpenWheel = () => {
    requireAuth('girar a Roleta Diária', () => {
      setIsWheelOpen(true);
    });
  };

  // Mudar de aba livremente para navegação do usuário
  const handleTabChange = (tab: NavTab) => {
    setCurrentTab(tab);
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (typeof window !== 'undefined' && (window as any).fbq) {
      (window as any).fbq('track', 'ViewContent', {
        content_name: `Aba ${tab.toUpperCase()}`,
        content_category: 'Navegação',
      });
    }
  };

  // 🛡️ 1. Render Admin Panel if on /admin route
  if (isAdminRoute) {
    return (
      <AdminPanel
        onBackToCasino={() => {
          window.history.pushState({}, '', '/');
          setIsAdminRoute(false);
        }}
      />
    );
  }

  // 🛡️ 2. Render Maintenance Screen if casino is paused
  if (isMaintenanceActive) {
    return (
      <MaintenanceScreen
        message={maintenanceMessage}
        onAdminAccess={() => {
          window.history.pushState({}, '', '/admin');
          setIsAdminRoute(true);
        }}
      />
    );
  }

  // 📱 3. Render Presell / Download Landing Page for Meta Ads Traffic
  if (showPresellLanding && !isLoggedIn) {
    return (
      <AppDownloadLanding
        gameIdParam={null}
        onEnterCasino={(options) => {
          setShowPresellLanding(false);
          localStorage.setItem('fb_presell_dismissed', 'true');
          sessionStorage.setItem('fb_presell_dismissed', 'true');

          // Limpa da URL os parâmetros de LP e hashes para que refresh do navegador mantenha sempre na tela HOME
          try {
            const url = new URL(window.location.href);
            url.searchParams.delete('download');
            url.searchParams.delete('lp');
            url.searchParams.delete('play');
            url.searchParams.delete('playstore');
            url.searchParams.delete('app');
            url.searchParams.delete('game');
            url.searchParams.delete('src');
            url.searchParams.delete('utm_source');
            url.searchParams.delete('utm_campaign');
            url.searchParams.delete('fbclid');
            url.searchParams.delete('ref');
            url.searchParams.delete('ad');
            if (url.hash.includes('download') || url.hash.includes('app') || url.hash.includes('playstore')) {
              url.hash = '';
            }
            if (['/download', '/app', '/playstore'].includes(url.pathname.toLowerCase())) {
              url.pathname = '/';
            }
            window.history.replaceState({}, document.title, url.pathname + (url.search || '') + (url.hash || ''));
          } catch (e) {
            // ignore
          }

          // REGRA ABSOLUTA: Nunca abre direto para um jogo. SEMPRE encaminha para a TELA HOME!
          setSelectedGame(null);
          setCurrentTab('cassino');

          if (options?.directRegister) {
            setAuthModalMode('register');
            setAuthActionName('adicionar o ícone na tela inicial e jogar');
            setIsAuthModalOpen(true);
          }
          if (options?.addIconToPhone) {
            setPendingAddIcon(true);
          }
        }}
      />
    );
  }

  return (
    <div className="w-full min-h-screen min-h-[100dvh] bg-[#060a14] text-slate-100 flex flex-col font-sans antialiased selection:bg-amber-400 selection:text-black overflow-x-hidden">

      {/* TOP HEADER BAR - Full width sticky across mobile and desktop */}
      <Header
        balance={balance}
        isLoggedIn={isLoggedIn}
        userName={account?.name}
        onOpenLogin={() => {
          setAuthModalMode('login');
          setAuthActionName(undefined);
          setIsAuthModalOpen(true);
        }}
        onOpenRegister={() => {
          setAuthModalMode('register');
          setAuthActionName(undefined);
          setIsAuthModalOpen(true);
        }}
        onOpenProfile={() => setIsProfileOpen(true)}
        onLogout={logout}
        onOpenDeposit={handleOpenDeposit}
        onOpenWithdraw={handleOpenWithdraw}
        onOpenWheel={handleOpenWheel}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        currentTab={currentTab}
        onTabChange={handleTabChange}
      />

      {/* Responsive Workspace Shell: Desktop Sidebar + Fluid Main Content */}
      <div className="w-full max-w-[1600px] mx-auto flex-1 flex items-start relative">

        {/* Left Desktop Sidebar (visible on lg+) */}
        <DesktopSidebar
          currentTab={currentTab}
          selectedCategory={selectedCategory}
          onTabChange={handleTabChange}
          onSelectCategory={(cat) => setSelectedCategory(cat)}
          onOpenDeposit={handleOpenDeposit}
          onOpenWithdraw={handleOpenWithdraw}
          onOpenWheel={handleOpenWheel}
        />

        {/* Main Content Viewport */}
        <div className="flex-1 min-w-0 w-full flex flex-col pb-20 lg:pb-10">

          {/* TAB 1: CASSINO SCREEN */}
          {currentTab === 'cassino' && (
            <div className="w-full flex flex-col animate-in fade-in duration-300">

              {/* Hero Split Row: Full-width Carousel + Roleta VIP Side Card on Desktop */}
              <div className="w-full lg:px-6 lg:pt-5 lg:grid lg:grid-cols-12 lg:gap-4 lg:items-stretch">
                <div className="lg:col-span-8">
                  <BannerCarousel
                    onSelectGame={handleSelectGame}
                    onOpenDeposit={handleOpenDeposit}
                  />
                </div>
                <div className="lg:col-span-4">
                  <RoletaBanner onOpenWheel={handleOpenWheel} />
                </div>
              </div>

              {/* Ticker Dinâmico de Saques Recentes */}
              <LiveWinnersBar />

              {/* Category Filter Nav + Desktop Search */}
              <CategoryNav
                selectedCategory={selectedCategory}
                onSelectCategory={(cat) => {
                  if (cat === 'Bônus') {
                    handleTabChange('promocoes');
                  } else {
                    setSelectedCategory(cat);
                  }
                }}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
              />

              {/* Popular Games Section */}
              <div className="w-full px-3 lg:px-6 pt-3.5 lg:pt-5 pb-12 lg:pb-6">
                <div className="flex items-center justify-between mb-2.5 lg:mb-4">
                  <div className="flex items-center gap-2">
                    <Flame className="w-4 h-4 lg:w-5 lg:h-5 text-amber-400 fill-amber-400" />
                    <h3 className="text-xs lg:text-base font-black text-white uppercase tracking-wider">
                      Jogos em Destaque
                    </h3>
                  </div>
                  <span className="text-[11px] lg:text-xs font-bold text-amber-400 tabular-nums">
                    {filteredGames.length} Jogos
                  </span>
                </div>

                {filteredGames.length === 0 ? (
                  <div className="bg-[#0b1220] border border-[#1b2844] rounded-2xl p-8 text-center space-y-3 my-4">
                    <p className="text-sm font-bold text-slate-200">
                      Nenhum jogo encontrado para "{searchQuery || selectedCategory}".
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSelectedCategory('Todos');
                      }}
                      className="px-4 py-2 bg-amber-400 hover:bg-amber-300 text-black font-black text-xs rounded-xl cursor-pointer transition"
                    >
                      Mostrar Todos os Jogos
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Game Cards Grid - Top Featured Row */}
                    <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-3 lg:gap-4">
                      {filteredGames.slice(0, 6).map((game) => (
                        <GameCard key={game.id} game={game} onSelect={handleSelectGame} />
                      ))}
                    </div>

                    {/* Rotating Middle Banner (Bonus & Traditional Games) */}
                    <MiddleBannerCarousel onOpenDeposit={handleOpenDeposit} />

                    {/* Game Cards Grid - Remaining Games */}
                    {filteredGames.length > 6 && (
                      <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-3 lg:gap-4">
                        {filteredGames.slice(6).map((game) => (
                          <GameCard key={game.id} game={game} onSelect={handleSelectGame} />
                        ))}
                      </div>
                    )}
                  </>
                )}

                {/* Institutional Casino Footer & Compliance */}
                <footer className="mt-8 lg:mt-12 pt-6 border-t border-[#131d33] px-2 text-center lg:text-left text-slate-400">
                  <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-center lg:justify-start font-black text-base tracking-tighter uppercase">
                        <span className="text-white">FUTURO</span>
                        <span className="text-amber-400 ml-0.5">BET</span>
                      </div>
                      <p className="text-[10px] lg:text-xs text-slate-500 leading-relaxed max-w-md mx-auto lg:mx-0">
                        FuturoBet é operado sob licença internacional de entretenimento e jogos digitais. Jogue com responsabilidade. Proibido para menores de 18 anos.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-center lg:justify-end gap-2.5 text-[10px] lg:text-xs font-bold text-slate-300">
                      <span className="px-2.5 py-1.5 bg-[#0b1220] border border-[#1b2844] rounded-lg flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> PIX Instantâneo
                      </span>
                      <span className="px-2.5 py-1.5 bg-[#0b1220] border border-[#1b2844] rounded-lg flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5 text-amber-400" /> SSL 256-Bit
                      </span>
                      <span className="px-2.5 py-1.5 bg-[#0b1220] border border-[#1b2844] rounded-lg font-mono text-rose-400">
                        +18 Anos
                      </span>
                    </div>
                  </div>
                </footer>
              </div>

            </div>
          )}

          {/* TAB 2: FUTEBOL / APOSTAS ESPORTIVAS */}
          {currentTab === 'futebol' && (
            <SportsBetting
              balance={balance}
              onUpdateBalance={(newBal) => handleUpdateBalance(newBal)}
              onOpenDeposit={handleOpenDeposit}
              isLoggedIn={isLoggedIn}
              onRequireAuth={(action) => requireAuth(action, () => {})}
            />
          )}

          {/* TAB 3: ÁREA VIP & CLUBE DE RECOMPENSAS */}
          {currentTab === 'promocoes' && (
            <PromotionsSection
              balance={balance}
              onUpdateBalance={(newBal) => handleUpdateBalance(newBal)}
              onOpenDeposit={handleOpenDeposit}
              onOpenWheel={handleOpenWheel}
            />
          )}

          {/* TAB 4: SUPORTE & ATENDIMENTO 24/7 */}
          {currentTab === 'suporte' && (
            <SupportScreen
              onOpenDeposit={handleOpenDeposit}
            />
          )}

        </div>

        {/* FIXED BOTTOM NAVIGATION (Mobile only - hidden on lg+) */}
        <BottomNav
          currentTab={currentTab}
          onTabChange={handleTabChange}
          onOpenDeposit={handleOpenDeposit}
          onOpenWithdraw={handleOpenWithdraw}
        />

        {/* FULL INTERACTIVE SLOT MACHINE PLAYER (When a game is launched) */}
        {selectedGame && (
          <div className="fixed inset-0 z-50 bg-black flex items-center justify-center w-full h-full h-[100dvh] overflow-hidden animate-in fade-in duration-100">
            <FortuneOxGame
              gameName={selectedGame}
              onBack={() => setSelectedGame(null)}
              balance={balance}
              onUpdateBalance={(newBal) => handleUpdateBalance(newBal)}
              onOpenDeposit={handleOpenDeposit}
            />
          </div>
        )}

        {/* POP-UP COMPLETO DA CARTEIRA: DEPOSITAR & SACAR */}
        <CashierModal
          isOpen={isCashierOpen}
          initialTab={cashierTab}
          onClose={() => setIsCashierOpen(false)}
          onOpenDepositPix={() => setIsDepositOpen(true)}
          balance={balance}
          onUpdateBalance={handleUpdateBalance}
        />

        {/* DEPOSIT PIX MODAL DIRETO */}
        <DepositModal
          isOpen={isDepositOpen}
          onClose={() => setIsDepositOpen(false)}
          onSuccessDeposit={handleDepositSuccess}
        />

        {/* DAILY PRIZE WHEEL MODAL (R$ 2,50 PAGO) */}
        <DailyPrizeWheel
          isOpen={isWheelOpen}
          onClose={() => setIsWheelOpen(false)}
          balance={balance}
          onUpdateBalance={(newBal) => handleUpdateBalance(newBal)}
          onOpenDeposit={handleOpenDeposit}
        />

        {/* PERFIL DO USUÁRIO & LOGOUT SEGURO COM CONFIRMAÇÃO */}
        <UserProfileModal
          isOpen={isProfileOpen}
          onClose={() => setIsProfileOpen(false)}
          onLogout={logout}
          onOpenDeposit={handleOpenDeposit}
          onOpenWithdraw={handleOpenWithdraw}
          onOpenWheel={handleOpenWheel}
        />

        {/* 📱 CONFIRMAÇÃO DE SAÍDA DO CASSINO (Botão Voltar no celular) */}
        {isExitCasinoModalOpen && (
          <div className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
            <div className="w-full max-w-xs bg-gradient-to-b from-[#140c04] via-[#0e0802] to-black border border-amber-500/40 rounded-3xl p-5 text-center shadow-[0_0_40px_rgba(245,158,11,0.3)] relative">
              <div className="w-12 h-12 bg-amber-500/15 border border-amber-500/40 rounded-full mx-auto flex items-center justify-center text-amber-400 mb-3 shadow-[0_0_15px_rgba(245,158,11,0.4)]">
                <ShieldCheck size={24} />
              </div>

              <h3 className="text-base font-black text-white uppercase tracking-tight font-sans">
                Deseja sair do cassino?
              </h3>
              <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                Seu saldo de <strong className="text-amber-400 font-mono">R$ {balance.toFixed(2)}</strong> e suas rodadas diárias estão salvas com segurança.
              </p>

              <div className="space-y-2 pt-4">
                <button
                  type="button"
                  onClick={() => setIsExitCasinoModalOpen(false)}
                  className="w-full py-3 bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 text-black font-black text-xs uppercase tracking-wider rounded-xl shadow-[0_0_20px_rgba(245,158,11,0.4)] hover:brightness-110 active:scale-95 transition cursor-pointer"
                >
                  CONTINUAR NO CASSINO
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsExitCasinoModalOpen(false);
                    // Minimiza ou volta ao início
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="w-full py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white rounded-xl border border-zinc-800 text-xs font-bold transition cursor-pointer"
                >
                  Ir para Início
                </button>
              </div>
            </div>
          </div>
        )}

        {/* AUTHENTICATION / REGISTRATION MODAL (5s Popup & Action Lock) */}
        <AuthModal
          isOpen={isAuthModalOpen}
          onClose={() => setIsAuthModalOpen(false)}
          initialMode={authModalMode}
          redirectActionName={authActionName}
        />

        {/* DEPOSIT BONUS CELEBRATION MODAL */}
        {depositBonusAlert && (
          <div className="fixed inset-0 z-[110] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
            <div className="w-full max-w-xs bg-gradient-to-b from-[#1c1208] via-[#120a04] to-black border-2 border-amber-400 rounded-3xl p-5 text-center shadow-[0_0_50px_rgba(245,158,11,0.6)] relative">
              <button
                onClick={() => setDepositBonusAlert(null)}
                className="absolute top-3 right-3 text-amber-200/60 hover:text-white p-1 rounded-full hover:bg-white/10"
              >
                ✕
              </button>

              <div className="w-14 h-14 bg-gradient-to-tr from-amber-500 to-yellow-300 text-black rounded-full flex items-center justify-center mx-auto mb-3 shadow-[0_0_20px_rgba(245,158,11,0.8)] text-3xl animate-bounce">
                🎁
              </div>

              <h2 className="text-base font-black text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-amber-400 to-amber-100 uppercase tracking-wider font-sans">
                DEPÓSITO E BÔNUS CREDITADOS!
              </h2>

              <p className="text-xs text-amber-200/90 font-medium mt-1">
                Seu pagamento foi confirmado instantaneamente com o Bônus VIP!
              </p>

              <div className="my-4 p-3 bg-black/80 rounded-2xl border border-amber-500/40 text-left space-y-1.5 text-xs font-bold">
                <div className="flex justify-between text-amber-200/80">
                  <span>Valor Depositado:</span>
                  <span className="text-amber-100">R$ {depositBonusAlert.deposited.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-amber-400">
                  <span>Bônus 100% VIP:</span>
                  <span className="text-amber-300">+ R$ {depositBonusAlert.bonus.toFixed(2)}</span>
                </div>
                <div className="pt-1.5 border-t border-amber-500/20 flex justify-between text-emerald-400 text-sm font-black">
                  <span>Novo Saldo:</span>
                  <span>R$ {depositBonusAlert.total.toFixed(2)}</span>
                </div>
              </div>

              <div className="mb-4 py-1.5 px-3 bg-amber-500/20 border border-amber-400/40 rounded-xl text-[10px] font-black text-amber-300 uppercase tracking-wider flex items-center justify-center gap-1">
                <Sparkles size={12} className="fill-amber-300" />
                <span>+ 50 RODADAS GRÁTIS LIBERADAS!</span>
              </div>

              <button
                onClick={() => setDepositBonusAlert(null)}
                className="w-full py-3 bg-gradient-to-r from-amber-500 via-amber-400 to-amber-500 text-black font-black text-xs uppercase tracking-wider rounded-xl shadow-[0_0_15px_rgba(245,158,11,0.5)] hover:brightness-110 active:scale-95 transition cursor-pointer"
              >
                JOGAR AGORA COM MEU BÔNUS 🎰
              </button>
            </div>
          </div>
        )}

        {/* POP-UPS PROMOCIONAIS DE ENTRADA NO CASSINO DESATIVADOS CONFORME SOLICITAÇÃO DO CLIENTE */}
        {/* <WelcomePromoPopups
          onOpenWheel={handleOpenWheel}
          onOpenGame={handleSelectGame}
          onOpenSports={() => handleTabChange('futebol')}
          isAnyModalOpen={Boolean(selectedGame || isAuthModalOpen || isCashierOpen || isDepositOpen || isWheelOpen || isProfileOpen || isExitCasinoModalOpen)}
        /> */}

        {/* POP-UP COMPACTO FLUTUANTE: 100% BÔNUS PARA CADASTRO */}
        <FloatingBonusPrompt
          isOpen={showFloatingBonusPrompt && !isLoggedIn && !isAuthModalOpen && !selectedGame}
          onClaim={() => {
            setShowFloatingBonusPrompt(false);
            setAuthModalMode('register');
            setAuthActionName('resgatar 100% de bônus no 1º depósito');
            setIsAuthModalOpen(true);
          }}
          onClose={() => setShowFloatingBonusPrompt(false)}
        />

        {/* NOTIFICAÇÃO: ÍCONE ADICIONADO AO CELULAR COM SUCESSO */}
        {showIconAddedSuccess && (
          <div className="fixed top-4 left-4 right-4 max-w-sm mx-auto z-50 bg-[#0c1322] border-2 border-[#eab308] rounded-2xl p-3.5 shadow-[0_10px_30px_rgba(0,0,0,0.8)] flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-400/20 border border-amber-400/50 flex items-center justify-center flex-shrink-0 text-[#eab308]">
              <Smartphone size={22} />
            </div>
            <div className="flex-1 min-w-0">
              <h4 className="text-xs font-black text-amber-400 uppercase tracking-wide">Ícone Adicionado ao Celular!</h4>
              <p className="text-[11px] text-gray-200 mt-0.5 leading-snug">
                O atalho do FuturoBet agora está na tela inicial do seu celular.
              </p>
            </div>
            <button 
              onClick={() => setShowIconAddedSuccess(false)}
              className="text-gray-400 hover:text-white p-1 text-xs cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* GUIA DE FIXAÇÃO DE ÍCONE PARA USUÁRIOS DE IPHONE (iOS SAFARI) */}
        {showIosAddGuide && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end justify-center p-4">
            <div className="w-full max-w-md bg-[#0c1322] border border-amber-500/40 rounded-3xl p-5 text-white shadow-2xl space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-amber-400 font-black text-base">FUTURO<span className="text-white">BET</span></span>
                  <span className="text-[10px] bg-amber-400/20 text-amber-300 px-2 py-0.5 rounded-full font-bold">iPhone / iPad</span>
                </div>
                <button onClick={() => setShowIosAddGuide(false)} className="text-gray-400 hover:text-white cursor-pointer">✕</button>
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Como adicionar o ícone à sua tela inicial:</h3>
                <ol className="mt-2.5 space-y-2 text-xs text-gray-300">
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-400 font-bold flex items-center justify-center flex-shrink-0 text-[11px]">1</span>
                    <span>Toque no botão <strong>Compartilhar</strong> (ícone com quadrado e seta para cima no Safari).</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-400 font-bold flex items-center justify-center flex-shrink-0 text-[11px]">2</span>
                    <span>Role a lista e toque em <strong>"Adicionar à Tela de Início"</strong>.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-400 font-bold flex items-center justify-center flex-shrink-0 text-[11px]">3</span>
                    <span>Toque em <strong>Adicionar</strong> no canto superior direito.</span>
                  </li>
                </ol>
              </div>
              <button
                onClick={() => setShowIosAddGuide(false)}
                className="w-full py-3 bg-gradient-to-r from-amber-500 to-yellow-400 text-black font-extrabold text-sm rounded-xl shadow-lg cursor-pointer"
              >
                OK, ENTENDI! IR PARA O CASSINO
              </button>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <FuturoBetContent />
    </AuthProvider>
  );
}
