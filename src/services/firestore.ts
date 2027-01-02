import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {User as FirebaseUser} from 'firebase/auth';
import {ADMIN_EMAIL, db, handleFirestoreError, OperationType} from '../lib/firebase';
import type {
  AdminAnimeRow,
  AdminOverview,
  AdminUserRow,
  AnimeDetail,
  AnimeSummary,
  DownloadItem,
  LibraryStatus,
  MediaType,
  NotificationItem,
  StreamingProviderItem,
  SubOrDub,
  UserProfile,
  WatchHistoryItem,
  WatchlistItem,
} from '../types/aniverse';
import {sanitizeHttpUrl, slugify, synthesizeEpisodes} from '../utils/catalog';

/** Sanitizes any external ID (e.g. `al:21`, `custom:one-piece`) into a valid Firestore doc ID (`^[a-zA-Z0-9_-]{1,128}$`). */
export function toFirestoreDocId(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/:/g, '__')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  const id = cleaned || 'item';
  return id.slice(0, 128);
}

function isoFromTimestamp(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function clampStr(val: string | null | undefined, max: number, fallback = ''): string {
  const s = (val ?? fallback).trim();
  return s.slice(0, max);
}

function safeOptionalUrl(val: string | null | undefined): string | null {
  const clean = sanitizeHttpUrl(val ?? null);
  return clean ? clean.slice(0, 1000) : null;
}

function clampInt(val: number | null | undefined, min: number, max: number, fallback: number): number {
  if (val === null || val === undefined || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, Math.round(val)));
}

function clampOptionalInt(val: number | null | undefined, min: number, max: number): number | null {
  if (val === null || val === undefined || !Number.isFinite(val)) return null;
  return Math.min(max, Math.max(min, Math.round(val)));
}

function clampOptionalNum(val: number | null | undefined, min: number, max: number): number | null {
  if (val === null || val === undefined || !Number.isFinite(val)) return null;
  return Math.min(max, Math.max(min, val));
}

