import {
  boolean,
  index,
  integer,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    username: text('username').notNull(),
    avatarUrl: text('avatar_url'),
    isSuspended: boolean('is_suspended').notNull().default(false),
    emailVerified: boolean('email_verified').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('users_email_idx').on(table.email)],
);

export const adminRoles = pgTable(
  'admin_roles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, {onDelete: 'cascade'}),
    role: text('role').notNull().default('user'), // 'user' | 'moderator' | 'admin' | 'super_admin'
    grantedBy: text('granted_by'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('admin_roles_user_idx').on(table.userId)],
);

export const profiles = pgTable(
  'profiles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, {onDelete: 'cascade'}),
    bio: text('bio').notNull().default(''),
    preferredLanguage: text('preferred_language').notNull().default('sub'), // 'sub' | 'dub' | 'hindi'
    preferredQuality: text('preferred_quality').notNull().default('auto'),
    autoplayNext: boolean('autoplay_next').notNull().default(true),
    notifyNewEpisodes: boolean('notify_new_episodes').notNull().default(true),
    notifyFollowedUpdates: boolean('notify_followed_updates').notNull().default(true),
    notifyAnnouncements: boolean('notify_announcements').notNull().default(true),
    notifyAccount: boolean('notify_account').notNull().default(true),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('profiles_user_idx').on(table.userId)],
);

export const streamingProviders = pgTable('streaming_providers', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  providerType: text('provider_type').notNull().default('gateway'), // 'gateway' | 'hls' | 'dash' | 'mp4'
  baseUrl: text('base_url').notNull().default(''),
  supportsSub: boolean('supports_sub').notNull().default(true),
  supportsDub: boolean('supports_dub').notNull().default(true),
  supportsHindi: boolean('supports_hindi').notNull().default(true),
  supportsOfflineDownload: boolean('supports_offline_download').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const anime = pgTable(
  'anime',
  {
    id: serial('id').primaryKey(),
    externalId: text('external_id').notNull().unique(),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    altTitle: text('alt_title'),
    synopsis: text('synopsis').notNull().default(''),
    posterUrl: text('poster_url'),
    bannerUrl: text('banner_url'),
    studio: text('studio').notNull().default(''),
    releaseYear: integer('release_year'),
    contentRating: text('content_rating').notNull().default('TV-14'),
    mediaType: text('media_type').notNull().default('series'), // 'series' | 'movie'
    format: text('format').notNull().default('TV'),
    status: text('status').notNull().default('RELEASING'),
    episodesCount: integer('episodes_count').default(0),
    durationMinutes: integer('duration_minutes').default(24),
    score: real('score').default(0),
    languages: text('languages').notNull().default('Japanese, English'),
    subtitlesAvailable: text('subtitles_available').notNull().default('English'),
    isFeatured: boolean('is_featured').notNull().default(false),
    isPublished: boolean('is_published').notNull().default(true),
    isFreeTier: boolean('is_free_tier').notNull().default(true),
    sourceProvider: text('source_provider').notNull().default('anaya'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('anime_title_idx').on(table.title),
    index('anime_year_idx').on(table.releaseYear),
    index('anime_published_idx').on(table.isPublished),
  ],
);

export const genres = pgTable('genres', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  slug: text('slug').notNull().unique(),
});

export const animeGenres = pgTable(
  'anime_genres',
  {
    id: serial('id').primaryKey(),
    animeId: integer('anime_id')
      .notNull()
      .references(() => anime.id, {onDelete: 'cascade'}),
    genreId: integer('genre_id')
      .notNull()
      .references(() => genres.id, {onDelete: 'cascade'}),
  },
  (table) => [uniqueIndex('anime_genres_pair_idx').on(table.animeId, table.genreId)],
);

export const seasons = pgTable(
  'seasons',
  {
    id: serial('id').primaryKey(),
    animeId: integer('anime_id')
      .notNull()
      .references(() => anime.id, {onDelete: 'cascade'}),
    seasonNumber: integer('season_number').notNull().default(1),
    label: text('label').notNull().default('S1'),
    title: text('title').notNull(),
    episodesCount: integer('episodes_count').notNull().default(0),
    releaseYear: integer('release_year'),
  },
  (table) => [uniqueIndex('seasons_anime_num_idx').on(table.animeId, table.seasonNumber)],
);

export const episodes = pgTable(
  'episodes',
  {
    id: serial('id').primaryKey(),
    animeId: integer('anime_id')
      .notNull()
      .references(() => anime.id, {onDelete: 'cascade'}),
    seasonId: integer('season_id').references(() => seasons.id, {onDelete: 'set null'}),
    episodeNumber: integer('episode_number').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    thumbnailUrl: text('thumbnail_url'),
    durationSeconds: integer('duration_seconds').notNull().default(1440),
    releaseDate: text('release_date'),
    isAvailable: boolean('is_available').notNull().default(true),
    streamUrl: text('stream_url'),
    providerId: integer('provider_id').references(() => streamingProviders.id, {onDelete: 'set null'}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('episodes_anime_ep_idx').on(table.animeId, table.episodeNumber)],
);

export const subtitles = pgTable('subtitles', {
  id: serial('id').primaryKey(),
  episodeId: integer('episode_id')
    .notNull()
    .references(() => episodes.id, {onDelete: 'cascade'}),
  languageCode: text('language_code').notNull().default('en'),
  languageLabel: text('language_label').notNull().default('English'),
  trackUrl: text('track_url').notNull(),
  isDefault: boolean('is_default').notNull().default(false),
});

export const contentLicences = pgTable('content_licences', {
  id: serial('id').primaryKey(),
  animeId: integer('anime_id')
    .notNull()
    .references(() => anime.id, {onDelete: 'cascade'}),
  providerId: integer('provider_id')
    .notNull()
    .references(() => streamingProviders.id, {onDelete: 'cascade'}),
  licenceType: text('licence_type').notNull().default('free_ad_supported'), // 'free_ad_supported' | 'licensed_embed' | 'partner_direct'
  regionScope: text('region_scope').notNull().default('GLOBAL'),
  allowOfflineDownload: boolean('allow_offline_download').notNull().default(false),
  status: text('status').notNull().default('active'), // 'active' | 'pending' | 'expired'
  expiresAt: timestamp('expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const watchlist = pgTable(
  'watchlist',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, {onDelete: 'cascade'}),
    animeExternalId: text('anime_external_id').notNull(),
    title: text('title').notNull(),
    posterUrl: text('poster_url'),
    mediaType: text('media_type').notNull().default('series'),
    status: text('status').notNull().default('plan_to_watch'), // 'watchlist' | 'watching' | 'completed' | 'plan_to_watch' | 'favourite'
    isFavourite: boolean('is_favourite').notNull().default(false),
    episodesTotal: integer('episodes_total').default(0),
    year: integer('year'),
    score: real('score').default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('watchlist_user_anime_idx').on(table.userId, table.animeExternalId),
    index('watchlist_user_status_idx').on(table.userId, table.status),
  ],
);

export const watchHistory = pgTable(
  'watch_history',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, {onDelete: 'cascade'}),
    animeExternalId: text('anime_external_id').notNull(),
    title: text('title').notNull(),
    posterUrl: text('poster_url'),
    seasonNumber: integer('season_number').notNull().default(1),
    episodeNumber: integer('episode_number').notNull().default(1),
    episodeTitle: text('episode_title').notNull().default('Episode 1'),
    positionSeconds: integer('position_seconds').notNull().default(0),
    durationSeconds: integer('duration_seconds').notNull().default(1440),
    subOrDub: text('sub_or_dub').notNull().default('sub'),
    completed: boolean('completed').notNull().default(false),
    watchedAt: timestamp('watched_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('watch_history_user_anime_ep_idx').on(
      table.userId,
      table.animeExternalId,
      table.episodeNumber,
    ),
    index('watch_history_user_recent_idx').on(table.userId, table.watchedAt),
  ],
);

