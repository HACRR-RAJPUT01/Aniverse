import React, {createContext, useCallback, useContext, useEffect, useState} from 'react';
import {onAuthStateChanged, type User as FirebaseUser} from 'firebase/auth';
import {
  auth,
  logOut,
  resendEmailVerification,
  sendResetPassword,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../lib/firebase';
import {
  deleteLibraryEntry,
  ensureAndGetUserProfile,
  getUserHistory,
  getUserLibrary,
  upsertLibraryEntry,
  upsertWatchHistoryEntry,
} from '../services/firestore';
import type {UserProfile, WatchHistoryItem, WatchlistItem} from '../types/aniverse';

function mapFirebaseAuthError(err: unknown): string | null {
  const code =
    typeof err === 'object' && err && 'code' in err ? String((err as {code: unknown}).code) : '';
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return null;
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please check your details and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a minute and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/Password login is not enabled yet in Firebase Console. Open Authentication → Sign-in method and enable Email/Password.';
    case 'auth/popup-blocked':
      return 'Popup was blocked by your browser. Please allow popups and try again.';
    default:
      return 'Authentication could not be completed. Please try again.';
  }
}

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  library: WatchlistItem[];
  history: WatchHistoryItem[];
  loading: boolean;
  signingIn: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signIn: () => Promise<void>;
  signInEmail: (email: string, password: string) => Promise<boolean>;
  signUpEmail: (name: string, email: string, password: string) => Promise<boolean>;
  resetPassword: (email: string) => Promise<boolean>;
  verifyEmail: () => Promise<boolean>;
  signOut: () => Promise<void>;
  refreshAccount: () => Promise<void>;
  upsertLibraryItem: (payload: {
    animeExternalId: string;
    title: string;
    posterUrl: string | null;
    mediaType: 'series' | 'movie';
    status: WatchlistItem['status'];
    isFavourite?: boolean;
    episodesTotal?: number | null;
    year?: number | null;
    score?: number | null;
  }) => Promise<boolean>;
  removeLibraryItem: (animeId: string) => Promise<boolean>;
  recordWatchProgress: (payload: {
    animeExternalId: string;
    title: string;
    posterUrl: string | null;
    seasonNumber?: number;
    episodeNumber: number;
    episodeTitle: string;
    positionSeconds: number;
    durationSeconds: number;
    subOrDub: 'sub' | 'dub' | 'hindi';
    completed?: boolean;
  }) => Promise<void>;
  toast: {message: string; tone?: 'info' | 'success' | 'error'} | null;
  showToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
  clearToast: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{children: React.ReactNode}> = ({children}) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [library, setLibrary] = useState<WatchlistItem[]>([]);
  const [history, setHistory] = useState<WatchHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [toast, setToast] = useState<{message: string; tone?: 'info' | 'success' | 'error'} | null>(null);

  const showToast = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    setToast({message, tone});
  }, []);

  const clearToast = useCallback(() => setToast(null), []);
  const clearAuthError = useCallback(() => setAuthError(null), []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3600);
    return () => clearTimeout(t);
  }, [toast]);

  const refreshAccount = useCallback(async (explicitName?: string) => {
    const current = auth.currentUser;
    if (!current) {
      setProfile(null);
      setLibrary([]);
      setHistory([]);
      return;
    }
    try {
      const [userProf, libItems, histItems] = await Promise.all([
        ensureAndGetUserProfile(current, explicitName),
        getUserLibrary(current.uid),
        getUserHistory(current.uid),
      ]);
      setProfile(userProf);
      setLibrary(libItems);
      setHistory(histItems);
    } catch (err) {
      console.error('Failed to sync account data from Firestore:', err);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await refreshAccount();
      } else {
        setProfile(null);
        setLibrary([]);
        setHistory([]);
      }
      setLoading(false);
    });
    return () => unsub();
  }, [refreshAccount]);

  const signIn = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
      await refreshAccount();
      showToast('Signed in with Google.', 'success');
    } catch (err: unknown) {
      const friendly = mapFirebaseAuthError(err);
      if (friendly) {
        setAuthError(friendly);
        showToast('Sign-in could not be completed.', 'error');
      }
    } finally {
      setSigningIn(false);
    }
  }, [refreshAccount, showToast]);

  const signInEmail = useCallback(
    async (email: string, password: string) => {
      setSigningIn(true);
      setAuthError(null);
      try {
        await signInWithEmail(email, password);
        await refreshAccount();
        showToast('Welcome back to AniVerse!', 'success');
        return true;
      } catch (err: unknown) {
        const friendly = mapFirebaseAuthError(err);
        if (friendly) setAuthError(friendly);
        return false;
      } finally {
        setSigningIn(false);
      }
    },
    [refreshAccount, showToast],
  );

  const signUpEmail = useCallback(
    async (name: string, email: string, password: string) => {
      setSigningIn(true);
      setAuthError(null);
      try {
        await signUpWithEmail(name, email, password);
        await refreshAccount(name.trim() || undefined);
        showToast('Account created! Verification email sent.', 'success');
        return true;
      } catch (err: unknown) {
        const friendly = mapFirebaseAuthError(err);
        if (friendly) setAuthError(friendly);
        return false;
      } finally {
        setSigningIn(false);
      }
    },
    [refreshAccount, showToast],
  );

  const resetPassword = useCallback(
    async (email: string) => {
      setSigningIn(true);
      setAuthError(null);
      try {
        await sendResetPassword(email);
        showToast('Password reset link sent to your email.', 'success');
        return true;
      } catch (err: unknown) {
        const friendly = mapFirebaseAuthError(err);
        if (friendly) setAuthError(friendly);
        return false;
      } finally {
        setSigningIn(false);
      }
    },
    [showToast],
  );

  const verifyEmail = useCallback(async () => {
    try {
      await resendEmailVerification();
      showToast('Verification email sent. Check your inbox.', 'success');
      return true;
    } catch {
      showToast('Could not send verification email right now.', 'error');
      return false;
    }
  }, [showToast]);

  const signOut = useCallback(async () => {
    await logOut();
    setProfile(null);
    setLibrary([]);
    setHistory([]);
    showToast('Signed out.', 'info');
  }, [showToast]);

  const upsertLibraryItem: AuthContextValue['upsertLibraryItem'] = useCallback(
    async (payload) => {
      const current = auth.currentUser;
      if (!current) {
        showToast('Sign in to save anime to your library.', 'info');
        return false;
      }
      try {
        const saved = await upsertLibraryEntry(current.uid, payload);
        setLibrary((prev) => {
          const rest = prev.filter((i) => i.animeExternalId !== saved.animeExternalId);
          return [saved, ...rest];
        });
        showToast(`Saved "${payload.title}" to your library.`, 'success');
        return true;
      } catch {
        showToast('Could not update your library.', 'error');
        return false;
      }
    },
    [showToast],
  );

  const removeLibraryItem = useCallback(
    async (animeId: string) => {
      const current = auth.currentUser;
      if (!current) return false;
      try {
        await deleteLibraryEntry(current.uid, animeId);
        setLibrary((prev) => prev.filter((i) => i.animeExternalId !== animeId));
        showToast('Removed from your library.', 'info');
        return true;
      } catch {
        showToast('Could not remove item.', 'error');
        return false;
      }
    },
    [showToast],
  );

  const recordWatchProgress: AuthContextValue['recordWatchProgress'] = useCallback(
    async (payload) => {
      const current = auth.currentUser;
      if (!current) return;
      try {
        const saved = await upsertWatchHistoryEntry(current.uid, payload);
        setHistory((prev) => {
          const rest = prev.filter(
            (h) =>
              !(
                h.animeExternalId === saved.animeExternalId &&
                (h.seasonNumber ?? 1) === (saved.seasonNumber ?? 1) &&
                h.episodeNumber === saved.episodeNumber
              ),
          );
          return [saved, ...rest].slice(0, 40);
        });
      } catch {
        // Silent background save
      }
    },
    [],
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        library,
        history,
        loading,
        signingIn,
        authError,
        clearAuthError,
        signIn,
        signInEmail,
        signUpEmail,
        resetPassword,
        verifyEmail,
        signOut,
        refreshAccount: () => refreshAccount(),
        upsertLibraryItem,
        removeLibraryItem,
        recordWatchProgress,
        toast,
        showToast,
        clearToast,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
