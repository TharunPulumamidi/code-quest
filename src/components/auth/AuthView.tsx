import { useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  mapFirebaseAuthError,
  validateDisplayName,
  validateEmail,
  validatePassword,
} from '../../lib/authErrors';
import { soundFX } from '../../utils/sound';

type AuthMode = 'login' | 'signup' | 'forgot';

interface AuthViewProps {
  initialMode?: AuthMode;
  redirectNotice?: string;
  onSuccess: () => void;
  onBackHome: () => void;
}

export function AuthView({
  initialMode = 'login',
  redirectNotice,
  onSuccess,
  onBackHome,
}: AuthViewProps) {
  const { signInWithEmail, signUpWithEmail, signInWithGoogle, resetPassword } =
    useAuth();

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [duplicateEmailHint, setDuplicateEmailHint] = useState(false);
  const [providerDisabledHint, setProviderDisabledHint] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);

  const clearFeedback = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setDuplicateEmailHint(false);
    setProviderDisabledHint(false);
  };

  const switchMode = (nextMode: AuthMode) => {
    soundFX.playClick();
    setMode(nextMode);
    clearFeedback();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    const emailErr = validateEmail(email);
    if (emailErr) {
      setErrorMsg(emailErr);
      return;
    }

    if (mode === 'forgot') {
      setSubmitting(true);
      try {
        await resetPassword(email);
        soundFX.playSuccess();
        setSuccessMsg(
          `Password reset link sent to ${email.trim()}. Check your inbox (and spam folder) to set a new password.`
        );
      } catch (err) {
        soundFX.playError();
        setErrorMsg(mapFirebaseAuthError(err).message);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const passErr = validatePassword(password);
    if (passErr) {
      setErrorMsg(passErr);
      return;
    }

    if (mode === 'signup') {
      const nameErr = validateDisplayName(name);
      if (nameErr) {
        setErrorMsg(nameErr);
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'signup') {
        await signUpWithEmail(name, email, password);
      } else {
        await signInWithEmail(email, password);
      }
      soundFX.playSuccess();
      onSuccess();
    } catch (err) {
      soundFX.playError();
      const mapped = mapFirebaseAuthError(err);
      setErrorMsg(mapped.message);
      setDuplicateEmailHint(Boolean(mapped.isDuplicateEmail));
      setProviderDisabledHint(Boolean(mapped.isProviderDisabled));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    clearFeedback();
    setGoogleSubmitting(true);
    try {
      await signInWithGoogle();
      soundFX.playSuccess();
      onSuccess();
    } catch (err) {
      soundFX.playError();
      const mapped = mapFirebaseAuthError(err);
      setErrorMsg(mapped.message);
    } finally {
      setGoogleSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg px-4 py-10 sm:px-6">
      <button
        type="button"
        onClick={() => {
          soundFX.playClick();
          onBackHome();
        }}
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-400 hover:text-white transition-colors mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Home
      </button>

      <div className="rounded-3xl border border-white/[0.09] bg-[#0B1224] p-6 sm:p-8 shadow-2xl shadow-black/40">
        {redirectNotice && (
          <div className="mb-5 rounded-xl border border-indigo-500/35 bg-indigo-500/10 px-4 py-3 text-xs sm:text-sm text-indigo-200">
            {redirectNotice}
          </div>
        )}

        <div className="mb-6">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            {mode === 'login'
              ? 'Sign in to CODEQUEST'
              : mode === 'signup'
              ? 'Create your player profile'
              : 'Reset your password'}
          </h1>
          <p className="text-sm text-slate-400 mt-1.5">
            {mode === 'login'
              ? 'Load your saved XP, unlocked levels, stars, and achievements from any device.'
              : mode === 'signup'
              ? 'Save your C programming progress, XP rank, and achievements securely to the cloud.'
              : 'Enter your account email and we will send you a password reset link.'}
          </p>
        </div>

        {/* Mode Switcher Tabs (Login / Sign Up) */}
        {mode !== 'forgot' && (
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl border border-white/[0.08] bg-[#080E1E] mb-6">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`relative py-2 rounded-lg text-sm font-medium transition-colors ${
                mode === 'login' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {mode === 'login' && (
                <motion.span
                  layoutId="auth-mode-tab"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 shadow-sm shadow-indigo-950/50"
                />
              )}
              <span className="relative z-10">Sign In</span>
            </button>
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className={`relative py-2 rounded-lg text-sm font-medium transition-colors ${
                mode === 'signup' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {mode === 'signup' && (
                <motion.span
                  layoutId="auth-mode-tab"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 shadow-sm shadow-indigo-950/50"
                />
              )}
              <span className="relative z-10">Create Account</span>
            </button>
          </div>
        )}

        {/* Google Sign-In */}
        {mode !== 'forgot' && (
          <>
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={submitting || googleSubmitting}
              className="w-full inline-flex items-center justify-center gap-3 rounded-xl border border-slate-700 bg-[#111A34] hover:bg-[#172242] disabled:opacity-50 px-4 py-3 text-sm font-semibold text-white transition-colors"
            >
              {googleSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
                  />
                </svg>
              )}
              {googleSubmitting ? 'Connecting to Google...' : 'Continue with Google'}
            </button>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-800" />
              <span className="text-xs text-slate-500">or with email</span>
              <div className="h-px flex-1 bg-slate-800" />
            </div>
          </>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {mode === 'signup' && (
            <div>
              <label
                htmlFor="auth-name"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Full Name
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-name"
                  type="text"
                  value={name}
                  maxLength={40}
                  autoComplete="name"
                  onChange={(e) => {
                    setName(e.target.value);
                    if (errorMsg) clearFeedback();
                  }}
                  placeholder="Alex Mercer"
                  className="w-full rounded-xl border border-slate-700 bg-[#070B16] pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                />
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="auth-email"
                type="email"
                value={email}
                maxLength={120}
                autoComplete="email"
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (errorMsg || successMsg) clearFeedback();
                }}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-slate-700 bg-[#070B16] pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
              />
            </div>
          </div>

          {mode !== 'forgot' && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-slate-300"
                >
                  Password
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-xs text-indigo-400 hover:text-indigo-300 transition-colors"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMsg) clearFeedback();
                  }}
                  placeholder="At least 6 characters"
                  className="w-full rounded-xl border border-slate-700 bg-[#070B16] pl-10 pr-11 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          {mode === 'signup' && (
            <div>
              <label
                htmlFor="auth-confirm-password"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Confirm Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  autoComplete="new-password"
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (errorMsg) clearFeedback();
                  }}
                  placeholder="Repeat your password"
                  className="w-full rounded-xl border border-slate-700 bg-[#070B16] pl-10 pr-11 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white transition-colors"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200 space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{errorMsg}</span>
              </div>
              {duplicateEmailHint && (
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-xs font-semibold text-indigo-300 hover:text-white underline"
                >
                  Switch to Sign In with this email →
                </button>
              )}
              {providerDisabledHint && (
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={googleSubmitting}
                  className="text-xs font-semibold text-blue-300 hover:text-white underline"
                >
                  Continue with Google Sign-In instead →
                </button>
              )}
            </div>
          )}

          {successMsg && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs text-emerald-200 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
              <span>{successMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || googleSubmitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 hover:-translate-y-0.5 disabled:hover:translate-y-0 disabled:opacity-50 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-950/50 transition-all"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            {mode === 'login'
              ? submitting
                ? 'Signing In...'
                : 'Sign In'
              : mode === 'signup'
              ? submitting
                ? 'Creating Account...'
                : 'Create Account'
              : submitting
              ? 'Sending Reset Link...'
              : 'Send Reset Link'}
          </button>

          {mode === 'forgot' && (
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="w-full text-center text-xs font-medium text-slate-400 hover:text-white transition-colors pt-1"
            >
              Back to Sign In
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
