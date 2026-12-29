import React, {useEffect, useMemo, useState} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {AnimatePresence, motion} from 'framer-motion';
import {
  Bookmark,
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  Info,
  Play,
  Star,
} from 'lucide-react';
import {AnimeCard} from '../components/AnimeCard';
import {HorizontalShelf} from '../components/HorizontalShelf';
import {LazyShelf} from '../components/LazyShelf';
import {SafeImage} from '../components/SafeImage';
import {useAuth} from '../context/AuthContext';
import type {AnimeSummary, HomeFeed} from '../types/aniverse';
import {cachedGetJson} from '../utils/apiCache';
import {calculateProgressPercent, formatScore} from '../utils/catalog';

const CATEGORY_TABS = [
  {id: 'all', label: 'Home'},
  {id: 'anime', label: 'Anime'},
  {id: 'movies', label: 'Movies'},
  {id: 'dub', label: 'Dub'},
  {id: 'genres', label: 'Genres'},
] as const;

const POPULAR_GENRES = [
  'Action',
  'Adventure',
  'Romance',
  'Comedy',
  'Fantasy',
  'Thriller',
  'Mystery',
  'Sci-Fi',
  'Sports',
  'Slice of Life',
];

export const HomePage: React.FC = () => {
  const [feed, setFeed] = useState<HomeFeed | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeSlide, setActiveSlide] = useState(0);
  const [categoryTab, setCategoryTab] = useState<(typeof CATEGORY_TABS)[number]['id']>('all');

  const {library, history, upsertLibraryItem, removeLibraryItem} = useAuth();
  const navigate = useNavigate();

  const loadFeed = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await cachedGetJson<HomeFeed>('/api/anime/home', 3 * 60 * 1000);
      setFeed(data);
    } catch {
      setError('We could not reach the streaming catalog right now. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadFeed();
  }, []);

  const heroItems = useMemo(() => {
    if (!feed) return [];
    if (categoryTab === 'movies' && feed.cinemaFeatured.length > 0) {
      return feed.cinemaFeatured.slice(0, 5);
    }
    return feed.hero.slice(0, 6);
  }, [feed, categoryTab]);

  useEffect(() => {
    setActiveSlide(0);
  }, [categoryTab]);

  const currentHero: AnimeSummary | undefined = heroItems[activeSlide];
  const isHeroSaved = currentHero
    ? library.some((item) => item.animeExternalId === currentHero.id)
    : false;

  const recommendedItems = useMemo(() => {
    if (!feed) return [];
    const pool = [...feed.popular, ...feed.trending];
    const seen = new Set<string>();
    const unique = pool.filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
    if (library.length === 0) return unique.slice(6, 18);
    const savedIds = new Set(library.map((l) => l.animeExternalId));
    return unique.filter((i) => !savedIds.has(i.id)).slice(0, 12);
  }, [feed, library]);

  const handleToggleHeroList = async () => {
    if (!currentHero) return;
    if (isHeroSaved) {
      await removeLibraryItem(currentHero.id);
    } else {
      await upsertLibraryItem({
        animeExternalId: currentHero.id,
        title: currentHero.title,
        posterUrl: currentHero.posterUrl,
        mediaType: currentHero.mediaType,
        status: 'watchlist',
        episodesTotal: currentHero.episodesCount,
        year: currentHero.year,
        score: currentHero.score,
      });
    }
  };

  const prevSlide = () => {
    if (heroItems.length === 0) return;
    setActiveSlide((i) => (i - 1 + heroItems.length) % heroItems.length);
  };

  const nextSlide = () => {
    if (heroItems.length === 0) return;
    setActiveSlide((i) => (i + 1) % heroItems.length);
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 pt-4 space-y-10">
        <div className="h-[420px] sm:h-[480px] rounded-2xl bg-[#18181F] animate-pulse" />
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-4">
          {Array.from({length: 6}).map((_, i) => (
            <div key={i} className="space-y-2.5">
              <div className="aspect-[3/4] rounded-xl bg-[#18181F] animate-pulse" />
              <div className="h-4 w-3/4 rounded bg-[#18181F] animate-pulse" />
              <div className="h-3 w-1/2 rounded bg-[#18181F] animate-pulse" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error || !feed) {
    return (
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 py-20 text-center">
        <h1 className="text-2xl font-bold">Catalog unavailable</h1>
        <p className="mt-2 text-sm text-[#A5A5B0] max-w-md mx-auto">
          {error ?? 'No titles were returned from the catalog.'}
        </p>
        <button
          type="button"
          onClick={() => void loadFeed()}
          className="mt-6 rounded-lg bg-[#FF6B24] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#FF8747] transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  const displayedGenres = feed.genres.length > 0 ? feed.genres : POPULAR_GENRES;

  return (
    <div className="pb-6">
      {/* Category Navigation Strip */}
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 pt-4 pb-3">
        <div className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto shelf-scroll pb-1">
          {CATEGORY_TABS.map((tab) => {
            const active = categoryTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id === 'genres') {
                    document.getElementById('popular-genres')?.scrollIntoView({behavior: 'smooth'});
                  } else if (tab.id === 'dub') {
                    navigate('/explore?language=dub');
                    return;
                  }
                  setCategoryTab(tab.id);
                }}
                className={`whitespace-nowrap shrink-0 rounded-lg px-3 sm:px-4 py-1.5 sm:py-2 text-[13px] sm:text-sm font-medium transition-colors min-h-[38px] sm:min-h-[40px] ${
                  active
                    ? 'bg-[#202027] text-white ring-1 ring-white/10'
                    : 'text-[#A5A5B0] hover:bg-[#18181F] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Hero Featured Banner Carousel */}
      {currentHero && (
        <section
          aria-label="Featured spotlight"
          className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8"
        >
          <div className="relative overflow-hidden rounded-2xl bg-[#18181F] ring-1 ring-white/[0.08] shadow-2xl shadow-black/40 min-h-[390px] sm:min-h-[460px] lg:min-h-[520px] flex items-end">
            <AnimatePresence mode="wait">
              <motion.div
                key={currentHero.id}
                initial={{opacity: 0.25, scale: 1.015}}
                animate={{opacity: 1, scale: 1}}
                exit={{opacity: 0.2}}
                transition={{duration: 0.35, ease: 'easeOut'}}
                className="absolute inset-0"
              >
                <SafeImage
                  src={currentHero.bannerUrl ?? currentHero.posterUrl}
                  alt={currentHero.title}
                  variant="hero"
                  eager
                  className="h-full w-full object-cover object-center"
                />
              </motion.div>
            </AnimatePresence>

            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#101014] via-[#101014]/50 to-transparent"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-[#101014]/95 via-[#101014]/45 to-transparent"
            />

            <div className="relative z-10 w-full max-w-2xl p-6 sm:p-9 lg:p-12">
              <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-[#A5A5B0] tabular-nums">
                <span className="text-[#FF8747] font-semibold">
                  {currentHero.mediaType === 'movie' ? 'Featured Movie' : 'Spotlight Series'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{currentHero.genres.includes('Thriller') ? 'TV-MA' : 'TV-14'}</span>
                {currentHero.year && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{currentHero.year}</span>
                  </>
                )}
                {formatScore(currentHero.score) !== '—' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-white font-medium">
                      <Star className="h-3.5 w-3.5 fill-[#FF6B24] text-[#FF6B24]" aria-hidden="true" />
                      {formatScore(currentHero.score)}
                    </span>
                  </>
                )}
              </div>

              <h1 className="mt-2.5 font-display text-3xl sm:text-4xl lg:text-[3.25rem] font-bold tracking-tight text-white leading-[1.06]">
                {currentHero.title}
              </h1>

              {currentHero.genres.length > 0 && (
                <p className="mt-2.5 text-xs sm:text-sm text-white/80">
                  {currentHero.genres.slice(0, 4).join(' · ')}
                </p>
              )}

              {currentHero.synopsis && (
                <p className="mt-3 text-sm sm:text-[15px] leading-relaxed text-[#D0D0D8] line-clamp-3 max-w-xl">
                  {currentHero.synopsis}
                </p>
              )}

              <div className="mt-6 flex flex-wrap items-center gap-2.5 sm:gap-3">
                <Link
                  to={`/watch/${encodeURIComponent(currentHero.id)}/1`}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#FF6B24] px-5 sm:px-6 py-2.5 sm:py-3 text-sm font-semibold text-white hover:bg-[#FF8747] transition-colors min-h-[44px] whitespace-nowrap shadow-lg shadow-[#FF6B24]/20"
                >
                  <Play className="h-4 w-4 fill-white" aria-hidden="true" />
                  Watch Now
                </Link>
                <button
                  type="button"
                  onClick={() => void handleToggleHeroList()}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#202027]/90 border border-white/15 px-4 sm:px-5 py-2.5 sm:py-3 text-sm font-medium text-white hover:bg-[#2A2A34] transition-colors min-h-[44px] whitespace-nowrap"
                >
                  {isHeroSaved ? (
                    <>
                      <BookmarkCheck className="h-4 w-4 text-[#FF6B24]" aria-hidden="true" />
                      In My List
                    </>
                  ) : (
                    <>
                      <Bookmark className="h-4 w-4" aria-hidden="true" />
                      Add to My List
                    </>
                  )}
                </button>
                <Link
                  to={`/anime/${encodeURIComponent(currentHero.id)}`}
                  aria-label={`Details for ${currentHero.title}`}
                  className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-lg bg-[#202027]/75 border border-white/15 text-white hover:bg-[#2A2A34] transition-colors"
                >
                  <Info className="h-4 w-4" />
                </Link>
              </div>
            </div>

            {/* Manual Carousel Controls */}
            {heroItems.length > 1 && (
              <div className="absolute top-4 right-4 sm:top-auto sm:bottom-6 sm:right-6 z-10 flex items-center gap-2">
                <div className="hidden sm:flex items-center gap-1.5 mr-2">
                  {heroItems.map((h, idx) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => setActiveSlide(idx)}
                      aria-label={`Show slide ${idx + 1}: ${h.title}`}
                      aria-current={idx === activeSlide ? 'true' : undefined}
                      className={`h-1.5 rounded-full transition-all ${
                        idx === activeSlide ? 'w-7 bg-[#FF6B24]' : 'w-1.5 bg-white/35 hover:bg-white/60'
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={prevSlide}
                  aria-label="Previous featured title"
                  className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#101014]/75 border border-white/15 text-white hover:bg-[#202027] transition-colors"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={nextSlide}
                  aria-label="Next featured title"
                  className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#101014]/75 border border-white/15 text-white hover:bg-[#202027] transition-colors"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 mt-10 space-y-12">
        {/* B. Continue Watching */}
        {history.length > 0 && (
          <HorizontalShelf
            id="continue-watching-heading"
            title="Continue Watching"
            seeAllTo="/library?tab=history"
            seeAllLabel="View history"
          >
            {history.slice(0, 8).map((entry) => {
              const pct = calculateProgressPercent(entry.positionSeconds, entry.durationSeconds);
              return (
                <Link
                  key={`${entry.animeExternalId}-${entry.episodeNumber}`}
                  to={`/watch/${encodeURIComponent(entry.animeExternalId)}/${entry.episodeNumber}`}
                  className="group w-[260px] sm:w-[290px] shrink-0 rounded-xl bg-[#18181F] ring-1 ring-white/[0.05] overflow-hidden hover:bg-[#202027] hover:ring-[#FF6B24]/40 transition-all"
                >
                  <div className="relative aspect-video w-full bg-[#202027] overflow-hidden">
                    <SafeImage
                      src={entry.posterUrl}
                      alt={entry.title}
                      variant="hero"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 to-transparent" />
                    <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-md bg-[#FF6B24] px-2.5 py-1 text-xs font-semibold text-white">
                      <Play className="h-3 w-3 fill-white" aria-hidden="true" />
                      Resume
                    </span>
                    <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/20">
                      <div className="h-full bg-[#FF6B24]" style={{width: `${Math.max(4, pct)}%`}} />
                    </div>
                  </div>
                  <div className="p-3.5">
                    <h3 className="truncate text-sm font-semibold text-white group-hover:text-[#FF8747] transition-colors">
                      {entry.title}
                    </h3>
                    <p className="mt-1 text-xs text-[#A5A5B0] tabular-nums">
                      S{entry.seasonNumber} E{entry.episodeNumber} · {pct}% watched
                    </p>
                  </div>
                </Link>
              );
            })}
          </HorizontalShelf>
        )}

        {/* Custom Admin-Published Originals */}
        {feed.customCatalog.length > 0 && categoryTab !== 'movies' && (
          <HorizontalShelf id="aniverse-originals-heading" title="AniVerse Curated Picks">
            {feed.customCatalog.map((item) => (
              <AnimeCard key={item.id} item={item} compact />
            ))}
          </HorizontalShelf>
        )}

        {/* A. Trending Now */}
        {categoryTab !== 'movies' && feed.trending.length > 0 && (
          <HorizontalShelf
            id="trending-heading"
            title="Trending Now"
            seeAllTo="/explore?sort=trending"
            seeAllLabel="See all"
          >
            {feed.trending.slice(0, 14).map((item) => (
              <AnimeCard key={item.id} item={item} compact />
            ))}
          </HorizontalShelf>
        )}

        {feed.servingFromVault && (
          <p className="rounded-xl bg-[#18181F] border border-[#FF6B24]/30 px-4 py-2.5 text-xs text-[#E5E5EC]">
            Live gateway is temporarily unreachable — serving saved catalog from your AniVerse Vault.
          </p>
        )}

        {/* Featured Movies / Cinema Row */}
        {feed.cinemaFeatured.length > 0 && (categoryTab === 'all' || categoryTab === 'movies') && (
          <LazyShelf minHeightClass="min-h-[300px]">
            <HorizontalShelf
              id="movies-heading"
              title={categoryTab === 'movies' ? 'Movies & Specials' : 'Featured Movies'}
              seeAllTo="/explore?type=movie"
              seeAllLabel="Explore movies"
            >
              {feed.cinemaFeatured.slice(0, 14).map((item) => (
                <AnimeCard key={item.id} item={item} compact />
              ))}
            </HorizontalShelf>
          </LazyShelf>
        )}

        {/* D. New Releases / Currently Airing */}
        {categoryTab !== 'movies' && feed.airing.length > 0 && (
          <LazyShelf minHeightClass="min-h-[260px]">
            <section aria-labelledby="airing-heading">
              <div className="flex items-baseline justify-between mb-4">
                <h2 id="airing-heading" className="font-display text-xl sm:text-2xl font-bold tracking-tight">
                  New Releases
                </h2>
                <Link to="/explore?status=RELEASING" className="text-sm font-medium text-[#A5A5B0] hover:text-white transition-colors">
                  All airing
                </Link>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {feed.airing.slice(0, 8).map((item) => (
                  <Link
                    key={item.id}
                    to={`/anime/${encodeURIComponent(item.id)}`}
                    className="group flex items-center gap-3.5 rounded-xl bg-[#18181F] ring-1 ring-white/[0.05] p-2.5 hover:bg-[#202027] hover:ring-[#FF6B24]/40 transition-all"
                  >
                    <div className="h-20 w-16 shrink-0 overflow-hidden rounded-lg bg-[#202027]">
                      <SafeImage
                        src={item.posterUrl}
                        alt={item.title}
                        variant="poster"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-sm font-semibold text-white group-hover:text-[#FF8747] transition-colors">
                        {item.title}
                      </h3>
                      <p className="mt-1 text-xs text-[#A5A5B0] tabular-nums">
                        {item.nextAiringEpisode
                          ? `Ep ${Math.max(1, item.nextAiringEpisode.episode - 1)} out · Next Ep ${item.nextAiringEpisode.episode}`
                          : item.year
                            ? `${item.year} · ${item.episodesCount ?? 'Ongoing'} ep`
                            : 'Airing now'}
                      </p>
                      <p className="mt-1 text-xs text-[#7D7D8C] truncate">
                        {item.genres.slice(0, 2).join(' · ')}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          </LazyShelf>
        )}

        {/* E. Popular Genres */}
        <LazyShelf minHeightClass="min-h-[160px]">
          <section id="popular-genres" aria-labelledby="genres-heading">
            <div className="flex items-baseline justify-between mb-4">
              <h2 id="genres-heading" className="font-display text-xl sm:text-2xl font-bold tracking-tight">
                Popular Genres
              </h2>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
              {displayedGenres.slice(0, 10).map((genre) => (
                <Link
                  key={genre}
                  to={`/explore?genre=${encodeURIComponent(genre)}`}
                  className="flex items-center justify-between rounded-xl bg-[#18181F] border border-white/[0.06] px-4 py-3.5 text-sm font-semibold text-white hover:bg-[#202027] hover:border-[#FF6B24]/50 transition-all min-h-[48px]"
                >
                  <span className="truncate">{genre}</span>
                  <ChevronRight className="h-4 w-4 text-[#A5A5B0] shrink-0" aria-hidden="true" />
                </Link>
              ))}
            </div>
          </section>
        </LazyShelf>

        {/* C. Popular Anime Grid */}
        {categoryTab !== 'movies' && feed.popular.length > 0 && (
          <LazyShelf minHeightClass="min-h-[420px]">
            <section aria-labelledby="popular-heading">
              <div className="flex items-baseline justify-between mb-4">
                <h2 id="popular-heading" className="font-display text-xl sm:text-2xl font-bold tracking-tight">
                  Popular Anime
                </h2>
                <Link to="/explore?sort=popular" className="text-sm font-medium text-[#A5A5B0] hover:text-white transition-colors">
                  Browse catalog
                </Link>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-7">
                {feed.popular.slice(0, 12).map((item) => (
                  <AnimeCard key={item.id} item={item} />
                ))}
              </div>
            </section>
          </LazyShelf>
        )}

        {/* F. Recommended For You */}
        {recommendedItems.length > 0 && (
          <LazyShelf minHeightClass="min-h-[280px]">
            <HorizontalShelf id="recommended-heading" title="Recommended For You">
              {recommendedItems.map((item) => (
                <AnimeCard key={item.id} item={item} compact />
              ))}
            </HorizontalShelf>
          </LazyShelf>
        )}
      </div>
    </div>
  );
};
