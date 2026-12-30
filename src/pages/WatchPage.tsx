import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Link, useNavigate, useParams} from 'react-router-dom';
import Hls from 'hls.js';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Maximize,
  Minimize2,
  Pause,
  Play,
  RectangleHorizontal,
  RefreshCw,
  Search,
  SkipForward,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {useAuth} from '../context/AuthContext';
import type {AnimeDetail, SubOrDub, WatchResponse, WatchSource} from '../types/aniverse';
import {cachedGetJson, prefetchJson} from '../utils/apiCache';
import {buildInstantShonenEmbedUrl, formatTimecode} from '../utils/catalog';

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

export const WatchPage: React.FC = () => {
  const {id, ep} = useParams();
  const animeId = id ? decodeURIComponent(id) : '';
  const episodeNumber = Math.max(1, Number(ep ?? 1) || 1);
  const navigate = useNavigate();

  const {profile, history, recordWatchProgress, showToast} = useAuth();

  const [detail, setDetail] = useState<AnimeDetail | null>(null);
  const [watchData, setWatchData] = useState<WatchResponse | null>(null);
  const [subOrDub, setSubOrDub] = useState<SubOrDub>(profile?.preferredLanguage ?? 'sub');
  const [selectedServerIdx, setSelectedServerIdx] = useState(0);
  const [autoNext, setAutoNext] = useState<boolean>(profile?.autoplayNext ?? true);
  const [fastStart, setFastStart] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('aniverse_fast_start');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [theaterMode, setTheaterMode] = useState(false);
  const [episodeFilter, setEpisodeFilter] = useState('');
  const [visibleEpLimit, setVisibleEpLimit] = useState(60);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const toggleFastStart = () => {
    setFastStart((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('aniverse_fast_start', next ? '1' : '0');
      } catch {
        // Ignore storage errors in private browsing
      }
      return next;
    });
  };

  const hasManuallyPickedLang = useRef(false);

  // Reset server choice and stale error when episode or audio track changes
  useEffect(() => {
    setSelectedServerIdx(0);
    setError(null);
  }, [animeId, episodeNumber, subOrDub]);

  // Reset sidebar filter and pagination limit when navigating to a different title
  useEffect(() => {
    setEpisodeFilter('');
    setVisibleEpLimit(60);
  }, [animeId]);

  // Sync preferred language once profile finishes async loading
  useEffect(() => {
    if (profile && !hasManuallyPickedLang.current) {
      setSubOrDub(profile.preferredLanguage);
      setAutoNext(profile.autoplayNext);
    }
  }, [profile]);

  const handleSelectLanguage = (lang: SubOrDub) => {
    hasManuallyPickedLang.current = true;
    setSubOrDub(lang);
  };

  // Direct HTML5 video state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const playPromiseRef = useRef<Promise<void> | null>(null);
  const hasResumedKeyRef = useRef<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);

  const savedProgress = history.find(
    (h) => h.animeExternalId === animeId && h.episodeNumber === episodeNumber,
  );
  const savedProgressRef = useRef(savedProgress);
  savedProgressRef.current = savedProgress;

  // Load anime metadata once per title (cached client-side)
  useEffect(() => {
    let active = true;
    const loadDetail = async () => {
      try {
        const data = await cachedGetJson<AnimeDetail>(`/api/anime/${encodeURIComponent(animeId)}`, 5 * 60 * 1000);
        if (active) setDetail(data);
      } catch {
        // Non-fatal
      }
    };
    if (animeId) void loadDetail();
    return () => {
      active = false;
    };
  }, [animeId]);

  // Load watch sources whenever episode or audio track changes + prefetch next episode metadata
  const loadWatchSources = useCallback(async () => {
    if (!animeId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await cachedGetJson<WatchResponse>(
        `/api/anime/${encodeURIComponent(animeId)}/watch?episode=${episodeNumber}&subOrDub=${subOrDub}`,
        60 * 1000,
      );
      setWatchData(data);
      setSelectedServerIdx(data.defaultServerIdx ?? 0);
      // Warm up next episode API response in background for instant switching
      if (episodeNumber >= 1) {
        prefetchJson(
          `/api/anime/${encodeURIComponent(animeId)}/watch?episode=${episodeNumber + 1}&subOrDub=${subOrDub}`,
          60 * 1000,
        );
      }
    } catch {
      setError('Unable to load playback sources right now. Please try switching servers or retrying.');
    } finally {
      setLoading(false);
    }
  }, [animeId, episodeNumber, subOrDub]);

  useEffect(() => {
    void loadWatchSources();
  }, [loadWatchSources]);

  // Build deterministic 0ms instant embed URL for AniList anime (sub/dub) so iframe starts immediately
  const instantEmbedUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
    return buildInstantShonenEmbedUrl(animeId, episodeNumber, subOrDub, {
      autoplay: fastStart,
      parentOrigin: origin,
    });
  }, [animeId, episodeNumber, subOrDub, fastStart]);

  const instantSource = useMemo<WatchSource | undefined>(
    () =>
      instantEmbedUrl
        ? {
            id: 'srv-instant',
            serverName: 'Server 1',
            type: 'iframe',
            url: instantEmbedUrl,
            quality: 'auto',
            subOrDub,
            sandboxMode: 'compatible',
          }
        : undefined,
    [instantEmbedUrl, subOrDub],
  );

  // Check if the loaded watch response actually belongs to the current episode & audio track
  const matchingWatchData =
    watchData && watchData.animeId === animeId && watchData.episode === episodeNumber && watchData.subOrDub === subOrDub
      ? watchData
      : null;

  const availableSources = useMemo<WatchSource[]>(() => {
    if (matchingWatchData && matchingWatchData.sources.length > 0) {
      return matchingWatchData.sources;
    }
    return instantSource ? [instantSource] : [];
  }, [matchingWatchData, instantSource]);

  const activeSource: WatchSource | undefined = availableSources[selectedServerIdx] ?? availableSources[0];
  const isDirectVideo =
    activeSource && (activeSource.type === 'mp4' || activeSource.type === 'hls');

  const resolvedIframeUrl =
    activeSource && !isDirectVideo
      ? (() => {
          try {
            const u = new URL(activeSource.url);
            if (u.hostname.includes('shonen.to')) {
              u.searchParams.set('parentOrigin', window.location.origin);
              u.searchParams.set('accent', 'ff6b24');
              u.searchParams.set('autoplay', fastStart ? '1' : '0');
            }
            return u.toString();
          } catch {
            return activeSource.url;
          }
        })()
      : null;

  // Canonical key keeps the same iframe alive when background API confirms the identical shonen.to source
  const canonicalIframeKey = resolvedIframeUrl
    ? (() => {
        try {
          const u = new URL(resolvedIframeUrl);
          if (u.hostname.includes('shonen.to')) {
            return `${u.origin}${u.pathname}|${u.searchParams.get('language') ?? ''}|${u.searchParams.get('autoplay') ?? ''}`;
          }
          return resolvedIframeUrl;
        } catch {
          return resolvedIframeUrl;
        }
      })()
    : null;

  useEffect(() => {
    setIframeLoaded(false);
  }, [canonicalIframeKey]);

  // Prefetch next episode's embed document in browser cache while watching current episode
  useEffect(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
    const nextUrl = buildInstantShonenEmbedUrl(animeId, episodeNumber + 1, subOrDub, {
      autoplay: fastStart,
      parentOrigin: origin,
    });
    if (!nextUrl) return;
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.as = 'document';
    link.href = nextUrl;
    document.head.appendChild(link);
    return () => {
      link.remove();
    };
  }, [animeId, episodeNumber, subOrDub, fastStart]);

  const showBlockingLoader = loading && !activeSource;

  // Attach HLS.js with aggressive pre-buffering & automatic error recovery, or direct MP4
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeSource || !isDirectVideo) return;

    let hls: Hls | null = null;
    if (activeSource.type === 'hls' && Hls.isSupported()) {
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        startFragPrefetch: true,
        maxBufferLength: 180,
        maxMaxBufferLength: 600,
        maxBufferSize: 180 * 1000 * 1000,
        backBufferLength: 90,
        fragLoadingMaxRetry: 6,
        manifestLoadingMaxRetry: 4,
        levelLoadingMaxRetry: 4,
        abrEwmaDefaultEstimate: 5000000,
      });
      hls.loadSource(activeSource.url);
      hls.attachMedia(video);
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal || !hls) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          hls.startLoad();
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError();
        }
      });
    } else {
      video.src = activeSource.url;
      video.preload = 'auto';
    }

    const updateBuffered = () => {
      if (video.buffered.length > 0) {
        setBufferedEnd(video.buffered.end(video.buffered.length - 1));
      }
    };

    const resumeKey = `${animeId}:${episodeNumber}:${activeSource.url}`;
    const onLoaded = () => {
      setDuration(video.duration || 0);
      updateBuffered();
      const sp = savedProgressRef.current;
      if (
        hasResumedKeyRef.current !== resumeKey &&
        sp &&
        sp.positionSeconds > 10 &&
        sp.positionSeconds < (video.duration || 1440) - 20
      ) {
        hasResumedKeyRef.current = resumeKey;
        video.currentTime = sp.positionSeconds;
        showToast(`Resumed from ${formatTimecode(sp.positionSeconds)}.`, 'info');
      }
    };

    video.addEventListener('loadedmetadata', onLoaded);
    video.addEventListener('progress', updateBuffered);

    return () => {
      video.removeEventListener('loadedmetadata', onLoaded);
      video.removeEventListener('progress', updateBuffered);
      playPromiseRef.current = null;
      if (hls) {
        hls.destroy();
      } else {
        video.pause();
        video.removeAttribute('src');
        video.load();
      }
    };
  }, [activeSource?.url, activeSource?.type, isDirectVideo, animeId, episodeNumber, showToast]);

  // Periodically save playback progress
  useEffect(() => {
    if (!detail) return;
    const epObj = detail.episodes.find((e) => e.number === episodeNumber);
    const epTitle = epObj?.title ?? `Episode ${episodeNumber}`;
    const epDuration = epObj?.durationSeconds ?? 1440;

    const initialTimer = setTimeout(() => {
      void recordWatchProgress({
        animeExternalId: animeId,
        title: detail.title,
        posterUrl: detail.bannerUrl ?? detail.posterUrl,
        episodeNumber,
        episodeTitle: epTitle,
        positionSeconds: Math.max(savedProgress?.positionSeconds ?? 30, Math.floor(videoRef.current?.currentTime ?? 30)),
        durationSeconds: Math.round(videoRef.current?.duration || epDuration),
        subOrDub,
      });
    }, 4000);

    return () => clearTimeout(initialTimer);
  }, [animeId, detail, episodeNumber, recordWatchProgress, savedProgress?.positionSeconds, subOrDub]);

  // Save direct video progress every 15s while playing
  useEffect(() => {
    if (!isDirectVideo || !isPlaying || !detail) return;
    const interval = setInterval(() => {
      const video = videoRef.current;
      if (!video) return;
      const epObj = detail.episodes.find((e) => e.number === episodeNumber);
      void recordWatchProgress({
        animeExternalId: animeId,
        title: detail.title,
        posterUrl: detail.bannerUrl ?? detail.posterUrl,
        episodeNumber,
        episodeTitle: epObj?.title ?? `Episode ${episodeNumber}`,
        positionSeconds: Math.floor(video.currentTime),
        durationSeconds: Math.max(60, Math.floor(video.duration || epObj?.durationSeconds || 1440)),
        subOrDub,
      });
    }, 15000);
    return () => clearInterval(interval);
  }, [isDirectVideo, isPlaying, detail, animeId, episodeNumber, recordWatchProgress, subOrDub]);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      const promise = video.play();
      if (promise !== undefined) {
        playPromiseRef.current = promise;
        promise
          .catch((err: unknown) => {
            if (err instanceof DOMException && err.name === 'AbortError') {
              return;
            }
            if (err instanceof DOMException && err.name === 'NotAllowedError') {
              showToast('Tap the play button again to start playback.', 'info');
            }
          })
          .finally(() => {
            if (playPromiseRef.current === promise) {
              playPromiseRef.current = null;
            }
          });
      }
    } else if (playPromiseRef.current) {
      void playPromiseRef.current
        .then(() => {
          video.pause();
        })
        .catch(() => {
          // Pending play was already aborted/rejected
        });
    } else {
      video.pause();
    }
  }, [showToast]);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = playerContainerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void el.requestFullscreen();
    }
  }, []);

  const goToEpisode = useCallback(
    (nextEp: number) => {
      if (nextEp < 1) return;
      if (detail && detail.episodes.length > 0 && nextEp > detail.episodes.length) return;
      navigate(`/watch/${encodeURIComponent(animeId)}/${nextEp}`);
    },
    [animeId, detail, navigate],
  );

  // Desktop keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.key.toLowerCase() === 't') {
        setTheaterMode((v) => !v);
        return;
      }
      if (!isDirectVideo) return;
      const video = videoRef.current;
      if (!video) return;
      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      } else if (e.key === 'ArrowRight') {
        video.currentTime = Math.min(video.duration || 0, video.currentTime + 10);
      } else if (e.key === 'ArrowLeft') {
        video.currentTime = Math.max(0, video.currentTime - 10);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isDirectVideo, togglePlay, toggleMute, toggleFullscreen]);

  const allEpisodes = useMemo(
    () =>
      detail?.episodes ??
      Array.from({length: Math.max(episodeNumber, 12)}, (_, i) => ({
        number: i + 1,
        seasonNumber: 1,
        title: `Episode ${i + 1}`,
        durationSeconds: 1440,
        isAvailable: true,
      })),
    [detail?.episodes, episodeNumber],
  );

  const filteredEpisodes = useMemo(() => {
    const q = episodeFilter.trim().toLowerCase();
    if (!q) return allEpisodes;
    return allEpisodes.filter(
      (item) => String(item.number).includes(q) || item.title.toLowerCase().includes(q),
    );
  }, [allEpisodes, episodeFilter]);

  const totalEpisodes = detail?.episodes.length ?? episodeNumber;
  const hasPrev = episodeNumber > 1;
  const hasNext = !detail || episodeNumber < totalEpisodes;
  const currentEpisodeTitle = detail?.episodes.find((e) => e.number === episodeNumber)?.title;

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 pt-3 sm:pt-5 pb-12">
      {/* Top Breadcrumb Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3 sm:mb-4">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to={`/anime/${encodeURIComponent(animeId)}`}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#13151B] border border-white/10 text-white hover:bg-[#1A1D26] transition-colors"
            aria-label="Back to anime details"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate font-display text-base sm:text-xl font-bold text-white">
              {detail?.title ?? 'Now Playing'}
            </h1>
            <p className="text-xs text-[#9CA3B4] tabular-nums truncate">
              Episode {episodeNumber}
              {currentEpisodeTitle && currentEpisodeTitle !== `Episode ${episodeNumber}`
                ? ` · ${currentEpisodeTitle}`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={!hasPrev}
            onClick={() => goToEpisode(episodeNumber - 1)}
            className="inline-flex h-9 sm:h-10 items-center gap-1 rounded-lg bg-[#13151B] border border-white/10 px-2.5 sm:px-3 text-xs font-medium text-white hover:bg-[#1A1D26] disabled:opacity-40 transition-colors"
          >
            <ChevronLeft className="h-4 w-4" />
            Prev
          </button>
          <button
            type="button"
            disabled={!hasNext}
            onClick={() => goToEpisode(episodeNumber + 1)}
            className="inline-flex h-9 sm:h-10 items-center gap-1 rounded-lg bg-[#FF5F1F] px-3 sm:px-3.5 text-xs font-semibold text-white hover:bg-[#FF7E42] disabled:opacity-40 transition-colors"
          >
            Next
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        className={`grid grid-cols-1 gap-5 sm:gap-6 items-start ${
          theaterMode ? '' : 'lg:grid-cols-[1fr_320px]'
        }`}
      >
        {/* Main Video Column */}
        <div className="space-y-4 min-w-0">
          {/* Player wrapper avoids overflow-hidden clipping around cross-origin video iframes on mobile Chromium */}
          <div
            ref={playerContainerRef}
            className={`relative -mx-4 sm:mx-0 aspect-video w-[calc(100%+2rem)] sm:w-full bg-black isolate sm:rounded-2xl ${
              theaterMode
                ? 'min-h-[220px] sm:min-h-[460px] lg:min-h-[580px]'
                : 'min-h-[214px] sm:min-h-[380px]'
            }`}
          >
            {showBlockingLoader ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-sm text-[#9CA3B4] bg-[#141419] sm:rounded-2xl border border-white/[0.08]">
                <div className="h-8 w-8 rounded-full border-2 border-[#FF5F1F] border-t-transparent animate-spin" />
                <span>Loading stream...</span>
              </div>
            ) : (!activeSource && (error || !loading)) ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-5 sm:p-8 text-center bg-[#141419] sm:rounded-2xl border border-white/[0.08]">
                <h2 className="font-display text-base sm:text-lg font-semibold text-white">
                  {subOrDub === 'hindi'
                    ? matchingWatchData?.hindiCatalogAvailable
                      ? 'Hindi server is temporarily offline'
                      : 'Hindi stream unavailable'
                    : `Stream unavailable for ${subOrDub.toUpperCase()}`}
                </h2>
                <p className="mt-2 text-xs sm:text-sm text-[#9CA3B4] max-w-md leading-relaxed">
                  {error ?? matchingWatchData?.note ?? 'Try selecting another audio language or server below.'}
                </p>
                <div className="mt-4 sm:mt-5 flex flex-wrap justify-center gap-2">
                  {(['sub', 'dub', 'hindi'] as SubOrDub[]).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => handleSelectLanguage(lang)}
                      className={`rounded-lg px-4 py-2 text-xs sm:text-sm font-medium transition-colors ${
                        subOrDub === lang
                          ? 'bg-[#FF5F1F] text-white'
                          : 'bg-[#1A1D26] text-white hover:bg-[#2A2A34]'
                      }`}
                    >
                      {lang === 'sub' ? 'Watch Sub' : lang === 'dub' ? 'Watch English Dub' : 'Retry Hindi'}
                    </button>
                  ))}
                </div>
              </div>
            ) : !activeSource ? null : isDirectVideo ? (
              <div className="absolute inset-0 bg-black sm:rounded-2xl">
                <video
                  ref={videoRef}
                  className="block h-full w-full bg-black object-contain sm:rounded-2xl"
                  playsInline
                  preload="auto"
                  onClick={togglePlay}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                  onEnded={() => {
                    if (autoNext && hasNext) {
                      goToEpisode(episodeNumber + 1);
                    }
                  }}
                />
                {/* Custom Controls Bar with Live Buffer Health Bar */}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent p-3 sm:p-4 space-y-2 sm:rounded-b-2xl">
                  <div className="relative h-2 w-full flex items-center">
                    <div className="absolute inset-x-0 h-1 rounded-full bg-white/20 overflow-hidden">
                      <div
                        className="h-full bg-white/45 transition-all duration-300"
                        style={{
                          width: `${duration > 0 ? Math.min(100, Math.round((bufferedEnd / duration) * 100)) : 0}%`,
                        }}
                      />
                    </div>
                    <input
                      type="range"
                      aria-label="Seek playback position"
                      min={0}
                      max={Math.max(1, duration)}
                      step={0.1}
                      value={Math.min(currentTime, duration || 1)}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (videoRef.current) videoRef.current.currentTime = v;
                        setCurrentTime(v);
                      }}
                      className="relative z-10 w-full accent-[#FF5F1F] h-2 cursor-pointer bg-transparent"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3 text-white text-xs">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={togglePlay}
                        aria-label={isPlaying ? 'Pause' : 'Play'}
                        className="p-1.5 hover:text-[#FF7E42]"
                      >
                        {isPlaying ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 fill-current" />}
                      </button>
                      <button
                        type="button"
                        onClick={toggleMute}
                        aria-label={isMuted ? 'Unmute' : 'Mute'}
                        className="p-1.5 hover:text-[#FF7E42]"
                      >
                        {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                      </button>
                      <span className="font-mono tabular-nums text-white/90">
                        {formatTimecode(currentTime)} / {formatTimecode(duration)}
                      </span>
                      {duration > 0 && bufferedEnd > 0 && (
                        <span className="hidden sm:inline font-mono text-[11px] text-[#9CA3B4] tabular-nums">
                          · {Math.min(100, Math.round((bufferedEnd / duration) * 100))}% buffered
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        aria-label="Playback speed"
                        value={playbackRate}
                        onChange={(e) => {
                          const rate = Number(e.target.value);
                          setPlaybackRate(rate);
                          if (videoRef.current) videoRef.current.playbackRate = rate;
                        }}
                        className="rounded bg-[#13151B] border border-white/15 px-2 py-1 text-xs text-white"
                      >
                        {SPEED_OPTIONS.map((spd) => (
                          <option key={spd} value={spd}>{spd}x</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={toggleFullscreen}
                        aria-label="Toggle fullscreen"
                        className="p-1.5 hover:text-[#FF7E42]"
                      >
                        <Maximize className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <>
                {!iframeLoaded && (
                  <div className="pointer-events-none absolute inset-0 z-0 flex flex-col items-center justify-center bg-[#141419] sm:rounded-2xl overflow-hidden">
                    {(detail?.bannerUrl ?? detail?.posterUrl) && (
                      <img
                        src={detail?.bannerUrl ?? detail?.posterUrl ?? undefined}
                        alt=""
                        className="absolute inset-0 h-full w-full object-cover opacity-25 blur-sm"
                      />
                    )}
                    <div className="relative z-10 flex items-center gap-2.5 rounded-lg bg-black/70 px-4 py-2 text-xs font-medium text-white">
                      <div className="h-4 w-4 rounded-full border-2 border-[#FF5F1F] border-t-transparent animate-spin" />
                      <span>Starting player...</span>
                    </div>
                  </div>
                )}
                <iframe
                  key={canonicalIframeKey ?? activeSource.url}
                  src={resolvedIframeUrl ?? activeSource.url}
                  title={`${detail?.title ?? 'Anime'} Episode ${episodeNumber}`}
                  allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                  loading="eager"
                  referrerPolicy="origin"
                  onLoad={() => setIframeLoaded(true)}
                  className="relative z-10 block h-full w-full border-0 bg-transparent transform-gpu sm:rounded-2xl"
                />
              </>
            )}
          </div>

          {matchingWatchData?.note && activeSource && (
            <p className="rounded-xl bg-[#13151B] border border-[#FF5F1F]/30 px-4 py-2.5 text-xs text-[#E5E5EC]">
              {matchingWatchData.note}
            </p>
          )}

          {/* Player Controls Strip: Audio, Servers, View Mode, Auto-Next */}
          <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 rounded-xl bg-[#13151B] border border-white/[0.06] p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-medium text-[#9CA3B4]">Audio:</span>
              <div className="flex items-center gap-1 rounded-lg bg-[#0B0C10] p-1">
                {(['sub', 'dub', 'hindi'] as SubOrDub[]).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => handleSelectLanguage(lang)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      subOrDub === lang
                        ? 'bg-[#FF5F1F] text-white'
                        : 'text-[#9CA3B4] hover:text-white'
                    }`}
                  >
                    {lang === 'sub' ? 'Sub' : lang === 'dub' ? 'Dub' : 'Hindi'}
                  </button>
                ))}
              </div>
            </div>

            {availableSources.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-[#9CA3B4]">Server:</span>
                {availableSources.map((src, idx) => (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => setSelectedServerIdx(idx)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      idx === selectedServerIdx
                        ? 'bg-[#1A1D26] text-white border border-[#FF5F1F]/60'
                        : 'bg-[#0B0C10] text-[#9CA3B4] border border-transparent hover:text-white'
                    }`}
                  >
                    {src.serverName}
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setTheaterMode((t) => !t)}
                aria-pressed={theaterMode}
                className={`hidden lg:inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  theaterMode ? 'bg-[#1A1D26] text-[#FF7E42]' : 'bg-[#0B0C10] text-[#9CA3B4] hover:text-white'
                }`}
              >
                {theaterMode ? (
                  <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <RectangleHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {theaterMode ? 'Default' : 'Theater'}
              </button>
              <button
                type="button"
                onClick={() => void loadWatchSources()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B0C10] px-3 py-1.5 text-xs font-medium text-[#9CA3B4] hover:text-white transition-colors"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry
              </button>
              {resolvedIframeUrl && (
                <a
                  href={resolvedIframeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B0C10] px-3 py-1.5 text-xs font-medium text-[#9CA3B4] hover:text-white transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  Open player
                </a>
              )}
              <button
                type="button"
                onClick={toggleFastStart}
                aria-pressed={fastStart}
                title="Start buffering and autoplay as soon as the episode opens"
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  fastStart ? 'bg-[#1A1D26] text-[#FF7E42]' : 'bg-[#0B0C10] text-[#9CA3B4] hover:text-white'
                }`}
              >
                <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                Fast Start {fastStart ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={() => setAutoNext((a) => !a)}
                aria-pressed={autoNext}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  autoNext ? 'bg-[#1A1D26] text-[#FF7E42]' : 'bg-[#0B0C10] text-[#9CA3B4]'
                }`}
              >
                <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                Auto-next {autoNext ? 'On' : 'Off'}
              </button>
            </div>
          </div>

          <p className="text-xs text-[#9CA3B4]">
            {isDirectVideo
              ? 'Shortcuts: Space / K play or pause · Left / Right seek 10s · M mute · F fullscreen · T theater.'
              : 'Buffering after play? Open the player gear icon (⚙) and switch quality from 1080p to 720p or 480p for smoother playback. Press T on desktop for Theater view.'}
          </p>
        </div>

        {/* Episode Picker Sidebar */}
        <aside
          aria-label="Episodes list"
          className={`rounded-2xl bg-[#13151B] border border-white/[0.06] overflow-hidden flex flex-col ${
            theaterMode ? 'max-h-[420px]' : 'max-h-[580px]'
          }`}
        >
          <div className="px-4 py-3 border-b border-white/[0.06] space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-white">Episodes</h2>
              <span className="text-xs text-[#9CA3B4] tabular-nums">
                {allEpisodes.length} total
              </span>
            </div>
            {allEpisodes.length > 12 && (
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#7D7D8C]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={episodeFilter}
                  onChange={(e) => setEpisodeFilter(e.target.value)}
                  placeholder="Filter episode number or title..."
                  aria-label="Filter episodes"
                  className="w-full h-9 rounded-lg bg-[#0B0C10] border border-white/10 pl-8 pr-3 text-xs text-white placeholder:text-[#7D7D8C] focus:border-[#FF5F1F] focus:outline-none"
                />
              </div>
            )}
          </div>
          <div
            className={`overflow-y-auto p-2 ${
              theaterMode
                ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5'
                : 'space-y-1'
            }`}
          >
            {(episodeFilter.trim() ? filteredEpisodes : filteredEpisodes.slice(0, Math.max(visibleEpLimit, episodeNumber))).map((item) => {
              const active = item.number === episodeNumber;
              return (
                <button
                  key={item.number}
                  type="button"
                  onClick={() => goToEpisode(item.number)}
                  onPointerEnter={() =>
                    prefetchJson(
                      `/api/anime/${encodeURIComponent(animeId)}/watch?episode=${item.number}&subOrDub=${subOrDub}`,
                      2 * 60 * 1000,
                    )
                  }
                  className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors min-h-[44px] ${
                    active
                      ? 'bg-[#FF5F1F] text-white'
                      : 'text-[#D0D0D8] hover:bg-[#1A1D26]'
                  }`}
                >
                  <span
                    className={`font-mono text-xs tabular-nums shrink-0 ${
                      active ? 'text-white font-semibold' : 'text-[#9CA3B4]'
                    }`}
                  >
                    {String(item.number).padStart(2, '0')}
                  </span>
                  <span className="truncate text-sm font-medium flex-1">{item.title}</span>
                  {active && <Play className="h-3.5 w-3.5 fill-white shrink-0" aria-hidden="true" />}
                </button>
              );
            })}
            {!episodeFilter.trim() && filteredEpisodes.length > Math.max(visibleEpLimit, episodeNumber) && (
              <button
                type="button"
                onClick={() => setVisibleEpLimit((n) => n + 100)}
                className="w-full mt-1 rounded-lg bg-[#1A1D26] py-2.5 text-xs font-medium text-[#9CA3B4] hover:text-white transition-colors"
              >
                Show more episodes ({filteredEpisodes.length - Math.max(visibleEpLimit, episodeNumber)} left)
              </button>
            )}
            {filteredEpisodes.length === 0 && (
              <p className="px-3 py-6 text-center text-xs text-[#9CA3B4]">No matching episodes.</p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
