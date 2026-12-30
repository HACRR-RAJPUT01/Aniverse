import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {Search, SlidersHorizontal, X} from 'lucide-react';
import {AnimeCard} from '../components/AnimeCard';
import type {AnimeSummary} from '../types/aniverse';
import {filterAndSortAnime} from '../utils/catalog';

const GENRES = [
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
  'Drama',
  'Supernatural',
];

const TRENDING_SEARCHES = ['Naruto', 'One Piece', 'Demon Slayer', 'Jujutsu Kaisen', 'Attack on Titan', 'Solo Leveling'];
const YEARS = ['2026', '2025', '2024', '2023', '2022', '2021', '2020', '2019', '2015', '2010'];

export const ExplorePage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  const [query, setQuery] = useState(searchParams.get('q') ?? '');
  const [genre, setGenre] = useState(searchParams.get('genre') ?? '');
  const [type, setType] = useState<'all' | 'series' | 'movie'>(
    searchParams.get('type') === 'movie'
      ? 'movie'
      : searchParams.get('type') === 'series'
        ? 'series'
        : 'all',
  );
  const [year, setYear] = useState(searchParams.get('year') ?? '');
  const [language, setLanguage] = useState(searchParams.get('language') ?? 'all');
  const [studio, setStudio] = useState('');
  const [sort, setSort] = useState<'popular' | 'rating' | 'newest' | 'title'>(
    (searchParams.get('sort') as 'popular' | 'rating' | 'newest' | 'title') || 'popular',
  );
  const [showFilters, setShowFilters] = useState(false);

  const [results, setResults] = useState<AnimeSummary[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const reqIdRef = useRef(0);

  const fetchCatalog = useCallback(
    async (targetPage: number, append = false) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const reqId = ++reqIdRef.current;

      setLoading(true);
      setError(null);
      try {
        if (query.trim()) {
          const searchType = type === 'movie' ? 'all' : type === 'series' ? 'anime' : 'all';
          const res = await fetch(
            `/api/search?q=${encodeURIComponent(query.trim())}&type=${searchType}`,
            {signal: controller.signal},
          );
          if (!res.ok) throw new Error('Search failed');
          const data = (await res.json()) as {results: AnimeSummary[]};
          if (reqId !== reqIdRef.current) return;
          setResults(data.results ?? []);
          setHasMore(false);
        } else {
          const qs = new URLSearchParams();
          qs.set('page', String(targetPage));
          qs.set('limit', '24');
          if (genre) qs.set('genre', genre);
          if (year) qs.set('year', year);
          if (sort === 'rating') qs.set('sort', 'score');
          else if (sort === 'newest') qs.set('sort', 'newest');
          else qs.set('sort', 'trending');
          if (type === 'movie') qs.set('format', 'MOVIE');

          const res = await fetch(`/api/anime/browse?${qs.toString()}`, {
            signal: controller.signal,
          });
          if (!res.ok) throw new Error('Browse failed');
          const data = (await res.json()) as {results: AnimeSummary[]; hasMore: boolean};
          if (reqId !== reqIdRef.current) return;
          setResults((prev) => (append ? [...prev, ...(data.results ?? [])] : (data.results ?? [])));
          setHasMore(Boolean(data.hasMore));
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (reqId !== reqIdRef.current) return;
        setError('Could not load discovery results. Check your connection and retry.');
      } finally {
        if (reqId === reqIdRef.current) {
          setLoading(false);
        }
      }
    },
    [query, genre, year, sort, type],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      void fetchCatalog(1, false);
    }, query ? 280 : 0);
    return () => clearTimeout(timer);
  }, [fetchCatalog, query]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  // Sync local filter state when navigating via header links (e.g., Explore <-> Movies) or genre links
  const urlQ = searchParams.get('q') ?? '';
  const urlGenre = searchParams.get('genre') ?? '';
  const urlType: 'all' | 'series' | 'movie' =
    searchParams.get('type') === 'movie'
      ? 'movie'
      : searchParams.get('type') === 'series'
        ? 'series'
        : 'all';
  const urlYear = searchParams.get('year') ?? '';
  const urlLang = searchParams.get('language') ?? 'all';
  const urlSortParam = searchParams.get('sort');
  const urlSort: 'popular' | 'rating' | 'newest' | 'title' =
    urlSortParam === 'rating' || urlSortParam === 'newest' || urlSortParam === 'title'
      ? urlSortParam
      : 'popular';

  useEffect(() => {
    setQuery((prev) => (prev === urlQ ? prev : urlQ));
    setGenre((prev) => (prev === urlGenre ? prev : urlGenre));
    setType((prev) => (prev === urlType ? prev : urlType));
    setYear((prev) => (prev === urlYear ? prev : urlYear));
    setLanguage((prev) => (prev === urlLang ? prev : urlLang));
    setSort((prev) => (prev === urlSort ? prev : urlSort));
  }, [urlQ, urlGenre, urlType, urlYear, urlLang, urlSort]);

  // Helper to push filter changes to URL cleanly without clobbering external navigation
  const syncUrlParams = useCallback(
    (overrides?: {
      q?: string;
      genre?: string;
      type?: 'all' | 'series' | 'movie';
      year?: string;
      language?: string;
      sort?: 'popular' | 'rating' | 'newest' | 'title';
    }) => {
      const nextQ = (overrides?.q ?? query).trim();
      const nextGenre = overrides?.genre ?? genre;
      const nextType = overrides?.type ?? type;
      const nextYear = overrides?.year ?? year;
      const nextLang = overrides?.language ?? language;
      const nextSort = overrides?.sort ?? sort;
      const next = new URLSearchParams();
      if (nextQ) next.set('q', nextQ);
      if (nextGenre) next.set('genre', nextGenre);
      if (nextType !== 'all') next.set('type', nextType);
      if (nextYear) next.set('year', nextYear);
      if (nextLang !== 'all') next.set('language', nextLang);
      if (nextSort !== 'popular') next.set('sort', nextSort);
      if (next.toString() !== searchParams.toString()) {
        setSearchParams(next, {replace: true});
      }
    },
    [query, genre, type, year, language, sort, searchParams, setSearchParams],
  );

  // Also keep URL updated softly after user interacts with query input
  useEffect(() => {
    const t = setTimeout(() => {
      if (query.trim() !== urlQ) syncUrlParams({q: query});
    }, 280);
    return () => clearTimeout(t);
  }, [query, urlQ, syncUrlParams]);

  const displayedResults = useMemo(
    () =>
      filterAndSortAnime(results, {
        genre: query.trim() ? genre : '',
        year: query.trim() ? year : '',
        studio,
        language,
        type,
        sort,
      }),
    [results, query, genre, year, studio, language, type, sort],
  );

  const clearFilters = () => {
    setQuery('');
    setGenre('');
    setType('all');
    setYear('');
    setLanguage('all');
    setStudio('');
    setSort('popular');
    setSearchParams(new URLSearchParams(), {replace: true});
  };

  const activeFilterCount = [genre, year, studio, language !== 'all' ? language : '', type !== 'all' ? type : ''].filter(Boolean).length;

  return (
    <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 pt-6 pb-12 space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">Explore</h1>
        <p className="mt-1 text-sm text-[#9CA3B4]">
          Search anime series, movies, genres, studios, and languages.
        </p>
      </div>

      {/* Search Bar & Filter Trigger */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void fetchCatalog(1, false);
        }}
        className="flex items-center gap-3"
      >
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9CA3B4]"
            aria-hidden="true"
          />
          <label htmlFor="explore-search-input" className="sr-only">
            Search anime or movies
          </label>
          <input
            id="explore-search-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Naruto, One Piece, Demon Slayer..."
            className="w-full h-12 rounded-xl bg-[#13151B] border border-white/10 pl-10 pr-10 text-sm text-white placeholder:text-[#7D7D8C] focus:border-[#FF5F1F] focus:outline-none transition-colors"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#9CA3B4] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setShowFilters((s) => !s)}
          aria-expanded={showFilters}
          className={`inline-flex h-12 items-center gap-2 rounded-xl px-4 text-sm font-medium transition-colors shrink-0 border ${
            showFilters || activeFilterCount > 0
              ? 'bg-[#1A1D26] border-[#FF5F1F]/60 text-white'
              : 'bg-[#13151B] border-white/10 text-[#9CA3B4] hover:text-white'
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
        </button>
      </form>

      {/* Quick Browse Strip */}
      <div className="flex items-center gap-2 overflow-x-auto shelf-scroll pb-1">
        {[
          {label: 'All', action: () => { setType('all'); setGenre(''); syncUrlParams({type: 'all', genre: ''}); }},
          {label: 'Movies', action: () => { setType('movie'); setGenre(''); syncUrlParams({type: 'movie', genre: ''}); }},
          ...['Action', 'Adventure', 'Fantasy', 'Romance', 'Comedy', 'Thriller', 'Sci-Fi'].map((g) => ({
            label: g,
            action: () => {
              const nextG = genre === g ? '' : g;
              setType('all');
              setGenre(nextG);
              syncUrlParams({type: 'all', genre: nextG});
            },
          })),
        ].map((chip) => {
          const isActive =
            (chip.label === 'All' && type === 'all' && !genre) ||
            (chip.label === 'Movies' && type === 'movie' && !genre) ||
            genre === chip.label;
          return (
            <button
              key={chip.label}
              type="button"
              onClick={chip.action}
              className={`whitespace-nowrap shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors min-h-[36px] ${
                isActive
                  ? 'bg-[#FF5F1F] text-white'
                  : 'bg-[#13151B] text-[#9CA3B4] hover:bg-[#1A1D26] hover:text-white'
              }`}
            >
              {chip.label}
            </button>
          );
        })}
      </div>

      {/* Trending Searches Suggestions */}
      {!query && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-[#9CA3B4] mr-1">Trending:</span>
          {TRENDING_SEARCHES.map((term) => (
            <button
              key={term}
              type="button"
              onClick={() => setQuery(term)}
              className="rounded-lg bg-[#13151B]/70 border border-white/[0.06] px-3 py-1.5 text-xs font-medium text-white/85 hover:bg-[#1A1D26] hover:text-[#FF7E42] transition-colors"
            >
              {term}
            </button>
          ))}
        </div>
      )}

      {/* Expandable Filter Panel */}
      {showFilters && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 rounded-2xl bg-[#13151B] border border-white/[0.08] p-4 sm:p-5">
          <div>
            <label htmlFor="filter-type" className="block text-xs font-medium text-[#9CA3B4] mb-1.5">
              Format
            </label>
            <select
              id="filter-type"
              value={type}
              onChange={(e) => {
                const v = e.target.value as 'all' | 'series' | 'movie';
                setType(v);
                syncUrlParams({type: v});
              }}
              className="w-full h-10 rounded-lg bg-[#1A1D26] border border-white/10 px-3 text-sm text-white focus:border-[#FF5F1F] focus:outline-none"
            >
              <option value="all">All titles</option>
              <option value="series">Anime series</option>
              <option value="movie">Movies</option>
            </select>
          </div>
          <div>
            <label htmlFor="filter-genre" className="block text-xs font-medium text-[#9CA3B4] mb-1.5">
              Genre
            </label>
            <select
              id="filter-genre"
              value={genre}
              onChange={(e) => {
                const v = e.target.value;
                setGenre(v);
                syncUrlParams({genre: v});
              }}
              className="w-full h-10 rounded-lg bg-[#1A1D26] border border-white/10 px-3 text-sm text-white focus:border-[#FF5F1F] focus:outline-none"
            >
              <option value="">All genres</option>
              {GENRES.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="filter-year" className="block text-xs font-medium text-[#9CA3B4] mb-1.5">
              Release Year
            </label>
            <select
              id="filter-year"
              value={year}
              onChange={(e) => {
                const v = e.target.value;
                setYear(v);
                syncUrlParams({year: v});
              }}
              className="w-full h-10 rounded-lg bg-[#1A1D26] border border-white/10 px-3 text-sm text-white focus:border-[#FF5F1F] focus:outline-none"
            >
              <option value="">Any year</option>
              {YEARS.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="filter-language" className="block text-xs font-medium text-[#9CA3B4] mb-1.5">
              Audio / Language
            </label>
            <select
              id="filter-language"
              value={language}
              onChange={(e) => {
                const v = e.target.value;
                setLanguage(v);
                syncUrlParams({language: v});
              }}
              className="w-full h-10 rounded-lg bg-[#1A1D26] border border-white/10 px-3 text-sm text-white focus:border-[#FF5F1F] focus:outline-none"
            >
              <option value="all">All languages</option>
              <option value="sub">Japanese (Sub)</option>
              <option value="dub">English Dub</option>
              <option value="hindi">Hindi Audio</option>
            </select>
          </div>
          <div>
            <label htmlFor="filter-sort" className="block text-xs font-medium text-[#9CA3B4] mb-1.5">
              Sort By
            </label>
            <select
              id="filter-sort"
              value={sort}
              onChange={(e) => {
                const v = e.target.value as 'popular' | 'rating' | 'newest' | 'title';
                setSort(v);
                syncUrlParams({sort: v});
              }}
              className="w-full h-10 rounded-lg bg-[#1A1D26] border border-white/10 px-3 text-sm text-white focus:border-[#FF5F1F] focus:outline-none"
            >
              <option value="popular">Popularity</option>
              <option value="rating">Highest Rated</option>
              <option value="newest">Newest</option>
              <option value="title">Alphabetical (A–Z)</option>
            </select>
          </div>
          <div className="sm:col-span-2 lg:col-span-4">
            <label htmlFor="filter-studio" className="block text-xs font-medium text-[#9CA3B4] mb-1.5">
              Studio or Keyword
            </label>
            <input
              id="filter-studio"
              type="text"
              value={studio}
              onChange={(e) => setStudio(e.target.value)}
              placeholder="Filter results by studio name or keyword..."
              className="w-full h-10 rounded-lg bg-[#1A1D26] border border-white/10 px-3 text-sm text-white placeholder:text-[#7D7D8C] focus:border-[#FF5F1F] focus:outline-none"
            />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={clearFilters}
              className="w-full h-10 rounded-lg border border-white/15 text-sm font-medium text-white hover:bg-[#1A1D26] transition-colors"
            >
              Reset Filters
            </button>
          </div>
        </div>
      )}

      {/* Results Header */}
      <div className="flex items-center justify-between text-sm text-[#9CA3B4]">
        <span className="tabular-nums">
          {loading && results.length === 0
            ? 'Loading catalog...'
            : `${displayedResults.length} ${displayedResults.length === 1 ? 'title' : 'titles'}${query.trim() ? ` for "${query.trim()}"` : ''}`}
        </span>
      </div>

      {/* Error State */}
      {error && (
        <div className="rounded-xl bg-[#13151B] border border-red-500/30 p-6 text-center">
          <p className="text-sm text-white">{error}</p>
          <button
            type="button"
            onClick={() => void fetchCatalog(1, false)}
            className="mt-3 rounded-lg bg-[#FF5F1F] px-5 py-2 text-sm font-semibold text-white hover:bg-[#FF7E42]"
          >
            Try again
          </button>
        </div>
      )}

      {/* Loading Skeletons */}
      {loading && results.length === 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-7">
          {Array.from({length: 12}).map((_, idx) => (
            <div key={idx} className="space-y-2">
              <div className="aspect-[3/4] rounded-xl bg-[#13151B] animate-pulse" />
              <div className="h-4 w-3/4 rounded bg-[#13151B] animate-pulse" />
              <div className="h-3 w-1/2 rounded bg-[#13151B] animate-pulse" />
            </div>
          ))}
        </div>
      ) : displayedResults.length === 0 ? (
        <div className="rounded-2xl bg-[#13151B] p-12 text-center">
          <h2 className="font-display text-xl font-semibold">No matching titles found</h2>
          <p className="mt-2 text-sm text-[#9CA3B4]">
            Try a different title, remove a genre filter, or browse popular anime.
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="mt-5 rounded-lg bg-[#FF5F1F] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#FF7E42] transition-colors"
          >
            Reset search &amp; filters
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-7">
            {displayedResults.map((item) => (
              <AnimeCard key={item.id} item={item} />
            ))}
          </div>

          {hasMore && !query.trim() && (
            <div className="pt-4 text-center">
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  const next = page + 1;
                  setPage(next);
                  void fetchCatalog(next, true);
                }}
                className="rounded-lg bg-[#1A1D26] border border-white/10 px-6 py-3 text-sm font-semibold text-white hover:bg-[#2A2A34] disabled:opacity-50 transition-colors"
              >
                {loading ? 'Loading...' : 'Load more'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
