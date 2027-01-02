import React, {Suspense, lazy, useState} from 'react';
import {BrowserRouter, Navigate, Route, Routes} from 'react-router-dom';
import {MotionConfig} from 'framer-motion';
import {AuthProvider, useAuth} from './context/AuthContext';
import {ErrorBoundary} from './components/ErrorBoundary';
import {Layout} from './components/Layout';
import {SplashLoader} from './components/SplashLoader';
import {HomePage} from './pages/HomePage';
import {LoginGatePage} from './pages/LoginGatePage';

const ExplorePage = lazy(() => import('./pages/ExplorePage').then((m) => ({default: m.ExplorePage})));
const AnimeDetailsPage = lazy(() => import('./pages/AnimeDetailsPage').then((m) => ({default: m.AnimeDetailsPage})));
const WatchPage = lazy(() => import('./pages/WatchPage').then((m) => ({default: m.WatchPage})));
const LibraryPage = lazy(() => import('./pages/LibraryPage').then((m) => ({default: m.LibraryPage})));
const DownloadsPage = lazy(() => import('./pages/DownloadsPage').then((m) => ({default: m.DownloadsPage})));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage').then((m) => ({default: m.NotificationsPage})));
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({default: m.ProfilePage})));
const AdminDashboardPage = lazy(() => import('./pages/AdminDashboardPage').then((m) => ({default: m.AdminDashboardPage})));

const PageLoader: React.FC = () => (
  <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 py-16">
    <div className="h-64 rounded-2xl bg-[#13151B] animate-pulse" />
  </div>
);

const AppGate: React.FC = () => {
  const {firebaseUser, loading} = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen w-full bg-[#0B0C10] flex flex-col items-center justify-center gap-3 text-[#9CA3B4]">
        <div className="h-8 w-8 rounded-full border-2 border-[#FF5F1F] border-t-transparent animate-spin" />
        <span className="text-xs font-medium tracking-[0.2em] uppercase">Checking session...</span>
      </div>
    );
  }

  if (!firebaseUser) {
    return <LoginGatePage />;
  }

  return (
    <ErrorBoundary>
      <Layout>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/explore" element={<ExplorePage />} />
            <Route path="/movies" element={<Navigate to="/explore?type=movie" replace />} />
            <Route path="/anime/:id" element={<AnimeDetailsPage />} />
            <Route path="/watch/:id/:ep" element={<WatchPage />} />
            <Route path="/library" element={<LibraryPage />} />
            <Route path="/downloads" element={<DownloadsPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/admin" element={<AdminDashboardPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </Layout>
    </ErrorBoundary>
  );
};

export default function App() {
  const [showSplash, setShowSplash] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('autostart') !== '1';
    } catch {
      return true;
    }
  });

  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <AuthProvider>
          {showSplash && <SplashLoader onComplete={() => setShowSplash(false)} />}
          <AppGate />
        </AuthProvider>
      </BrowserRouter>
    </MotionConfig>
  );
}
