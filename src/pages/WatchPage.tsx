import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Link, useNavigate, useParams} from 'react-router-dom';
import Hls from 'hls.js';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FastForward,
  Grid,
  Keyboard,
  Lightbulb,
  List,
  Maximize,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  RectangleHorizontal,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Server,
  Share2,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {useAuth} from '../context/AuthContext';
import {getVaultCatalogDetail, getVaultEpisodeStream} from '../services/firestore';
import type {AnimeDetail, SubOrDub, WatchResponse, WatchSource} from '../types/aniverse';
import {cachedGetJson, prefetchJson} from '../utils/apiCache';
import {
  buildInstantShonenEmbedUrl,
  calculateProgressPercent,
  formatTimecode,
  getEmbedBlockReason,
} from '../utils/catalog';

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const RANGE_CHUNK = 100;

interface HlsQualityLevel {
  index: number;
  label: string;
  height: number;
}

export const WatchPage: React.FC = () => {
  const {id, ep} = useParams();
  const animeId = id ? decodeURIComponent(id) : '';
  const episodeNumber = Math.max(1, Number(ep ?? 1) || 1);
  const navigate = useNavigate();

  const {
    profile,
    library,
    history,
    upsertLibraryItem,
    removeLibraryItem,
    recordWatchProgress,
    showToast,
  } = useAuth();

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
  const [ambientGlow, setAmbientGlow] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('aniverse_ambient_glow');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [lightsOff, setLightsOff] = useState(false);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [forceEmbed, setForceEmbed] = useState(false);
  const [theaterMode, setTheaterMode] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [epViewMode, setEpViewMode] = useState<'list' | 'grid'>('list');
  const [episodeFilter, setEpisodeFilter] = useState('');
  const [rangeStart, setRangeStart] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Direct HTML5/HLS player state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const playPromiseRef = useRef<Promise<void> | null>(null);
  const hasResumedKeyRef = useRef<string | null>(null);
  const watchReqIdRef = useRef(0);
  const hasManuallyPickedLang = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [videoFit, setVideoFit] = useState<'contain' | 'cover'>('contain');
  const [qualityLevels, setQualityLevels] = useState<HlsQualityLevel[]>([]);
  const [selectedLevel, setSelectedLevel] = useState<number>(-1);
  const [seekHover, setSeekHover] = useState<{pct: number; sec: number} | null>(null);
  const [nextCountdown, setNextCountdown] = useState<number | null>(null);

  const toggleFastStart = () => {
    setFastStart((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('aniverse_fast_start', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const toggleAmbientGlow = () => {
    setAmbientGlow((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('aniverse_ambient_glow', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  // Keep range selector aligned with the current episode
  useEffect(() => {
    const nextRange = Math.floor((episodeNumber - 1) / RANGE_CHUNK) * RANGE_CHUNK + 1;
    setRangeStart(nextRange);
  }, [episodeNumber, animeId]);

  useEffect(() => {
    setSelectedServerIdx(0);
    setError(null);
    setNextCountdown(null);
  }, [animeId, episodeNumber, subOrDub]);

  useEffect(() => {
    setEpisodeFilter('');
    setForceEmbed(false);
  }, [animeId]);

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

  const savedEntry = library.find((i) => i.animeExternalId === animeId);

  const savedProgress = history.find(
    (h) => h.animeExternalId === animeId && h.episodeNumber === episodeNumber,
  );
  const savedProgressRef = useRef(savedProgress);
  savedProgressRef.current = savedProgress;

  // Map episode number -> watched progress % from Firestore history
  const historyMap = useMemo(() => {
    const map = new Map<number, {pct: number; completed: boolean}>();
    for (const h of history) {
      if (h.animeExternalId === animeId) {
        map.set(h.episodeNumber, {
          pct: calculateProgressPercent(h.positionSeconds, h.durationSeconds),
          completed: h.completed,
        });
      }
    }
    return map;
  }, [history, animeId]);

  // Load anime metadata (checks Firestore Vault for custom titles or fallback)
  useEffect(() => {
    let active = true;
    const loadDetail = async () => {
      try {
        let data: AnimeDetail | null = null;
        if (animeId.startsWith('custom:')) {
          data = await getVaultCatalogDetail(animeId);
        } else {
          data = await cachedGetJson<AnimeDetail>(
            `/api/anime/${encodeURIComponent(animeId)}`,
            5 * 60 * 1000,
          ).catch(() => null);
          if (!data) {
            data = await getVaultCatalogDetail(animeId);
          }
        }
        if (active && data) setDetail(data);
      } catch {
        // Non-fatal
      }
    };
    if (animeId) void loadDetail();
    return () => {
      active = false;
    };
  }, [animeId]);

  // Load watch sources (Firestore direct stream override first, then API proxy)
  const loadWatchSources = useCallback(async () => {
    if (!animeId) return;
    const reqId = ++watchReqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const vaultDirect = await getVaultEpisodeStream(animeId, episodeNumber).catch(() => null);
      if (reqId !== watchReqIdRef.current) return;
      if (vaultDirect) {
        setWatchData({
          animeId,
          episode: episodeNumber,
          subOrDub,
          defaultServerIdx: 0,
          sources: [
            {
              id: 'vault-direct',
              serverName: 'Vault Direct HD',
              type: vaultDirect.includes('.m3u8') ? 'hls' : 'mp4',
              url: vaultDirect,
              quality: 'auto',
              subOrDub,
            },
          ],
          subtitles: [],
          availableLanguages: ['sub', 'dub', 'hindi'],
          offlinePermitted: true,
        });
        setSelectedServerIdx(0);
        setLoading(false);
        return;
      }

      const data = await cachedGetJson<WatchResponse>(
        `/api/anime/${encodeURIComponent(animeId)}/watch?episode=${episodeNumber}&subOrDub=${subOrDub}`,
        60 * 1000,
      );
      if (reqId !== watchReqIdRef.current) return;
      setWatchData(data);
      setSelectedServerIdx(data.defaultServerIdx ?? 0);

      if (episodeNumber >= 1) {
        prefetchJson(
          `/api/anime/${encodeURIComponent(animeId)}/watch?episode=${episodeNumber + 1}&subOrDub=${subOrDub}`,
          60 * 1000,
        );
      }
    } catch {
      if (reqId !== watchReqIdRef.current) return;
      setError('Unable to load playback sources right now. Please try switching servers or retrying.');
    } finally {
      if (reqId === watchReqIdRef.current) {
        setLoading(false);
      }
    }
  }, [animeId, episodeNumber, subOrDub]);

  useEffect(() => {
    void loadWatchSources();
  }, [loadWatchSources]);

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

  const matchingWatchData =
    watchData &&
    watchData.animeId === animeId &&
    watchData.episode === episodeNumber &&
    watchData.subOrDub === subOrDub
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
              u.searchParams.set('accent', 'ff5f1f');
              u.searchParams.set('autoplay', fastStart ? '1' : '0');
            }
            return u.toString();
          } catch {
            return activeSource.url;
          }
        })()
      : null;

  const embedBlockReason = useMemo(
    () => (isDirectVideo ? 'none' : getEmbedBlockReason(resolvedIframeUrl)),
    [isDirectVideo, resolvedIframeUrl],
  );
  const isPreviewBlocked = embedBlockReason !== 'none';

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

  useEffect(() => {
    if (isPreviewBlocked && !forceEmbed) return;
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
  }, [animeId, episodeNumber, subOrDub, fastStart, isPreviewBlocked, forceEmbed]);

  const showBlockingLoader = loading && !activeSource;

  // Attach HLS.js with dynamic quality level selection & automatic recovery
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeSource || !isDirectVideo) return;

    setQualityLevels([]);
    setSelectedLevel(-1);
    let hls: Hls | null = null;

    if (activeSource.type === 'hls' && Hls.isSupported()) {
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        startFragPrefetch: true,
        maxBufferLength: 30,
        maxMaxBufferLength: 60,
        maxBufferSize: 30 * 1000 * 1000,
        backBufferLength: 30,
        fragLoadingMaxRetry: 4,
        manifestLoadingMaxRetry: 3,
        levelLoadingMaxRetry: 3,
      });
      hlsRef.current = hls;
      hls.loadSource(activeSource.url);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, (_e, data) => {
        const levels: HlsQualityLevel[] = data.levels
          .map((lv, idx) => ({
            index: idx,
            height: lv.height || 0,
            label: lv.height ? `${lv.height}p` : `Level ${idx + 1}`,
          }))
          .filter((lv, idx, arr) => arr.findIndex((a) => a.label === lv.label) === idx)
          .sort((a, b) => b.height - a.height);
        setQualityLevels(levels);
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal || !hls) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          hls.startLoad();
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError();
        }
      });
    } else {
      hlsRef.current = null;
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
      hlsRef.current = null;
      if (hls) {
        hls.destroy();
      } else {
        video.pause();
        video.removeAttribute('src');
        video.load();
      }
    };
  }, [activeSource?.url, activeSource?.type, isDirectVideo, animeId, episodeNumber, showToast]);

  // Late-loaded Firestore history resume
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !isDirectVideo || !activeSource || !savedProgress) return;
    const resumeKey = `${animeId}:${episodeNumber}:${activeSource.url}`;
    if (hasResumedKeyRef.current === resumeKey) return;
    if (video.readyState < 1) return;
    const dur = video.duration || 1440;
    if (savedProgress.positionSeconds > 10 && savedProgress.positionSeconds < dur - 20) {
      hasResumedKeyRef.current = resumeKey;
      video.currentTime = savedProgress.positionSeconds;
      showToast(`Resumed from ${formatTimecode(savedProgress.positionSeconds)}.`, 'info');
    }
  }, [savedProgress, isDirectVideo, activeSource, animeId, episodeNumber, showToast]);

  const flushDirectProgress = useCallback(() => {
    if (!isDirectVideo || !detail) return;
    const video = videoRef.current;
    if (!video || video.currentTime < 5) return;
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
  }, [isDirectVideo, detail, animeId, episodeNumber, recordWatchProgress, subOrDub]);

  useEffect(() => {
    if (!isDirectVideo || !isPlaying || !detail) return;
    const interval = setInterval(flushDirectProgress, 15000);
    return () => clearInterval(interval);
  }, [isDirectVideo, isPlaying, detail, flushDirectProgress]);

  useEffect(() => {
    if (!isDirectVideo || !detail) return;
    const video = videoRef.current;
    const onPause = () => flushDirectProgress();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushDirectProgress();
    };
    video?.addEventListener('pause', onPause);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      flushDirectProgress();
      video?.removeEventListener('pause', onPause);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isDirectVideo, detail, flushDirectProgress]);

  const totalEpisodes = detail?.episodes.length ?? episodeNumber;
  const hasPrev = episodeNumber > 1;
  const hasNext = !detail || episodeNumber < totalEpisodes;

  const goToEpisode = useCallback(
    (nextEp: number) => {
      if (nextEp < 1) return;
      if (detail && detail.episodes.length > 0 && nextEp > detail.episodes.length) return;
      setNextCountdown(null);
      navigate(`/watch/${encodeURIComponent(animeId)}/${nextEp}`);
    },
    [animeId, detail, navigate],
  );

  // Auto-Next countdown timer
  useEffect(() => {
    if (nextCountdown === null) return;
    if (nextCountdown <= 0) {
      goToEpisode(episodeNumber + 1);
      return;
    }
    const timer = window.setTimeout(() => setNextCountdown((c) => (c === null ? null : c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [nextCountdown, goToEpisode, episodeNumber]);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      const promise = video.play();
      if (promise !== undefined) {
        playPromiseRef.current = promise;
        promise
          .catch((err: unknown) => {
            if (err instanceof DOMException && err.name === 'AbortError') return;
            if (err instanceof DOMException && err.name === 'NotAllowedError') {
              showToast('Tap the play button again to start playback.', 'info');
            }
          })
          .finally(() => {
            if (playPromiseRef.current === promise) playPromiseRef.current = null;
          });
      }
    } else if (playPromiseRef.current) {
      void playPromiseRef.current.then(() => video.pause()).catch(() => undefined);
    } else {
      video.pause();
    }
  }, [showToast]);

  const seekBy = useCallback((deltaSeconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    const maxD = video.duration || 0;
    const next = Math.max(0, Math.min(maxD || video.currentTime + deltaSeconds, video.currentTime + deltaSeconds));
    video.currentTime = next;
    setCurrentTime(next);
  }, []);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  }, []);

  const handleVolumeChange = (nextVol: number) => {
    const video = videoRef.current;
    const clamped = Math.min(1, Math.max(0, nextVol));
    setVolume(clamped);
    if (video) {
      video.volume = clamped;
      video.muted = clamped === 0;
      setIsMuted(clamped === 0);
    }
  };

  const togglePiP = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      showToast('Picture-in-Picture is unavailable right now.', 'info');
    }
  }, [showToast]);

  const toggleFullscreen = useCallback(() => {
    const el = playerContainerRef.current;
    const video = videoRef.current as (HTMLVideoElement & {webkitEnterFullscreen?: () => void}) | null;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else if (el?.requestFullscreen) {
      void el.requestFullscreen().catch(() => video?.webkitEnterFullscreen?.());
    } else if (video?.webkitEnterFullscreen) {
      video.webkitEnterFullscreen();
    }
  }, []);

  const handleQualityChange = (levelIdx: number) => {
    setSelectedLevel(levelIdx);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIdx;
    }
  };

  const handleShare = async () => {
    const shareUrl = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${detail?.title ?? 'AniVerse'} — Episode ${episodeNumber}`,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Episode link copied!', 'success');
    } catch {
      showToast('Link ready in your address bar.', 'info');
    }
  };

  const handleToggleLibrary = async () => {
    if (!detail) return;
    if (savedEntry) {
      await removeLibraryItem(detail.id);
    } else {
      await upsertLibraryItem({
        animeExternalId: detail.id,
        title: detail.title,
        posterUrl: detail.posterUrl,
        mediaType: detail.mediaType,
        status: 'watching',
        episodesTotal: detail.episodesCount ?? detail.episodes.length,
        year: detail.year,
        score: detail.score,
      });
    }
  };

  // Safe Desktop Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target instanceof HTMLButtonElement ||
        target instanceof HTMLAnchorElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }
      const k = e.key.toLowerCase();
      if (k === 't') {
        setTheaterMode((v) => !v);
        return;
      }
      if (k === 'n' && hasNext) {
        goToEpisode(episodeNumber + 1);
        return;
      }
      if (k === '?') {
        setShowShortcuts((v) => !v);
        return;
      }
      if (!isDirectVideo) return;
      const video = videoRef.current;
      if (!video) return;
      if (e.key === ' ' || k === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (k === 'm') {
        toggleMute();
      } else if (k === 'f') {
        toggleFullscreen();
      } else if (k === 'p') {
        void togglePiP();
      } else if (k === 's') {
        seekBy(85);
        showToast('Skipped ahead +85s (Intro).', 'info');
      } else if (k === 'j') {
        seekBy(-10);
      } else if (k === 'l') {
        seekBy(10);
      } else if (e.key === 'ArrowRight') {
        seekBy(5);
      } else if (e.key === 'ArrowLeft') {
        seekBy(-5);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        handleVolumeChange(volume + 0.1);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleVolumeChange(volume - 0.1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isDirectVideo,
    togglePlay,
    toggleMute,
    toggleFullscreen,
    togglePiP,
    seekBy,
    hasNext,
    goToEpisode,
    episodeNumber,
    volume,
    showToast,
  ]);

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

  const rangeOptions = useMemo(() => {
    if (allEpisodes.length <= RANGE_CHUNK) return [];
    const ranges: Array<{start: number; end: number; label: string}> = [];
    for (let s = 1; s <= allEpisodes.length; s += RANGE_CHUNK) {
      const end = Math.min(allEpisodes.length, s + RANGE_CHUNK - 1);
      ranges.push({start: s, end, label: `${s}–${end}`});
    }
    return ranges;
  }, [allEpisodes.length]);

  const displayedEpisodes = useMemo(() => {
    const q = episodeFilter.trim().toLowerCase();
    if (q) {
      return allEpisodes.filter(
        (item) => String(item.number).includes(q) || item.title.toLowerCase().includes(q),
      );
    }
    if (rangeOptions.length > 0) {
      return allEpisodes.slice(rangeStart - 1, rangeStart - 1 + RANGE_CHUNK);
    }
    return allEpisodes;
  }, [allEpisodes, episodeFilter, rangeOptions.length, rangeStart]);

  const currentEpisodeTitle = detail?.episodes.find((e) => e.number === episodeNumber)?.title;
  const artworkUrl = detail?.bannerUrl ?? detail?.posterUrl ?? undefined;
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;

  return (
    <div className="relative mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 pt-3 sm:pt-5 pb-12">
      {/* Cinema Lights-Off Dim Overlay */}
      {lightsOff && (
        <div
          onClick={() => setLightsOff(false)}
          aria-hidden="true"
          className="fixed inset-0 z-30 bg-black/85 transition-opacity duration-300"
        />
      )}

      {/* Top Episode Command Bar */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-3 mb-3 sm:mb-4">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to={`/anime/${encodeURIComponent(animeId)}`}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#13151B] border border-white/10 text-white hover:bg-[#1A1D26] hover:border-white/20 transition-colors"
            aria-label="Back to anime details"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="truncate font-display text-base sm:text-xl font-bold text-white tracking-tight">
                {detail?.title ?? 'Now Playing'}
              </h1>
              <span className="shrink-0 rounded-md bg-[#FF5F1F]/15 border border-[#FF5F1F]/35 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-[#FF7E42]">
                {subOrDub}
              </span>
            </div>
            <p className="text-xs text-[#9CA3B4] tabular-nums truncate">
              Episode {episodeNumber}
              {currentEpisodeTitle && currentEpisodeTitle !== `Episode ${episodeNumber}`
                ? ` · ${currentEpisodeTitle}`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {detail && (
            <button
              type="button"
              onClick={() => void handleToggleLibrary()}
              aria-label={savedEntry ? 'Remove from library' : 'Save to library'}
              className={`inline-flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl border transition-colors ${
                savedEntry
                  ? 'bg-[#FF5F1F]/15 border-[#FF5F1F]/50 text-[#FF7E42]'
                  : 'bg-[#13151B] border-white/10 text-[#9CA3B4] hover:text-white hover:bg-[#1A1D26]'
              }`}
            >
              {savedEntry ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleShare()}
            aria-label="Share episode"
            className="inline-flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl bg-[#13151B] border border-white/10 text-[#9CA3B4] hover:text-white hover:bg-[#1A1D26] transition-colors"
          >
            <Share2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={!hasPrev}
            onClick={() => goToEpisode(episodeNumber - 1)}
            className="inline-flex h-9 sm:h-10 items-center gap-1 rounded-xl bg-[#13151B] border border-white/10 px-2.5 sm:px-3 text-xs font-medium text-white hover:bg-[#1A1D26] disabled:opacity-40 transition-colors"
          >
            <ChevronLeft className="h-4 w-4" />
            Prev
          </button>
          <button
            type="button"
            disabled={!hasNext}
            onClick={() => goToEpisode(episodeNumber + 1)}
            className="inline-flex h-9 sm:h-10 items-center gap-1 rounded-xl bg-[#FF5F1F] px-3 sm:px-3.5 text-xs font-semibold text-white hover:bg-[#FF7E42] disabled:opacity-40 transition-colors shadow-[0_6px_20px_rgba(255,95,31,0.28)]"
          >
            Next
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        className={`grid grid-cols-1 gap-5 sm:gap-6 items-start ${
          theaterMode ? '' : 'lg:grid-cols-[1fr_340px]'
        }`}
      >
        {/* Main Player Stage Column */}
        <div className={`space-y-4 min-w-0 ${lightsOff ? 'relative z-40' : ''}`}>
          <div className="relative">
            {/* Ambient Cinema Ember Aura */}
            {ambientGlow && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-3 -z-10 rounded-[28px] opacity-40 blur-3xl transition-opacity duration-500 hidden sm:block"
                style={{
                  background:
                    'radial-gradient(circle at 25% 30%, rgba(255,95,31,0.38), transparent 55%), radial-gradient(circle at 75% 70%, rgba(255,126,66,0.22), transparent 60%)',
                }}
              />
            )}

            {/* Video / Embed Container */}
            <div
              ref={playerContainerRef}
              className={`group/player relative -mx-4 sm:mx-0 aspect-video w-[calc(100%+2rem)] sm:w-full bg-black isolate sm:rounded-2xl ring-1 ring-white/[0.08] shadow-[0_24px_64px_rgba(0,0,0,0.65)] ${
                theaterMode
                  ? 'min-h-[220px] sm:min-h-[460px] lg:min-h-[580px]'
                  : 'min-h-[214px] sm:min-h-[380px]'
              }`}
            >
              {showBlockingLoader ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-sm text-[#9CA3B4] bg-[#0F1117] sm:rounded-2xl">
                  <div className="h-9 w-9 rounded-full border-2 border-[#FF5F1F] border-t-transparent animate-spin" />
                  <span className="font-medium tracking-wide text-xs uppercase text-[#9CA3B4]">
                    Preparing Episode {episodeNumber}
                  </span>
                </div>
              ) : !activeSource && (error || !loading) ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-5 sm:p-8 text-center bg-[#0F1117] sm:rounded-2xl overflow-hidden">
                  {artworkUrl && (
                    <img
                      src={artworkUrl}
                      alt=""
                      className="absolute inset-0 h-full w-full object-cover opacity-15 blur-md"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0B0C10] via-[#0B0C10]/80 to-[#0B0C10]/70" />
                  <div className="relative z-10 max-w-md space-y-2.5">
                    <h2 className="font-display text-base sm:text-xl font-bold text-white">
                      {subOrDub === 'hindi'
                        ? matchingWatchData?.hindiCatalogAvailable
                          ? 'Hindi audio is temporarily unavailable'
                          : 'Hindi stream unavailable'
                        : `Stream unavailable for ${subOrDub.toUpperCase()}`}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#9CA3B4] leading-relaxed">
                      {error ?? matchingWatchData?.note ?? 'Try switching to Sub or English Dub to play right now.'}
                    </p>
                    <div className="pt-2 flex flex-wrap justify-center gap-2">
                      {(['sub', 'dub', 'hindi'] as SubOrDub[]).map((lang) => (
                        <button
                          key={lang}
                          type="button"
                          onClick={() => handleSelectLanguage(lang)}
                          className={`rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition-colors ${
                            subOrDub === lang
                              ? 'bg-[#FF5F1F] text-white'
                              : 'bg-[#1A1D26] border border-white/10 text-white hover:bg-[#252A38]'
                          }`}
                        >
                          {lang === 'sub' ? 'Watch Sub' : lang === 'dub' ? 'Watch Dub' : 'Retry Hindi'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : !activeSource ? null : isDirectVideo ? (
                <div className="absolute inset-0 bg-black sm:rounded-2xl overflow-hidden">
                  <video
                    ref={videoRef}
                    className={`block h-full w-full bg-black ${
                      videoFit === 'cover' ? 'object-cover' : 'object-contain'
                    }`}
                    playsInline
                    preload="auto"
                    onClick={togglePlay}
                    onPlay={() => {
                      setIsPlaying(true);
                      setNextCountdown(null);
                    }}
                    onPause={() => setIsPlaying(false)}
                    onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                    onEnded={() => {
                      if (autoNext && hasNext) {
                        setNextCountdown(5);
                      }
                    }}
                  />

                  {/* Skip Intro Floating Chip */}
                  {isPlaying && currentTime > 3 && currentTime < 140 && (
                    <button
                      type="button"
                      onClick={() => {
                        seekBy(85);
                        showToast('Skipped ahead +85s.', 'info');
                      }}
                      className="absolute bottom-20 right-4 z-20 inline-flex items-center gap-1.5 rounded-xl bg-[#0B0C10]/90 border border-[#FF5F1F]/60 px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#FF5F1F] transition-colors shadow-lg"
                    >
                      <FastForward className="h-3.5 w-3.5" />
                      Skip Intro (+85s)
                    </button>
                  )}

                  {/* Auto-Next Countdown Overlay */}
                  {nextCountdown !== null && hasNext && (
                    <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
                      <div className="w-full max-w-xs rounded-2xl bg-[#13151B] border border-white/10 p-5 text-center space-y-3 shadow-2xl">
                        <p className="text-xs font-medium uppercase tracking-wider text-[#FF7E42]">
                          Up Next in {nextCountdown}s
                        </p>
                        <p className="font-display text-base font-bold text-white">
                          Episode {episodeNumber + 1}
                        </p>
                        <div className="flex items-center justify-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setNextCountdown(null)}
                            className="rounded-xl bg-[#1A1D26] px-4 py-2 text-xs font-medium text-[#9CA3B4] hover:text-white"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => goToEpisode(episodeNumber + 1)}
                            className="rounded-xl bg-[#FF5F1F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#FF7E42]"
                          >
                            Play Now
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Center Tap Play Icon when paused */}
                  {!isPlaying && nextCountdown === null && (
                    <button
                      type="button"
                      onClick={togglePlay}
                      aria-label="Play video"
                      className="absolute inset-0 m-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#FF5F1F]/90 text-white shadow-[0_12px_36px_rgba(255,95,31,0.5)] hover:scale-105 transition-transform"
                    >
                      <Play className="h-7 w-7 fill-white ml-0.5" />
                    </button>
                  )}

                  {/* Sleek Bottom Control Deck */}
                  <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/65 to-transparent px-3 sm:px-4 pt-8 pb-3 space-y-2">
                    {/* Interactive Seekbar with Hover Preview */}
                    <div
                      className="relative h-4 w-full flex items-center cursor-pointer group/seek"
                      onMouseMove={(e) => {
                        if (duration <= 0) return;
                        const rect = e.currentTarget.getBoundingClientRect();
                        const pct = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
                        setSeekHover({pct: pct * 100, sec: pct * duration});
                      }}
                      onMouseLeave={() => setSeekHover(null)}
                    >
                      {seekHover && (
                        <span
                          style={{left: `${Math.min(94, Math.max(6, seekHover.pct))}%`}}
                          className="pointer-events-none absolute -top-6 -translate-x-1/2 rounded-md bg-[#13151B] border border-white/15 px-1.5 py-0.5 font-mono text-[10px] text-white tabular-nums shadow"
                        >
                          {formatTimecode(seekHover.sec)}
                        </span>
                      )}
                      <div className="absolute inset-x-0 h-1.5 group-hover/seek:h-2 transition-all rounded-full bg-white/20 overflow-hidden">
                        <div
                          className="absolute inset-y-0 left-0 bg-white/35 transition-all duration-200"
                          style={{width: `${bufferPct}%`}}
                        />
                        <div
                          className="absolute inset-y-0 left-0 bg-[#FF5F1F]"
                          style={{width: `${progressPct}%`}}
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
                        className="relative z-10 w-full opacity-0 h-4 cursor-pointer"
                      />
                    </div>

                    {/* Controls Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-white text-xs">
                      <div className="flex items-center gap-1 sm:gap-2">
                        <button
                          type="button"
                          onClick={togglePlay}
                          aria-label={isPlaying ? 'Pause' : 'Play'}
                          className="p-1.5 rounded-lg hover:bg-white/10 hover:text-[#FF7E42] transition-colors"
                        >
                          {isPlaying ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 fill-current" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => seekBy(-10)}
                          aria-label="Rewind 10 seconds"
                          className="hidden sm:inline-flex p-1.5 rounded-lg hover:bg-white/10 hover:text-[#FF7E42] transition-colors"
                        >
                          <RotateCcw className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => seekBy(10)}
                          aria-label="Forward 10 seconds"
                          className="hidden sm:inline-flex p-1.5 rounded-lg hover:bg-white/10 hover:text-[#FF7E42] transition-colors"
                        >
                          <RotateCw className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={toggleMute}
                          aria-label={isMuted ? 'Unmute' : 'Mute'}
                          className="p-1.5 rounded-lg hover:bg-white/10 hover:text-[#FF7E42] transition-colors"
                        >
                          {isMuted || volume === 0 ? (
                            <VolumeX className="h-4 w-4" />
                          ) : (
                            <Volume2 className="h-4 w-4" />
                          )}
                        </button>
                        <input
                          type="range"
                          aria-label="Volume"
                          min={0}
                          max={1}
                          step={0.05}
                          value={isMuted ? 0 : volume}
                          onChange={(e) => handleVolumeChange(Number(e.target.value))}
                          className="hidden md:block w-16 accent-[#FF5F1F] cursor-pointer"
                        />
                        <span className="font-mono tabular-nums text-white/90 text-[11px] sm:text-xs ml-1">
                          {formatTimecode(currentTime)} / {formatTimecode(duration)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {qualityLevels.length > 0 && (
                          <select
                            aria-label="Video quality"
                            value={selectedLevel}
                            onChange={(e) => handleQualityChange(Number(e.target.value))}
                            className="rounded-lg bg-[#13151B]/90 border border-white/15 px-2 py-1 text-[11px] text-white focus:border-[#FF5F1F] focus:outline-none"
                          >
                            <option value={-1}>Auto</option>
                            {qualityLevels.map((lv) => (
                              <option key={lv.index} value={lv.index}>
                                {lv.label}
                              </option>
                            ))}
                          </select>
                        )}
                        <select
                          aria-label="Playback speed"
                          value={playbackRate}
                          onChange={(e) => {
                            const rate = Number(e.target.value);
                            setPlaybackRate(rate);
                            if (videoRef.current) videoRef.current.playbackRate = rate;
                          }}
                          className="rounded-lg bg-[#13151B]/90 border border-white/15 px-2 py-1 text-[11px] text-white focus:border-[#FF5F1F] focus:outline-none"
                        >
                          {SPEED_OPTIONS.map((spd) => (
                            <option key={spd} value={spd}>
                              {spd}x
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => setVideoFit((f) => (f === 'contain' ? 'cover' : 'contain'))}
                          title={`Fit mode: ${videoFit}`}
                          className="hidden sm:inline-flex rounded-lg bg-[#13151B]/90 border border-white/15 px-2 py-1 text-[11px] text-[#D0D0D8] hover:text-white"
                        >
                          {videoFit === 'contain' ? 'Fit' : 'Fill'}
                        </button>
                        {typeof document !== 'undefined' && document.pictureInPictureEnabled && (
                          <button
                            type="button"
                            onClick={() => void togglePiP()}
                            aria-label="Picture in Picture"
                            className="p-1.5 rounded-lg hover:bg-white/10 hover:text-[#FF7E42] transition-colors"
                          >
                            <PictureInPicture2 className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={toggleFullscreen}
                          aria-label="Toggle fullscreen"
                          className="p-1.5 rounded-lg hover:bg-white/10 hover:text-[#FF7E42] transition-colors"
                        >
                          <Maximize className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : isPreviewBlocked && !forceEmbed ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center px-4 py-3 sm:p-8 text-center bg-[#0F1117] sm:rounded-2xl overflow-hidden">
                  {artworkUrl && (
                    <img
                      src={artworkUrl}
                      alt=""
                      className="absolute inset-0 h-full w-full object-cover opacity-20 blur-sm"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0B0C10]/95 via-[#0B0C10]/78 to-[#0B0C10]/85" />
                  <div className="relative z-10 max-w-md space-y-2 sm:space-y-3">
                    <div className="mx-auto hidden sm:flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FF5F1F]/15 border border-[#FF5F1F]/35 text-[#FF7E42]">
                      <Play className="h-5 w-5 fill-current ml-0.5" aria-hidden="true" />
                    </div>
                    <h2 className="font-display text-sm sm:text-lg font-bold text-white leading-tight">
                      {embedBlockReason === 'xfo_deny'
                        ? `${activeSource?.serverName ?? 'This server'} only plays in its own tab`
                        : `Open full screen to play ${subOrDub.toUpperCase()}`}
                    </h2>
                    <p className="text-[11px] sm:text-sm text-[#9CA3B4] leading-snug sm:leading-relaxed max-w-xs sm:max-w-md mx-auto">
                      {embedBlockReason === 'xfo_deny'
                        ? 'This upstream provider blocks all embedded frames. Switch to another server or open the player directly.'
                        : 'The preview window sandboxes third-party players (not AniVerse). Open in a full tab for smooth HD playback.'}
                    </p>
                    <div className="pt-0.5 sm:pt-1 flex flex-wrap items-center justify-center gap-2">
                      {embedBlockReason !== 'xfo_deny' && (
                        <a
                          href={typeof window !== 'undefined' ? window.location.href : '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-9 sm:h-10 items-center gap-1.5 rounded-xl bg-[#FF5F1F] px-3.5 sm:px-4 text-xs sm:text-sm font-semibold text-white hover:bg-[#FF7E42] transition-colors shadow-[0_6px_20px_rgba(255,95,31,0.3)]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          Open Full App
                        </a>
                      )}
                      {resolvedIframeUrl && (
                        <a
                          href={resolvedIframeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex h-9 sm:h-10 items-center gap-1.5 rounded-xl px-3.5 sm:px-4 text-xs sm:text-sm transition-colors ${
                            embedBlockReason === 'xfo_deny'
                              ? 'bg-[#FF5F1F] font-semibold text-white hover:bg-[#FF7E42] shadow-[0_6px_20px_rgba(255,95,31,0.3)]'
                              : 'bg-[#1A1D26] border border-white/10 font-medium text-white hover:bg-[#252A38]'
                          }`}
                        >
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          Open Player
                        </a>
                      )}
                      {availableSources.length > 1 && embedBlockReason === 'xfo_deny' && (
                        <button
                          type="button"
                          onClick={() => {
                            setForceEmbed(false);
                            setSelectedServerIdx((prev) => (prev + 1) % availableSources.length);
                          }}
                          className="inline-flex h-9 sm:h-10 items-center gap-1.5 rounded-xl bg-[#1A1D26] border border-white/10 px-3.5 sm:px-4 text-xs sm:text-sm font-medium text-white hover:bg-[#252A38] transition-colors"
                        >
                          <Server className="h-3.5 w-3.5" aria-hidden="true" />
                          Next Server
                        </button>
                      )}
                    </div>
                    {embedBlockReason !== 'xfo_deny' && (
                      <button
                        type="button"
                        onClick={() => setForceEmbed(true)}
                        className="inline-block text-[11px] text-[#9CA3B4] hover:text-white underline underline-offset-4 transition-colors"
                      >
                        Try embedded view anyway
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {!iframeLoaded && (
                    <div className="pointer-events-none absolute inset-0 z-0 flex flex-col items-center justify-center bg-[#0F1117] sm:rounded-2xl overflow-hidden">
                      {artworkUrl && (
                        <img
                          src={artworkUrl}
                          alt=""
                          className="absolute inset-0 h-full w-full object-cover opacity-20 blur-sm"
                        />
                      )}
                      <div className="relative z-10 flex items-center gap-2.5 rounded-xl bg-black/75 border border-white/10 px-4 py-2 text-xs font-medium text-white">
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

            {/* Unified AniVerse Player Transport Bar for Sub/Dub Embeds (matches Hindi HTML5 deck) */}
            {activeSource && !isDirectVideo && !(isPreviewBlocked && !forceEmbed) && (
              <div className="-mx-4 sm:mx-0 mt-0 sm:mt-2 flex flex-wrap items-center justify-between gap-2 bg-[#0E1016] border-t sm:border border-white/[0.08] px-3 sm:px-4 py-2 sm:rounded-xl text-xs text-white">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    disabled={!hasPrev}
                    onClick={() => goToEpisode(episodeNumber - 1)}
                    aria-label="Previous episode"
                    className="inline-flex items-center gap-1 rounded-lg bg-[#1A1D26] px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-[#252A38] disabled:opacity-40 transition-colors"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={!hasNext}
                    onClick={() => goToEpisode(episodeNumber + 1)}
                    aria-label="Next episode"
                    className="inline-flex items-center gap-1 rounded-lg bg-[#FF5F1F] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#FF7E42] disabled:opacity-40 transition-colors"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <span className="hidden sm:inline-flex items-center gap-1.5 font-mono text-[11px] text-[#9CA3B4] ml-1">
                    <span className="uppercase text-[#FF7E42] font-semibold">{subOrDub}</span>
                    <span>·</span>
                    <span>Ep {episodeNumber}</span>
                    {activeSource.quality && activeSource.quality !== 'auto' && (
                      <>
                        <span>·</span>
                        <span className="text-white/90">{activeSource.quality}</span>
                      </>
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {resolvedIframeUrl && (
                    <a
                      href={resolvedIframeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-[#1A1D26] border border-white/10 px-2.5 py-1.5 text-[11px] font-medium text-[#D0D0D8] hover:text-white transition-colors"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      Tab
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    aria-label="Toggle fullscreen"
                    className="inline-flex items-center justify-center rounded-lg bg-[#1A1D26] border border-white/10 p-1.5 text-[#D0D0D8] hover:text-[#FF7E42] transition-colors"
                  >
                    <Maximize className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {matchingWatchData?.note && activeSource && (
            <p className="rounded-xl bg-[#13151B] border border-[#FF5F1F]/30 px-4 py-2.5 text-xs text-[#E5E5EC]">
              {matchingWatchData.note}
            </p>
          )}

          {/* Redesigned Unified Control Dock */}
          <div className="rounded-2xl bg-[#13151B] border border-white/[0.07] p-3.5 sm:p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Audio Language Segmented Control */}
              <div className="flex items-center gap-2.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3B4]">
                  Audio
                </span>
                <div className="flex items-center gap-1 rounded-xl bg-[#0B0C10] p-1 border border-white/[0.06]">
                  {(['sub', 'dub', 'hindi'] as SubOrDub[]).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => handleSelectLanguage(lang)}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
                        subOrDub === lang
                          ? 'bg-[#FF5F1F] text-white shadow-[0_4px_12px_rgba(255,95,31,0.3)]'
                          : 'text-[#9CA3B4] hover:text-white'
                      }`}
                    >
                      {lang === 'sub' ? 'Sub' : lang === 'dub' ? 'Dub' : 'Hindi'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick Server Switcher */}
              {availableSources.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3B4]">
                    <Server className="h-3.5 w-3.5" aria-hidden="true" />
                    Server
                  </span>
                  {availableSources.map((src, idx) => {
                    const qLabel =
                      src.quality && src.quality !== 'auto'
                        ? src.quality.replace(/\s*\(Official\)/i, '')
                        : '';
                    return (
                      <button
                        key={src.id}
                        type="button"
                        onClick={() => {
                          setForceEmbed(false);
                          setSelectedServerIdx(idx);
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          idx === selectedServerIdx
                            ? 'bg-[#1A1D26] text-white border border-[#FF5F1F]/60'
                            : 'bg-[#0B0C10] text-[#9CA3B4] border border-white/[0.05] hover:text-white'
                        }`}
                      >
                        <span>{src.serverName}</span>
                        {qLabel && (
                          <span className="font-mono text-[10px] text-[#FF7E42] opacity-90">
                            {qLabel}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Experience & Utility Toggles */}
            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/[0.06]">
              <button
                type="button"
                onClick={toggleAmbientGlow}
                aria-pressed={ambientGlow}
                className={`hidden sm:inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors border ${
                  ambientGlow
                    ? 'bg-[#FF5F1F]/12 border-[#FF5F1F]/40 text-[#FF7E42]'
                    : 'bg-[#0B0C10] border-white/[0.05] text-[#9CA3B4] hover:text-white'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Ambient Glow
              </button>
              <button
                type="button"
                onClick={() => setLightsOff((l) => !l)}
                aria-pressed={lightsOff}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors border ${
                  lightsOff
                    ? 'bg-[#FF5F1F]/12 border-[#FF5F1F]/40 text-[#FF7E42]'
                    : 'bg-[#0B0C10] border-white/[0.05] text-[#9CA3B4] hover:text-white'
                }`}
              >
                <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                {lightsOff ? 'Lights On' : 'Lights Off'}
              </button>
              <button
                type="button"
                onClick={() => setTheaterMode((t) => !t)}
                aria-pressed={theaterMode}
                className={`hidden lg:inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors border ${
                  theaterMode
                    ? 'bg-[#FF5F1F]/12 border-[#FF5F1F]/40 text-[#FF7E42]'
                    : 'bg-[#0B0C10] border-white/[0.05] text-[#9CA3B4] hover:text-white'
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
                onClick={toggleFastStart}
                aria-pressed={fastStart}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors border ${
                  fastStart
                    ? 'bg-[#FF5F1F]/12 border-[#FF5F1F]/40 text-[#FF7E42]'
                    : 'bg-[#0B0C10] border-white/[0.05] text-[#9CA3B4] hover:text-white'
                }`}
              >
                <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                Fast Start {fastStart ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={() => setAutoNext((a) => !a)}
                aria-pressed={autoNext}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors border ${
                  autoNext
                    ? 'bg-[#FF5F1F]/12 border-[#FF5F1F]/40 text-[#FF7E42]'
                    : 'bg-[#0B0C10] border-white/[0.05] text-[#9CA3B4] hover:text-white'
                }`}
              >
                <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                Auto-next {autoNext ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={() => void loadWatchSources()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B0C10] border border-white/[0.05] px-3 py-1.5 text-xs font-medium text-[#9CA3B4] hover:text-white transition-colors"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry
              </button>
              {resolvedIframeUrl && (
                <a
                  href={resolvedIframeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B0C10] border border-white/[0.05] px-3 py-1.5 text-xs font-medium text-[#9CA3B4] hover:text-white transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  Open player
                </a>
              )}
              <button
                type="button"
                onClick={() => setShowShortcuts(true)}
                className="hidden sm:inline-flex ml-auto items-center gap-1.5 rounded-xl bg-[#0B0C10] border border-white/[0.05] px-3 py-1.5 text-xs font-medium text-[#9CA3B4] hover:text-white transition-colors"
              >
                <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
                Shortcuts
              </button>
            </div>
          </div>
        </div>

        {/* Upgraded Episode Explorer Sidebar */}
        <aside
          aria-label="Episodes list"
          className={`rounded-2xl bg-[#13151B] border border-white/[0.07] overflow-hidden flex flex-col ${
            theaterMode ? 'max-h-[420px]' : 'max-h-[600px]'
          }`}
        >
          <div className="px-4 py-3.5 border-b border-white/[0.07] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold text-white">Episodes</h2>
                <p className="text-[11px] text-[#9CA3B4] tabular-nums">{allEpisodes.length} available</p>
              </div>
              <div className="flex items-center gap-1 rounded-lg bg-[#0B0C10] p-0.5 border border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setEpViewMode('list')}
                  aria-label="List view"
                  className={`p-1.5 rounded-md transition-colors ${
                    epViewMode === 'list' ? 'bg-[#1A1D26] text-[#FF7E42]' : 'text-[#9CA3B4] hover:text-white'
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setEpViewMode('grid')}
                  aria-label="Grid view"
                  className={`p-1.5 rounded-md transition-colors ${
                    epViewMode === 'grid' ? 'bg-[#1A1D26] text-[#FF7E42]' : 'text-[#9CA3B4] hover:text-white'
                  }`}
                >
                  <Grid className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {rangeOptions.length > 0 && !episodeFilter.trim() && (
              <select
                aria-label="Jump to episode range"
                value={rangeStart}
                onChange={(e) => setRangeStart(Number(e.target.value))}
                className="w-full h-9 rounded-lg bg-[#0B0C10] border border-white/10 px-2.5 text-xs text-white focus:border-[#FF5F1F] focus:outline-none"
              >
                {rangeOptions.map((r) => (
                  <option key={r.start} value={r.start}>
                    Episodes {r.label}
                  </option>
                ))}
              </select>
            )}

            {allEpisodes.length > 10 && (
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#7D7D8C]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={episodeFilter}
                  onChange={(e) => setEpisodeFilter(e.target.value)}
                  placeholder="Find episode number or title..."
                  aria-label="Filter episodes"
                  className="w-full h-9 rounded-lg bg-[#0B0C10] border border-white/10 pl-8 pr-3 text-xs text-white placeholder:text-[#7D7D8C] focus:border-[#FF5F1F] focus:outline-none"
                />
              </div>
            )}
          </div>

          <div
            className={`overflow-y-auto p-2 ${
              epViewMode === 'grid'
                ? 'grid grid-cols-4 sm:grid-cols-5 lg:grid-cols-4 gap-1.5'
                : theaterMode
                  ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5'
                  : 'space-y-1'
            }`}
          >
            {displayedEpisodes.map((item) => {
              const active = item.number === episodeNumber;
              const prog = historyMap.get(item.number);

              if (epViewMode === 'grid') {
                return (
                  <button
                    key={item.number}
                    type="button"
                    onClick={() => goToEpisode(item.number)}
                    title={item.title}
                    className={`relative h-11 rounded-xl font-mono text-xs font-semibold tabular-nums transition-colors overflow-hidden ${
                      active
                        ? 'bg-[#FF5F1F] text-white shadow-[0_4px_12px_rgba(255,95,31,0.35)]'
                        : prog?.completed
                          ? 'bg-[#1A1D26] text-[#9CA3B4] hover:text-white border border-white/[0.06]'
                          : 'bg-[#0B0C10] text-[#D0D0D8] hover:bg-[#1A1D26] border border-white/[0.05]'
                    }`}
                  >
                    {item.number}
                    {prog && prog.pct > 0 && !active && (
                      <span
                        className="absolute bottom-0 left-0 h-0.5 bg-[#FF5F1F]"
                        style={{width: `${Math.min(100, prog.pct)}%`}}
                      />
                    )}
                  </button>
                );
              }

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
                  className={`relative w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors min-h-[44px] overflow-hidden ${
                    active
                      ? 'bg-[#FF5F1F] text-white shadow-[0_4px_14px_rgba(255,95,31,0.28)]'
                      : 'text-[#D0D0D8] hover:bg-[#1A1D26]'
                  }`}
                >
                  <span
                    className={`font-mono text-xs tabular-nums shrink-0 ${
                      active ? 'text-white font-bold' : 'text-[#9CA3B4]'
                    }`}
                  >
                    {String(item.number).padStart(2, '0')}
                  </span>
                  <span className="truncate text-sm font-medium flex-1">{item.title}</span>
                  {active ? (
                    <Play className="h-3.5 w-3.5 fill-white shrink-0" aria-hidden="true" />
                  ) : prog?.completed ? (
                    <span className="text-[10px] font-medium text-emerald-400 shrink-0">Watched</span>
                  ) : null}
                  {prog && prog.pct > 0 && !active && (
                    <span
                      className="absolute bottom-0 left-0 h-0.5 bg-[#FF5F1F]/80"
                      style={{width: `${Math.min(100, prog.pct)}%`}}
                    />
                  )}
                </button>
              );
            })}
            {displayedEpisodes.length === 0 && (
              <p className="col-span-full px-3 py-6 text-center text-xs text-[#9CA3B4]">
                No matching episodes.
              </p>
            )}
          </div>
        </aside>
      </div>

      {/* Keyboard Shortcuts Modal */}
      {showShortcuts && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setShowShortcuts(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-[#13151B] border border-white/10 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Keyboard className="h-4 w-4 text-[#FF5F1F]" />
                Keyboard Shortcuts
              </h2>
              <button
                type="button"
                onClick={() => setShowShortcuts(false)}
                aria-label="Close shortcuts"
                className="rounded-lg p-1 text-[#9CA3B4] hover:text-white hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="divide-y divide-white/[0.06] text-xs">
              {[
                {key: 'Space / K', action: 'Play / Pause (Direct video)'},
                {key: 'J / L', action: 'Rewind / Forward 10s'},
                {key: '← / →', action: 'Seek -5s / +5s'},
                {key: '↑ / ↓', action: 'Volume Up / Down'},
                {key: 'S', action: 'Skip Intro (+85s)'},
                {key: 'M', action: 'Mute / Unmute'},
                {key: 'F', action: 'Fullscreen'},
                {key: 'P', action: 'Picture-in-Picture'},
                {key: 'T', action: 'Theater View'},
                {key: 'N', action: 'Next Episode'},
              ].map((s) => (
                <div key={s.key} className="flex items-center justify-between py-2">
                  <span className="text-[#9CA3B4]">{s.action}</span>
                  <kbd className="rounded bg-[#0B0C10] border border-white/15 px-2 py-0.5 font-mono text-[10px] text-white">
                    {s.key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
