import React, {useEffect, useState} from 'react';
import {Link, useNavigate, useParams} from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Download,
  Heart,
  Play,
  Share2,
  Star,
} from 'lucide-react';
import {AnimeCard} from '../components/AnimeCard';
import {SafeImage} from '../components/SafeImage';
import {useAuth} from '../context/AuthContext';
import {apiFetch} from '../lib/firebase';
import {
  getUserRatingForAnime,
  getVaultCatalogDetail,
  upsertDownloadEntry,
  upsertUserRating,
} from '../services/firestore';
import type {AnimeDetail, LibraryStatus} from '../types/aniverse';
import {prefetchJson} from '../utils/apiCache';
import {formatDurationLabel, formatScore} from '../utils/catalog';

const STATUS_OPTIONS: Array<{value: LibraryStatus; label: string}> = [
  {value: 'watching', label: 'Watching'},
  {value: 'watchlist', label: 'Watchlist'},
  {value: 'plan_to_watch', label: 'Plan to Watch'},
  {value: 'completed', label: 'Completed'},
];

export const AnimeDetailsPage: React.FC = () => {
  const {id} = useParams();
  const decodedId = id ? decodeURIComponent(id) : '';
  const navigate = useNavigate();
  const {firebaseUser, library, upsertLibraryItem, removeLibraryItem, showToast} = useAuth();

  const [detail, setDetail] = useState<AnimeDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedSeasonId, setSelectedSeasonId] = useState<string>(decodedId);
  const [userRating, setUserRating] = useState<number>(0);
  const [synopsisExpanded, setSynopsisExpanded] = useState(false);
  const [visibleEpCount, setVisibleEpCount] = useState(48);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        let data: AnimeDetail | null = null;
        if (decodedId.startsWith('custom:')) {
          data = await getVaultCatalogDetail(decodedId);
        } else {
          const res = await apiFetch(`/api/anime/${encodeURIComponent(decodedId)}`);
          if (res.ok) {
            data = (await res.json()) as AnimeDetail;
          } else {
            data = await getVaultCatalogDetail(decodedId);
          }
        }
        if (!data) throw new Error('Failed to load title');
        if (!active) return;
        setDetail(data);
        setSelectedSeasonId(data.id);
        if (firebaseUser) {
          const rating = await getUserRatingForAnime(firebaseUser.uid, data.id);
          if (active) setUserRating(rating ?? 0);
        } else {
          setUserRating(0);
        }
      } catch {
        if (active) setError('Could not load details for this title right now.');
      } finally {
        if (active) setLoading(false);
      }
    };
    if (decodedId) void load();
    return () => {
      active = false;
    };
  }, [decodedId, firebaseUser]);

  const savedEntry = library.find((i) => i.animeExternalId === detail?.id);

  const handleStatusChange = async (status: LibraryStatus) => {
    if (!detail) return;
    await upsertLibraryItem({
      animeExternalId: detail.id,
      title: detail.title,
      posterUrl: detail.posterUrl,
      mediaType: detail.mediaType,
      status,
      isFavourite: savedEntry?.isFavourite ?? false,
      episodesTotal: detail.episodesCount ?? detail.episodes.length,
      year: detail.year,
      score: detail.score,
    });
  };

  const handleToggleFavourite = async () => {
    if (!detail) return;
    await upsertLibraryItem({
      animeExternalId: detail.id,
      title: detail.title,
      posterUrl: detail.posterUrl,
      mediaType: detail.mediaType,
      status: savedEntry?.status ?? 'watchlist',
      isFavourite: !savedEntry?.isFavourite,
      episodesTotal: detail.episodesCount ?? detail.episodes.length,
      year: detail.year,
      score: detail.score,
    });
  };

  const handleRate = async (score: number) => {
    if (!detail) return;
    if (!firebaseUser) {
      showToast('Sign in to rate titles.', 'info');
      return;
    }
    try {
      await upsertUserRating(firebaseUser.uid, detail.id, score);
      setUserRating(score);
      showToast(`Rated ${score}/10.`, 'success');
    } catch {
      showToast('Could not save your rating.', 'error');
    }
  };

  const handleShare = async () => {
    const shareUrl = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({title: detail?.title ?? 'AniVerse', url: shareUrl});
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Link copied to clipboard.', 'success');
    } catch {
      showToast('Share link ready in your address bar.', 'info');
    }
  };

  const handleQueueDownload = async (epNum: number, epTitle: string) => {
    if (!detail) return;
    if (!firebaseUser) {
      showToast('Sign in to manage offline downloads.', 'info');
      return;
    }
    try {
      const saved = await upsertDownloadEntry(firebaseUser.uid, {
        animeExternalId: detail.id,
        title: detail.title,
        posterUrl: detail.posterUrl,
        episodeNumber: epNum,
        episodeTitle: epTitle,
        quality: '720p',
        language: 'sub',
      });
      showToast(
        saved.licensePermitted
          ? `Added Ep ${epNum} to Downloads.`
          : 'This provider restricts offline downloads for this episode.',
        saved.licensePermitted ? 'success' : 'info',
      );
    } catch {
      showToast('Could not queue download right now.', 'error');
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        <div className="h-[320px] rounded-2xl bg-[#13151B] animate-pulse" />
        <div className="h-8 w-1/3 rounded bg-[#13151B] animate-pulse" />
        <div className="h-24 w-2/3 rounded bg-[#13151B] animate-pulse" />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 py-20 text-center">
        <h1 className="text-2xl font-bold">Title unavailable</h1>
        <p className="mt-2 text-sm text-[#9CA3B4]">{error ?? 'Could not find this anime.'}</p>
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="mt-5 rounded-lg bg-[#FF5F1F] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#FF7E42]"
        >
          Go back
        </button>
      </div>
    );
  }

  const score = formatScore(detail.score);

  return (
    <div className="pb-14">
      {/* Large Cover Banner */}
      <div className="relative h-[260px] sm:h-[340px] lg:h-[400px] w-full overflow-hidden bg-[#13151B]">
        <SafeImage
          src={detail.bannerUrl ?? detail.posterUrl}
          alt={detail.title}
          variant="hero"
          eager
          className="h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0C10] via-[#0B0C10]/65 to-[#0B0C10]/25" />
        <div className="absolute top-4 left-4 sm:left-6 lg:left-8">
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="Go back"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#0B0C10]/75 border border-white/15 text-white hover:bg-[#1A1D26] transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Details Content */}
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 -mt-28 sm:-mt-32 relative z-10">
        <div className="flex flex-col md:flex-row gap-6 lg:gap-8">
          {/* Poster */}
          <div className="w-36 sm:w-44 md:w-52 shrink-0 overflow-hidden rounded-2xl bg-[#1A1D26] shadow-2xl border border-white/10 self-start">
            <SafeImage
              src={detail.posterUrl}
              alt={detail.title}
              variant="poster"
              eager
              className="aspect-[3/4] w-full object-cover"
            />
          </div>

          {/* Info */}
          <div className="flex-1 min-w-0 pt-2 md:pt-14">
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
              {detail.title}
            </h1>
            {detail.titleJapanese && detail.titleJapanese !== detail.title && (
              <p className="mt-1 text-sm text-[#9CA3B4]">{detail.titleJapanese}</p>
            )}

            {/* Clean Unboxed Metadata */}
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-[#9CA3B4] tabular-nums">
              {score !== '—' && (
                <>
                  <span className="inline-flex items-center gap-1 text-white font-semibold">
                    <Star className="h-4 w-4 fill-[#FF5F1F] text-[#FF5F1F]" aria-hidden="true" />
                    {score}
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>{detail.contentRating ?? 'TV-14'}</span>
              {detail.year && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{detail.year}</span>
                </>
              )}
              {detail.format && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{detail.format}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{detail.episodes.length} {detail.episodes.length === 1 ? 'Episode' : 'Episodes'}</span>
              {detail.status && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{detail.status.replace(/_/g, ' ')}</span>
                </>
              )}
            </div>

            {detail.genres.length > 0 && (
              <p className="mt-2.5 text-sm text-white/85">
                {detail.genres.join(' · ')}
              </p>
            )}

            {/* Action Buttons */}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                to={`/watch/${encodeURIComponent(detail.id)}/${detail.episodes[0]?.number ?? 1}`}
                onPointerEnter={() =>
                  prefetchJson(
                    `/api/anime/${encodeURIComponent(detail.id)}/watch?episode=${detail.episodes[0]?.number ?? 1}&subOrDub=sub`,
                    2 * 60 * 1000,
                  )
                }
                onFocus={() =>
                  prefetchJson(
                    `/api/anime/${encodeURIComponent(detail.id)}/watch?episode=${detail.episodes[0]?.number ?? 1}&subOrDub=sub`,
                    2 * 60 * 1000,
                  )
                }
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#FF5F1F] px-6 py-3 text-sm font-semibold text-white hover:bg-[#FF7E42] transition-colors min-h-[44px]"
              >
                <Play className="h-4 w-4 fill-white" aria-hidden="true" />
                Watch Now
              </Link>

              {savedEntry ? (
                <div className="flex items-center gap-2">
                  <label htmlFor="library-status-select" className="sr-only">
                    Watch status
                  </label>
                  <select
                    id="library-status-select"
                    value={savedEntry.status}
                    onChange={(e) => void handleStatusChange(e.target.value as LibraryStatus)}
                    className="h-11 rounded-lg bg-[#1A1D26] border border-[#FF5F1F]/50 px-3 text-sm font-medium text-white focus:outline-none"
                  >
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void removeLibraryItem(detail.id)}
                    aria-label="Remove from library"
                    className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-[#13151B] border border-white/10 px-3.5 text-sm text-[#9CA3B4] hover:text-white transition-colors"
                  >
                    <BookmarkCheck className="h-4 w-4 text-[#FF5F1F]" aria-hidden="true" />
                    Remove
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleStatusChange('watchlist')}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1A1D26] border border-white/15 px-5 py-3 text-sm font-medium text-white hover:bg-[#2A2A34] transition-colors min-h-[44px]"
                >
                  <Bookmark className="h-4 w-4" aria-hidden="true" />
                  Add to My List
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleToggleFavourite()}
                aria-label={savedEntry?.isFavourite ? 'Remove from favourites' : 'Add to favourites'}
                className={`inline-flex h-11 w-11 items-center justify-center rounded-lg border transition-colors ${
                  savedEntry?.isFavourite
                    ? 'bg-[#FF5F1F]/15 border-[#FF5F1F] text-[#FF5F1F]'
                    : 'bg-[#13151B] border-white/10 text-[#9CA3B4] hover:text-white'
                }`}
              >
                <Heart className={`h-4 w-4 ${savedEntry?.isFavourite ? 'fill-[#FF5F1F]' : ''}`} />
              </button>

              <button
                type="button"
                onClick={() => void handleShare()}
                aria-label="Share title"
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#13151B] border border-white/10 px-4 text-sm font-medium text-[#9CA3B4] hover:text-white transition-colors"
              >
                <Share2 className="h-4 w-4" aria-hidden="true" />
                Share
              </button>
            </div>

            {/* Synopsis */}
            {detail.synopsis && (
              <div className="mt-6 max-w-3xl">
                <p
                  className={`text-sm sm:text-[15px] leading-relaxed text-[#D0D0D8] whitespace-pre-line ${
                    synopsisExpanded ? '' : 'line-clamp-4'
                  }`}
                >
                  {detail.synopsis}
                </p>
                {detail.synopsis.length > 260 && (
                  <button
                    type="button"
                    onClick={() => setSynopsisExpanded((v) => !v)}
                    className="mt-1.5 text-xs font-semibold text-[#FF7E42] hover:underline"
                  >
                    {synopsisExpanded ? 'Show less' : 'Read more'}
                  </button>
                )}
              </div>
            )}

            {/* Technical Metadata Grid */}
            <dl className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-white/[0.08] pt-5 text-sm max-w-3xl">
              <div>
                <dt className="text-xs text-[#9CA3B4]">Studio</dt>
                <dd className="mt-1 font-medium text-white truncate">
                  {detail.studios.join(', ') || 'Official Partner'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#9CA3B4]">Audio</dt>
                <dd className="mt-1 font-medium text-white">
                  {detail.languages || 'Sub · English Dub'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#9CA3B4]">Subtitles</dt>
                <dd className="mt-1 font-medium text-white">
                  {(detail.availableSubtitles ?? ['English']).join(', ')}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#9CA3B4]">Your Rating</dt>
                <dd className="mt-1 flex items-center gap-1">
                  <select
                    aria-label="Rate this title"
                    value={userRating}
                    onChange={(e) => void handleRate(Number(e.target.value))}
                    className="rounded-md bg-[#13151B] border border-white/10 px-2 py-1 text-xs text-white focus:border-[#FF5F1F] focus:outline-none"
                  >
                    <option value={0}>Rate (1–10)</option>
                    {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>{n} / 10</option>
                    ))}
                  </select>
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Season Selector */}
        {detail.seasons.length > 1 && (
          <section className="mt-10" aria-label="Seasons">
            <h2 className="font-display text-lg font-bold mb-3">Seasons</h2>
            <div className="flex flex-wrap gap-2">
              {detail.seasons.map((s) => {
                const active = s.id === selectedSeasonId;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setSelectedSeasonId(s.id);
                      if (s.id !== detail.id) {
                        navigate(`/anime/${encodeURIComponent(s.id)}`);
                      }
                    }}
                    className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-[#FF5F1F] text-white'
                        : 'bg-[#13151B] text-[#9CA3B4] hover:bg-[#1A1D26] hover:text-white'
                    }`}
                  >
                    {s.label}: {s.title}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Episodes List */}
        <section className="mt-10" aria-labelledby="episodes-heading">
          <div className="flex items-baseline justify-between mb-4">
            <h2 id="episodes-heading" className="font-display text-xl sm:text-2xl font-bold tracking-tight">
              Episodes
            </h2>
            <span className="text-sm text-[#9CA3B4] tabular-nums">
              {detail.episodes.length} available
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {detail.episodes.slice(0, visibleEpCount).map((ep) => (
              <div
                key={ep.number}
                className="group flex items-center gap-3.5 rounded-xl bg-[#13151B] p-2.5 hover:bg-[#1A1D26] transition-colors"
              >
                <Link
                  to={`/watch/${encodeURIComponent(detail.id)}/${ep.number}`}
                  onPointerEnter={() =>
                    prefetchJson(
                      `/api/anime/${encodeURIComponent(detail.id)}/watch?episode=${ep.number}&subOrDub=sub`,
                      2 * 60 * 1000,
                    )
                  }
                  className="relative h-20 w-32 shrink-0 overflow-hidden rounded-lg bg-[#1A1D26]"
                >
                  <SafeImage
                    src={ep.thumbnailUrl ?? detail.bannerUrl ?? detail.posterUrl}
                    alt={`${detail.title} Episode ${ep.number}`}
                    variant="hero"
                    className="h-full w-full object-cover"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <Play className="h-5 w-5 fill-white text-white" />
                  </span>
                </Link>
                <div className="min-w-0 flex-1">
                  <Link
                    to={`/watch/${encodeURIComponent(detail.id)}/${ep.number}`}
                    className="block"
                  >
                    <p className="text-xs font-mono text-[#FF7E42] tabular-nums">
                      EP {ep.number}
                    </p>
                    <h3 className="truncate text-sm font-semibold text-white group-hover:text-[#FF7E42] transition-colors">
                      {ep.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-[#9CA3B4] tabular-nums">
                      {formatDurationLabel(ep.durationSeconds)}
                      {ep.releaseDate ? ` · ${ep.releaseDate}` : ''}
                    </p>
                  </Link>
                </div>
                <button
                  type="button"
                  onClick={() => void handleQueueDownload(ep.number, ep.title)}
                  aria-label={`Download episode ${ep.number}`}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#9CA3B4] hover:bg-white/10 hover:text-white transition-colors"
                >
                  <Download className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
          {detail.episodes.length > visibleEpCount && (
            <div className="mt-6 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => setVisibleEpCount((n) => n + 48)}
                className="rounded-lg bg-[#1A1D26] border border-white/10 px-5 py-2.5 text-sm font-medium text-white hover:bg-[#2A2A34] transition-colors"
              >
                Show next 48 episodes ({detail.episodes.length - visibleEpCount} remaining)
              </button>
              <button
                type="button"
                onClick={() => setVisibleEpCount(detail.episodes.length)}
                className="rounded-lg bg-[#13151B] border border-white/10 px-4 py-2.5 text-sm font-medium text-[#9CA3B4] hover:text-white transition-colors"
              >
                Show all
              </button>
            </div>
          )}
        </section>

        {/* Similar Anime / Recommendations */}
        {detail.recommendations.length > 0 && (
          <section className="mt-14" aria-labelledby="similar-heading">
            <h2 id="similar-heading" className="font-display text-xl sm:text-2xl font-bold tracking-tight mb-4">
              Similar Anime
            </h2>
            <div className="flex gap-4 overflow-x-auto shelf-scroll pb-2">
              {detail.recommendations.slice(0, 12).map((rec) => (
                <AnimeCard key={rec.id} item={rec} compact />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
