export type MediaType = 'series' | 'movie';
export type SubOrDub = 'sub' | 'dub' | 'hindi';
export type LibraryStatus =
  | 'watchlist'
  | 'watching'
  | 'completed'
  | 'plan_to_watch'
  | 'favourite';

export interface NextAiringEpisode {
  airingAt: number;
  episode: number;
}

export interface AnimeSummary {
  id: string;
  anilistId?: string | null;
  malId?: string | null;
  subjectId?: string | null;
  title: string;
  titleJapanese?: string | null;
  posterUrl: string | null;
  bannerUrl: string | null;
  synopsis?: string;
  genres: string[];
  format?: string;
  mediaType: MediaType;
  year?: number | null;
  score?: number | null;
  status?: string;
  episodesCount?: number | null;
  duration?: string | null;
  durationMinutes?: number | null;
  languages?: string | null;
  dubs?: string[];
  sourceKind: 'anime' | 'cinema' | 'custom';
  nextAiringEpisode?: NextAiringEpisode | null;
  isFeatured?: boolean;
  isFreeTier?: boolean;
}

export interface AnimeSeason {
  id: string;
  seasonNumber: number;
  label: string;
  title: string;
  episodesCount?: number | null;
  year?: number | null;
  format?: string;
  status?: string;
}

export interface EpisodeItem {
  number: number;
  seasonNumber: number;
  title: string;
  description?: string;
  thumbnailUrl?: string | null;
  durationSeconds: number;
  releaseDate?: string | null;
  isAvailable: boolean;
  isFiller?: boolean;
  directStreamUrl?: string | null;
}

export interface AnimeDetail extends AnimeSummary {
  studios: string[];
  season?: string | null;
  trailerUrl?: string | null;
  recommendations: AnimeSummary[];
  relations: Array<{
    id: string;
    title: string;
    relationType?: string;
    posterUrl?: string | null;
    format?: string;
    year?: number | null;
  }>;
  seasons: AnimeSeason[];
  episodes: EpisodeItem[];
  contentRating?: string;
  availableSubtitles?: string[];
  userRating?: number | null;
  averagePlatformRating?: number | null;
}

export interface HomeFeed {
  hero: AnimeSummary[];
  trending: AnimeSummary[];
  popular: AnimeSummary[];
  airing: AnimeSummary[];
  genres: string[];
  cinemaFeatured: AnimeSummary[];
  customCatalog: AnimeSummary[];
  servingFromVault?: boolean;
}

export interface WatchSource {
  id: string;
  serverName: string;
  type: 'iframe' | 'mp4' | 'hls' | 'dash' | string;
  url: string;
  quality: string;
  subOrDub: string;
  sandboxMode?: string;
}

export interface SubtitleTrack {
  language: string;
  label: string;
  url: string;
}

export interface WatchResponse {
  animeId: string;
  episode: number;
  subOrDub: SubOrDub;
  defaultServerIdx: number;
  sources: WatchSource[];
  subtitles: SubtitleTrack[];
  availableLanguages: SubOrDub[];
  offlinePermitted: boolean;
  note?: string;
  hindiCatalogAvailable?: boolean;
  hindiStatus?: 'available' | 'upstream_offline' | 'not_listed';
}

export interface UserProfile {
  id: string;
  uid: string;
  email: string;
  username: string;
  avatarUrl: string | null;
  role: string;
  bio: string;
  preferredLanguage: SubOrDub;
  preferredQuality: string;
  autoplayNext: boolean;
  notifyNewEpisodes: boolean;
  notifyFollowedUpdates: boolean;
  notifyAnnouncements: boolean;
  notifyAccount: boolean;
  isSuspended?: boolean;
}

export interface WatchlistItem {
  id: string;
  animeExternalId: string;
  title: string;
  posterUrl: string | null;
  mediaType: MediaType;
  status: LibraryStatus;
  isFavourite: boolean;
  episodesTotal: number | null;
  year: number | null;
  score: number | null;
  updatedAt: string;
}

export interface WatchHistoryItem {
  id: string;
  animeExternalId: string;
  title: string;
  posterUrl: string | null;
  seasonNumber: number;
  episodeNumber: number;
  episodeTitle: string;
  positionSeconds: number;
  durationSeconds: number;
  subOrDub: SubOrDub;
  completed: boolean;
  watchedAt: string;
}

export interface DownloadItem {
  id: string;
  animeExternalId: string;
  title: string;
  posterUrl: string | null;
  episodeNumber: number;
  episodeTitle: string;
  quality: '480p' | '720p' | '1080p';
  language: SubOrDub;
  sizeMb: number;
  progressPct: number;
  status: 'queued' | 'downloading' | 'completed' | 'restricted';
  licensePermitted: boolean;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  category: 'episode' | 'followed' | 'announcement' | 'account';
  title: string;
  body: string;
  targetPath: string | null;
  isRead: boolean;
  isGlobal: boolean;
  createdAt: string;
}

export interface StreamingProviderItem {
  id: string;
  name: string;
  slug: string;
  providerType: string;
  baseUrl: string;
  supportsSub: boolean;
  supportsDub: boolean;
  supportsHindi: boolean;
  supportsOfflineDownload: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface AdminOverview {
  totalUsers: number;
  activeUsers: number;
  totalAnime: number;
  totalEpisodes: number;
  directStreamsCount?: number;
  totalWatchEvents: number;
  totalWatchlistEntries: number;
  activeProviders: number;
  anayaConfigured: boolean;
}

export interface AdminUserRow {
  id: string;
  uid: string;
  email: string;
  username: string;
  avatarUrl: string | null;
  role: string;
  isSuspended: boolean;
  createdAt: string;
}

export interface AdminAnimeRow {
  id: string;
  externalId: string;
  slug: string;
  title: string;
  altTitle: string | null;
  synopsis: string;
  posterUrl: string | null;
  bannerUrl: string | null;
  studio: string;
  releaseYear: number | null;
  contentRating: string;
  mediaType: 'series' | 'movie';
  format: string;
  status: string;
  episodesCount: number | null;
  durationMinutes: number | null;
  score: number | null;
  languages: string;
  subtitlesAvailable: string;
  isFeatured: boolean;
  isPublished: boolean;
  isFreeTier: boolean;
  sourceProvider?: string;
  updatedAt: string;
}
