import React, {useMemo, useState} from 'react';
import {Link, useSearchParams} from 'react-router-dom';
import {Heart, Play, Trash2} from 'lucide-react';
import {AuthPanel} from '../components/AuthPanel';
import {SafeImage} from '../components/SafeImage';
import {useAuth} from '../context/AuthContext';
import type {LibraryStatus} from '../types/aniverse';
import {calculateProgressPercent, groupLibraryByStatus} from '../utils/catalog';

const TABS: Array<{id: LibraryStatus | 'history'; label: string}> = [
  {id: 'watchlist', label: 'Watchlist'},
  {id: 'watching', label: 'Watching'},
  {id: 'completed', label: 'Completed'},
  {id: 'plan_to_watch', label: 'Plan to Watch'},
  {id: 'favourite', label: 'Favourites'},
  {id: 'history', label: 'History'},
];

export const LibraryPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as LibraryStatus | 'history') || 'watchlist';
  const [activeTab, setActiveTab] = useState<LibraryStatus | 'history'>(
    TABS.some((t) => t.id === initialTab) ? initialTab : 'watchlist',
  );

  const {firebaseUser, library, history, upsertLibraryItem, removeLibraryItem} = useAuth();

  const grouped = useMemo(() => groupLibraryByStatus(library), [library]);

  const handleTabChange = (tab: LibraryStatus | 'history') => {
    setActiveTab(tab);
    setSearchParams(tab === 'watchlist' ? {} : {tab}, {replace: true});
  };

  if (!firebaseUser) {
    return (
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 py-10 sm:py-16">
        <AuthPanel
          title="Your AniVerse Library"
          subtitle="Sign in with Google or Gmail to save your Watchlist, Watching progress, and Favourites across devices."
        />
      </div>
    );
  }

  const activeItems = activeTab === 'history' ? [] : grouped[activeTab];

  return (
    <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 pt-6 pb-12 space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">My Library</h1>
        <p className="mt-1 text-sm text-[#9CA3B4]">
          Synced across devices · {library.length} saved titles · {history.length} watched episodes
        </p>
      </div>

      {/* Interactive Status Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto shelf-scroll pb-1">
        {TABS.map((tab) => {
          const count = tab.id === 'history' ? history.length : grouped[tab.id].length;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabChange(tab.id)}
              className={`whitespace-nowrap shrink-0 rounded-lg px-4 py-2 text-sm font-medium transition-colors min-h-[40px] tabular-nums ${
                active
                  ? 'bg-[#FF5F1F] text-white'
                  : 'bg-[#13151B] text-[#9CA3B4] hover:bg-[#1A1D26] hover:text-white'
              }`}
            >
              {tab.label} ({count})
            </button>
          );
        })}
      </div>

      {/* History Tab Content */}
      {activeTab === 'history' ? (
        history.length === 0 ? (
          <div className="rounded-2xl bg-[#13151B] p-12 text-center">
            <h2 className="font-display text-lg font-semibold">No watch history yet</h2>
            <p className="mt-1 text-sm text-[#9CA3B4]">Start watching any anime to pick up where you left off.</p>
            <Link
              to="/explore"
              className="mt-5 inline-flex rounded-lg bg-[#FF5F1F] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#FF7E42]"
            >
              Explore Anime
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {history.map((entry) => {
              const pct = calculateProgressPercent(entry.positionSeconds, entry.durationSeconds);
              return (
                <Link
                  key={`${entry.animeExternalId}-${entry.episodeNumber}`}
                  to={`/watch/${encodeURIComponent(entry.animeExternalId)}/${entry.episodeNumber}`}
                  className="group flex items-center gap-3.5 rounded-xl bg-[#13151B] p-3 hover:bg-[#1A1D26] transition-colors"
                >
                  <div className="relative h-20 w-28 shrink-0 overflow-hidden rounded-lg bg-[#1A1D26]">
                    <SafeImage
                      src={entry.posterUrl}
                      alt={entry.title}
                      variant="hero"
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/20">
                      <div className="h-full bg-[#FF5F1F]" style={{width: `${Math.max(5, pct)}%`}} />
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-semibold text-white group-hover:text-[#FF7E42]">
                      {entry.title}
                    </h3>
                    <p className="mt-1 text-xs text-[#9CA3B4] tabular-nums">
                      Ep {entry.episodeNumber} · {pct}% · {entry.subOrDub.toUpperCase()}
                    </p>
                  </div>
                  <Play className="h-4 w-4 text-[#FF5F1F] shrink-0" aria-hidden="true" />
                </Link>
              );
            })}
          </div>
        )
      ) : activeItems.length === 0 ? (
        <div className="rounded-2xl bg-[#13151B] p-12 text-center">
          <h2 className="font-display text-lg font-semibold">Nothing in {TABS.find((t) => t.id === activeTab)?.label}</h2>
          <p className="mt-1 text-sm text-[#9CA3B4]">Add anime from any title page to keep your library organized.</p>
          <Link
            to="/explore"
            className="mt-5 inline-flex rounded-lg bg-[#FF5F1F] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#FF7E42]"
          >
            Discover Anime
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {activeItems.map((item) => (
            <div
              key={item.animeExternalId}
              className="flex gap-3.5 rounded-xl bg-[#13151B] p-3 border border-white/[0.05]"
            >
              <Link
                to={`/anime/${encodeURIComponent(item.animeExternalId)}`}
                className="h-28 w-20 shrink-0 overflow-hidden rounded-lg bg-[#1A1D26]"
              >
                <SafeImage
                  src={item.posterUrl}
                  alt={item.title}
                  variant="poster"
                  className="h-full w-full object-cover"
                />
              </Link>
              <div className="flex flex-1 min-w-0 flex-col justify-between">
                <div>
                  <Link
                    to={`/anime/${encodeURIComponent(item.animeExternalId)}`}
                    className="block truncate text-sm font-semibold text-white hover:text-[#FF7E42]"
                  >
                    {item.title}
                  </Link>
                  <p className="mt-1 text-xs text-[#9CA3B4] tabular-nums">
                    {item.year ?? '—'} · {item.mediaType === 'movie' ? 'Movie' : `${item.episodesTotal ?? '?'} ep`}
                  </p>
                </div>
                <div className="flex items-center gap-2 mt-3">
                  <select
                    aria-label={`Status for ${item.title}`}
                    value={item.status}
                    onChange={(e) =>
                      void upsertLibraryItem({
                        animeExternalId: item.animeExternalId,
                        title: item.title,
                        posterUrl: item.posterUrl,
                        mediaType: item.mediaType,
                        status: e.target.value as LibraryStatus,
                        isFavourite: item.isFavourite,
                        episodesTotal: item.episodesTotal,
                        year: item.year,
                        score: item.score,
                      })
                    }
                    className="flex-1 min-w-0 h-9 rounded-lg bg-[#1A1D26] border border-white/10 px-2 text-xs text-white focus:border-[#FF5F1F] focus:outline-none"
                  >
                    <option value="watchlist">Watchlist</option>
                    <option value="watching">Watching</option>
                    <option value="completed">Completed</option>
                    <option value="plan_to_watch">Plan to Watch</option>
                    <option value="favourite">Favourite</option>
                  </select>
                  <button
                    type="button"
                    aria-label={item.isFavourite ? `Unfavourite ${item.title}` : `Favourite ${item.title}`}
                    onClick={() =>
                      void upsertLibraryItem({
                        animeExternalId: item.animeExternalId,
                        title: item.title,
                        posterUrl: item.posterUrl,
                        mediaType: item.mediaType,
                        status: item.status,
                        isFavourite: !item.isFavourite,
                        episodesTotal: item.episodesTotal,
                        year: item.year,
                        score: item.score,
                      })
                    }
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                      item.isFavourite
                        ? 'border-[#FF5F1F] text-[#FF5F1F] bg-[#FF5F1F]/10'
                        : 'border-white/10 text-[#9CA3B4] hover:text-white'
                    }`}
                  >
                    <Heart className={`h-4 w-4 ${item.isFavourite ? 'fill-[#FF5F1F]' : ''}`} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${item.title} from library`}
                    onClick={() => void removeLibraryItem(item.animeExternalId)}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 text-[#9CA3B4] hover:text-red-400 hover:border-red-400/40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
