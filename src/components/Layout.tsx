import React, {useState} from 'react';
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
  const location = useLocation();
  const navigate = useNavigate();
  const isWatchPage = location.pathname.startsWith('/watch/');

  const isAdmin = profile?.role === 'admin' || profile?.role === 'super_admin';

  return (
    <div className="min-h-screen bg-[#101014] text-white flex flex-col">
      {/* Desktop & Mobile Top Navigation — Strict 3-zone header contract */}
      <header className="sticky top-0 z-40 h-14 md:h-16 bg-[#101014]/95 backdrop-blur-md border-b border-white/[0.06]">
        <div className="mx-auto flex h-full max-w-[1360px] items-center justify-between gap-4 md:gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single-line Brand wordmark */}
          <Link
            to="/"
            aria-label="AniVerse Home"
            className="whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FF6B24] rounded-lg"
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
                  className={`whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
                    active
                      ? 'text-white border-[#FF6B24]'
                      : 'text-[#A5A5B0] border-transparent hover:text-white'
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
            {isAdmin && (
              <Link
                to="/admin"
                className={`whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
                  location.pathname === '/admin'
                    ? 'text-white border-[#FF6B24]'
                    : 'text-[#A5A5B0] border-transparent hover:text-white'
                }`}
              >
                Admin
              </Link>
            )}
          </nav>

          {/* Zone 3: Compact action utilities */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/explore')}
              aria-label="Search anime"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-[#A5A5B0] hover:bg-[#18181F] hover:text-white transition-colors"
            >
              <Search className="h-[18px] w-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/notifications')}
              aria-label="Notifications"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-[#A5A5B0] hover:bg-[#18181F] hover:text-white transition-colors"
            >
              <Bell className="h-[18px] w-[18px]" />
            </button>
            {isAdmin && (
              <Link
                to="/admin"
                aria-label="Admin dashboard"
                className="md:hidden flex h-10 w-10 items-center justify-center rounded-lg text-[#A5A5B0] hover:bg-[#18181F] hover:text-white transition-colors"
              >
                <Shield className="h-[18px] w-[18px]" />
              </Link>
            )}
            {!profile ? (
              <Link
                to="/profile"
                className="ml-1 inline-flex h-9 items-center justify-center rounded-lg bg-[#FF6B24] px-3.5 text-xs font-semibold text-white hover:bg-[#FF8747] transition-colors whitespace-nowrap shrink-0"
              >
                Sign In
              </Link>
            ) : (
              <Link
                to="/profile"
                aria-label={`Profile for ${profile.username}`}
                className="ml-1 flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border border-white/10 hover:border-[#FF6B24] transition-colors shrink-0"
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
      <main className={`flex-1 ${isWatchPage ? 'pb-8' : 'pb-24 md:pb-12'}`}>
        {children}
      </main>

      {/* Clean Desktop Footer */}
      {!isWatchPage && (
        <footer className="hidden md:block border-t border-white/[0.06] bg-[#101014]">
          <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-6 px-6 lg:px-8 py-8 text-sm text-[#A5A5B0]">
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
                  className="text-[#FF6B24] hover:text-[#FF8747] font-medium transition-colors"
                >
                  Install App
                </button>
              )}
              {!isInstalled && isIOS && (
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(true)}
                  className="text-[#FF6B24] hover:text-[#FF8747] font-medium transition-colors"
                >
                  Install on iOS
                </button>
              )}
            </div>
          </div>
        </footer>
      )}

      {/* Mobile Fixed Bottom Navigation — 64px height keeps sticky chrome <15% of 844px viewport */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 pb-safe bg-[#18181F]/95 backdrop-blur-md border-t border-white/[0.08]"
      >
        <div className="grid h-full grid-cols-5 items-center">
          {MOBILE_TABS.map(({to, label, icon: Icon}) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({isActive}) =>
                `flex flex-col items-center justify-center min-h-[44px] gap-1 text-[11px] font-medium transition-colors ${
                  isActive ? 'text-[#FF6B24]' : 'text-[#A5A5B0]'
                }`
              }
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span className="leading-none">{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>

      {/* Offline Status Banner */}
      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 left-4 z-50 flex items-center gap-2 rounded-lg bg-[#202027] border border-[#FF6B24]/50 px-3.5 py-2 text-xs font-medium text-white shadow-lg"
        >
          <WifiOff className="h-4 w-4 text-[#FF6B24]" aria-hidden="true" />
          <span>Offline mode — showing cached content</span>
        </div>
      )}

      {/* Transient Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 right-4 z-50 flex items-center gap-3 rounded-xl bg-[#202027] border border-white/10 px-4 py-3 text-sm text-white shadow-xl max-w-sm"
        >
          <span
            className={`h-2 w-2 rounded-full shrink-0 ${
              toast.tone === 'error'
                ? 'bg-red-400'
                : toast.tone === 'success'
                  ? 'bg-[#FF6B24]'
                  : 'bg-[#A5A5B0]'
            }`}
            aria-hidden="true"
          />
          <span className="flex-1">{toast.message}</span>
          <button
            type="button"
            onClick={clearToast}
            aria-label="Dismiss notification"
            className="text-[#A5A5B0] hover:text-white"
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
          <div className="w-full max-w-sm rounded-2xl bg-[#18181F] border border-white/10 p-6">
            <h2 id="ios-install-title" className="text-lg font-semibold text-white">
              Install AniVerse on iPhone or iPad
            </h2>
            <ol className="mt-3 space-y-2 text-sm text-[#A5A5B0] list-decimal list-inside">
              <li>Tap the <strong className="text-white">Share</strong> button in Safari.</li>
              <li>Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.</li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full rounded-lg bg-[#FF6B24] py-2.5 text-sm font-semibold text-white hover:bg-[#FF8747] transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
