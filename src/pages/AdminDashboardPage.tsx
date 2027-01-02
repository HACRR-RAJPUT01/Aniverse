import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {Link} from 'react-router-dom';
import {
  Database,
  Download,
  ExternalLink,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
} from 'lucide-react';
import {AuthPanel} from '../components/AuthPanel';
import {SafeImage} from '../components/SafeImage';
import {useAuth} from '../context/AuthContext';
import {
  createAdminAnime,
  deleteAdminAnime,
  exportFirestoreVaultBackup,
  getAdminOverviewStats,
  listAdminCatalog,
  listAdminEpisodes,
  listAdminProviders,
  listAdminUsers,
  publishAdminAnnouncement,
  setAdminUserSuspended,
  syncSummariesToFirestore,
  updateAdminProviderField,
  upsertAdminEpisode,
} from '../services/firestore';
import type {
  AdminAnimeRow,
  AdminOverview,
  AdminUserRow,
  AnimeSummary,
  HomeFeed,
  StreamingProviderItem,
} from '../types/aniverse';

type AdminTab = 'overview' | 'vault' | 'users' | 'providers';

interface StoredEpisodeRow {
  id: string;
  episodeNumber: number;
  title: string;
  streamUrl: string | null;
  durationSeconds: number;
}

export const AdminDashboardPage: React.FC = () => {
  const {firebaseUser, profile, showToast} = useAuth();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [animeList, setAnimeList] = useState<AdminAnimeRow[]>([]);
  const [userList, setUserList] = useState<AdminUserRow[]>([]);
  const [providers, setProviders] = useState<StreamingProviderItem[]>([]);
  const [loading, setLoading] = useState(false);

  // Vault controls
  const [vaultSearch, setVaultSearch] = useState('');
  const [vaultSource, setVaultSource] = useState<'all' | 'anaya' | 'custom'>('all');
  const [syncing, setSyncing] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Add Anime Form State
  const [showAddForm, setShowAddForm] = useState(false);
  const [title, setTitle] = useState('');
  const [synopsis, setSynopsis] = useState('');
  const [studio, setStudio] = useState('');
  const [releaseYear, setReleaseYear] = useState('2026');
  const [posterUrl, setPosterUrl] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [mediaType, setMediaType] = useState<'series' | 'movie'>('series');
  const [episodesCount, setEpisodesCount] = useState('12');

  // Announcement Form
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');

  // Episode Stream Manager state
  const [selectedAnime, setSelectedAnime] = useState<AdminAnimeRow | null>(null);
  const [storedEpisodes, setStoredEpisodes] = useState<StoredEpisodeRow[]>([]);
  const [epNumber, setEpNumber] = useState('1');
  const [epTitle, setEpTitle] = useState('');
  const [epStreamUrl, setEpStreamUrl] = useState('');

  const isAdmin = profile?.role === 'admin' || profile?.role === 'super_admin';

  const loadAll = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const healthRes = await fetch('/api/health').catch(() => null);
      const anayaConfigured = Boolean(healthRes?.ok);
      const [ov, catalog, users, provs] = await Promise.all([
        getAdminOverviewStats(anayaConfigured),
        listAdminCatalog(),
        listAdminUsers(),
        listAdminProviders(),
      ]);
      setOverview(ov);
      setAnimeList(catalog);
      setUserList(users);
      setProviders(provs);
    } catch {
      showToast('Failed to load admin data from Firestore.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, showToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredAnime = useMemo(() => {
    const q = vaultSearch.trim().toLowerCase();
    return animeList.filter((item) => {
      if (vaultSource === 'custom' && item.sourceProvider !== 'custom') return false;
      if (vaultSource === 'anaya' && item.sourceProvider === 'custom') return false;
      if (q && !item.title.toLowerCase().includes(q) && !item.externalId.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [animeList, vaultSearch, vaultSource]);

  const handleSyncVault = async () => {
    setSyncing(true);
    try {
      const res = await fetch('/api/anime/home');
      if (!res.ok) throw new Error('Catalog feed unreachable');
      const homeData = (await res.json()) as HomeFeed;
      const featuredIds = new Set(homeData.hero.map((h) => h.id));
      const allItems: AnimeSummary[] = [
        ...homeData.hero,
        ...homeData.trending,
        ...homeData.popular,
        ...homeData.airing,
        ...homeData.cinemaFeatured,
      ];
      const syncedCount = await syncSummariesToFirestore(allItems, featuredIds);
      showToast(`Synced ${syncedCount} titles into Firebase Firestore Vault.`, 'success');
      await loadAll();
    } catch {
      showToast('Vault sync failed. Check your connection and try again.', 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleExportVault = async () => {
    setExporting(true);
    try {
      const data = await exportFirestoreVaultBackup();
      const blob = new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'aniverse-firestore-backup.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Firestore Vault backup downloaded.', 'success');
    } finally {
      setExporting(false);
    }
  };

  const openEpisodeManager = async (row: AdminAnimeRow) => {
    setSelectedAnime(row);
    setEpNumber('1');
    setEpTitle('Episode 1');
    setEpStreamUrl('');
    try {
      const eps = await listAdminEpisodes(row.id);
      setStoredEpisodes(eps);
    } catch {
      setStoredEpisodes([]);
    }
  };

  const handleAddAnime = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await createAdminAnime({
        title: title.trim(),
        synopsis: synopsis.trim(),
        studio: studio.trim(),
        releaseYear: Number(releaseYear) || 2026,
        posterUrl: posterUrl.trim() || null,
        bannerUrl: bannerUrl.trim() || null,
        mediaType,
        format: mediaType === 'movie' ? 'MOVIE' : 'TV',
        episodesCount: Number(episodesCount) || 12,
        isFeatured: true,
        isPublished: true,
      });
      setTitle('');
      setSynopsis('');
      setStudio('');
      setPosterUrl('');
      setBannerUrl('');
      setShowAddForm(false);
      showToast('Custom anime saved to Firestore Vault.', 'success');
      await loadAll();
    } catch {
      showToast('Could not create anime entry.', 'error');
    }
  };

  const handleAddEpisode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAnime || !epTitle.trim()) return;
    try {
      await upsertAdminEpisode(selectedAnime.id, {
        episodeNumber: Number(epNumber) || 1,
        title: epTitle.trim(),
        streamUrl: epStreamUrl.trim() || null,
      });
      showToast('Episode & stream URL saved to Firestore Vault.', 'success');
      setEpStreamUrl('');
      await openEpisodeManager(selectedAnime);
    } catch {
      showToast('Could not save episode. Verify URL starts with http(s)://', 'error');
    }
  };

  const handleDeleteAnime = async (id: string) => {
    try {
      await deleteAdminAnime(id);
      setAnimeList((prev) => prev.filter((a) => a.id !== id));
      if (selectedAnime?.id === id) setSelectedAnime(null);
      showToast('Removed from Firestore Vault.', 'info');
    } catch {
      showToast('Could not delete entry.', 'error');
    }
  };

  const handleToggleSuspend = async (user: AdminUserRow) => {
    try {
      await setAdminUserSuspended(user.uid, !user.isSuspended);
      setUserList((prev) =>
        prev.map((u) => (u.id === user.id ? {...u, isSuspended: !u.isSuspended} : u)),
      );
      showToast(user.isSuspended ? 'Account restored.' : 'Account suspended.', 'info');
    } catch {
      showToast('Could not update user status.', 'error');
    }
  };

  const handleToggleProvider = async (
    provider: StreamingProviderItem,
    field: 'isActive' | 'supportsOfflineDownload' | 'supportsHindi' | 'supportsDub',
  ) => {
    const nextValue = !provider[field];
    try {
      await updateAdminProviderField(provider.id, field, nextValue);
      setProviders((prev) =>
        prev.map((p) => (p.id === provider.id ? {...p, [field]: nextValue} : p)),
      );
      showToast('Provider setting updated in Firestore.', 'success');
    } catch {
      showToast('Could not update provider.', 'error');
    }
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    try {
      await publishAdminAnnouncement(annTitle.trim(), annBody.trim());
      setAnnTitle('');
      setAnnBody('');
      showToast('Announcement published to all users.', 'success');
    } catch {
      showToast('Could not publish announcement.', 'error');
    }
  };

  if (!firebaseUser) {
    return (
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 py-10 sm:py-16">
        <AuthPanel
          title="Admin Panel & Firestore Vault"
          subtitle="Sign in with Firebase (Google or Email). Admin access is granted to verified administrator accounts."
        />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center space-y-4">
        <Shield className="mx-auto h-10 w-10 text-[#9CA3B4]" aria-hidden="true" />
        <h1 className="font-display text-2xl font-bold">Access restricted</h1>
        <p className="text-sm text-[#9CA3B4] leading-relaxed">
          Your account (<span className="text-white">{profile?.email}</span>) is signed in, but does not have administrator privileges for the Firestore Vault.
        </p>
        <Link
          to="/profile"
          className="inline-flex rounded-lg bg-[#1A1D26] border border-white/10 px-5 py-2.5 text-sm font-medium text-white hover:bg-[#2A2A34]"
        >
          Back to Profile
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 pt-6 pb-12 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
            Admin Panel &amp; Firestore Vault
          </h1>
          <p className="mt-1 text-sm text-[#9CA3B4]">
            All catalog overrides, direct streams, user settings, and announcements are stored directly in Firebase Cloud Firestore.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSyncVault()}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#FF5F1F] px-4 text-xs sm:text-sm font-semibold text-white hover:bg-[#FF7E42] disabled:opacity-60 transition-colors"
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            {syncing ? 'Syncing Vault...' : 'Sync from API'}
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExportVault()}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#13151B] border border-white/15 px-4 text-xs sm:text-sm font-medium text-white hover:bg-[#1A1D26] disabled:opacity-60 transition-colors"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {exporting ? 'Exporting...' : 'Export Backup'}
          </button>
        </div>
      </div>

      {/* Section Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto shelf-scroll pb-1">
        {([
          {id: 'overview', label: 'Overview'},
          {id: 'vault', label: `Catalog Vault (${overview?.totalAnime ?? animeList.length})`},
          {id: 'users', label: `Users (${userList.length})`},
          {id: 'providers', label: 'Providers & Content'},
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`whitespace-nowrap shrink-0 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              tab === t.id
                ? 'bg-[#FF5F1F] text-white'
                : 'bg-[#13151B] text-[#9CA3B4] hover:bg-[#1A1D26] hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading && !overview ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({length: 4}).map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-[#13151B] animate-pulse" />
          ))}
        </div>
      ) : tab === 'overview' && overview ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {label: 'Stored Titles (Firestore)', value: overview.totalAnime},
              {label: 'Total Users', value: overview.totalUsers},
              {label: 'Active Users', value: overview.activeUsers},
              {label: 'Active Providers', value: overview.activeProviders},
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl bg-[#13151B] border border-white/[0.06] p-5"
              >
                <p className="text-xs text-[#9CA3B4]">{stat.label}</p>
                <p className="mt-1.5 font-display text-2xl font-bold text-white tabular-nums">
                  {stat.value}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-[#13151B] border border-white/[0.06] p-5 text-sm text-[#D0D0D8] space-y-2 max-w-3xl">
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Database className="h-4 w-4 text-[#FF5F1F]" aria-hidden="true" />
              Powered by Firebase Cloud Firestore
            </h2>
            <p className="text-xs sm:text-sm text-[#9CA3B4] leading-relaxed">
              User profiles, watchlists, favourites, watch progress, ratings, downloads, announcements, provider toggles, and Vault titles are persisted in Firestore — no SQL database required. Click <strong className="text-white">Sync from API</strong> anytime to mirror trending metadata into Firestore.
            </p>
          </div>

          <form
            onSubmit={(e) => void handlePublishAnnouncement(e)}
            className="rounded-2xl bg-[#13151B] border border-white/[0.06] p-5 space-y-4 max-w-2xl"
          >
            <h2 className="font-display text-lg font-bold">Publish Announcement</h2>
            <input
              type="text"
              required
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="Announcement title"
              className="w-full h-11 rounded-lg bg-[#1A1D26] border border-white/10 px-3 text-sm text-white"
            />
            <textarea
              rows={2}
              required
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              placeholder="Write message shown to all users in Notifications..."
              className="w-full rounded-lg bg-[#1A1D26] border border-white/10 px-3 py-2 text-sm text-white"
            />
            <button
              type="submit"
              className="rounded-lg bg-[#FF5F1F] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#FF7E42]"
            >
              Send Announcement
            </button>
          </form>
        </div>
      ) : tab === 'vault' ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
              <div className="relative flex-1 max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7D7D8C]" />
                <input
                  type="search"
                  value={vaultSearch}
                  onChange={(e) => setVaultSearch(e.target.value)}
                  placeholder="Search stored anime..."
                  className="w-full h-10 rounded-lg bg-[#13151B] border border-white/10 pl-9 pr-3 text-sm text-white focus:border-[#FF5F1F] focus:outline-none"
                />
              </div>
              <select
                aria-label="Filter vault source"
                value={vaultSource}
                onChange={(e) => setVaultSource(e.target.value as 'all' | 'anaya' | 'custom')}
                className="h-10 rounded-lg bg-[#13151B] border border-white/10 px-3 text-sm text-white"
              >
                <option value="all">All stored</option>
                <option value="anaya">API Mirror</option>
                <option value="custom">Custom Uploaded</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => setShowAddForm((s) => !s)}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#1A1D26] border border-white/15 px-4 text-xs sm:text-sm font-medium text-white hover:bg-[#2A2A34]"
            >
              <Plus className="h-4 w-4 text-[#FF5F1F]" aria-hidden="true" />
              {showAddForm ? 'Close Form' : 'Add Custom Title'}
            </button>
          </div>

          {showAddForm && (
            <form
              onSubmit={(e) => void handleAddAnime(e)}
              className="rounded-2xl bg-[#13151B] border border-white/[0.08] p-5 space-y-4"
            >
              <h2 className="font-display text-lg font-bold flex items-center gap-2">
                <Plus className="h-4 w-4 text-[#FF5F1F]" aria-hidden="true" />
                Add Custom Anime or Movie
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Title"
                  className="h-10 rounded-lg bg-[#1A1D26] border border-white/10 px-3 text-sm text-white"
                />
                <input
                  type="text"
                  value={studio}
                  onChange={(e) => setStudio(e.target.value)}
                  placeholder="Studio"
                  className="h-10 rounded-lg bg-[#1A1D26] border border-white/10 px-3 text-sm text-white"
                />
                <input
                  type="number"
                  value={releaseYear}
                  onChange={(e) => setReleaseYear(e.target.value)}
                  placeholder="Year"
                  className="h-10 rounded-lg bg-[#1A1D26] border border-white/10 px-3 text-sm text-white"
                />
                <select
                  value={mediaType}
                  onChange={(e) => setMediaType(e.target.value as 'series' | 'movie')}
                  className="h-10 rounded-lg bg-[#1A1D26] border border-white/10 px-3 text-sm text-white"
                >
                  <option value="series">Series</option>
                  <option value="movie">Movie</option>
                </select>
                <input
                  type="url"
                  value={posterUrl}
                  onChange={(e) => setPosterUrl(e.target.value)}
                  placeholder="Poster image URL"
                  className="h-10 rounded-lg bg-[#1A1D26] border border-white/10 px-3 text-sm text-white"
                />
                <input
                  type="url"
                  value={bannerUrl}
                  onChange={(e) => setBannerUrl(e.target.value)}
                  placeholder="Banner image URL"
                  className="h-10 rounded-lg bg-[#1A1D26] border border-white/10 px-3 text-sm text-white"
                />
                <input
                  type="number"
                  value={episodesCount}
                  onChange={(e) => setEpisodesCount(e.target.value)}
                  placeholder="Episodes count"
                  className="h-10 rounded-lg bg-[#1A1D26] border border-white/10 px-3 text-sm text-white"
                />
                <button
                  type="submit"
                  className="h-10 rounded-lg bg-[#FF5F1F] px-4 text-sm font-semibold text-white hover:bg-[#FF7E42]"
                >
                  Save to Vault
                </button>
              </div>
              <textarea
                rows={2}
                value={synopsis}
                onChange={(e) => setSynopsis(e.target.value)}
                placeholder="Synopsis..."
                className="w-full rounded-lg bg-[#1A1D26] border border-white/10 px-3 py-2 text-sm text-white"
              />
            </form>
          )}

          {selectedAnime && (
            <div className="rounded-2xl bg-[#13151B] border border-[#FF5F1F]/40 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    Episodes &amp; Direct Streams: {selectedAnime.title}
                  </h3>
                  <p className="text-xs text-[#9CA3B4]">
                    Attach authorised MP4 or HLS (`.m3u8`) stream URLs. Episodes with a direct URL play straight from Firestore Vault.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedAnime(null)}
                  className="rounded-lg bg-[#1A1D26] px-3 py-1.5 text-xs text-[#9CA3B4] hover:text-white"
                >
                  Close
                </button>
              </div>

              <form onSubmit={(e) => void handleAddEpisode(e)} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  type="number"
                  min={1}
                  value={epNumber}
                  onChange={(e) => setEpNumber(e.target.value)}
                  placeholder="Episode #"
                  className="h-10 rounded-lg bg-[#1A1D26] border border-white/10 px-3 text-sm text-white"
                />
                <input
                  type="text"
                  required
                  value={epTitle}
                  onChange={(e) => setEpTitle(e.target.value)}
                  placeholder="Episode title"
                  className="h-10 rounded-lg bg-[#1A1D26] border border-white/10 px-3 text-sm text-white"
                />
                <input
                  type="url"
                  value={epStreamUrl}
                  onChange={(e) => setEpStreamUrl(e.target.value)}
                  placeholder="Authorised MP4 / HLS .m3u8 URL"
                  className="h-10 rounded-lg bg-[#1A1D26] border border-white/10 px-3 text-sm text-white"
                />
                <button
                  type="submit"
                  className="h-10 rounded-lg bg-[#FF5F1F] text-sm font-semibold text-white hover:bg-[#FF7E42]"
                >
                  Save Episode
                </button>
              </form>

              {storedEpisodes.length > 0 && (
                <div className="max-h-56 overflow-y-auto divide-y divide-white/[0.06] rounded-xl bg-[#0B0C10] px-3">
                  {storedEpisodes.slice(0, 50).map((ep) => (
                    <div key={ep.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                      <span className="truncate text-white">
                        <span className="font-mono text-[#FF7E42] mr-2">EP {ep.episodeNumber}</span>
                        {ep.title}
                      </span>
                      <span className={ep.streamUrl ? 'text-emerald-400 shrink-0' : 'text-[#7D7D8C] shrink-0'}>
                        {ep.streamUrl ? 'Direct URL attached' : 'API stream'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="overflow-x-auto rounded-2xl bg-[#13151B] border border-white/[0.06]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/[0.06] text-xs text-[#9CA3B4]">
                <tr>
                  <th className="px-4 py-3 font-medium">Title</th>
                  <th className="px-4 py-3 font-medium">Source</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">Year</th>
                  <th className="px-4 py-3 font-medium">Eps</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {filteredAnime.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-[#9CA3B4]">
                      Vault is empty right now. Click <strong className="text-white">Sync from API</strong> above to store anime metadata in Firebase Firestore.
                    </td>
                  </tr>
                ) : (
                  filteredAnime.map((row) => (
                    <tr key={row.id} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3 min-w-[200px]">
                          <div className="h-12 w-9 shrink-0 overflow-hidden rounded bg-[#1A1D26]">
                            <SafeImage
                              src={row.posterUrl}
                              alt={row.title}
                              variant="poster"
                              className="h-full w-full object-cover"
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-white truncate max-w-[260px]">{row.title}</p>
                            <p className="text-xs text-[#7D7D8C] truncate max-w-[260px]">{row.externalId}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#D0D0D8] whitespace-nowrap">
                        {row.sourceProvider === 'custom' ? 'Custom' : 'API Mirror'}
                      </td>
                      <td className="px-4 py-3 text-[#9CA3B4] capitalize">{row.mediaType}</td>
                      <td className="px-4 py-3 text-[#9CA3B4] tabular-nums">{row.releaseYear ?? '—'}</td>
                      <td className="px-4 py-3 text-[#9CA3B4] tabular-nums">{row.episodesCount ?? 0}</td>
                      <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                        <Link
                          to={`/watch/${encodeURIComponent(row.externalId)}/1`}
                          aria-label={`Watch ${row.title}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#1A1D26] text-[#9CA3B4] hover:text-white"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => void openEpisodeManager(row)}
                          className="rounded-lg bg-[#1A1D26] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#2A2A34]"
                        >
                          Manage Eps
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteAnime(row.id)}
                          aria-label={`Delete ${row.title}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#9CA3B4] hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'users' ? (
        <div className="overflow-x-auto rounded-2xl bg-[#13151B] border border-white/[0.06]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-white/[0.06] text-xs text-[#9CA3B4]">
              <tr>
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Email</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {userList.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3 font-medium text-white">{u.username}</td>
                  <td className="px-4 py-3 text-[#9CA3B4]">{u.email}</td>
                  <td className="px-4 py-3 text-[#9CA3B4] capitalize">{u.role.replace('_', ' ')}</td>
                  <td className="px-4 py-3 text-[#D0D0D8]">{u.isSuspended ? 'Suspended' : 'Active'}</td>
                  <td className="px-4 py-3 text-right">
                    {u.uid !== profile?.uid && (
                      <button
                        type="button"
                        onClick={() => void handleToggleSuspend(u)}
                        className="rounded-lg bg-[#1A1D26] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#2A2A34]"
                      >
                        {u.isSuspended ? 'Restore' : 'Suspend'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-4">
          {providers.map((prov) => (
            <div
              key={prov.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl bg-[#13151B] border border-white/[0.06] p-5"
            >
              <div>
                <h3 className="font-display text-base font-bold text-white">{prov.name}</h3>
                <p className="mt-0.5 text-xs text-[#9CA3B4]">
                  Type: {prov.providerType.toUpperCase()} · {prov.baseUrl || 'Managed CDN'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-[#D0D0D8]">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prov.isActive}
                    onChange={() => void handleToggleProvider(prov, 'isActive')}
                    className="h-4 w-4 accent-[#FF5F1F]"
                  />
                  Active
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prov.supportsDub}
                    onChange={() => void handleToggleProvider(prov, 'supportsDub')}
                    className="h-4 w-4 accent-[#FF5F1F]"
                  />
                  Dub
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prov.supportsHindi}
                    onChange={() => void handleToggleProvider(prov, 'supportsHindi')}
                    className="h-4 w-4 accent-[#FF5F1F]"
                  />
                  Hindi
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prov.supportsOfflineDownload}
                    onChange={() => void handleToggleProvider(prov, 'supportsOfflineDownload')}
                    className="h-4 w-4 accent-[#FF5F1F]"
                  />
                  Allow Offline
                </label>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