export async function checkIsAdmin(user: FirebaseUser | null): Promise<boolean> {
  if (!user) return false;
  if (user.email?.toLowerCase() === ADMIN_EMAIL && user.emailVerified) {
    return true;
  }
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function ensureAndGetUserProfile(
  user: FirebaseUser,
  initialUsername?: string,
): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const isAdmin = await checkIsAdmin(user);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const displayName = clampStr(
        initialUsername ?? user.displayName ?? user.email?.split('@')[0] ?? 'Otaku',
        60,
        'Otaku',
      );
      const payload: Record<string, unknown> = {
        uid: user.uid,
        email: clampStr(user.email ?? `${user.uid}@aniverse.local`, 254),
        username: displayName,
        bio: '',
        preferredLanguage: 'sub' as SubOrDub,
        preferredQuality: 'auto',
        autoplayNext: true,
        notifyNewEpisodes: true,
        notifyFollowedUpdates: true,
        notifyAnnouncements: true,
        notifyAccount: true,
        isSuspended: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const safeAvatar = safeOptionalUrl(user.photoURL);
      if (safeAvatar) payload['avatarUrl'] = safeAvatar;

      await setDoc(ref, payload);
      return {
        id: user.uid,
        uid: user.uid,
        email: String(payload['email']),
        username: displayName,
        avatarUrl: safeAvatar,
        role: isAdmin ? 'admin' : 'user',
        bio: '',
        preferredLanguage: 'sub',
        preferredQuality: 'auto',
        autoplayNext: true,
        notifyNewEpisodes: true,
        notifyFollowedUpdates: true,
        notifyAnnouncements: true,
        notifyAccount: true,
        isSuspended: false,
      };
    }

    const d = snap.data();
    return {
      id: user.uid,
      uid: user.uid,
      email: String(d['email'] ?? user.email ?? ''),
      username: String(d['username'] ?? user.displayName ?? 'Otaku'),
      avatarUrl: safeOptionalUrl(typeof d['avatarUrl'] === 'string' ? d['avatarUrl'] : user.photoURL),
      role: isAdmin ? 'admin' : 'user',
      bio: String(d['bio'] ?? ''),
      preferredLanguage:
        d['preferredLanguage'] === 'dub' || d['preferredLanguage'] === 'hindi'
          ? d['preferredLanguage']
          : 'sub',
      preferredQuality:
        d['preferredQuality'] === '1080p' ||
        d['preferredQuality'] === '720p' ||
        d['preferredQuality'] === '480p'
          ? d['preferredQuality']
          : 'auto',
      autoplayNext: Boolean(d['autoplayNext'] ?? true),
      notifyNewEpisodes: Boolean(d['notifyNewEpisodes'] ?? true),
      notifyFollowedUpdates: Boolean(d['notifyFollowedUpdates'] ?? true),
      notifyAnnouncements: Boolean(d['notifyAnnouncements'] ?? true),
      notifyAccount: Boolean(d['notifyAccount'] ?? true),
      isSuspended: Boolean(d['isSuspended'] ?? false),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function updateUserProfilePrefs(
  uid: string,
  patch: Partial<{
    username: string;
    bio: string;
    preferredLanguage: SubOrDub;
    preferredQuality: 'auto' | '1080p' | '720p' | '480p';
    autoplayNext: boolean;
    notifyNewEpisodes: boolean;
    notifyFollowedUpdates: boolean;
    notifyAnnouncements: boolean;
    notifyAccount: boolean;
  }>,
): Promise<void> {
  const path = `users/${uid}`;
  const clean: Record<string, unknown> = {updatedAt: serverTimestamp()};
  if (patch.username !== undefined) {
    const trimmed = clampStr(patch.username, 60);
    if (trimmed.length >= 1) clean['username'] = trimmed;
  }
  if (patch.bio !== undefined) clean['bio'] = clampStr(patch.bio, 280);
  if (patch.preferredLanguage !== undefined) clean['preferredLanguage'] = patch.preferredLanguage;
  if (patch.preferredQuality !== undefined) clean['preferredQuality'] = patch.preferredQuality;
  if (patch.autoplayNext !== undefined) clean['autoplayNext'] = Boolean(patch.autoplayNext);
  if (patch.notifyNewEpisodes !== undefined) clean['notifyNewEpisodes'] = Boolean(patch.notifyNewEpisodes);
  if (patch.notifyFollowedUpdates !== undefined) clean['notifyFollowedUpdates'] = Boolean(patch.notifyFollowedUpdates);
  if (patch.notifyAnnouncements !== undefined) clean['notifyAnnouncements'] = Boolean(patch.notifyAnnouncements);
  if (patch.notifyAccount !== undefined) clean['notifyAccount'] = Boolean(patch.notifyAccount);

  try {
    await updateDoc(doc(db, 'users', uid), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ===== Library =====

export async function getUserLibrary(uid: string): Promise<WatchlistItem[]> {
  const path = `users/${uid}/library`;
  try {
    const q = query(collection(db, 'users', uid, 'library'), orderBy('updatedAt', 'desc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        animeExternalId: String(d['animeExternalId'] ?? docSnap.id),
        title: String(d['title'] ?? ''),
        posterUrl: safeOptionalUrl(d['posterUrl'] as string | null),
        mediaType: d['mediaType'] === 'movie' ? 'movie' : 'series',
        status: (d['status'] ?? 'watchlist') as LibraryStatus,
        isFavourite: Boolean(d['isFavourite'] ?? false),
        episodesTotal: typeof d['episodesTotal'] === 'number' ? d['episodesTotal'] : null,
        year: typeof d['year'] === 'number' ? d['year'] : null,
        score: typeof d['score'] === 'number' ? d['score'] : null,
        updatedAt: isoFromTimestamp(d['updatedAt']),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function upsertLibraryEntry(
  uid: string,
  payload: {
    animeExternalId: string;
    title: string;
    posterUrl: string | null;
    mediaType: MediaType;
    status: LibraryStatus;
    isFavourite?: boolean;
    episodesTotal?: number | null;
    year?: number | null;
    score?: number | null;
  },
): Promise<WatchlistItem> {
  const docId = toFirestoreDocId(payload.animeExternalId);
  const path = `users/${uid}/library/${docId}`;
  const safePoster = safeOptionalUrl(payload.posterUrl);
  const docData: Record<string, unknown> = {
    animeExternalId: clampStr(payload.animeExternalId, 128),
    title: clampStr(payload.title, 200, 'Untitled'),
    posterUrl: safePoster,
    mediaType: payload.mediaType === 'movie' ? 'movie' : 'series',
    status: payload.status,
    isFavourite: payload.isFavourite ?? payload.status === 'favourite',
    episodesTotal: clampOptionalInt(payload.episodesTotal, 0, 5000),
    year: clampOptionalInt(payload.year, 1900, 2100),
    score: clampOptionalNum(payload.score, 0, 100),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'library', docId), docData);
    return {
      id: docId,
      animeExternalId: String(docData['animeExternalId']),
      title: String(docData['title']),
      posterUrl: safePoster,
      mediaType: docData['mediaType'] as MediaType,
      status: docData['status'] as LibraryStatus,
      isFavourite: Boolean(docData['isFavourite']),
      episodesTotal: docData['episodesTotal'] as number | null,
      year: docData['year'] as number | null,
      score: docData['score'] as number | null,
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteLibraryEntry(uid: string, animeExternalId: string): Promise<void> {
  const docId = toFirestoreDocId(animeExternalId);
  const path = `users/${uid}/library/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'library', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ===== Watch History =====

export async function getUserHistory(uid: string): Promise<WatchHistoryItem[]> {
  const path = `users/${uid}/history`;
  try {
    const q = query(collection(db, 'users', uid, 'history'), orderBy('watchedAt', 'desc'), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        animeExternalId: String(d['animeExternalId'] ?? ''),
        title: String(d['title'] ?? ''),
        posterUrl: safeOptionalUrl(d['posterUrl'] as string | null),
        seasonNumber: clampInt(d['seasonNumber'] as number, 1, 50, 1),
        episodeNumber: clampInt(d['episodeNumber'] as number, 1, 5000, 1),
        episodeTitle: String(d['episodeTitle'] ?? `Episode ${d['episodeNumber'] ?? 1}`),
        positionSeconds: clampInt(d['positionSeconds'] as number, 0, 86400, 0),
        durationSeconds: clampInt(d['durationSeconds'] as number, 1, 86400, 1440),
        subOrDub:
          d['subOrDub'] === 'dub' || d['subOrDub'] === 'hindi' ? d['subOrDub'] : 'sub',
        completed: Boolean(d['completed'] ?? false),
        watchedAt: isoFromTimestamp(d['watchedAt']),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function upsertWatchHistoryEntry(
  uid: string,
  payload: {
    animeExternalId: string;
    title: string;
    posterUrl: string | null;
    seasonNumber?: number;
    episodeNumber: number;
    episodeTitle: string;
    positionSeconds: number;
    durationSeconds: number;
    subOrDub: SubOrDub;
    completed?: boolean;
  },
): Promise<WatchHistoryItem> {
  const season = clampInt(payload.seasonNumber, 1, 50, 1);
  const ep = clampInt(payload.episodeNumber, 1, 5000, 1);
  const docId = toFirestoreDocId(`${payload.animeExternalId}_s${season}_e${ep}`);
  const path = `users/${uid}/history/${docId}`;
  const dur = clampInt(payload.durationSeconds, 1, 86400, 1440);
  const pos = clampInt(payload.positionSeconds, 0, dur, 0);
  const completed = payload.completed ?? pos / Math.max(1, dur) >= 0.9;
  const safePoster = safeOptionalUrl(payload.posterUrl);

  const docData: Record<string, unknown> = {
    animeExternalId: clampStr(payload.animeExternalId, 128),
    title: clampStr(payload.title, 200, 'Untitled'),
    posterUrl: safePoster,
    seasonNumber: season,
    episodeNumber: ep,
    episodeTitle: clampStr(payload.episodeTitle, 200, `Episode ${ep}`),
    positionSeconds: pos,
    durationSeconds: dur,
    subOrDub: payload.subOrDub,
    completed,
    watchedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'history', docId), docData);
    return {
      id: docId,
      animeExternalId: String(docData['animeExternalId']),
      title: String(docData['title']),
      posterUrl: safePoster,
      seasonNumber: season,
      episodeNumber: ep,
      episodeTitle: String(docData['episodeTitle']),
      positionSeconds: pos,
      durationSeconds: dur,
      subOrDub: payload.subOrDub,
      completed,
      watchedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ===== Downloads =====

export async function getUserDownloads(uid: string): Promise<DownloadItem[]> {
  const path = `users/${uid}/downloads`;
  try {
    const q = query(collection(db, 'users', uid, 'downloads'), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        animeExternalId: String(d['animeExternalId'] ?? ''),
        title: String(d['title'] ?? ''),
        posterUrl: safeOptionalUrl(d['posterUrl'] as string | null),
        episodeNumber: clampInt(d['episodeNumber'] as number, 1, 5000, 1),
        episodeTitle: String(d['episodeTitle'] ?? `Episode ${d['episodeNumber'] ?? 1}`),
        quality: d['quality'] === '1080p' || d['quality'] === '480p' ? d['quality'] : '720p',
        language: d['language'] === 'dub' || d['language'] === 'hindi' ? d['language'] : 'sub',
        sizeMb: clampInt(d['sizeMb'] as number, 0, 10000, 0),
        progressPct: clampInt(d['progressPct'] as number, 0, 100, 0),
        status: (d['status'] ?? 'restricted') as DownloadItem['status'],
        licensePermitted: Boolean(d['licensePermitted'] ?? false),
        createdAt: isoFromTimestamp(d['createdAt']),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function upsertDownloadEntry(
  uid: string,
  payload: {
    animeExternalId: string;
    title: string;
    posterUrl: string | null;
    episodeNumber: number;
    episodeTitle: string;
    quality: '480p' | '720p' | '1080p';
    language: SubOrDub;
  },
): Promise<DownloadItem> {
  const ep = clampInt(payload.episodeNumber, 1, 5000, 1);
  const docId = toFirestoreDocId(`${payload.animeExternalId}_e${ep}`);
  const path = `users/${uid}/downloads/${docId}`;
  const isPermitted = payload.animeExternalId.startsWith('custom:');
  const sizeMb = isPermitted
    ? payload.quality === '1080p'
      ? 420
      : payload.quality === '720p'
        ? 240
        : 120
    : 0;
  const safePoster = safeOptionalUrl(payload.posterUrl);
  const docData: Record<string, unknown> = {
    animeExternalId: clampStr(payload.animeExternalId, 128),
    title: clampStr(payload.title, 200, 'Untitled'),
    posterUrl: safePoster,
    episodeNumber: ep,
    episodeTitle: clampStr(payload.episodeTitle, 200, `Episode ${ep}`),
    quality: payload.quality,
    language: payload.language,
    sizeMb,
    progressPct: 0,
    status: isPermitted ? 'queued' : 'restricted',
    licensePermitted: isPermitted,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'downloads', docId), docData);
    return {
      id: docId,
      animeExternalId: String(docData['animeExternalId']),
      title: String(docData['title']),
      posterUrl: safePoster,
      episodeNumber: ep,
      episodeTitle: String(docData['episodeTitle']),
      quality: payload.quality,
      language: payload.language,
      sizeMb,
      progressPct: 0,
      status: isPermitted ? 'queued' : 'restricted',
      licensePermitted: isPermitted,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteDownloadEntry(uid: string, docId: string): Promise<void> {
  const path = `users/${uid}/downloads/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'downloads', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ===== Ratings =====

export async function getUserRatingForAnime(uid: string, animeExternalId: string): Promise<number | null> {
  const docId = toFirestoreDocId(animeExternalId);
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'ratings', docId));
    if (!snap.exists()) return null;
    const score = snap.data()['score'];
    return typeof score === 'number' ? score : null;
  } catch {
    return null;
  }
}

export async function upsertUserRating(
  uid: string,
  animeExternalId: string,
  score: number,
  review = '',
): Promise<void> {
  const docId = toFirestoreDocId(animeExternalId);
  const path = `users/${uid}/ratings/${docId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'ratings', docId), {
      animeExternalId: clampStr(animeExternalId, 128),
      score: clampInt(score, 1, 10, 8),
      review: clampStr(review, 600),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ===== Announcements & Notification Read Receipts =====

export async function getNotificationsFeed(uid?: string): Promise<NotificationItem[]> {
  const path = 'announcements';
  try {
    const q = query(
      collection(db, 'announcements'),
      where('isGlobal', '==', true),
      orderBy('createdAt', 'desc'),
      limit(30),
    );
    const snap = await getDocs(q);
    let readIds = new Set<string>();
    if (uid) {
      const readSnap = await getDocs(
        query(collection(db, 'users', uid, 'notificationReads'), limit(100)),
      ).catch(() => null);
      if (readSnap) {
        readIds = new Set(readSnap.docs.map((d) => d.id));
      }
    }
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        category: (d['category'] ?? 'announcement') as NotificationItem['category'],
        title: String(d['title'] ?? ''),
        body: String(d['body'] ?? ''),
        targetPath: typeof d['targetPath'] === 'string' ? d['targetPath'] : null,
        isRead: readIds.has(docSnap.id),
        isGlobal: Boolean(d['isGlobal'] ?? true),
        createdAt: isoFromTimestamp(d['createdAt']),
      };
    });
  } catch (err) {
    console.warn('Could not load announcements:', err);
    return [];
  }
}

export async function markNotificationRead(uid: string, notifId: string): Promise<void> {
  const safeId = toFirestoreDocId(notifId);
  const path = `users/${uid}/notificationReads/${safeId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'notificationReads', safeId), {
      notificationId: safeId,
      readAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ===== Public Vault Catalog Helpers (custom titles + direct stream overrides) =====

function mapCatalogRow(docId: string, d: Record<string, unknown>): AdminAnimeRow {
  return {
    id: docId,
    externalId: String(d['externalId'] ?? docId),
    slug: String(d['slug'] ?? docId),
    title: String(d['title'] ?? ''),
    altTitle: typeof d['altTitle'] === 'string' ? d['altTitle'] : null,
    synopsis: String(d['synopsis'] ?? ''),
    posterUrl: safeOptionalUrl(d['posterUrl'] as string | null),
    bannerUrl: safeOptionalUrl(d['bannerUrl'] as string | null),
    studio: String(d['studio'] ?? ''),
    releaseYear: typeof d['releaseYear'] === 'number' ? d['releaseYear'] : null,
    contentRating: String(d['contentRating'] ?? 'TV-14'),
    mediaType: d['mediaType'] === 'movie' ? 'movie' : 'series',
    format: String(d['format'] ?? 'TV'),
    status: String(d['status'] ?? 'RELEASING'),
    episodesCount: typeof d['episodesCount'] === 'number' ? d['episodesCount'] : null,
    durationMinutes: typeof d['durationMinutes'] === 'number' ? d['durationMinutes'] : null,
    score: typeof d['score'] === 'number' ? d['score'] : null,
    languages: String(d['languages'] ?? 'Sub · Dub'),
    subtitlesAvailable: String(d['subtitlesAvailable'] ?? 'English'),
    isFeatured: Boolean(d['isFeatured'] ?? false),
    isPublished: Boolean(d['isPublished'] ?? true),
    isFreeTier: Boolean(d['isFreeTier'] ?? true),
    sourceProvider: typeof d['sourceProvider'] === 'string' ? d['sourceProvider'] : 'custom',
    updatedAt: isoFromTimestamp(d['updatedAt']),
  };
}

export async function getVaultCatalogDetail(externalId: string): Promise<AnimeDetail | null> {
  const docId = toFirestoreDocId(externalId);
  try {
    const snap = await getDoc(doc(db, 'catalog', docId));
    if (!snap.exists()) return null;
    const row = mapCatalogRow(snap.id, snap.data());
    if (!row.isPublished) return null;

    const epSnap = await getDocs(
      query(
        collection(db, 'catalog', docId, 'episodes'),
        where('isAvailable', '==', true),
        orderBy('episodeNumber', 'asc'),
        limit(200),
      ),
    ).catch(() => null);

    const storedEps =
      epSnap && !epSnap.empty
        ? epSnap.docs.map((epDoc) => {
            const e = epDoc.data();
            return {
              number: clampInt(e['episodeNumber'] as number, 1, 5000, 1),
              seasonNumber: 1,
              title: String(e['title'] ?? `Episode ${e['episodeNumber']}`),
              description: String(e['description'] ?? ''),
              thumbnailUrl: row.bannerUrl ?? row.posterUrl,
              durationSeconds: clampInt(e['durationSeconds'] as number, 60, 20000, 1440),
              releaseDate: typeof e['releaseDate'] === 'string' ? e['releaseDate'] : null,
              isAvailable: true,
              directStreamUrl: safeOptionalUrl(e['streamUrl'] as string | null),
            };
          })
        : synthesizeEpisodes(row.episodesCount, row.durationMinutes, row.bannerUrl ?? row.posterUrl, row.mediaType);

    return {
      id: row.externalId,
      title: row.title,
      titleJapanese: row.altTitle,
      posterUrl: row.posterUrl,
      bannerUrl: row.bannerUrl,
      synopsis: row.synopsis,
      genres: row.format ? [row.format] : [],
      format: row.format,
      mediaType: row.mediaType,
      year: row.releaseYear,
      score: row.score,
      status: row.status,
      episodesCount: row.episodesCount,
      durationMinutes: row.durationMinutes,
      languages: row.languages,
      sourceKind: row.sourceProvider === 'anaya-cinema' ? 'cinema' : row.sourceProvider === 'anaya' ? 'anime' : 'custom',
      studios: row.studio ? [row.studio] : [],
      contentRating: row.contentRating,
      availableSubtitles: row.subtitlesAvailable.split(',').map((s) => s.trim()).filter(Boolean),
      recommendations: [],
      relations: [],
      seasons: [
        {
          id: row.externalId,
          seasonNumber: 1,
          label: 'S1',
          title: row.title,
          episodesCount: storedEps.length || row.episodesCount,
          year: row.releaseYear,
        },
      ],
      episodes: storedEps,
    };
  } catch {
    return null;
  }
}

export async function getVaultEpisodeStream(externalId: string, episodeNumber: number): Promise<string | null> {
  const animeKey = toFirestoreDocId(externalId);
  const epKey = `ep_${clampInt(episodeNumber, 1, 5000, 1)}`;
  try {
    const snap = await getDoc(doc(db, 'catalog', animeKey, 'episodes', epKey));
    if (!snap.exists()) return null;
    const d = snap.data();
    if (d['isAvailable'] === false) return null;
    return safeOptionalUrl(d['streamUrl'] as string | null);
  } catch {
    return null;
  }
}

// ===== Admin Operations (Firestore-native) =====

export async function getAdminOverviewStats(anayaConfigured: boolean): Promise<AdminOverview> {
  try {
    const [catalogCount, usersCount, suspendedCount, providersSnap] = await Promise.all([
      getCountFromServer(collection(db, 'catalog')).catch(() => null),
      getCountFromServer(collection(db, 'users')).catch(() => null),
      getCountFromServer(query(collection(db, 'users'), where('isSuspended', '==', true))).catch(() => null),
      getDocs(query(collection(db, 'providers'), limit(50))).catch(() => null),
    ]);
    const totalUsers = usersCount?.data().count ?? 0;
    const suspended = suspendedCount?.data().count ?? 0;
    const activeProviders = providersSnap
      ? providersSnap.docs.filter((d) => Boolean(d.data()['isActive'])).length
      : 0;
    return {
      totalUsers,
      activeUsers: Math.max(0, totalUsers - suspended),
      totalAnime: catalogCount?.data().count ?? 0,
      totalEpisodes: 0,
      directStreamsCount: 0,
      totalWatchEvents: 0,
      totalWatchlistEntries: 0,
      activeProviders,
      anayaConfigured,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'admin/overview');
  }
}

export async function listAdminCatalog(): Promise<AdminAnimeRow[]> {
  const path = 'catalog';
  try {
    const snap = await getDocs(
      query(collection(db, 'catalog'), orderBy('updatedAt', 'desc'), limit(150)),
    );
    return snap.docs.map((d) => mapCatalogRow(d.id, d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createAdminAnime(input: {
  title: string;
  synopsis?: string;
  studio?: string;
  releaseYear?: number | null;
  posterUrl?: string | null;
  bannerUrl?: string | null;
  mediaType?: MediaType;
  format?: string;
  episodesCount?: number | null;
  isFeatured?: boolean;
  isPublished?: boolean;
}): Promise<AdminAnimeRow> {
  const slug = `${slugify(input.title) || 'anime'}-${Date.now().toString(36)}`;
  const externalId = `custom:${slug}`;
  const docId = toFirestoreDocId(externalId);
  const path = `catalog/${docId}`;
  const docData: Record<string, unknown> = {
    externalId: clampStr(externalId, 128),
    slug: clampStr(slug, 160),
    title: clampStr(input.title, 200),
    altTitle: null,
    synopsis: clampStr(input.synopsis, 5000),
    posterUrl: safeOptionalUrl(input.posterUrl),
    bannerUrl: safeOptionalUrl(input.bannerUrl),
    studio: clampStr(input.studio, 160),
    releaseYear: clampOptionalInt(input.releaseYear, 1900, 2100),
    contentRating: 'TV-14',
    mediaType: input.mediaType === 'movie' ? 'movie' : 'series',
    format: clampStr(input.format ?? (input.mediaType === 'movie' ? 'MOVIE' : 'TV'), 40),
    status: 'RELEASING',
    episodesCount: clampOptionalInt(input.episodesCount ?? 12, 0, 5000),
    durationMinutes: input.mediaType === 'movie' ? 110 : 24,
    score: null,
    languages: 'Sub · Dub',
    subtitlesAvailable: 'English',
    isFeatured: Boolean(input.isFeatured ?? true),
    isPublished: Boolean(input.isPublished ?? true),
    isFreeTier: true,
    sourceProvider: 'custom',
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'catalog', docId), docData);
    return mapCatalogRow(docId, {...docData, updatedAt: new Date().toISOString()});
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateAdminAnime(
  docId: string,
  patch: Partial<{
    title: string;
    synopsis: string;
    studio: string;
    releaseYear: number | null;
    posterUrl: string | null;
    bannerUrl: string | null;
    episodesCount: number | null;
    isPublished: boolean;
    isFeatured: boolean;
  }>,
): Promise<void> {
  const path = `catalog/${docId}`;
  const clean: Record<string, unknown> = {updatedAt: serverTimestamp()};
  if (patch.title !== undefined) clean['title'] = clampStr(patch.title, 200);
  if (patch.synopsis !== undefined) clean['synopsis'] = clampStr(patch.synopsis, 5000);
  if (patch.studio !== undefined) clean['studio'] = clampStr(patch.studio, 160);
  if (patch.releaseYear !== undefined) clean['releaseYear'] = clampOptionalInt(patch.releaseYear, 1900, 2100);
  if (patch.posterUrl !== undefined) clean['posterUrl'] = safeOptionalUrl(patch.posterUrl);
  if (patch.bannerUrl !== undefined) clean['bannerUrl'] = safeOptionalUrl(patch.bannerUrl);
  if (patch.episodesCount !== undefined) clean['episodesCount'] = clampOptionalInt(patch.episodesCount, 0, 5000);
  if (patch.isPublished !== undefined) clean['isPublished'] = Boolean(patch.isPublished);
  if (patch.isFeatured !== undefined) clean['isFeatured'] = Boolean(patch.isFeatured);

  try {
    await updateDoc(doc(db, 'catalog', docId), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteAdminAnime(docId: string): Promise<void> {
  const path = `catalog/${docId}`;
  try {
    await deleteDoc(doc(db, 'catalog', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function listAdminEpisodes(animeDocId: string) {
  const path = `catalog/${animeDocId}/episodes`;
  try {
    const snap = await getDocs(
      query(collection(db, 'catalog', animeDocId, 'episodes'), orderBy('episodeNumber', 'asc'), limit(200)),
    );
    return snap.docs.map((epDoc) => {
      const e = epDoc.data();
      return {
        id: epDoc.id,
        episodeNumber: clampInt(e['episodeNumber'] as number, 1, 5000, 1),
        title: String(e['title'] ?? ''),
        streamUrl: safeOptionalUrl(e['streamUrl'] as string | null),
        durationSeconds: clampInt(e['durationSeconds'] as number, 60, 20000, 1440),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function upsertAdminEpisode(
  animeDocId: string,
  input: {
    episodeNumber: number;
    title: string;
    description?: string;
    streamUrl?: string | null;
    durationSeconds?: number;
    releaseDate?: string | null;
  },
): Promise<void> {
  const epNum = clampInt(input.episodeNumber, 1, 5000, 1);
  const epKey = `ep_${epNum}`;
  const path = `catalog/${animeDocId}/episodes/${epKey}`;
  try {
    await setDoc(doc(db, 'catalog', animeDocId, 'episodes', epKey), {
      episodeNumber: epNum,
      title: clampStr(input.title, 200, `Episode ${epNum}`),
      description: clampStr(input.description, 1000),
      streamUrl: safeOptionalUrl(input.streamUrl),
      durationSeconds: clampInt(input.durationSeconds, 60, 20000, 1440),
      releaseDate: input.releaseDate ? clampStr(input.releaseDate, 40) : null,
      isAvailable: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncSummariesToFirestore(items: AnimeSummary[], featuredIds: Set<string>): Promise<number> {
  if (items.length === 0) return 0;
  const unique = new Map<string, AnimeSummary>();
  for (const item of items) {
    if (item.id && !unique.has(item.id)) unique.set(item.id, item);
  }
  const list = Array.from(unique.values()).slice(0, 60);
  try {
    const batch = writeBatch(db);
    for (const item of list) {
      const docId = toFirestoreDocId(item.id);
      batch.set(
        doc(db, 'catalog', docId),
        {
          externalId: clampStr(item.id, 128),
          slug: clampStr(slugify(item.title) || docId, 160),
          title: clampStr(item.title, 200, 'Untitled'),
          altTitle: item.titleJapanese ? clampStr(item.titleJapanese, 200) : null,
          synopsis: clampStr(item.synopsis, 5000),
          posterUrl: safeOptionalUrl(item.posterUrl),
          bannerUrl: safeOptionalUrl(item.bannerUrl),
          studio: '',
          releaseYear: clampOptionalInt(item.year, 1900, 2100),
          contentRating: 'TV-14',
          mediaType: item.mediaType === 'movie' ? 'movie' : 'series',
          format: clampStr(item.format ?? (item.mediaType === 'movie' ? 'MOVIE' : 'TV'), 40),
          status: clampStr(item.status ?? 'RELEASING', 40),
          episodesCount: clampOptionalInt(item.episodesCount, 0, 5000),
          durationMinutes: clampOptionalInt(item.durationMinutes, 1, 600),
          score: clampOptionalNum(item.score, 0, 100),
          languages: clampStr(item.languages ?? 'Sub · Dub', 120),
          subtitlesAvailable: 'English',
          isFeatured: featuredIds.has(item.id),
          isPublished: true,
          isFreeTier: true,
          sourceProvider: item.sourceKind === 'cinema' ? 'anaya-cinema' : 'anaya',
          updatedAt: serverTimestamp(),
        },
        {merge: true},
      );
    }
    await batch.commit();
    return list.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'catalog/sync');
  }
}

export async function listAdminUsers(): Promise<AdminUserRow[]> {
  const path = 'users';
  try {
    const snap = await getDocs(
      query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(100)),
    );
    return snap.docs.map((d) => {
      const data = d.data();
      const email = String(data['email'] ?? '');
      return {
        id: d.id,
        uid: String(data['uid'] ?? d.id),
        email,
        username: String(data['username'] ?? ''),
        avatarUrl: safeOptionalUrl(data['avatarUrl'] as string | null),
        role: email.toLowerCase() === ADMIN_EMAIL ? 'admin' : 'user',
        isSuspended: Boolean(data['isSuspended'] ?? false),
        createdAt: isoFromTimestamp(data['createdAt']),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function setAdminUserSuspended(uid: string, isSuspended: boolean): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      isSuspended: Boolean(isSuspended),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

const DEFAULT_PROVIDERS: Array<Omit<StreamingProviderItem, 'id' | 'createdAt'>> = [
  {
    name: 'AniVerse Primary Stream (Shonen / HLS)',
    slug: 'primary-stream',
    providerType: 'iframe',
    baseUrl: 'https://shonen.to',
    supportsSub: true,
    supportsDub: true,
    supportsHindi: false,
    supportsOfflineDownload: false,
    isActive: true,
  },
  {
    name: 'ANAYA Catalog Gateway',
    slug: 'anaya-gateway',
    providerType: 'api',
    baseUrl: 'Server-side proxy',
    supportsSub: true,
    supportsDub: true,
    supportsHindi: true,
    supportsOfflineDownload: false,
    isActive: true,
  },
  {
    name: 'AniVerse Vault Direct (Custom MP4 / HLS)',
    slug: 'vault-direct',
    providerType: 'hls',
    baseUrl: 'Firestore Vault',
    supportsSub: true,
    supportsDub: true,
    supportsHindi: true,
    supportsOfflineDownload: true,
    isActive: true,
  },
];

export async function listAdminProviders(): Promise<StreamingProviderItem[]> {
  const path = 'providers';
  try {
    const snap = await getDocs(query(collection(db, 'providers'), limit(50)));
    if (snap.empty) {
      const batch = writeBatch(db);
      for (const p of DEFAULT_PROVIDERS) {
        batch.set(doc(db, 'providers', p.slug), {
          ...p,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      return DEFAULT_PROVIDERS.map((p) => ({
        ...p,
        id: p.slug,
        createdAt: new Date().toISOString(),
      }));
    }
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data['name'] ?? d.id),
        slug: String(data['slug'] ?? d.id),
        providerType: String(data['providerType'] ?? 'api'),
        baseUrl: String(data['baseUrl'] ?? ''),
        supportsSub: Boolean(data['supportsSub'] ?? true),
        supportsDub: Boolean(data['supportsDub'] ?? false),
        supportsHindi: Boolean(data['supportsHindi'] ?? false),
        supportsOfflineDownload: Boolean(data['supportsOfflineDownload'] ?? false),
        isActive: Boolean(data['isActive'] ?? true),
        createdAt: isoFromTimestamp(data['createdAt']),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateAdminProviderField(
  providerId: string,
  field: 'isActive' | 'supportsOfflineDownload' | 'supportsHindi' | 'supportsDub',
  value: boolean,
): Promise<void> {
  const path = `providers/${providerId}`;
  try {
    await updateDoc(doc(db, 'providers', providerId), {[field]: Boolean(value)});
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function publishAdminAnnouncement(
  title: string,
  body: string,
  targetPath = '/explore',
): Promise<void> {
  const docId = `ann_${Date.now().toString(36)}`;
  const path = `announcements/${docId}`;
  try {
    await setDoc(doc(db, 'announcements', docId), {
      category: 'announcement',
      title: clampStr(title, 140),
      body: clampStr(body, 500),
      targetPath: clampStr(targetPath, 120),
      isGlobal: true,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function exportFirestoreVaultBackup() {
  const catalog = await listAdminCatalog();
  return {
    exportedAt: new Date().toISOString(),
    storage: 'firebase-firestore',
    totalAnime: catalog.length,
    anime: catalog,
  };
}
