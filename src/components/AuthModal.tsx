import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  ShieldCheck,
  Lock,
  Eye,
  EyeOff,
  Phone,
  User,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Loader2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatPhone } from '../utils/cpfValidator';
import TermsModal from './TermsModal';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: 'login' | 'register';
  redirectActionName?: string;
}

export default function AuthModal({
  isOpen,
  onClose,
  initialMode = 'register',
  redirectActionName,
}: AuthModalProps) {
  const { login, loginWithGoogle, register } = useAuth();

  const [mode, setMode] = useState<'login' | 'register'>(initialMode);

  // Campos do Cadastro Simplificado
  const [name, setName] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [password, setPassword] = useState<string>('');

  // Campo de Login
  const [loginIdentifier, setLoginIdentifier] = useState<string>('');
  const [loginPassword, setLoginPassword] = useState<string>('');

  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [termsAccepted, setTermsAccepted] = useState<boolean>(true);
  const [rememberMe, setRememberMe] = useState<boolean>(true);

  // Estados de feedback
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState<boolean>(false);
  const [highlightManualFallback, setHighlightManualFallback] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isTermsModalOpen, setIsTermsModalOpen] = useState<boolean>(false);

  const registerNameRef = useRef<HTMLInputElement>(null);
  const loginIdentRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setErrorMessage(null);
      setSuccessMessage(null);
      setHighlightManualFallback(false);
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhone(formatPhone(e.target.value));
    setErrorMessage(null);
  };

  const handleGoogleSignIn = async () => {
    if (isGoogleLoading || isSubmitting) return;
    setErrorMessage(null);
    setSuccessMessage(null);
    setHighlightManualFallback(false);
    setIsGoogleLoading(true);

    try {
      const res = await loginWithGoogle();
      if (!res.success) {
        setErrorMessage(
          res.message || 'Não foi possível entrar pelo Google. Preencha abaixo rapidamente.'
        );
        if (res.fallbackSuggested) {
          setHighlightManualFallback(true);
          setTimeout(() => {
            if (mode === 'register') {
              registerNameRef.current?.focus();
            } else {
              loginIdentRef.current?.focus();
            }
          }, 120);
        }
        return;
      }

      setSuccessMessage(
        res.isNewUser ? 'Conta criada com Google! Entrando...' : 'Acesso confirmado! Entrando...'
      );
      setTimeout(() => {
        onClose();
      }, 750);
    } catch {
      setErrorMessage('Falha ao conectar com o Google. Preencha manualmente abaixo.');
      setHighlightManualFallback(true);
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSubmitting(true);

    try {
      if (mode === 'register') {
        if (!name.trim() || name.trim().length < 3) {
          setErrorMessage('Informe seu nome completo.');
          setIsSubmitting(false);
          return;
        }

        const cleanPhone = phone.replace(/\D/g, '');
        if (cleanPhone.length < 10) {
          setErrorMessage('Informe seu celular com DDD (ex: 11 99999-9999).');
          setIsSubmitting(false);
          return;
        }

        if (!password || password.length < 4) {
          setErrorMessage('Crie uma senha de no mínimo 4 dígitos.');
          setIsSubmitting(false);
          return;
        }

        if (!termsAccepted) {
          setErrorMessage('Confirme que você é maior de 18 anos.');
          setIsSubmitting(false);
          return;
        }

        const res = await register({
          name: name.trim(),
          phone: phone.trim(),
          password,
          termsAccepted,
        });

        if (!res.success) {
          setErrorMessage(res.message || 'Erro ao criar conta. Tente novamente.');
          setIsSubmitting(false);
          return;
        }

        setSuccessMessage('Conta criada com sucesso! Entrando...');
        setTimeout(() => {
          onClose();
        }, 850);
      } else {
        if (!loginIdentifier.trim()) {
          setErrorMessage('Digite seu telefone, e-mail ou nome.');
          setIsSubmitting(false);
          return;
        }

        if (!loginPassword || loginPassword.length < 4) {
          setErrorMessage('Digite sua senha cadastrada.');
          setIsSubmitting(false);
          return;
        }

        const res = await login(loginIdentifier.trim(), loginPassword, rememberMe);
        if (!res.success) {
          setErrorMessage(res.message || 'Dados ou senha incorretos.');
          setIsSubmitting(false);
          return;
        }

        setSuccessMessage('Acesso confirmado! Entrando...');
        setTimeout(() => {
          onClose();
        }, 650);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Ocorreu um erro. Tente novamente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3.5 overflow-y-auto animate-in fade-in duration-150"
        role="dialog"
        aria-modal="true"
      >
        <div
          id="auth-modal-card"
          className="w-full max-w-[355px] bg-[#0b0e17] border border-amber-500/30 rounded-2xl p-4 sm:p-5 text-slate-100 shadow-[0_24px_60px_rgba(0,0,0,0.9),0_0_32px_rgba(245,158,11,0.16)] relative flex flex-col my-auto"
        >
          {/* Header limpo sem sobreposição */}
          <div className="flex items-start justify-between gap-3 mb-3">
            <div>
              <div className="flex items-center gap-1.5 mb-0.5">
                <span className="text-[11px] font-extrabold tracking-tight uppercase text-white">
                  FUTURO<span className="text-amber-400">BET</span>
                </span>
              </div>
              <h2 className="text-base sm:text-lg font-bold text-white leading-tight">
                {mode === 'register' ? 'Criar sua conta' : 'Entrar na conta'}
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {redirectActionName ? (
                  <>
                    Para <span className="text-amber-300 font-semibold">{redirectActionName}</span>
                  </>
                ) : mode === 'register' ? (
                  'Leva menos de 15 segundos'
                ) : (
                  'Acesse rápido sua conta'
                )}
              </p>
            </div>

            <button
              id="auth-modal-close-btn"
              onClick={onClose}
              aria-label="Fechar"
              className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer transition shrink-0"
            >
              <X size={15} strokeWidth={2.2} />
            </button>
          </div>

          {/* Abas compactas */}
          <div className="grid grid-cols-2 gap-1 bg-[#06080f] p-1 rounded-xl border border-white/10 mb-3">
            <button
              id="tab-mode-register"
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMessage(null);
                setSuccessMessage(null);
                setHighlightManualFallback(false);
              }}
              className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                mode === 'register'
                  ? 'bg-amber-400 text-black font-bold shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Novo Cadastro
            </button>

            <button
              id="tab-mode-login"
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMessage(null);
                setSuccessMessage(null);
                setHighlightManualFallback(false);
              }}
              className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                mode === 'login'
                  ? 'bg-amber-400 text-black font-bold shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Já Tenho Conta
            </button>
          </div>

          {/* Botão Google Clean */}
          <button
            id="btn-google-auth"
            type="button"
            onClick={handleGoogleSignIn}
            disabled={isGoogleLoading || isSubmitting}
            className="w-full py-2.5 px-3.5 bg-white hover:bg-slate-100 active:scale-[0.99] text-slate-900 font-semibold text-xs sm:text-[13px] rounded-xl shadow-sm transition flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
          >
            {isGoogleLoading ? (
              <>
                <Loader2 size={16} className="animate-spin text-slate-700 shrink-0" />
                <span>Conectando...</span>
              </>
            ) : (
              <>
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                  />
                </svg>
                <span>Continuar com Google</span>
              </>
            )}
          </button>

          {/* Divisor minimalista */}
          <div className="relative my-2.5 flex items-center">
            <div className="flex-grow border-t border-white/10" />
            <span className="px-2.5 text-[11px] font-medium text-slate-500">ou</span>
            <div className="flex-grow border-t border-white/10" />
          </div>

          {/* Feedback de Erro ou Sucesso */}
          {errorMessage && (
            <div
              className={`mb-2.5 p-2 rounded-xl text-[11px] font-medium flex items-center gap-2 animate-in fade-in ${
                highlightManualFallback
                  ? 'bg-amber-500/10 border border-amber-400/50 text-amber-200'
                  : 'bg-red-500/10 border border-red-500/40 text-red-200'
              }`}
            >
              <AlertCircle
                size={14}
                className={`shrink-0 ${highlightManualFallback ? 'text-amber-400' : 'text-red-400'}`}
              />
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="mb-2.5 p-2 bg-emerald-500/10 border border-emerald-500/40 rounded-xl text-emerald-200 text-[11px] font-medium flex items-center gap-2 animate-in fade-in">
              <CheckCircle2 size={14} className="shrink-0 text-emerald-400" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* Formulário Compacto */}
          <form
            onSubmit={handleSubmit}
            className={`space-y-2 transition-all rounded-xl ${
              highlightManualFallback ? 'p-2 border border-amber-400/40 bg-amber-500/5' : ''
            }`}
          >
            {mode === 'register' && (
              <>
                <div className="relative">
                  <User
                    size={15}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  />
                  <input
                    ref={registerNameRef}
                    id="input-register-name"
                    type="text"
                    required
                    placeholder="Nome completo"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setErrorMessage(null);
                    }}
                    className="w-full bg-[#06080f] border border-white/15 focus:border-amber-400 rounded-xl pl-9 pr-3 py-2.5 text-xs sm:text-[13px] text-white placeholder-slate-500 focus:outline-none transition-colors"
                  />
                </div>

                <div className="relative">
                  <Phone
                    size={15}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  />
                  <input
                    id="input-register-phone"
                    type="tel"
                    inputMode="tel"
                    required
                    placeholder="WhatsApp com DDD"
                    maxLength={15}
                    value={phone}
                    onChange={handlePhoneChange}
                    className="w-full bg-[#06080f] border border-white/15 focus:border-amber-400 rounded-xl pl-9 pr-3 py-2.5 text-xs sm:text-[13px] text-white placeholder-slate-500 focus:outline-none transition-colors"
                  />
                </div>

                <div className="relative">
                  <Lock
                    size={15}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  />
                  <input
                    id="input-register-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    placeholder="Crie uma senha (mín. 4 dígitos)"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setErrorMessage(null);
                    }}
                    className="w-full bg-[#06080f] border border-white/15 focus:border-amber-400 rounded-xl pl-9 pr-9 py-2.5 text-xs sm:text-[13px] text-white placeholder-slate-500 focus:outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Ocultar senha' : 'Ver senha'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1 cursor-pointer"
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>

                <label className="flex items-center gap-2 cursor-pointer select-none pt-0.5">
                  <input
                    id="checkbox-terms"
                    type="checkbox"
                    checked={termsAccepted}
                    onChange={(e) => setTermsAccepted(e.target.checked)}
                    className="w-3.5 h-3.5 accent-amber-400 rounded cursor-pointer shrink-0"
                  />
                  <span className="text-[11px] text-slate-400 leading-tight">
                    Tenho <strong className="text-slate-200">+18 anos</strong> e aceito os{' '}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsTermsModalOpen(true);
                      }}
                      className="text-amber-400 underline font-medium cursor-pointer"
                    >
                      Termos
                    </button>
                  </span>
                </label>
              </>
            )}

            {mode === 'login' && (
              <>
                <div className="relative">
                  <User
                    size={15}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  />
                  <input
                    ref={loginIdentRef}
                    id="input-login-identifier"
                    type="text"
                    required
                    placeholder="Telefone, e-mail ou nome"
                    value={loginIdentifier}
                    onChange={(e) => {
                      setLoginIdentifier(e.target.value);
                      setErrorMessage(null);
                    }}
                    className="w-full bg-[#06080f] border border-white/15 focus:border-amber-400 rounded-xl pl-9 pr-3 py-2.5 text-xs sm:text-[13px] text-white placeholder-slate-500 focus:outline-none transition-colors"
                  />
                </div>

                <div className="relative">
                  <Lock
                    size={15}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  />
                  <input
                    id="input-login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    placeholder="Sua senha"
                    value={loginPassword}
                    onChange={(e) => {
                      setLoginPassword(e.target.value);
                      setErrorMessage(null);
                    }}
                    className="w-full bg-[#06080f] border border-white/15 focus:border-amber-400 rounded-xl pl-9 pr-9 py-2.5 text-xs sm:text-[13px] text-white placeholder-slate-500 focus:outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Ocultar senha' : 'Ver senha'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1 cursor-pointer"
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>

                <label className="flex items-center gap-2 cursor-pointer select-none pt-0.5">
                  <input
                    id="checkbox-remember"
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-3.5 h-3.5 accent-amber-400 rounded cursor-pointer shrink-0"
                  />
                  <span className="text-[11px] text-slate-400">
                    Manter conectado neste aparelho
                  </span>
                </label>
              </>
            )}

            <button
              id="btn-submit-auth"
              type="submit"
              disabled={isSubmitting || isGoogleLoading}
              className="w-full mt-1 py-2.5 px-4 bg-gradient-to-r from-amber-400 to-yellow-400 hover:brightness-105 active:scale-[0.99] text-black font-bold text-xs sm:text-[13px] rounded-xl shadow-[0_6px_20px_rgba(245,158,11,0.28)] transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <span>
                {mode === 'register'
                  ? isSubmitting
                    ? 'Criando conta...'
                    : 'Criar Conta Grátis'
                  : isSubmitting
                  ? 'Entrando...'
                  : 'Entrar Agora'}
              </span>
              <ArrowRight size={15} className="shrink-0" />
            </button>
          </form>

          {/* Rodapé minimalista */}
          <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-center gap-2 text-[10px] text-slate-400">
            <ShieldCheck size={12} className="text-emerald-400 shrink-0" />
            <span>Site seguro • CPF pedido só no Saque PIX</span>
          </div>
        </div>
      </div>

      <TermsModal
        isOpen={isTermsModalOpen}
        onClose={() => setIsTermsModalOpen(false)}
      />
    </>
  );
}
