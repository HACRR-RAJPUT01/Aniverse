import React, {useCallback, useEffect, useState} from 'react';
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
import {apiFetch} from '../lib/firebase';
import type {
  AdminAnimeRow,
  AdminOverview,
  AdminUserRow,
  StreamingProviderItem,
} from '../types/aniverse';

type AdminTab = 'overview' | 'vault' | 'users' | 'providers';

interface StoredEpisodeRow {
  id: number;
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

  const loadVaultList = useCallback(
    async (search = vaultSearch, source = vaultSource) => {
      if (!isAdmin) return;
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (source !== 'all') qs.set('source', source);
      const res = await apiFetch(`/api/admin/anime?${qs.toString()}`);
      if (res.ok) {
        setAnimeList(((await res.json()) as {items: AdminAnimeRow[]}).items ?? []);
      }
    },
    [isAdmin, vaultSearch, vaultSource],
  );

  const loadAll = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [ovRes, anRes, usRes, prRes] = await Promise.all([
        apiFetch('/api/admin/overview'),
        apiFetch('/api/admin/anime'),
        apiFetch('/api/admin/users'),
        apiFetch('/api/admin/providers'),
      ]);
      if (ovRes.ok) setOverview(((await ovRes.json()) as {overview: AdminOverview}).overview);
      if (anRes.ok) setAnimeList(((await anRes.json()) as {items: AdminAnimeRow[]}).items ?? []);
      if (usRes.ok) setUserList(((await usRes.json()) as {users: AdminUserRow[]}).users ?? []);
      if (prRes.ok) setProviders(((await prRes.json()) as {providers: StreamingProviderItem[]}).providers ?? []);
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!isAdmin || tab !== 'vault') return;
    const t = setTimeout(() => {
      void loadVaultList(vaultSearch, vaultSource);
    }, 220);
    return () => clearTimeout(t);
  }, [isAdmin, tab, vaultSearch, vaultSource, loadVaultList]);

  const handleSyncVault = async () => {
    setSyncing(true);
    try {
      const res = await apiFetch('/api/admin/sync', {method: 'POST'});
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as {error?: string};
        showToast(err.error ?? 'Vault sync failed.', 'error');
        return;
      }
      const data = (await res.json()) as {
        syncedAnime: number;
        syncedEpisodes: number;
        totalStored: number;
      };
      showToast(
        `Synced ${data.syncedAnime} titles & ${data.syncedEpisodes} episodes (${data.totalStored} total in Vault).`,
        'success',
      );
      await loadAll();
    } catch {
      showToast('Vault sync interrupted.', 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleExportVault = async () => {
    setExporting(true);
    try {
      const res = await apiFetch('/api/admin/export');
      if (!res.ok) {
        showToast('Could not export Vault backup.', 'error');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'aniverse-vault-backup.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Vault backup downloaded.', 'success');
    } finally {
      setExporting(false);
    }
  };

  const openEpisodeManager = async (row: AdminAnimeRow) => {
    setSelectedAnime(row);
    setEpNumber('1');
    setEpTitle('Episode 1');
    setEpStreamUrl('');
    const res = await apiFetch(`/api/admin/anime/${row.id}/episodes`);
    if (res.ok) {
      const data = (await res.json()) as {episodes: StoredEpisodeRow[]};
      setStoredEpisodes(data.episodes ?? []);
    } else {
      setStoredEpisodes([]);
    }
  };

  const handleAddAnime = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const res = await apiFetch('/api/admin/anime', {
      method: 'POST',
      body: JSON.stringify({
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
      }),
    });
    if (res.ok) {
      setTitle('');
      setSynopsis('');
      setStudio('');
      setPosterUrl('');
      setBannerUrl('');
      setShowAddForm(false);
      showToast('Custom anime saved to Vault.', 'success');
      await loadAll();
    } else {
      showToast('Could not create anime entry.', 'error');
    }
  };

  const handleAddEpisode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAnime || !epTitle.trim()) return;
    const res = await apiFetch(`/api/admin/anime/${selectedAnime.id}/episodes`, {
      method: 'POST',
      body: JSON.stringify({
        episodeNumber: Number(epNumber) || 1,
        title: epTitle.trim(),
        streamUrl: epStreamUrl.trim() || null,
      }),
    });
    if (res.ok) {
      showToast('Episode & stream URL saved to Vault.', 'success');
      setEpStreamUrl('');
      await openEpisodeManager(selectedAnime);
      await loadAll();
    } else {
      showToast('Could not save episode.', 'error');
    }
  };

  const handleDeleteAnime = async (id: number) => {
    const res = await apiFetch(`/api/admin/anime/${id}`, {method: 'DELETE'});
    if (res.ok) {
      setAnimeList((prev) => prev.filter((a) => a.id !== id));
      if (selectedAnime?.id === id) setSelectedAnime(null);
      showToast('Removed from Vault.', 'info');
    }
  };

  const handleToggleSuspend = async (user: AdminUserRow) => {
    const res = await apiFetch(`/api/admin/users/${user.id}`, {
      method: 'PATCH',
      body: JSON.stringify({isSuspended: !user.isSuspended}),
    });
    if (res.ok) {
      setUserList((prev) =>
        prev.map((u) => (u.id === user.id ? {...u, isSuspended: !u.isSuspended} : u)),
      );
      showToast(user.isSuspended ? 'Account restored.' : 'Account suspended.', 'info');
    }
  };

  const handleToggleProvider = async (
    provider: StreamingProviderItem,
    field: 'isActive' | 'supportsOfflineDownload' | 'supportsHindi' | 'supportsDub',
  ) => {
    const nextValue = !provider[field];
    const res = await apiFetch(`/api/admin/providers/${provider.id}`, {
      method: 'PATCH',
      body: JSON.stringify({[field]: nextValue}),
    });
    if (res.ok) {
      setProviders((prev) =>
        prev.map((p) => (p.id === provider.id ? {...p, [field]: nextValue} : p)),
      );
      showToast('Provider setting updated.', 'success');
    }
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    const res = await apiFetch('/api/admin/announcements', {
      method: 'POST',
      body: JSON.stringify({title: annTitle.trim(), body: annBody.trim()}),
    });
    if (res.ok) {
      setAnnTitle('');
      setAnnBody('');
      showToast('Announcement published.', 'success');
    }
  };

  // Show full Firebase Google + Email/Password Sign-In / Sign-Up directly on Admin Panel
  if (!firebaseUser) {
    return (
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 py-10 sm:py-16">
        <AuthPanel
          title="Admin Panel & Catalog Vault"
          subtitle="Sign in or create an account with Firebase (Google or Gmail/Email). Admin access is granted to authorised administrator emails."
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
          Your account (<span className="text-white">{profile?.email}</span>) is signed in, but does not have administrator privileges for the Catalog Vault. Ask a super admin to grant access or sign in with the configured admin email.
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
            Admin Panel &amp; Catalog Vault
          </h1>
          <p className="mt-1 text-sm text-[#9CA3B4]">
            Mirror anime info, covers, descriptions, episodes, and direct authorised streams in PostgreSQL so your site stays alive even if the API goes down.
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
          {id: 'users', label: 'Users'},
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
              {label: 'Stored Titles (Vault)', value: overview.totalAnime},
              {label: 'Stored Episodes', value: overview.totalEpisodes},
              {label: 'Direct Stream URLs', value: overview.directStreamsCount ?? 0},
              {label: 'Total Users', value: overview.totalUsers},
              {label: 'Active Users', value: overview.activeUsers},
              {label: 'Watch Events', value: overview.totalWatchEvents},
              {label: 'Library Entries', value: overview.totalWatchlistEntries},
              {label: 'Gateway Status', value: overview.anayaConfigured ? 'Connected' : 'Vault Only'},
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
              How the Stored Catalog Vault works
            </h2>
            <p className="text-xs sm:text-sm text-[#9CA3B4] leading-relaxed">
              Every anime cover, description, genre, year, and episode list loaded from the API is automatically mirrored into your PostgreSQL database. Click <strong className="text-white">Sync from API</strong> anytime to bulk-refresh the Vault. For guaranteed API-independent video playback, open <strong className="text-white">Catalog Vault → Manage Eps</strong> to attach direct authorised MP4 or HLS (`.m3u8`) stream URLs.
            </p>
          </div>

          {/* Publish Platform Announcement */}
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
          {/* Vault Toolbar */}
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

          {/* Episode & Direct Stream Manager */}
          {selectedAnime && (
            <div className="rounded-2xl bg-[#13151B] border border-[#FF5F1F]/40 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    Episodes &amp; Direct Streams: {selectedAnime.title}
                  </h3>
                  <p className="text-xs text-[#9CA3B4]">
                    Attach authorised MP4 or HLS (`.m3u8`) stream URLs. Episodes with a direct URL play straight from your Vault even if the API is offline.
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

          {/* Stored Vault Table */}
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
                {animeList.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-[#9CA3B4]">
                      Vault is empty right now. Click <strong className="text-white">Sync from API</strong> above to store anime covers, descriptions, and episodes in PostgreSQL.
                    </td>
                  </tr>
                ) : (
                  animeList.map((row) => (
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
                    {u.id !== profile?.id && (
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
