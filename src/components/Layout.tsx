import React, {useEffect, useState} from 'react';
import {Link, NavLink, useLocation, useNavigate} from 'react-router-dom';
import {motion} from 'framer-motion';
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
import {AnimeTransitionLoader} from './AnimeTransitionLoader';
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

  const isDesktopLinkActive = (to: string) => {
    if (to === '/explore?type=movie') {
      return location.pathname === '/explore' && location.search.includes('type=movie');
    }
    if (to === '/explore') {
      return location.pathname === '/explore' && !location.search.includes('type=movie');
    }
    return location.pathname === to;
  };

  return (
    <div className="min-h-screen bg-[#0B0C10] text-white flex flex-col">
      {/* Inner Anime Page Transition Loader (alternating AniVerse letter dance) */}
      <AnimeTransitionLoader />

      {/* Floating Smoked-Glass Top Navbar */}
      <header className="sticky top-0 z-40 px-3 sm:px-5 lg:px-8 pt-2.5 md:pt-3.5 pointer-events-none">
        <div
          className={`pointer-events-auto relative mx-auto flex h-[56px] md:h-[64px] max-w-[1260px] items-center justify-between gap-3 md:gap-6 rounded-[20px] md:rounded-[22px] px-3.5 sm:px-4 lg:px-5 backdrop-blur-2xl transition-all duration-300 ${
            scrolled
              ? 'bg-[#0E1016]/94 border border-white/[0.14] shadow-[0_20px_50px_rgba(0,0,0,0.78),inset_0_1px_0_rgba(255,255,255,0.12),inset_0_-1px_0_rgba(255,95,31,0.12)]'
              : 'bg-[#101218]/80 border border-white/[0.09] shadow-[0_12px_36px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.08)]'
          }`}
        >
          {/* Subtle top specular ember sheen */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-[#FF5F1F]/45 to-transparent"
          />

          {/* Zone 1: Brand Wordmark */}
          <Link
            to="/"
            aria-label="AniVerse Home"
            className="group whitespace-nowrap shrink-0 rounded-xl px-1.5 py-1 hover:bg-white/[0.04] transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FF5F1F]"
          >
            <BrandLogo />
          </Link>

          {/* Zone 2: Desktop Recessed Segmented Nav Pill Track */}
          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-0.5 rounded-2xl bg-[#0A0B0F]/70 border border-white/[0.07] p-1 shadow-[inset_0_1px_2px_rgba(0,0,0,0.4)]"
          >
            {DESKTOP_LINKS.map((link) => {
              const active = isDesktopLinkActive(link.to);
              return (
                <Link
                  key={link.to}
                  to={link.to}
                  className={`relative whitespace-nowrap shrink-0 rounded-xl px-4 py-1.5 text-[13.5px] font-medium transition-colors duration-200 ${
                    active ? 'text-white' : 'text-[#9CA3B4] hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="desktop-nav-active-pill"
                      transition={{type: 'spring', stiffness: 420, damping: 34}}
                      aria-hidden="true"
                      className="absolute inset-0 -z-0 rounded-xl bg-gradient-to-b from-[#FF6E33] to-[#E54E14] shadow-[0_6px_18px_rgba(255,95,31,0.42),inset_0_1px_0_rgba(255,255,255,0.3)]"
                    />
                  )}
                  <span className="relative z-10">{link.label}</span>
                </Link>
              );
            })}
            {isAdmin && (
              <Link
                to="/admin"
                className={`relative whitespace-nowrap shrink-0 rounded-xl px-4 py-1.5 text-[13.5px] font-medium transition-colors duration-200 ${
                  location.pathname === '/admin' ? 'text-white' : 'text-[#9CA3B4] hover:text-white'
                }`}
              >
                {location.pathname === '/admin' && (
                  <motion.span
                    layoutId="desktop-nav-active-pill"
                    transition={{type: 'spring', stiffness: 420, damping: 34}}
                    aria-hidden="true"
                    className="absolute inset-0 -z-0 rounded-xl bg-gradient-to-b from-[#FF6E33] to-[#E54E14] shadow-[0_6px_18px_rgba(255,95,31,0.42),inset_0_1px_0_rgba(255,255,255,0.3)]"
                  />
                )}
                <span className="relative z-10">Admin</span>
              </Link>
            )}
          </nav>

          {/* Zone 3: Refined Action Utilities */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/explore')}
              aria-label="Search anime"
              className="flex h-9 w-9 md:h-10 md:w-10 items-center justify-center rounded-xl border border-white/[0.06] bg-white/[0.03] text-[#B4BAC9] hover:border-white/[0.14] hover:bg-white/[0.09] hover:text-white transition-all"
            >
              <Search className="h-[17px] w-[17px]" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/notifications')}
              aria-label="Notifications"
              className="relative flex h-9 w-9 md:h-10 md:w-10 items-center justify-center rounded-xl border border-white/[0.06] bg-white/[0.03] text-[#B4BAC9] hover:border-white/[0.14] hover:bg-white/[0.09] hover:text-white transition-all"
            >
              <Bell className="h-[17px] w-[17px]" />
            </button>
            {isAdmin && (
              <Link
                to="/admin"
                aria-label="Admin dashboard"
                className="md:hidden flex h-9 w-9 items-center justify-center rounded-xl border border-[#FF5F1F]/25 bg-[#FF5F1F]/10 text-[#FF7E42] hover:bg-[#FF5F1F]/20 transition-all"
              >
                <Shield className="h-[17px] w-[17px]" />
              </Link>
            )}
            {!profile ? (
              <Link
                to="/profile"
                className="ml-0.5 inline-flex h-9 md:h-10 items-center justify-center rounded-xl bg-gradient-to-b from-[#FF6E33] to-[#E54E14] px-4 text-xs font-semibold text-white hover:brightness-110 shadow-[0_6px_18px_rgba(255,95,31,0.34),inset_0_1px_0_rgba(255,255,255,0.28)] transition-all whitespace-nowrap shrink-0"
              >
                Sign In
              </Link>
            ) : (
              <Link
                to="/profile"
                aria-label={`Profile for ${profile.username}`}
                className="ml-0.5 flex h-9 w-9 md:h-10 md:w-10 items-center justify-center overflow-hidden rounded-full ring-2 ring-[#FF5F1F]/55 hover:ring-[#FF5F1F] shadow-[0_4px_14px_rgba(0,0,0,0.5)] transition-all shrink-0"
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
      <main className={`flex-1 ${isWatchPage ? 'pb-28 md:pb-8' : 'pb-28 md:pb-12'}`}>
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

      {/* Mobile Floating Smoked-Glass Bottom Navigation Dock */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 right-3 z-40 h-[66px] rounded-[24px] bg-[#0E1016]/90 backdrop-blur-2xl border border-white/[0.12] shadow-[0_18px_46px_rgba(0,0,0,0.82),inset_0_1px_0_rgba(255,255,255,0.1)]"
      >
        {/* Subtle top rim highlight */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-[#FF5F1F]/40 to-transparent"
        />
        <div className="grid h-full grid-cols-5 items-center px-1.5">
          {MOBILE_TABS.map(({to, label, icon: Icon}) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className="relative flex flex-col items-center justify-center min-h-[48px] gap-1 text-[10.5px] font-medium rounded-2xl transition-colors"
            >
              {({isActive}) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId="mobile-nav-active-pill"
                      transition={{type: 'spring', stiffness: 430, damping: 34}}
                      aria-hidden="true"
                      className="absolute inset-x-1 inset-y-1 rounded-[18px] bg-gradient-to-b from-[#FF5F1F]/22 to-[#FF5F1F]/8 ring-1 ring-[#FF5F1F]/35 shadow-[0_4px_16px_rgba(255,95,31,0.22)]"
                    />
                  )}
                  <Icon
                    className={`relative z-10 h-[20px] w-[20px] transition-all duration-200 ${
                      isActive ? 'text-[#FF6E33] -translate-y-[1px]' : 'text-[#8F96A8]'
                    }`}
                    strokeWidth={isActive ? 2.3 : 1.9}
                    aria-hidden="true"
                  />
                  <span
                    className={`relative z-10 leading-none transition-colors duration-200 ${
                      isActive ? 'text-white font-semibold' : 'text-[#8F96A8]'
                    }`}
                  >
                    {label}
                  </span>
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
