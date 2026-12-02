import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  auth,
  db,
  googleProvider,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  collection,
  getDocs,
  query,
  where,
  limit,
  signInWithPopup,
  signOut,
  getAdditionalUserInfo,
} from '../lib/firebase';
import { validateCPF } from '../utils/cpfValidator';
import { hashPassword, verifyPassword } from '../utils/security';

export interface UserAccount {
  id?: string;
  cpf?: string;
  name: string;
  phone: string;
  email?: string;
  googleUid?: string;
  photoURL?: string;
  authProvider?: 'manual' | 'google';
  passwordHash: string;
  balance: number;
  balanceBonus: number;
  termsAccepted: boolean;
  createdAt: string;
  updatedAt: string;
  lastDailySpin?: string;
  referralCode?: string;
}

export interface GoogleLoginResult {
  success: boolean;
  message?: string;
  fallbackSuggested?: boolean;
  isNewUser?: boolean;
}

interface AuthContextType {
  account: UserAccount | null;
  isLoggedIn: boolean;
  isLoading: boolean;
  login: (identifier: string, password: string, remember?: boolean) => Promise<{ success: boolean; message?: string }>;
  loginWithGoogle: () => Promise<GoogleLoginResult>;
  register: (data: {
    name: string;
    phone: string;
    password: string;
    termsAccepted: boolean;
    cpf?: string;
  }) => Promise<{ success: boolean; message?: string }>;
  updateUserCpf: (cpf: string) => Promise<{ success: boolean; message?: string }>;
  logout: () => void;
  updateBalance: (newBalance: number) => Promise<void>;
  setLastSpinDate: (dateStr: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  account: null,
  isLoggedIn: false,
  isLoading: true,
  login: async () => ({ success: false }),
  loginWithGoogle: async () => ({ success: false }),
  register: async () => ({ success: false }),
  updateUserCpf: async () => ({ success: false }),
  logout: () => {},
  updateBalance: async () => {},
  setLastSpinDate: async () => {},
});

const STORAGE_SESSION_KEY = 'futurobet_auth_session';

