import React, { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import { Eye, EyeOff, KeyRound, Lock, Mail, Moon, ShieldCheck, Sun } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { typewriterAudio } from '../utils/typewriterAudio';

interface LoginGateProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onAuthenticated: (user: User) => void;
  onAdminAuthenticated: (session: { token: string; email: string }) => void;
}

interface AdminAuthStatus {
  adminEmail: string;
  adminPasswordConfigured: boolean;
  usingEnvSecret: boolean;
}

function mapFirebaseAuthError(code: string): string {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'E-mail ou senha incorretos. Verifique seus dados ou entre com sua conta Gmail.';
    case 'auth/invalid-email':
      return 'Formato de e-mail inválido.';
    case 'auth/email-already-in-use':
      return 'Este e-mail já possui cadastro. Use a aba "Entrar" ou clique em "Entrar com conta Gmail".';
    case 'auth/weak-password':
      return 'A senha deve conter no mínimo 6 caracteres.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas seguidas. Aguarde alguns minutos ou entre com sua conta Gmail.';
    case 'auth/operation-not-allowed':
      return 'Para contas comuns com e-mail e senha, ative o provedor E-mail/senha no Firebase Console ou acesse pelo botão "Entrar com conta Gmail (Google)" acima.';
    case 'auth/popup-blocked':
      return 'O navegador bloqueou a janela de login do Google. Permita pop-ups para este site e tente novamente.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return '';
    default:
      return 'Não foi possível concluir a autenticação. Tente novamente.';
  }
}

