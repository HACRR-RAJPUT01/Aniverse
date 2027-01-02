import {z} from 'zod';

export type AdminRole = 'user' | 'moderator' | 'admin' | 'super_admin';

/**
 * Grant ADMIN_EMAILS bootstrap role ONLY when Firebase confirms email_verified === true.
 */
export function shouldBootstrapAdmin(
  email: string,
  emailVerified: unknown,
  configuredAdmins: Set<string>,
): boolean {
  if (emailVerified !== true) return false;
  const normalized = email.trim().toLowerCase();
  return Boolean(normalized) && configuredAdmins.has(normalized);
}

/**
 * When a Firebase account is recreated (new uid, same email), allow re-binding
 * the existing DB user row ONLY when the incoming Firebase token has a verified email.
 */
export function canRelinkRecreatedAccount(incomingEmailVerified: unknown): boolean {
  return incomingEmailVerified === true;
}

/**
 * Distinguish transient/connection database errors from authentication token failures.
 */
export function isDatabaseConnectionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as {code?: unknown; message?: unknown; cause?: {code?: unknown}};
  const code = typeof record.code === 'string' ? record.code : typeof record.cause?.code === 'string' ? record.cause.code : '';
  const message = typeof record.message === 'string' ? record.message : '';
  const dbCodes = new Set([
    'ECONNREFUSED',
    'ECONNRESET',
    'ETIMEDOUT',
    'ENOTFOUND',
    '57P01', // admin_shutdown
    '57P02', // crash_shutdown
    '57P03', // cannot_connect_now
    '08000', // connection_exception
    '08001', // sqlclient_unable_to_establish_sqlconnection
    '08003', // connection_does_not_exist
    '08006', // connection_failure
    '53300', // too_many_connections
  ]);
  if (dbCodes.has(code)) return true;
  return /connection terminated|ECONNREFUSED|timeout expired|too many clients|could not connect/i.test(message);
}

const ROLE_RANK: Record<string, number> = {
  user: 0,
  moderator: 1,
  admin: 2,
  super_admin: 3,
};

export interface AdminUserUpdateCheckInput {
  actorId: number;
  actorRole: string;
  targetId: number;
  targetRole: string;
  nextRole?: string;
  nextSuspended?: boolean;
}

export function checkAdminUserUpdate(input: AdminUserUpdateCheckInput): {allowed: true} | {allowed: false; status: number; error: string} {
  const {actorId, actorRole, targetId, targetRole, nextRole, nextSuspended} = input;
  const isSelf = actorId === targetId;

  if (isSelf && nextSuspended === true) {
    return {allowed: false, status: 400, error: 'You cannot suspend your own account.'};
  }

  if (isSelf && nextRole && (ROLE_RANK[nextRole] ?? 0) < (ROLE_RANK[actorRole] ?? 0)) {
    return {allowed: false, status: 403, error: 'You cannot demote your own role.'};
  }

  if (targetRole === 'super_admin') {
    if (nextRole && nextRole !== 'super_admin') {
      return {allowed: false, status: 403, error: 'Super administrators cannot be demoted.'};
    }
    if (nextSuspended === true && actorRole !== 'super_admin') {
      return {allowed: false, status: 403, error: 'Only a super administrator can suspend another super administrator.'};
    }
  }

  return {allowed: true};
}

/**
 * Create schema (defaults allowed for new records).
 */
export const adminAnimeCreateSchema = z.object({
  title: z.string().min(1).max(200),
  altTitle: z.string().max(200).nullable().optional(),
  synopsis: z.string().max(3000).default(''),
  posterUrl: z.string().max(1000).nullable().optional(),
  bannerUrl: z.string().max(1000).nullable().optional(),
  studio: z.string().max(120).default(''),
  releaseYear: z.number().int().min(1950).max(2100).nullable().optional(),
  contentRating: z.string().max(20).default('TV-14'),
  mediaType: z.enum(['series', 'movie']).default('series'),
  format: z.string().max(20).default('TV'),
  status: z.string().max(30).default('RELEASING'),
  episodesCount: z.number().int().min(0).max(5000).default(12),
  durationMinutes: z.number().int().min(1).max(600).default(24),
  score: z.number().min(0).max(10).default(8.0),
  languages: z.string().max(200).default('Japanese, English'),
  subtitlesAvailable: z.string().max(200).default('English'),
  isFeatured: z.boolean().default(false),
  isPublished: z.boolean().default(true),
  isFreeTier: z.boolean().default(true),
});

/**
 * Separate PATCH update schema with ZERO .default() calls so omitted fields
 * are never overwritten (Zod 4 applies .default() even after .partial()).
 */
export const adminAnimeUpdateSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  altTitle: z.string().max(200).nullable().optional(),
  synopsis: z.string().max(3000).optional(),
  posterUrl: z.string().max(1000).nullable().optional(),
  bannerUrl: z.string().max(1000).nullable().optional(),
  studio: z.string().max(120).optional(),
  releaseYear: z.number().int().min(1950).max(2100).nullable().optional(),
  contentRating: z.string().max(20).optional(),
  mediaType: z.enum(['series', 'movie']).optional(),
  format: z.string().max(20).optional(),
  status: z.string().max(30).optional(),
  episodesCount: z.number().int().min(0).max(5000).optional(),
  durationMinutes: z.number().int().min(1).max(600).optional(),
  score: z.number().min(0).max(10).optional(),
  languages: z.string().max(200).optional(),
  subtitlesAvailable: z.string().max(200).optional(),
  isFeatured: z.boolean().optional(),
  isPublished: z.boolean().optional(),
  isFreeTier: z.boolean().optional(),
});

export function stripUndefinedFields<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Partial<T> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k as keyof T] = v as T[keyof T];
    }
  }
  return out;
}

export function buildCspDirectives(options: {isProduction: boolean; allowPreviewIframe?: boolean}) {
  const frameAncestors =
    options.isProduction && !options.allowPreviewIframe
      ? ["'self'"]
      : ["'self'", 'https://aistudio.google.com', 'https://*.google.com', 'https://*.googleusercontent.com', 'https://*.run.app'];

  return {
    defaultSrc: ["'self'"],
    baseUri: ["'self'"],
    objectSrc: ["'none'"],
    formAction: ["'self'"],
    frameAncestors,
    scriptSrc: [
      "'self'",
      // Vite injects inline preamble in dev; allow unsafe-inline only outside strict prod if needed
      ...(options.isProduction ? [] : ["'unsafe-inline'", "'unsafe-eval'"]),
      'https://apis.google.com',
      'https://www.gstatic.com',
    ],
    styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
    imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
    mediaSrc: ["'self'", 'blob:', 'https:'],
    connectSrc: [
      "'self'",
      ...(options.isProduction ? [] : ['ws:', 'wss:']),
      'https://identitytoolkit.googleapis.com',
      'https://securetoken.googleapis.com',
      'https://www.googleapis.com',
      'https://*.firebaseio.com',
      'https://*.googleapis.com',
      'https:',
    ],
    frameSrc: [
      "'self'",
      'https://shonen.to',
      'https://vidsrc.su',
      'https://vidnest.org',
      'https://vidlink.pro',
      'https://vidfast.vc',
      'https://blakiteapi.xyz',
      'https://www.youtube.com',
      'https://www.youtube-nocookie.com',
      'https://accounts.google.com',
      'https://*.firebaseapp.com',
    ],
    workerSrc: ["'self'", 'blob:'],
    upgradeInsecureRequests: options.isProduction ? [] : null,
  };
}
