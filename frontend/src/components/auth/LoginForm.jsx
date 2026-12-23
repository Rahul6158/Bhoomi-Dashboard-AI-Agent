import { useState } from 'react';
import { AlertCircle, KeyRound, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export function LoginForm() {
  const {
    signInWithEmail,
    sendPasswordReset,
    mfaRequired,
    verifyMfaTotp,
    authError,
    loading,
  } = useAuth();

  const demoUser = (import.meta.env.VITE_DEMO_USER || '').trim();
  const demoPassword = import.meta.env.VITE_DEMO_PASSWORD || '';
  const hasDemoLogin = Boolean(demoUser && demoPassword);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [resetMode, setResetMode] = useState(false);
  const [resetMessage, setResetMessage] = useState('');
  const [localError, setLocalError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLocalError('');
    setResetMessage('');

    if (resetMode) {
      if (!email.trim()) {
        setLocalError('Enter your official email address.');
        return;
      }
      setSubmitting(true);
      try {
        await sendPasswordReset(email.trim());
        setResetMessage('If an account exists for that email, a password reset link has been sent.');
      } catch (err) {
        setLocalError(err.message || 'Could not send reset email.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mfaRequired) {
      if (!totpCode.trim()) {
        setLocalError('Enter your 6-digit authenticator code.');
        return;
      }
      setSubmitting(true);
      try {
        await verifyMfaTotp(totpCode.trim());
      } catch (err) {
        setLocalError(err.message || 'MFA verification failed.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!email.trim() || !password) {
      setLocalError('Username or email and password are required.');
      return;
    }
    setSubmitting(true);
    try {
      await signInWithEmail(email.trim(), password);
    } catch (err) {
      setLocalError(err.message || 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = localError || authError;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {displayError && (
        <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
          <span>{displayError}</span>
        </div>
      )}

      {resetMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
          {resetMessage}
        </div>
      )}

      {mfaRequired ? (
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Multi-Factor Authentication Code
          </label>
          <div className="relative">
            <KeyRound className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              placeholder="123456"
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              autoFocus
            />
          </div>
        </div>
      ) : (
        <>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Username or Email
            </label>
            <div className="relative">
              <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter username or email"
                autoComplete="username"
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-[#141414] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
              />
            </div>
          </div>

          {!resetMode && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-[#141414] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
                />
              </div>
            </div>
          )}
        </>
      )}

      <button
        type="submit"
        disabled={submitting || loading}
        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#141414] text-[#FAF7F2] text-sm font-semibold hover:bg-[#27272A] disabled:opacity-60 transition-colors cursor-pointer"
      >
        <ShieldCheck className="h-4 w-4" />
        {submitting || loading
          ? 'Signing in...'
          : resetMode
            ? 'Send Password Reset Email'
            : mfaRequired
              ? 'Verify MFA Code'
              : 'Sign In'}
      </button>

      {hasDemoLogin && !resetMode && !mfaRequired && (
        <button
          type="button"
          disabled={submitting || loading}
          onClick={() => {
            setEmail(demoUser);
            setPassword(demoPassword);
            setLocalError('');
            setSubmitting(true);
            void signInWithEmail(demoUser, demoPassword)
              .catch((err) => setLocalError(err.message || 'Demo login failed.'))
              .finally(() => setSubmitting(false));
          }}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-slate-50 text-slate-800 text-xs font-semibold hover:bg-slate-100 disabled:opacity-60 transition-colors cursor-pointer"
        >
          Use Demo Login ({demoUser})
        </button>
      )}

      <div className="flex items-center justify-between text-xs pt-1">
        <button
          type="button"
          onClick={() => {
            setResetMode(false);
            setLocalError('');
            setResetMessage('Contact your administrator to reset your password.');
          }}
          className="text-slate-700 hover:text-[#141414] hover:underline font-medium"
        >
          Forgot password?
        </button>
        <span className="text-slate-400">Authorized access only</span>
      </div>
    </form>
  );
}
