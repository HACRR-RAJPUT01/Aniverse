import type {NextFunction, Request, Response} from 'express';
import type {DecodedIdToken} from 'firebase-admin/auth';
import {eq, sql} from 'drizzle-orm';
import {adminAuth} from '../lib/firebase-admin.ts';
import {db} from '../db/index.ts';
import {adminRoles, profiles, users} from '../db/schema.ts';
import {
  canRelinkRecreatedAccount,
  isDatabaseConnectionError,
  shouldBootstrapAdmin,
} from '../utils/security.ts';

export class AuthEmailConflictError extends Error {
  public readonly status = 409;
  constructor(message = 'An account with this email already exists. Please verify your email address before signing in.') {
    super(message);
    this.name = 'AuthEmailConflictError';
  }
}

export interface AuthUserContext {
  id: number;
  uid: string;
  email: string;
  username: string;
  avatarUrl: string | null;
  role: string;
  isSuspended: boolean;
  emailVerified: boolean;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  authUser?: AuthUserContext;
}

function getConfiguredAdminEmails(): Set<string> {
  const raw = process.env['ADMIN_EMAILS'] ?? '';
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

export async function syncFirebaseUser(decoded: DecodedIdToken): Promise<AuthUserContext> {
  const email = (decoded.email ?? `${decoded.uid}@users.aniverse.local`).toLowerCase();
  const displayName = decoded.name?.trim() || email.split('@')[0] || 'Anime Fan';
  const avatarUrl = decoded.picture ?? null;
  const emailVerified = decoded.email_verified === true;

  // 1. Check if this exact Firebase uid already exists
  const [byUid] = await db.select().from(users).where(eq(users.uid, decoded.uid));
  let userRow = byUid;

  if (userRow) {
    const [updated] = await db
      .update(users)
      .set({
        email,
        avatarUrl,
        emailVerified,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userRow.id))
      .returning();
    if (updated) userRow = updated;
  } else {
    // 2. Check for recreated Firebase account (same email, new uid)
    const [byEmail] = await db
      .select()
      .from(users)
      .where(sql`LOWER(${users.email}) = ${email}`);

    if (byEmail) {
      if (!canRelinkRecreatedAccount(emailVerified)) {
        throw new AuthEmailConflictError();
      }
      const [relinked] = await db
        .update(users)
        .set({
          uid: decoded.uid,
          email,
          avatarUrl,
          emailVerified: true,
          updatedAt: new Date(),
        })
        .where(eq(users.id, byEmail.id))
        .returning();
      if (relinked) userRow = relinked;
    } else {
      // 3. Brand new user
      const [inserted] = await db
        .insert(users)
        .values({
          uid: decoded.uid,
          email,
          username: displayName,
          avatarUrl,
          emailVerified,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email,
            avatarUrl,
            emailVerified,
            updatedAt: new Date(),
          },
        })
        .returning();
      userRow = inserted;
    }
  }

  // Ensure profile exists
  await db
    .insert(profiles)
    .values({userId: userRow.id})
    .onConflictDoNothing({target: profiles.userId});

  // Grant ADMIN_EMAILS bootstrap role ONLY when Firebase confirms email_verified === true
  const configuredAdmins = getConfiguredAdminEmails();
  const shouldBeAdmin = shouldBootstrapAdmin(email, emailVerified, configuredAdmins);

  const existingRoles = await db
    .select()
    .from(adminRoles)
    .where(eq(adminRoles.userId, userRow.id));

  let role = existingRoles[0]?.role ?? 'user';
  if (shouldBeAdmin && role !== 'admin' && role !== 'super_admin') {
    await db
      .insert(adminRoles)
      .values({userId: userRow.id, role: 'super_admin', grantedBy: 'system'})
      .onConflictDoUpdate({
        target: adminRoles.userId,
        set: {role: 'super_admin'},
      });
    role = 'super_admin';
  }

  return {
    id: userRow.id,
    uid: userRow.uid,
    email: userRow.email,
    username: userRow.username,
    avatarUrl: userRow.avatarUrl,
    role,
    isSuspended: userRow.isSuspended,
    emailVerified: userRow.emailVerified,
  };
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({error: 'Sign in required.'});
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({error: 'Sign in required.'});
    return;
  }

  // Step 1: Verify Firebase token — only token verification failures return 401
  let decoded: DecodedIdToken;
  try {
    decoded = await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error('Auth token verification error:', error);
    res.status(401).json({error: 'Session expired or invalid. Please sign in again.'});
    return;
  }

  // Step 2: Sync user in PostgreSQL — DB/service failures return 503/500, conflicts return 409
  try {
    req.firebaseUser = decoded;
    const synced = await syncFirebaseUser(decoded);
    if (synced.isSuspended) {
      res.status(403).json({error: 'This account is suspended.'});
      return;
    }
    req.authUser = synced;
    next();
  } catch (error) {
    if (error instanceof AuthEmailConflictError) {
      res.status(409).json({error: error.message});
      return;
    }
    console.error('Auth user sync error:', error);
    if (isDatabaseConnectionError(error)) {
      res.status(503).json({error: 'Database temporarily unavailable. Please try again shortly.'});
      return;
    }
    res.status(500).json({error: 'Unable to load account right now. Please try again.'});
  }
}

export async function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    next();
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    next();
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    req.authUser = await syncFirebaseUser(decoded);
  } catch {
    // Proceed anonymously on invalid optional token or transient sync error
  }
  next();
}

export function requireAdmin(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({error: 'Sign in required.'});
    return;
  }
  if (req.authUser.role !== 'admin' && req.authUser.role !== 'super_admin') {
    res.status(403).json({error: 'Administrator access required.'});
    return;
  }
  next();
}

