import React, {useEffect, useState} from 'react';
import {Link} from 'react-router-dom';
import {Download, HardDrive, Smartphone, Trash2} from 'lucide-react';
import {SafeImage} from '../components/SafeImage';
import {useAuth} from '../context/AuthContext';
import {useOnlineStatus} from '../hooks/useOnlineStatus';
import {usePWAInstall} from '../hooks/usePWAInstall';
import {deleteDownloadEntry, getUserDownloads} from '../services/firestore';
import type {DownloadItem} from '../types/aniverse';
import {summarizeStorageMb} from '../utils/catalog';

export const DownloadsPage: React.FC = () => {
  const {firebaseUser, signIn, signingIn, showToast} = useAuth();
  const isOnline = useOnlineStatus();
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [items, setItems] = useState<DownloadItem[]>([]);
  const [loading, setLoading] = useState(false);

  const loadDownloads = async () => {
    if (!firebaseUser) return;
    setLoading(true);
    try {
      const data = await getUserDownloads(firebaseUser.uid);
      setItems(data);
    } catch {
      showToast('Could not load downloads.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDownloads();
  }, [firebaseUser]);

  const handleRemove = async (id: string) => {
    if (!firebaseUser) return;
    try {
      await deleteDownloadEntry(firebaseUser.uid, id);
      setItems((prev) => prev.filter((i) => i.id !== id));
      showToast('Download entry removed.', 'info');
    } catch {
      showToast('Could not remove download.', 'error');
    }
  };

  const storage = summarizeStorageMb(items.map((i) => i.sizeMb), 4096);

  return (
    <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 pt-6 pb-12 space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">Downloads</h1>
        <p className="mt-1 text-sm text-[#9CA3B4]">
          Authorised offline viewing queue. Offline caching is enabled only for titles whose provider licence permits downloads.
        </p>
      </div>

      {/* PWA Install Card */}
      {!isInstalled && (
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl bg-[#13151B] border border-white/[0.08] p-5">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#1A1D26]">
              <Smartphone className="h-5 w-5 text-[#FF5F1F]" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-white">Install AniVerse App</h2>
              <p className="mt-1 text-sm text-[#9CA3B4] max-w-lg">
                {isIOS
                  ? 'On iPhone or iPad, tap Share in Safari and choose Add to Home Screen for full-screen launch.'
                  : 'Install AniVerse directly on your Android phone or desktop for instant app launch and offline fallback.'}
              </p>
            </div>
          </div>
          {isInstallable && (
            <button
              type="button"
              onClick={() => void install()}
              className="shrink-0 rounded-lg bg-[#FF5F1F] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#FF7E42] transition-colors min-h-[44px]"
            >
              Install App
            </button>
          )}
        </section>
      )}

      {/* Storage Summary */}
      <section className="rounded-2xl bg-[#13151B] border border-white/[0.06] p-5 space-y-3">
        <div className="flex items-center justify-between text-sm">
          <span className="inline-flex items-center gap-2 font-semibold text-white">
            <HardDrive className="h-4 w-4 text-[#FF5F1F]" aria-hidden="true" />
            Offline Storage Allocation
          </span>
          <span className="font-mono text-xs text-[#9CA3B4] tabular-nums">
            {storage.formattedUsed} / {storage.formattedQuota}
          </span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-[#0B0C10]">
          <div
            className="h-full rounded-full bg-[#FF5F1F] transition-all"
            style={{width: `${Math.max(2, storage.percentUsed)}%`}}
          />
        </div>
        <p className="text-xs text-[#9CA3B4]">
          Connection: {isOnline ? 'Online — ready to check availability' : 'Offline — only licensed cached items are playable'}.
        </p>
      </section>

      {!firebaseUser ? (
        <div className="rounded-2xl bg-[#13151B] p-12 text-center">
          <Download className="mx-auto h-7 w-7 text-[#FF5F1F]" aria-hidden="true" />
          <h2 className="mt-4 font-display text-xl font-semibold">Sign in to manage downloads</h2>
          <p className="mt-2 text-sm text-[#9CA3B4] max-w-md mx-auto">
            Your offline queue and licence permissions stay tied to your AniVerse account.
          </p>
          <button
            type="button"
            onClick={() => void signIn()}
            disabled={signingIn}
            className="mt-5 rounded-lg bg-[#FF5F1F] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#FF7E42]"
          >
            {signingIn ? 'Signing in...' : 'Sign in with Google'}
          </button>
        </div>
      ) : loading ? (
        <div className="space-y-3">
          {Array.from({length: 3}).map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-[#13151B] animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl bg-[#13151B] p-12 text-center">
          <h2 className="font-display text-lg font-semibold">Your download queue is empty</h2>
          <p className="mt-1 text-sm text-[#9CA3B4] max-w-md mx-auto">
            Open any anime page and tap the download button on an episode to check if the provider allows offline viewing.
          </p>
          <Link
            to="/explore"
            className="mt-5 inline-flex rounded-lg bg-[#FF5F1F] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#FF7E42]"
          >
            Browse Anime
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-4 rounded-xl bg-[#13151B] border border-white/[0.06] p-3.5"
            >
              <div className="h-20 w-16 shrink-0 overflow-hidden rounded-lg bg-[#1A1D26]">
                <SafeImage
                  src={item.posterUrl}
                  alt={item.title}
                  variant="poster"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <h3 className="truncate text-sm font-semibold text-white">{item.title}</h3>
                <p className="text-xs text-[#9CA3B4] tabular-nums">
                  Episode {item.episodeNumber} · {item.quality} · {item.language.toUpperCase()}
                  {item.sizeMb > 0 ? ` · ${item.sizeMb} MB` : ''}
                </p>
                <p className="text-xs font-medium text-[#D0D0D8]">
                  {item.status === 'restricted'
                    ? 'Online streaming only — offline download not permitted by provider licence'
                    : item.status === 'completed'
                      ? 'Available offline'
                      : `Status: ${item.status} (${item.progressPct}%)`}
                </p>
                {item.licensePermitted && (
                  <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-[#0B0C10]">
                    <div
                      className="h-full bg-[#FF5F1F]"
                      style={{width: `${Math.max(5, item.progressPct)}%`}}
                    />
                  </div>
                )}
              </div>
              <button
                type="button"
                aria-label={`Remove download for ${item.title} episode ${item.episodeNumber}`}
                onClick={() => void handleRemove(item.id)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#9CA3B4] hover:bg-white/10 hover:text-red-400 transition-colors"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
