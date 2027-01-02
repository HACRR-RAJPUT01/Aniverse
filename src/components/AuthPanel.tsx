import React, {useState} from 'react';
import {Eye, EyeOff, Lock, Mail, User} from 'lucide-react';
import {useAuth} from '../context/AuthContext';
import {BrandLogo} from './BrandLogo';

type AuthMode = 'signin' | 'signup' | 'reset';

interface AuthPanelProps {
  title?: string;
  subtitle?: string;
}

const GoogleMark: React.FC = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
    <path
      fill="#EA4335"
      d="M12 10.2v3.9h5.4c-.2 1.2-1.5 3.6-5.4 3.6-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.1 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
    />
    <path
      fill="#34A853"
      d="M3.3 7.3l3.2 2.3C7.4 7.7 9.5 6.2 12 6.2c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.1 14.6 2.2 12 2.2 8.2 2.2 4.9 4.3 3.3 7.3z"
    />
    <path
      fill="#FBBC05"
      d="M12 21.8c2.6 0 4.8-.9 6.4-2.4l-3-2.5c-.8.6-1.9 1-3.4 1-2.6 0-4.8-1.7-5.5-4.1l-3.2 2.5c1.6 3.2 4.9 5.5 8.7 5.5z"
    />
    <path
      fill="#4285F4"
      d="M21.4 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.4c-.3 1.3-1.1 2.4-2 3.1l3 2.5c1.8-1.6 3-4.1 3-7.9z"
    />
  </svg>
);

export const AuthPanel: React.FC<AuthPanelProps> = ({
  title = 'Welcome to AniVerse',
  subtitle = 'Anime. Anytime. Anywhere. Sign in to sync your Watchlist, progress, and preferences.',
}) => {
  const {signIn, signInEmail, signUpEmail, resetPassword, signingIn, authError, clearAuthError} = useAuth();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setResetSent(false);
    clearAuthError();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'signin') {
      await signInEmail(email, password);
    } else if (mode === 'signup') {
      await signUpEmail(name, email, password);
    } else {
      const ok = await resetPassword(email);
      if (ok) setResetSent(true);
    }
  };

  return (
    <div className="mx-auto w-full max-w-md rounded-2xl bg-[#13151B] border border-white/[0.08] p-6 sm:p-8 shadow-2xl">
      <div className="flex flex-col items-center text-center mb-6">
        <BrandLogo />
        <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-white">{title}</h1>
        <p className="mt-1.5 text-sm text-[#9CA3B4]">{subtitle}</p>
      </div>

      {/* Google OAuth Button */}
      <button
        type="button"
        onClick={() => void signIn()}
        disabled={signingIn}
        className="flex w-full h-11 items-center justify-center gap-2.5 rounded-lg bg-white text-[#0B0C10] text-sm font-semibold hover:bg-white/90 disabled:opacity-60 transition-colors"
      >
        <GoogleMark />
        <span>{signingIn ? 'Connecting...' : 'Continue with Google'}</span>
      </button>

      <div className="my-5 flex items-center gap-3 text-xs text-[#7D7D8C]">
        <span className="h-px flex-1 bg-white/10" />
        <span>or with Gmail / Email</span>
        <span className="h-px flex-1 bg-white/10" />
      </div>

      {/* Mode Switcher */}
      {mode !== 'reset' && (
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#0B0C10] p-1 mb-5">
          <button
            type="button"
            onClick={() => switchMode('signin')}
            className={`h-9 rounded-md text-xs font-semibold transition-colors ${
              mode === 'signin' ? 'bg-[#1A1D26] text-white' : 'text-[#9CA3B4] hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => switchMode('signup')}
            className={`h-9 rounded-md text-xs font-semibold transition-colors ${
              mode === 'signup' ? 'bg-[#1A1D26] text-white' : 'text-[#9CA3B4] hover:text-white'
            }`}
          >
            Create Account
          </button>
        </div>
      )}

      {authError && (
        <div
          role="alert"
          className="mb-4 rounded-lg bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-300 leading-relaxed space-y-1.5"
        >
          <p>{authError}</p>
          {authError.toLowerCase().includes('not enabled') && (
            <p className="text-[#FFD3B8]">
              Tip: You can tap <strong>Continue with Google</strong> above to sign in immediately.
            </p>
          )}
        </div>
      )}

      {resetSent && (
        <p className="mb-4 rounded-lg bg-[#FF5F1F]/10 border border-[#FF5F1F]/30 px-3.5 py-2.5 text-xs text-[#FFD3B8]">
          Password reset link sent to {email}. Check your inbox and spam folder.
        </p>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {mode === 'signup' && (
          <div>
            <label htmlFor="auth-name" className="block text-xs font-medium text-[#9CA3B4] mb-1.5">
              Display name
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7D7D8C]" />
              <input
                id="auth-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="w-full h-11 rounded-lg bg-[#1A1D26] border border-white/10 pl-10 pr-3 text-sm text-white placeholder:text-[#7D7D8C] focus:border-[#FF5F1F] focus:outline-none"
              />
            </div>
          </div>
        )}

        <div>
          <label htmlFor="auth-email" className="block text-xs font-medium text-[#9CA3B4] mb-1.5">
            Email address (Gmail supported)
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7D7D8C]" />
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@gmail.com"
              className="w-full h-11 rounded-lg bg-[#1A1D26] border border-white/10 pl-10 pr-3 text-sm text-white placeholder:text-[#7D7D8C] focus:border-[#FF5F1F] focus:outline-none"
            />
          </div>
        </div>

        {mode !== 'reset' && (
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="auth-password" className="text-xs font-medium text-[#9CA3B4]">
                Password
              </label>
              {mode === 'signin' && (
                <button
                  type="button"
                  onClick={() => switchMode('reset')}
                  className="text-xs font-medium text-[#FF7E42] hover:underline"
                >
                  Forgot password?
                </button>
              )}
            </div>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7D7D8C]" />
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? 'Minimum 6 characters' : 'Enter password'}
                className="w-full h-11 rounded-lg bg-[#1A1D26] border border-white/10 pl-10 pr-10 text-sm text-white placeholder:text-[#7D7D8C] focus:border-[#FF5F1F] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#7D7D8C] hover:text-white"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={signingIn}
          className="w-full h-11 rounded-lg bg-[#FF5F1F] text-sm font-semibold text-white hover:bg-[#FF7E42] disabled:opacity-60 transition-colors"
        >
          {signingIn
            ? 'Please wait...'
            : mode === 'signin'
              ? 'Sign In'
              : mode === 'signup'
                ? 'Create Free Account'
                : 'Send Reset Link'}
        </button>

        {mode === 'reset' && (
          <button
            type="button"
            onClick={() => switchMode('signin')}
            className="w-full text-center text-xs font-medium text-[#9CA3B4] hover:text-white"
          >
            Back to Sign In
          </button>
        )}
      </form>
    </div>
  );
};
