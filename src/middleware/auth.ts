import type {NextFunction, Request, Response} from 'express';
import type {DecodedIdToken} from 'firebase-admin/auth';
import {eq} from 'drizzle-orm';
import {adminAuth} from '../lib/firebase-admin.ts';
import {db} from '../db/index.ts';
import {adminRoles, profiles, users} from '../db/schema.ts';

export interface AuthUserContext {
  id: number;
  uid: string;
  email: string;
  username: string;
  avatarUrl: string | null;
  role: string;
  isSuspended: boolean;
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

  const [userRow] = await db
    .insert(users)
    .values({
      uid: decoded.uid,
      email,
      username: displayName,
      avatarUrl,
      emailVerified: Boolean(decoded.email_verified ?? true),
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email,
        avatarUrl,
        updatedAt: new Date(),
      },
    })
    .returning();

  // Ensure profile exists
  await db
    .insert(profiles)
    .values({userId: userRow.id})
    .onConflictDoNothing({target: profiles.userId});

  // Check role and bootstrap admin if email matches ADMIN_EMAILS
  const configuredAdmins = getConfiguredAdminEmails();
  const shouldBeAdmin = configuredAdmins.has(email);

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

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    const synced = await syncFirebaseUser(decoded);
    if (synced.isSuspended) {
      res.status(403).json({error: 'This account is suspended.'});
      return;
    }
    req.authUser = synced;
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({error: 'Session expired or invalid. Please sign in again.'});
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
    // Proceed anonymously on invalid optional token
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
