import React, {useEffect, useState} from 'react';
import {Link} from 'react-router-dom';
import {CheckCircle2, LogOut, MailWarning, Shield, Smartphone} from 'lucide-react';
import {AuthPanel} from '../components/AuthPanel';
import {SafeImage} from '../components/SafeImage';
import {useAuth} from '../context/AuthContext';
import {usePWAInstall} from '../hooks/usePWAInstall';
import {updateUserProfilePrefs} from '../services/firestore';
import type {SubOrDub} from '../types/aniverse';

export const ProfilePage: React.FC = () => {
  const {firebaseUser, profile, library, history, signOut, verifyEmail, refreshAccount, showToast} =
    useAuth();
  const {isInstallable, isInstalled, install} = usePWAInstall();

  const [username, setUsername] = useState(profile?.username ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [preferredLanguage, setPreferredLanguage] = useState<SubOrDub>(profile?.preferredLanguage ?? 'sub');
  const [preferredQuality, setPreferredQuality] = useState(profile?.preferredQuality ?? 'auto');
  const [autoplayNext, setAutoplayNext] = useState(profile?.autoplayNext ?? true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (profile) {
      setUsername(profile.username);
      setBio(profile.bio);
      setPreferredLanguage(profile.preferredLanguage);
      setPreferredQuality(profile.preferredQuality);
      setAutoplayNext(profile.autoplayNext);
    }
  }, [profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setSaving(true);
    try {
      await updateUserProfilePrefs(firebaseUser.uid, {
        username: username.trim() || undefined,
        bio: bio.trim(),
        preferredLanguage,
        preferredQuality:
          preferredQuality === '1080p' || preferredQuality === '720p' || preferredQuality === '480p'
            ? preferredQuality
            : 'auto',
        autoplayNext,
      });
      await refreshAccount();
      showToast('Profile settings saved to Firebase.', 'success');
    } catch {
      showToast('Could not save settings right now.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!firebaseUser || !profile) {
    return (
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 py-10 sm:py-16">
        <AuthPanel />
      </div>
    );
  }

  const isAdmin = profile.role === 'admin' || profile.role === 'super_admin';
  const emailVerified = firebaseUser.emailVerified;

  return (
    <div className="mx-auto max-w-[960px] px-4 sm:px-6 lg:px-8 pt-6 pb-12 space-y-8">
      {/* Header Card */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 rounded-2xl bg-[#13151B] border border-white/[0.06] p-6">
        <div className="flex items-center gap-4 min-w-0">
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full border border-white/15">
            <SafeImage
              src={profile.avatarUrl}
              alt={profile.username}
              variant="avatar"
              className="h-full w-full object-cover"
            />
          </div>
          <div className="min-w-0">
            <h1 className="truncate font-display text-xl sm:text-2xl font-bold text-white">
              {profile.username}
            </h1>
            <p className="truncate text-sm text-[#9CA3B4]">{profile.email}</p>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-medium">
              <span className="text-[#FF7E42] capitalize">{profile.role.replace('_', ' ')}</span>
              <span aria-hidden="true" className="text-[#5E5E6B]">·</span>
              {emailVerified ? (
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Email verified
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => void verifyEmail()}
                  className="inline-flex items-center gap-1 text-amber-300 hover:underline"
                >
                  <MailWarning className="h-3.5 w-3.5" aria-hidden="true" />
                  Verify email
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAdmin && (
            <Link
              to="/admin"
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#1A1D26] border border-[#FF5F1F]/50 px-4 text-sm font-medium text-white hover:bg-[#2A2A34]"
            >
              <Shield className="h-4 w-4 text-[#FF5F1F]" aria-hidden="true" />
              Admin
            </Link>
          )}
          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/15 px-4 text-sm font-medium text-[#9CA3B4] hover:text-white hover:bg-[#1A1D26]"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </section>

      {/* Quick Stats */}
      <section className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        <Link to="/library" className="rounded-xl bg-[#13151B] border border-white/[0.06] p-4 hover:bg-[#1A1D26] transition-colors">
          <p className="text-xs text-[#9CA3B4]">My List</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">{library.length}</p>
        </Link>
        <Link to="/library?tab=history" className="rounded-xl bg-[#13151B] border border-white/[0.06] p-4 hover:bg-[#1A1D26] transition-colors">
          <p className="text-xs text-[#9CA3B4]">Watched Episodes</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">{history.length}</p>
        </Link>
        <Link to="/downloads" className="rounded-xl bg-[#13151B] border border-white/[0.06] p-4 hover:bg-[#1A1D26] transition-colors col-span-2 sm:col-span-1">
          <p className="text-xs text-[#9CA3B4]">Default Audio</p>
          <p className="mt-1 font-display text-2xl font-bold uppercase">{profile.preferredLanguage}</p>
        </Link>
      </section>

      {/* Account Settings Form */}
      <form
        onSubmit={(e) => void handleSave(e)}
        className="rounded-2xl bg-[#13151B] border border-white/[0.06] p-6 space-y-5"
      >
        <h2 className="font-display text-lg font-bold">Account &amp; Playback Preferences</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="profile-username" className="block text-xs font-medium text-[#9CA3B4] mb-1.5">
              Display name
            </label>
            <input
              id="profile-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full h-11 rounded-lg bg-[#1A1D26] border border-white/10 px-3 text-sm text-white focus:border-[#FF5F1F] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="profile-language" className="block text-xs font-medium text-[#9CA3B4] mb-1.5">
              Preferred audio language
            </label>
            <select
              id="profile-language"
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value as SubOrDub)}
              className="w-full h-11 rounded-lg bg-[#1A1D26] border border-white/10 px-3 text-sm text-white focus:border-[#FF5F1F] focus:outline-none"
            >
              <option value="sub">Japanese (Subtitles)</option>
              <option value="dub">English Dub</option>
              <option value="hindi">Hindi Audio</option>
            </select>
          </div>
          <div>
            <label htmlFor="profile-quality" className="block text-xs font-medium text-[#9CA3B4] mb-1.5">
              Default streaming quality
            </label>
            <select
              id="profile-quality"
              value={preferredQuality}
              onChange={(e) => setPreferredQuality(e.target.value)}
              className="w-full h-11 rounded-lg bg-[#1A1D26] border border-white/10 px-3 text-sm text-white focus:border-[#FF5F1F] focus:outline-none"
            >
              <option value="auto">Auto (recommended)</option>
              <option value="1080p">1080p HD</option>
              <option value="720p">720p Balanced</option>
              <option value="480p">480p Data Saver</option>
            </select>
          </div>
          <label className="flex items-center justify-between rounded-lg bg-[#1A1D26] border border-white/10 px-3.5 h-11 self-end cursor-pointer">
            <span className="text-sm text-white">Auto-play next episode</span>
            <input
              type="checkbox"
              checked={autoplayNext}
              onChange={(e) => setAutoplayNext(e.target.checked)}
              className="h-4 w-4 accent-[#FF5F1F]"
            />
          </label>
        </div>

        <div>
          <label htmlFor="profile-bio" className="block text-xs font-medium text-[#9CA3B4] mb-1.5">
            Bio
          </label>
          <textarea
            id="profile-bio"
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Share your favorite genres or series..."
            className="w-full rounded-lg bg-[#1A1D26] border border-white/10 px-3 py-2.5 text-sm text-white placeholder:text-[#7D7D8C] focus:border-[#FF5F1F] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[#FF5F1F] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#FF7E42] disabled:opacity-60 transition-colors min-h-[44px]"
          >
            {saving ? 'Saving...' : 'Save Preferences'}
          </button>

          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={() => void install()}
              className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1A1D26]"
            >
              <Smartphone className="h-4 w-4 text-[#FF5F1F]" aria-hidden="true" />
              Install App
            </button>
          )}
        </div>
      </form>
    </div>
  );
};