function resolveUserKey(u?: Partial<UserAccount> | null): string {
  if (!u) return '';
  if (u.id && String(u.id).trim()) return String(u.id).trim();
  const cleanCpf = (u.cpf || '').replace(/\D/g, '');
  if (cleanCpf) return cleanCpf;
  if (u.googleUid) return `google_${u.googleUid}`;
  const cleanPhone = (u.phone || '').replace(/\D/g, '');
  if (cleanPhone) return `tel_${cleanPhone}`;
  return '';
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [account, setAccount] = useState<UserAccount | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Carrega a sessão salva no dispositivo (Remember Me + Firebase Google Auth)
  useEffect(() => {
    const initAuth = async () => {
      try {
        // Collect all locally stored accounts across keys to sync to Firestore and Backend
        const localAccountsToSync: UserAccount[] = [];
        try {
          for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && (key.startsWith('futurobet_user_') || key.startsWith('vegasbet_user_') || key === STORAGE_SESSION_KEY)) {
              const raw = localStorage.getItem(key);
              if (raw) {
                try {
                  const parsed = JSON.parse(raw);
                  if (parsed && (parsed.cpf || parsed.phone || parsed.id || parsed.email)) {
                    localAccountsToSync.push(parsed);
                  }
                } catch {
                  // ignore
                }
              }
            }
          }
        } catch {
          // ignore
        }

        // Sync local accounts to backend and Firestore
        if (localAccountsToSync.length > 0) {
          fetch('/api/users/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ users: localAccountsToSync }),
          }).catch(() => null);

          localAccountsToSync.forEach(async (u) => {
            const uKey = resolveUserKey(u);
            if (uKey) {
              try {
                await setDoc(doc(db, 'users', uKey), u, { merge: true });
              } catch {
                // ignore
              }
            }
          });
        }

        const savedSession = localStorage.getItem(STORAGE_SESSION_KEY);
        if (savedSession) {
          const sessionData = JSON.parse(savedSession);
          if (sessionData && (sessionData.cpf || sessionData.phone || sessionData.id || sessionData.name || sessionData.email)) {
            const userKey = resolveUserKey(sessionData);

            const fallbackUser: UserAccount = {
              id: userKey || sessionData.id,
              cpf: sessionData.cpf || '',
              name: sessionData.name || 'Jogador FuturoBet',
              phone: sessionData.phone || '',
              email: sessionData.email || '',
              googleUid: sessionData.googleUid || '',
              photoURL: sessionData.photoURL || '',
              authProvider: sessionData.authProvider || (sessionData.googleUid ? 'google' : 'manual'),
              passwordHash: sessionData.passwordHash || '',
              balance: typeof sessionData.balance === 'number' ? (sessionData.balance === 50 ? 0.00 : sessionData.balance) : 0.00,
              balanceBonus: sessionData.balanceBonus || 0.00,
              termsAccepted: true,
              createdAt: sessionData.createdAt || new Date().toISOString(),
              updatedAt: sessionData.updatedAt || new Date().toISOString(),
              lastDailySpin: sessionData.lastDailySpin,
              referralCode: sessionData.referralCode,
            };

            // Set account immediately from local storage so UI doesn't flicker or show logged out
            setAccount(fallbackUser);

            if (userKey) {
              try {
                const userDocRef = doc(db, 'users', userKey);
                const snapshot = await getDoc(userDocRef);
                if (snapshot.exists()) {
                  const userData = { id: userKey, ...(snapshot.data() as UserAccount) };
                  setAccount(userData);
                  localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(userData));
                } else {
                  setDoc(userDocRef, fallbackUser, { merge: true }).catch(() => null);
                }
              } catch (firestoreErr) {
                console.warn('Firestore offline ou restrito na inicialização, usando sessão local:', firestoreErr);
              }
            }
          }
        } else {
          // Check Firebase Auth active Google session first, or stored local user account
          let restored = false;
          try {
            if (typeof auth.authStateReady === 'function') {
              await auth.authStateReady();
            }
            const fbUser = auth.currentUser;
            const explicitlyLoggedOut = sessionStorage.getItem('futurobet_logged_out') === '1';
            if (fbUser && !explicitlyLoggedOut) {
              const gKey = `google_${fbUser.uid}`;
              const snap = await getDoc(doc(db, 'users', gKey)).catch(() => null);
              if (snap && snap.exists()) {
                const userData = { id: gKey, ...(snap.data() as UserAccount) };
                setAccount(userData);
                localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(userData));
                restored = true;
              }
            }
          } catch {
            // ignore
          }

          if (!restored) {
            try {
              const explicitlyLoggedOut = sessionStorage.getItem('futurobet_logged_out') === '1';
              if (!explicitlyLoggedOut) {
                let latestUser: UserAccount | null = null;
                for (let i = 0; i < localStorage.length; i++) {
                  const k = localStorage.key(i);
                  if (k && (k.startsWith('futurobet_user_') || k.startsWith('vegasbet_user_'))) {
                    const raw = localStorage.getItem(k);
                    if (raw) {
                      const u = JSON.parse(raw);
                      if (u && (u.phone || u.name || u.cpf || u.email)) {
                        latestUser = u;
                        break;
                      }
                    }
                  }
                }
                if (latestUser) {
                  setAccount(latestUser);
                  localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(latestUser));
                }
              }
            } catch {
              // ignore
            }
          }
        }
      } catch (err) {
        console.warn('Sessão restaurada com fallback:', err);
      } finally {
        setIsLoading(false);
      }
    };

    initAuth();
  }, []);

  // Escuta atualizações do Firestore em tempo real quando o usuário está logado
  useEffect(() => {
    const uKey = resolveUserKey(account);
    if (!uKey) return;
    const userDocRef = doc(db, 'users', uKey);

    const unsubscribe = onSnapshot(
      userDocRef,
      (snapshot) => {
        if (snapshot.exists()) {
          const liveData = { id: uKey, ...(snapshot.data() as UserAccount) };
          setAccount(liveData);
          localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(liveData));
        }
      },
      (error) => {
        console.warn('Firestore snapshot listener error:', error);
      }
    );

    return () => unsubscribe();
  }, [account?.id, account?.cpf, account?.phone, account?.googleUid]);

  // LOGIN COM GOOGLE (1 Clique + Deduplicação + Fallback amigável para WebViews)
  const loginWithGoogle = useCallback(async (): Promise<GoogleLoginResult> => {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const fbUser = result.user;
      if (!fbUser) {
        return {
          success: false,
          fallbackSuggested: true,
          message: 'Não foi possível obter os dados da sua conta Google. Use o cadastro manual abaixo.',
        };
      }

      const additionalInfo = getAdditionalUserInfo(result);
      const fbIsNewUser = additionalInfo?.isNewUser ?? false;
      const cleanEmail = (fbUser.email || '').trim().toLowerCase();
      const googleUid = fbUser.uid;
      const defaultGoogleId = `google_${googleUid}`;

      // 1. Procurar conta já existente no Firestore (por ID, googleUid ou email)
      let existingUser: UserAccount | null = null;
      let existingDocId: string = '';

      try {
        const directSnap = await getDoc(doc(db, 'users', defaultGoogleId)).catch(() => null);
        if (directSnap && directSnap.exists()) {
          existingUser = directSnap.data() as UserAccount;
          existingDocId = directSnap.id;
        }

        if (!existingUser && googleUid) {
          const qUid = query(collection(db, 'users'), where('googleUid', '==', googleUid), limit(1));
          const snapUid = await getDocs(qUid).catch(() => null);
          if (snapUid && !snapUid.empty) {
            existingUser = snapUid.docs[0].data() as UserAccount;
            existingDocId = snapUid.docs[0].id;
          }
        }

        if (!existingUser && cleanEmail) {
          const qEmail = query(collection(db, 'users'), where('email', '==', cleanEmail), limit(1));
          const snapEmail = await getDocs(qEmail).catch(() => null);
          if (snapEmail && !snapEmail.empty) {
            existingUser = snapEmail.docs[0].data() as UserAccount;
            existingDocId = snapEmail.docs[0].id;
          }
        }
      } catch {
        // Fallback continua para backend e localStorage
      }

      // 2. Procurar no localStorage se ainda não encontrou
      if (!existingUser) {
        try {
          for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && (key.startsWith('futurobet_user_') || key === STORAGE_SESSION_KEY)) {
              const raw = localStorage.getItem(key);
              if (raw) {
                const parsed = JSON.parse(raw) as UserAccount;
                const parsedEmail = (parsed.email || '').trim().toLowerCase();
                if (
                  (parsed.googleUid && parsed.googleUid === googleUid) ||
                  (cleanEmail && parsedEmail === cleanEmail)
                ) {
                  existingUser = parsed;
                  existingDocId = resolveUserKey(parsed) || defaultGoogleId;
                  break;
                }
              }
            }
          }
        } catch {
          // ignore
        }
      }

      // 3. Procurar ou registrar no Backend (/api/users/google-login)
      if (!existingUser) {
        try {
          const res = await fetch('/api/users/google-login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              googleUid,
              email: cleanEmail,
              name: fbUser.displayName || cleanEmail.split('@')[0] || 'Jogador FuturoBet',
              photoURL: fbUser.photoURL || '',
            }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.success && data.user && data.existed) {
              existingUser = data.user as UserAccount;
              existingDocId = resolveUserKey(existingUser) || defaultGoogleId;
            }
          }
        } catch {
          // ignore
        }
      }

      const nowIso = new Date().toISOString();
      const targetKey = existingDocId || existingUser?.id || defaultGoogleId;
      const isTrulyNewUser = !existingUser;

      const finalUser: UserAccount = existingUser
        ? {
            ...existingUser,
            id: targetKey,
            name: existingUser.name || fbUser.displayName || cleanEmail.split('@')[0] || 'Jogador FuturoBet',
            email: cleanEmail || existingUser.email || '',
            googleUid,
            photoURL: fbUser.photoURL || existingUser.photoURL || '',
            authProvider: existingUser.authProvider || 'google',
            termsAccepted: true,
            updatedAt: nowIso,
          }
        : {
            id: targetKey,
            cpf: '',
            name: fbUser.displayName || cleanEmail.split('@')[0] || 'Jogador FuturoBet',
            phone: fbUser.phoneNumber || '',
            email: cleanEmail,
            googleUid,
            photoURL: fbUser.photoURL || '',
            authProvider: 'google',
            passwordHash: '',
            balance: 0.00,
            balanceBonus: 0.00,
            termsAccepted: true,
            createdAt: nowIso,
            updatedAt: nowIso,
            referralCode: 'FUTURO' + Math.floor(1000 + Math.random() * 9000),
          };

      // Salva no Firestore
      try {
        await setDoc(doc(db, 'users', targetKey), finalUser, { merge: true });
      } catch (fsErr) {
        console.warn('Erro ao sincronizar conta Google no Firestore (usando fallback local/backend):', fsErr);
      }

      // Salva no backend
      fetch('/api/users/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user: finalUser }),
      }).catch(() => null);

      sessionStorage.removeItem('futurobet_logged_out');
      localStorage.setItem(`futurobet_user_${targetKey}`, JSON.stringify(finalUser));
      localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(finalUser));
      localStorage.setItem('fb_presell_dismissed', 'true');
      sessionStorage.setItem('fb_presell_dismissed', 'true');
      setAccount(finalUser);

      // Dispara evento no Meta Pixel apenas para cadastros novos
      if ((isTrulyNewUser || fbIsNewUser) && typeof window !== 'undefined' && (window as any).fbq) {
        (window as any).fbq('track', 'CompleteRegistration', {
          content_name: 'Cadastro Google FuturoBet',
          status: true,
        });
      }

      return { success: true, isNewUser: isTrulyNewUser };
    } catch (err: any) {
      const code = err?.code || '';
      const rawMsg = String(err?.message || '').toLowerCase();

      if (code === 'auth/popup-blocked') {
        return {
          success: false,
          fallbackSuggested: true,
          message: 'Seu navegador bloqueou a janela do Google. Use o cadastro rápido abaixo!',
        };
      }
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return {
          success: false,
          fallbackSuggested: true,
          message: 'Janela do Google fechada. Você pode tentar de novo ou preencher abaixo em 10 segundos.',
        };
      }
      if (
        code === 'auth/unauthorized-domain' ||
        code === 'auth/operation-not-allowed' ||
        code === 'auth/web-storage-unsupported' ||
        rawMsg.includes('disallowed_useragent') ||
        rawMsg.includes('webview')
      ) {
        return {
          success: false,
          fallbackSuggested: true,
          message: 'Este navegador não suporta login pelo Google. Preencha seus dados abaixo rapidamente!',
        };
      }

      return {
        success: false,
        fallbackSuggested: true,
        message: 'Não foi possível entrar com o Google agora. Faça seu cadastro rápido logo abaixo!',
      };
    }
  }, []);

  // LOGIN com Telefone, Nome, E-mail ou CPF + Senha
  const login = useCallback(async (identifierInput: string, passwordInput: string, remember: boolean = true) => {
    const cleanIdent = (identifierInput || '').trim();
    if (!cleanIdent || cleanIdent.length < 2) {
      return { success: false, message: 'Informe seu número de telefone ou seu nome.' };
    }
    if (!passwordInput || passwordInput.length < 4) {
      return { success: false, message: 'A senha deve conter no mínimo 4 dígitos.' };
    }

    const cleanDigits = cleanIdent.replace(/\D/g, '');
    const nameSearch = cleanIdent.toLowerCase();

    try {
      // 1. Procurar em contas salvas no aparelho (localStorage)
      let localMatchedUser: UserAccount | null = null;
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && (key.startsWith('futurobet_user_') || key.startsWith('vegasbet_user_') || key === STORAGE_SESSION_KEY)) {
            const raw = localStorage.getItem(key);
            if (raw) {
              try {
                const parsed = JSON.parse(raw) as UserAccount;
                if (parsed) {
                  const uPhone = (parsed.phone || '').replace(/\D/g, '');
                  const uCpf = (parsed.cpf || '').replace(/\D/g, '');
                  const uName = (parsed.name || '').trim().toLowerCase();
                  const uEmail = (parsed.email || '').trim().toLowerCase();

                  const phoneMatches = cleanDigits.length >= 8 && uPhone.length >= 8 && (uPhone.includes(cleanDigits) || cleanDigits.includes(uPhone));
                  const cpfMatches = cleanDigits.length >= 10 && uCpf === cleanDigits;
                  const emailMatches = nameSearch.includes('@') && uEmail === nameSearch;
                  const nameMatches = nameSearch.length >= 3 && uName.length >= 3 && (uName === nameSearch || uName.includes(nameSearch) || nameSearch.includes(uName));

                  if (phoneMatches || cpfMatches || emailMatches || nameMatches) {
                    localMatchedUser = parsed;
                    break;
                  }
                }
              } catch {
                // ignore
              }
            }
          }
        }
      } catch {
        // ignore
      }

      if (localMatchedUser) {
        if (localMatchedUser.authProvider === 'google' && !localMatchedUser.passwordHash) {
          return {
            success: false,
            message: 'Esta conta usa acesso pelo Google. Clique em "Continuar com Google" acima para entrar!',
          };
        }

        const isPassValid = await verifyPassword(passwordInput, localMatchedUser.passwordHash);
        if (!isPassValid) {
          return { success: false, message: 'Senha incorreta. Confira a senha digitada.' };
        }

        const updatedUser = {
          ...localMatchedUser,
          updatedAt: new Date().toISOString(),
        };

        const uKey = resolveUserKey(updatedUser);
        if (uKey) {
          try {
            setDoc(doc(db, 'users', uKey), updatedUser, { merge: true }).catch(() => null);
          } catch {}
          localStorage.setItem(`futurobet_user_${uKey}`, JSON.stringify(updatedUser));
        }

        fetch('/api/users/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user: updatedUser }),
        }).catch(() => null);

        sessionStorage.removeItem('futurobet_logged_out');
        setAccount(updatedUser);
        if (remember) {
          localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(updatedUser));
        }
        return { success: true };
      }

      // 2. Procurar no Servidor Backend (/api/users/login)
      try {
        const res = await fetch('/api/users/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: cleanIdent, password: passwordInput }),
        });
        const data = await res.json();
        if (data.success && data.user) {
          const serverUser: UserAccount = {
            id: data.user.id,
            cpf: data.user.cpf || '',
            name: data.user.name || 'Jogador FuturoBet',
            phone: data.user.phone || '',
            email: data.user.email || '',
            googleUid: data.user.googleUid || '',
            photoURL: data.user.photoURL || '',
            authProvider: data.user.authProvider || 'manual',
            passwordHash: data.user.passwordHash || passwordInput,
            balance: typeof data.user.balance === 'number' ? (data.user.balance === 50 ? 0.00 : data.user.balance) : 0.00,
            balanceBonus: data.user.balanceBonus || 0.00,
            termsAccepted: true,
            createdAt: data.user.createdAt || new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            referralCode: data.user.referralCode,
          };

          const uKey = resolveUserKey(serverUser);
          if (uKey) {
            localStorage.setItem(`futurobet_user_${uKey}`, JSON.stringify(serverUser));
          }
          if (remember) {
            localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(serverUser));
          }
          sessionStorage.removeItem('futurobet_logged_out');
          localStorage.setItem('fb_presell_dismissed', 'true');
          sessionStorage.setItem('fb_presell_dismissed', 'true');
          setAccount(serverUser);
          return { success: true };
        } else if (data.error && !data.notFound) {
          return { success: false, message: data.error };
        }
      } catch (backendErr) {
        console.warn('Backend login fallback:', backendErr);
      }

      // 3. Fallback no Firestore por número
      if (cleanDigits.length >= 8) {
        try {
          const docDirect = await getDoc(doc(db, 'users', cleanDigits)).catch(() => null);
          const docTel = !docDirect?.exists() ? await getDoc(doc(db, 'users', `tel_${cleanDigits}`)).catch(() => null) : null;
          const matchedSnap = (docDirect && docDirect.exists()) ? docDirect : (docTel && docTel.exists() ? docTel : null);

          if (matchedSnap) {
            const firestoreUser = { id: matchedSnap.id, ...(matchedSnap.data() as UserAccount) };
            if (firestoreUser.authProvider === 'google' && !firestoreUser.passwordHash) {
              return {
                success: false,
                message: 'Esta conta usa acesso pelo Google. Clique em "Continuar com Google" acima para entrar!',
              };
            }
            const isPassValid = await verifyPassword(passwordInput, firestoreUser.passwordHash);
            if (!isPassValid) {
              return { success: false, message: 'Senha incorreta. Confira a senha digitada.' };
            }

            sessionStorage.removeItem('futurobet_logged_out');
            setAccount(firestoreUser);
            if (remember) {
              localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(firestoreUser));
            }
            localStorage.setItem('fb_presell_dismissed', 'true');
            sessionStorage.setItem('fb_presell_dismissed', 'true');
            return { success: true };
          }
        } catch {
          // ignore
        }
      }

      return {
        success: false,
        message: 'Não encontramos uma conta com este telefone ou nome. Cadastre-se em segundos!',
      };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erro ao realizar login. Tente novamente.' };
    }
  }, []);

  // CADASTRO DE NOVO JOGADOR (Nome, Celular e Senha)
  const register = useCallback(async (data: {
    name: string;
    phone: string;
    password: string;
    termsAccepted: boolean;
    cpf?: string;
  }) => {
    if (!data.name || data.name.trim().length < 3) {
      return { success: false, message: 'Por favor, informe seu nome completo.' };
    }
    const cleanPhone = (data.phone || '').replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      return { success: false, message: 'Informe seu WhatsApp ou Telefone com DDD (ex: 11 99999-9999).' };
    }
    if (!data.password || data.password.length < 4) {
      return { success: false, message: 'Crie uma senha de no mínimo 4 caracteres.' };
    }
    if (!data.termsAccepted) {
      return { success: false, message: 'Você precisa confirmar que tem mais de 18 anos.' };
    }

    const cleanCpf = data.cpf ? data.cpf.replace(/\D/g, '') : '';
    if (cleanCpf && !validateCPF(cleanCpf)) {
      return { success: false, message: 'CPF inválido. Verifique os dígitos.' };
    }

    const userKey = cleanCpf || `tel_${cleanPhone}`;
    const hashedPassword = await hashPassword(data.password);

    const newUser: UserAccount = {
      id: userKey,
      cpf: cleanCpf,
      name: data.name.trim(),
      phone: data.phone.trim(),
      authProvider: 'manual',
      passwordHash: hashedPassword,
      balance: 0.00,
      balanceBonus: 0.00,
      termsAccepted: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      referralCode: 'FUTURO' + Math.floor(1000 + Math.random() * 9000),
    };

    try {
      const userDocRef = doc(db, 'users', userKey);
      try {
        await setDoc(userDocRef, newUser, { merge: true });
      } catch (err) {
        console.warn('Erro ao salvar no Firestore (usando fallback offline):', err);
      }

      fetch('/api/users/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user: newUser }),
      }).catch(() => null);

      sessionStorage.removeItem('futurobet_logged_out');
      localStorage.setItem(`futurobet_user_${userKey}`, JSON.stringify(newUser));
      localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(newUser));
      localStorage.setItem('fb_presell_dismissed', 'true');
      sessionStorage.setItem('fb_presell_dismissed', 'true');
      setAccount(newUser);

      if (typeof window !== 'undefined' && (window as any).fbq) {
        (window as any).fbq('track', 'CompleteRegistration', {
          content_name: 'Cadastro FuturoBet',
          status: true,
        });
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erro ao realizar cadastro.' };
    }
  }, []);

  // ATUALIZAR CPF DO USUÁRIO (Preenchido no primeiro Saque PIX)
  const updateUserCpf = useCallback(async (cpfInput: string) => {
    const cleanCpf = (cpfInput || '').replace(/\D/g, '');
    if (!validateCPF(cleanCpf)) {
      return { success: false, message: 'CPF inválido. Por favor, digite os 11 dígitos do seu CPF.' };
    }

    if (!account) {
      return { success: false, message: 'Nenhum jogador conectado.' };
    }

    const primaryKey = resolveUserKey(account) || cleanCpf;
    const updated: UserAccount = {
      ...account,
      id: primaryKey,
      cpf: cleanCpf,
      updatedAt: new Date().toISOString(),
    };

    setAccount(updated);
    localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(updated));
    localStorage.setItem(`futurobet_user_${primaryKey}`, JSON.stringify(updated));

    try {
      await setDoc(doc(db, 'users', primaryKey), updated, { merge: true });
    } catch (e) {
      console.warn('Erro ao salvar CPF no Firestore:', e);
    }

    fetch('/api/users/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user: updated }),
    }).catch(() => null);

    return { success: true };
  }, [account]);

  // LOGOUT
  const logout = useCallback(() => {
    sessionStorage.setItem('futurobet_logged_out', '1');
    localStorage.removeItem(STORAGE_SESSION_KEY);
    setAccount(null);
    signOut(auth).catch(() => null);
  }, []);

  // ATUALIZAR SALDO
  const updateBalance = useCallback(async (newBalance: number) => {
    const cleanBal = parseFloat(Math.max(0, newBalance).toFixed(2));
    setAccount((prev) => (prev ? { ...prev, balance: cleanBal } : null));

    if (account) {
      const uKey = resolveUserKey(account);
      if (uKey) {
        const userDocRef = doc(db, 'users', uKey);
        try {
          await updateDoc(userDocRef, {
            balance: cleanBal,
            updatedAt: new Date().toISOString(),
          });
        } catch {
          // Fallback local
        }

        const updated = { ...account, balance: cleanBal, updatedAt: new Date().toISOString() };
        localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(updated));
        localStorage.setItem(`futurobet_user_${uKey}`, JSON.stringify(updated));
      }
    }
  }, [account]);

  // REGISTRAR DATA DA ROLETA DIÁRIA
  const setLastSpinDate = useCallback(async (dateStr: string) => {
    setAccount((prev) => (prev ? { ...prev, lastDailySpin: dateStr } : null));
    if (account) {
      const uKey = resolveUserKey(account);
      if (uKey) {
        const userDocRef = doc(db, 'users', uKey);
        try {
          await updateDoc(userDocRef, {
            lastDailySpin: dateStr,
            updatedAt: new Date().toISOString(),
          });
        } catch {
          // Fallback local
        }
      }
    }
  }, [account]);

  return (
    <AuthContext.Provider
      value={{
        account,
        isLoggedIn: !!account,
        isLoading,
        login,
        loginWithGoogle,
        register,
        updateUserCpf,
        logout,
        updateBalance,
        setLastSpinDate,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