export const LoginGate: React.FC<LoginGateProps> = ({
  darkMode,
  onToggleDarkMode,
  onAuthenticated,
  onAdminAuthenticated,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [loadingEmail, setLoadingEmail] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [adminStatus, setAdminStatus] = useState<AdminAuthStatus>({
    adminEmail: 'gregoriojr2003@gmail.com',
    adminPasswordConfigured: false,
    usingEnvSecret: false,
  });

  useEffect(() => {
    let mounted = true;
    const loadStatus = async () => {
      try {
        const res = await fetch('/api/gregorio/auth/status');
        if (!res.ok) return;
        const data = (await res.json()) as AdminAuthStatus;
        if (mounted && data.adminEmail) {
          setAdminStatus(data);
        }
      } catch {
        // Keep default status
      }
    };
    void loadStatus();
    return () => {
      mounted = false;
    };
  }, []);

  const isTypingAdminEmail =
    email.trim().toLowerCase() === adminStatus.adminEmail.trim().toLowerCase();
  const isFirstRunAdminClaim = isTypingAdminEmail && !adminStatus.adminPasswordConfigured;

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setLoadingGoogle(true);
    typewriterAudio.playKeyClack();
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      typewriterAudio.playCarriageReturnBell();
      onAuthenticated(cred.user);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const friendly = mapFirebaseAuthError(code);
      if (friendly) setErrorMsg(friendly);
    } finally {
      setLoadingGoogle(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMsg('Informe e-mail e senha para continuar.');
      return;
    }

    // Server-side Admin Password Claim / Login flow for the configured Admin email
    if (isTypingAdminEmail) {
      if (isFirstRunAdminClaim && password.length < 8) {
        setErrorMsg('A senha de administrador deve ter no mínimo 8 caracteres.');
        return;
      }

      setLoadingEmail(true);
      typewriterAudio.playKeyClack();
      try {
        const endpoint = isFirstRunAdminClaim
          ? '/api/gregorio/auth/admin-claim'
          : '/api/gregorio/auth/admin-login';
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: trimmedEmail, password }),
        });
        const data = (await res.json()) as { token?: string; email?: string; error?: string };
        if (!res.ok || !data.token || !data.email) {
          setErrorMsg(data.error || 'E-mail ou senha inválidos.');
          return;
        }
        setAdminStatus((prev) => ({ ...prev, adminPasswordConfigured: true }));
        typewriterAudio.playCarriageReturnBell();
        onAdminAuthenticated({ token: data.token, email: data.email });
        return;
      } catch {
        setErrorMsg('Falha ao validar credenciais de administrador no servidor.');
        return;
      } finally {
        setLoadingEmail(false);
      }
    }

    // Standard Firebase Email/Password flow for non-admin accounts
    if (mode === 'register' && password.length < 6) {
      setErrorMsg('A senha deve ter pelo menos 6 caracteres.');
      return;
    }

    setLoadingEmail(true);
    typewriterAudio.playKeyClack();
    try {
      if (mode === 'login') {
        const cred = await signInWithEmailAndPassword(auth, trimmedEmail, password);
        typewriterAudio.playCarriageReturnBell();
        onAuthenticated(cred.user);
      } else {
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Non-fatal if verification email dispatch is throttled
        }
        typewriterAudio.playCarriageReturnBell();
        onAuthenticated(cred.user);
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const friendly = mapFirebaseAuthError(code);
      if (friendly) setErrorMsg(friendly);
    } finally {
      setLoadingEmail(false);
    }
  };

  const handleResetPassword = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMsg('Digite seu e-mail acima antes de solicitar a redefinição de senha.');
      return;
    }
    if (isTypingAdminEmail) {
      setInfoMsg(
        'Para redefinir a senha do administrador, defina a variável ADMIN_PASSWORD em Settings > Secrets ou entre com sua conta Gmail acima.'
      );
      return;
    }
    setLoadingEmail(true);
    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
      setInfoMsg('E-mail de redefinição de senha enviado. Verifique sua caixa de entrada e spam.');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const friendly = mapFirebaseAuthError(code);
      if (friendly) setErrorMsg(friendly);
    } finally {
      setLoadingEmail(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F4EFE6] dark:bg-[#141210] text-stone-900 dark:text-stone-100 transition-colors">
      {/* Compact Header */}
      <header className="h-13 pt-safe flex items-center justify-between px-4 sm:px-6 border-b border-stone-300 dark:border-stone-800 bg-[#EBE4D6]/95 dark:bg-[#1A1714]/95">
        <span className="font-display text-lg sm:text-xl font-bold tracking-tight text-stone-950 dark:text-amber-50">
          Gregório · Forense
        </span>
        <button
          type="button"
          onClick={onToggleDarkMode}
          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center px-2 py-1 text-xs font-typewriter bg-[#FBF8F1] dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded hover:bg-stone-200 transition-colors cursor-pointer"
          title="Alternar tema Claro/Escuro"
        >
          {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>
      </header>

      {/* Centered Archival Typewriter Login Sheet */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md">
          {/* Platen Top Bar */}
          <div className="bg-stone-900 dark:bg-stone-950 text-stone-200 px-4 py-2.5 rounded-t-lg border-b-2 border-amber-800/70 flex items-center justify-between font-typewriter">
            <span className="text-xs font-bold tracking-wider text-amber-200 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>ACESSO RESTRITO</span>
            </span>
            <span className="text-[11px] text-stone-400">Identificação Obrigatória</span>
          </div>

          <div className="typewriter-paper border-x border-b border-stone-300 dark:border-stone-700 rounded-b-lg p-5 sm:p-7 space-y-5 font-typewriter">
            <div className="space-y-1 text-center">
              <h1 className="text-sm sm:text-base font-bold text-stone-950 dark:text-amber-100 uppercase tracking-wide">
                SOU O SEU DIGITADOR GREGÓRIO
              </h1>
              <p className="text-xs text-stone-600 dark:text-stone-400">
                Faça login com sua conta Gmail ou e-mail e senha para acessar.
              </p>
            </div>

            {/* Primary Gmail / Google Account Button */}
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loadingGoogle || loadingEmail}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-xs sm:text-sm font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-amber-800 dark:hover:bg-amber-700 disabled:opacity-50 rounded transition-colors cursor-pointer"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
                />
              </svg>
              <span>{loadingGoogle ? 'Conectando conta Gmail...' : 'Entrar com conta Gmail (Google)'}</span>
            </button>

            {/* Divider */}
            <div className="flex items-center gap-3 text-[11px] text-stone-500 dark:text-stone-400">
              <span className="h-px flex-1 bg-stone-300 dark:bg-stone-700" />
              <span>ou login e senha</span>
              <span className="h-px flex-1 bg-stone-300 dark:bg-stone-700" />
            </div>

            {/* Login / Register Toggle */}
            {!isTypingAdminEmail && (
              <div className="grid grid-cols-2 bg-stone-200/80 dark:bg-stone-900 p-0.5 rounded border border-stone-300 dark:border-stone-700">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className={`min-h-[36px] text-xs font-bold rounded transition-colors cursor-pointer ${
                    mode === 'login'
                      ? 'bg-[#FBF8F1] dark:bg-stone-800 text-stone-950 dark:text-amber-100 shadow-xs'
                      : 'text-stone-600 dark:text-stone-400'
                  }`}
                >
                  Entrar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className={`min-h-[36px] text-xs font-bold rounded transition-colors cursor-pointer ${
                    mode === 'register'
                      ? 'bg-[#FBF8F1] dark:bg-stone-800 text-stone-950 dark:text-amber-100 shadow-xs'
                      : 'text-stone-600 dark:text-stone-400'
                  }`}
                >
                  Criar conta
                </button>
              </div>
            )}

            {/* First-Run Admin Setup Indicator */}
            {isFirstRunAdminClaim && (
              <div className="p-2.5 rounded bg-emerald-950/10 dark:bg-emerald-950/35 border border-emerald-700/50 text-emerald-950 dark:text-emerald-200 text-xs leading-relaxed flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-800 dark:text-emerald-300" />
                <span>
                  <strong>Primeiro acesso ADM:</strong> digite sua senha de administrador (mín. 8 caracteres) abaixo para cadastrá-la com criptografia no servidor e liberar o acesso livre.
                </span>
              </div>
            )}

            {/* Email & Password Form */}
            <form onSubmit={handleEmailSubmit} className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                  E-MAIL (GMAIL OU CORPORATIVO)
                </label>
                <div className="relative flex items-center">
                  <Mail className="w-4 h-4 text-stone-500 absolute left-3 pointer-events-none" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="seuemail@gmail.com"
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 text-xs bg-[#FBF8F1] dark:bg-[#141210] border border-stone-400 dark:border-stone-700 rounded text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                  {isFirstRunAdminClaim ? 'DEFINIR SENHA DE ADMINISTRADOR' : 'SENHA'}
                </label>
                <div className="relative flex items-center">
                  <KeyRound className="w-4 h-4 text-stone-500 absolute left-3 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={isFirstRunAdminClaim ? 8 : 6}
                    autoComplete={
                      isFirstRunAdminClaim || mode === 'register'
                        ? 'new-password'
                        : 'current-password'
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isFirstRunAdminClaim ? 'Mínimo 8 caracteres' : 'Digite sua senha'}
                    className="w-full min-h-[44px] pl-9 pr-10 py-2 text-xs bg-[#FBF8F1] dark:bg-[#141210] border border-stone-400 dark:border-stone-700 rounded text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-800"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label="Mostrar ou ocultar senha"
                    className="absolute right-2.5 p-1 text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div className="p-2.5 rounded bg-rose-950/10 dark:bg-rose-950/40 border border-rose-700/50 text-rose-900 dark:text-rose-200 text-xs leading-relaxed break-words">
                  {errorMsg}
                </div>
              )}

              {infoMsg && (
                <div className="p-2.5 rounded bg-emerald-950/10 dark:bg-emerald-950/40 border border-emerald-700/50 text-emerald-900 dark:text-emerald-200 text-xs leading-relaxed break-words">
                  {infoMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={loadingEmail || loadingGoogle}
                className="w-full min-h-[44px] px-4 py-2 text-xs sm:text-sm font-bold text-stone-900 dark:text-amber-50 bg-[#EBE4D6] hover:bg-amber-100 dark:bg-stone-800 dark:hover:bg-stone-700 border border-stone-400 dark:border-stone-600 disabled:opacity-50 rounded transition-colors cursor-pointer"
              >
                {loadingEmail
                  ? 'Validando credenciais...'
                  : isFirstRunAdminClaim
                    ? 'Cadastrar Senha ADM e Entrar'
                    : isTypingAdminEmail
                      ? 'Entrar como Administrador'
                      : mode === 'login'
                        ? 'Entrar com E-mail e Senha'
                        : 'Criar Conta e Entrar'}
              </button>

              {mode === 'login' && !isFirstRunAdminClaim && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleResetPassword}
                    disabled={loadingEmail}
                    className="text-[11px] text-amber-900 dark:text-amber-300 hover:underline cursor-pointer"
                  >
                    Esqueci minha senha
                  </button>
                </div>
              )}
            </form>

            <div className="pt-2 border-t border-stone-300/80 dark:border-stone-800 text-[11px] text-stone-600 dark:text-stone-400 text-center leading-relaxed">
              Degustação: 05 usos diários por conta/dispositivo/rede. Conta de Administrador possui acesso livre.
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
