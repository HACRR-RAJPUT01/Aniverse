import React, {useEffect, useState} from 'react';
import {Link, NavLink, useLocation, useNavigate} from 'react-router-dom';
import {
  Bell,
  Compass,
  Download,
  Home,
  Library,
  Search,
  Shield,
  User,
  WifiOff,
  X,
} from 'lucide-react';
import {BrandLogo} from './BrandLogo';
import {SafeImage} from './SafeImage';
import {useAuth} from '../context/AuthContext';
import {useOnlineStatus} from '../hooks/useOnlineStatus';
import {usePWAInstall} from '../hooks/usePWAInstall';

const MOBILE_TABS = [
  {to: '/', label: 'Home', icon: Home},
  {to: '/explore', label: 'Explore', icon: Compass},
  {to: '/library', label: 'Library', icon: Library},
  {to: '/downloads', label: 'Downloads', icon: Download},
  {to: '/profile', label: 'Profile', icon: User},
];

const DESKTOP_LINKS = [
  {to: '/', label: 'Home'},
  {to: '/explore', label: 'Explore'},
  {to: '/explore?type=movie', label: 'Movies'},
  {to: '/library', label: 'Library'},
  {to: '/downloads', label: 'Downloads'},
];

export const Layout: React.FC<{children: React.ReactNode}> = ({children}) => {
  const {profile, toast, clearToast} = useAuth();
  const isOnline = useOnlineStatus();
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const isWatchPage = location.pathname.startsWith('/watch/');

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, {passive: true});
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const isAdmin = profile?.role === 'admin' || profile?.role === 'super_admin';

  return (
    <div className="min-h-screen bg-[#0B0C10] text-white flex flex-col">
      {/* Floating Glass Top Navbar — Strict 3-zone header contract */}
      <header className="sticky top-0 z-40 px-3 sm:px-5 lg:px-8 pt-2.5 md:pt-3 pointer-events-none">
        <div
          className={`pointer-events-auto mx-auto flex h-[54px] md:h-[60px] max-w-[1320px] items-center justify-between gap-4 md:gap-8 rounded-2xl px-4 sm:px-5 lg:px-6 backdrop-blur-xl transition-all duration-200 ${
            scrolled
              ? 'bg-[#13151B]/92 border border-white/[0.12] shadow-[0_16px_42px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.08)]'
              : 'bg-[#13151B]/78 border border-white/[0.08] shadow-[0_10px_32px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(255,255,255,0.06)]'
          }`}
        >
          {/* Zone 1: Single-line Brand wordmark */}
          <Link
            to="/"
            aria-label="AniVerse Home"
            className="whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FF5F1F] rounded-lg"
          >
            <BrandLogo />
          </Link>

          {/* Zone 2: Desktop concise single-line nav links */}
          <nav aria-label="Primary" className="hidden md:flex items-center gap-6 text-sm font-medium">
            {DESKTOP_LINKS.map((link) => {
              const active =
                link.to === '/explore?type=movie'
                  ? location.pathname === '/explore' && location.search.includes('type=movie')
                  : link.to === '/explore'
                    ? location.pathname === '/explore' && !location.search.includes('type=movie')
                    : location.pathname === link.to;
              return (
                <Link
                  key={link.to}
                  to={link.to}
                  className={`relative whitespace-nowrap shrink-0 py-1.5 transition-colors ${
                    active ? 'text-white' : 'text-[#9CA3B4] hover:text-white'
                  }`}
                >
                  {link.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[2px] h-[2px] rounded-full bg-[#FF5F1F]"
                    />
                  )}
                </Link>
              );
            })}
            {isAdmin && (
              <Link
                to="/admin"
                className={`relative whitespace-nowrap shrink-0 py-1.5 transition-colors ${
                  location.pathname === '/admin' ? 'text-white' : 'text-[#9CA3B4] hover:text-white'
                }`}
              >
                Admin
                {location.pathname === '/admin' && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[2px] h-[2px] rounded-full bg-[#FF5F1F]"
                  />
                )}
              </Link>
            )}
          </nav>

          {/* Zone 3: Compact action utilities */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/explore')}
              aria-label="Search anime"
              className="flex h-9 w-9 md:h-10 md:w-10 items-center justify-center rounded-xl text-[#9CA3B4] hover:bg-white/[0.06] hover:text-white transition-colors"
            >
              <Search className="h-[18px] w-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/notifications')}
              aria-label="Notifications"
              className="flex h-9 w-9 md:h-10 md:w-10 items-center justify-center rounded-xl text-[#9CA3B4] hover:bg-white/[0.06] hover:text-white transition-colors"
            >
              <Bell className="h-[18px] w-[18px]" />
            </button>
            {isAdmin && (
              <Link
                to="/admin"
                aria-label="Admin dashboard"
                className="md:hidden flex h-9 w-9 items-center justify-center rounded-xl text-[#9CA3B4] hover:bg-white/[0.06] hover:text-white transition-colors"
              >
                <Shield className="h-[18px] w-[18px]" />
              </Link>
            )}
            {!profile ? (
              <Link
                to="/profile"
                className="ml-1 inline-flex h-9 items-center justify-center rounded-xl bg-[#FF5F1F] px-3.5 text-xs font-semibold text-white hover:bg-[#FF7E42] shadow-[0_6px_18px_rgba(255,95,31,0.28)] transition-colors whitespace-nowrap shrink-0"
              >
                Sign In
              </Link>
            ) : (
              <Link
                to="/profile"
                aria-label={`Profile for ${profile.username}`}
                className="ml-1 flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border border-white/15 hover:border-[#FF5F1F] transition-colors shrink-0"
              >
                <SafeImage
                  src={profile.avatarUrl}
                  alt={profile.username}
                  variant="avatar"
                  className="h-full w-full object-cover"
                />
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className={`flex-1 ${isWatchPage ? 'pb-24 md:pb-8' : 'pb-24 md:pb-12'}`}>
        {children}
      </main>

      {/* Clean Desktop Footer */}
      {!isWatchPage && (
        <footer className="hidden md:block border-t border-white/[0.06] bg-[#0B0C10]">
          <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-6 px-6 lg:px-8 py-8 text-sm text-[#9CA3B4]">
            <div className="flex items-center gap-4">
              <BrandLogo />
              <span aria-hidden="true">·</span>
              <span>Anime. Anytime. Anywhere.</span>
            </div>
            <div className="flex flex-wrap items-center gap-6">
              <Link to="/explore" className="hover:text-white transition-colors">Explore</Link>
              <Link to="/library" className="hover:text-white transition-colors">Library</Link>
              <Link to="/downloads" className="hover:text-white transition-colors">Downloads</Link>
              <Link to="/notifications" className="hover:text-white transition-colors">Updates</Link>
              <Link to="/admin" className="hover:text-white transition-colors">Admin &amp; Vault</Link>
              {!isInstalled && isInstallable && (
                <button
                  type="button"
                  onClick={install}
                  className="text-[#FF5F1F] hover:text-[#FF7E42] font-medium transition-colors"
                >
                  Install App
                </button>
              )}
              {!isInstalled && isIOS && (
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(true)}
                  className="text-[#FF5F1F] hover:text-[#FF7E42] font-medium transition-colors"
                >
                  Install on iOS
                </button>
              )}
            </div>
          </div>
        </footer>
      )}

      {/* Mobile Floating Bottom Navigation Dock */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 right-3 z-40 h-[60px] rounded-2xl bg-[#13151B]/90 backdrop-blur-xl border border-white/[0.1] shadow-[0_14px_38px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.06)]"
      >
        <div className="grid h-full grid-cols-5 items-center px-1">
          {MOBILE_TABS.map(({to, label, icon: Icon}) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({isActive}) =>
                `relative flex flex-col items-center justify-center min-h-[44px] gap-1 text-[11px] font-medium transition-colors rounded-xl ${
                  isActive ? 'text-[#FF5F1F]' : 'text-[#9CA3B4] hover:text-white'
                }`
              }
            >
              {({isActive}) => (
                <>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0.5 h-[2px] w-6 rounded-full bg-[#FF5F1F]"
                    />
                  )}
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <span className="leading-none">{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>

      {/* Offline Status Banner */}
      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 left-4 z-50 flex items-center gap-2 rounded-lg bg-[#1A1D26] border border-[#FF5F1F]/50 px-3.5 py-2 text-xs font-medium text-white shadow-lg"
        >
          <WifiOff className="h-4 w-4 text-[#FF5F1F]" aria-hidden="true" />
          <span>Offline mode — showing cached content</span>
        </div>
      )}

      {/* Transient Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 right-4 z-50 flex items-center gap-3 rounded-xl bg-[#1A1D26] border border-white/10 px-4 py-3 text-sm text-white shadow-xl max-w-sm"
        >
          <span
            className={`h-2 w-2 rounded-full shrink-0 ${
              toast.tone === 'error'
                ? 'bg-red-400'
                : toast.tone === 'success'
                  ? 'bg-[#FF5F1F]'
                  : 'bg-[#9CA3B4]'
            }`}
            aria-hidden="true"
          />
          <span className="flex-1">{toast.message}</span>
          <button
            type="button"
            onClick={clearToast}
            aria-label="Dismiss notification"
            className="text-[#9CA3B4] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* iOS Install Guide Dialog */}
      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#13151B] border border-white/10 p-6">
            <h2 id="ios-install-title" className="text-lg font-semibold text-white">
              Install AniVerse on iPhone or iPad
            </h2>
            <ol className="mt-3 space-y-2 text-sm text-[#9CA3B4] list-decimal list-inside">
              <li>Tap the <strong className="text-white">Share</strong> button in Safari.</li>
              <li>Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.</li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full rounded-lg bg-[#FF5F1F] py-2.5 text-sm font-semibold text-white hover:bg-[#FF7E42] transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