export const ratings = pgTable(
  'ratings',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, {onDelete: 'cascade'}),
    animeExternalId: text('anime_external_id').notNull(),
    score: integer('score').notNull(), // 1..10
    review: text('review').notNull().default(''),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('ratings_user_anime_idx').on(table.userId, table.animeExternalId)],
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id, {onDelete: 'cascade'}), // null = global announcement
    category: text('category').notNull().default('episode'), // 'episode' | 'followed' | 'announcement' | 'account'
    title: text('title').notNull(),
    body: text('body').notNull(),
    targetPath: text('target_path'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_user_idx').on(table.userId, table.createdAt)],
);

export const downloads = pgTable(
  'downloads',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, {onDelete: 'cascade'}),
    animeExternalId: text('anime_external_id').notNull(),
    title: text('title').notNull(),
    posterUrl: text('poster_url'),
    episodeNumber: integer('episode_number').notNull().default(1),
    episodeTitle: text('episode_title').notNull().default('Episode 1'),
    quality: text('quality').notNull().default('720p'),
    language: text('language').notNull().default('sub'),
    sizeMb: integer('size_mb').notNull().default(240),
    progressPct: integer('progress_pct').notNull().default(0),
    status: text('status').notNull().default('queued'), // 'queued' | 'downloading' | 'completed' | 'restricted'
    licensePermitted: boolean('license_permitted').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('downloads_user_anime_ep_idx').on(table.userId, table.animeExternalId, table.episodeNumber)],
);
