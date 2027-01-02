import React, {useEffect, useState} from 'react';
import {Link} from 'react-router-dom';
import {Bell, Check} from 'lucide-react';
import {useAuth} from '../context/AuthContext';
import {
  getNotificationsFeed,
  markNotificationRead,
  updateUserProfilePrefs,
} from '../services/firestore';
import type {NotificationItem} from '../types/aniverse';

export const NotificationsPage: React.FC = () => {
  const {firebaseUser, profile, refreshAccount, showToast} = useAuth();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const list = await getNotificationsFeed(firebaseUser?.uid);
        setItems(list);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [firebaseUser]);

  const togglePref = async (key: 'notifyNewEpisodes' | 'notifyFollowedUpdates' | 'notifyAnnouncements' | 'notifyAccount', value: boolean) => {
    if (!firebaseUser) {
      showToast('Sign in to save notification preferences.', 'info');
      return;
    }
    try {
      await updateUserProfilePrefs(firebaseUser.uid, {[key]: value});
      await refreshAccount();
      showToast('Preferences saved.', 'success');
    } catch {
      showToast('Could not save preferences.', 'error');
    }
  };

  const markRead = async (id: string) => {
    if (!firebaseUser) return;
    try {
      await markNotificationRead(firebaseUser.uid, id);
      setItems((prev) => prev.map((n) => (n.id === id ? {...n, isRead: true} : n)));
    } catch {
      showToast('Could not mark as read.', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-[1000px] px-4 sm:px-6 lg:px-8 pt-6 pb-12 space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">Notifications</h1>
        <p className="mt-1 text-sm text-[#9CA3B4]">
          New episodes, followed anime updates, announcements, and account alerts.
        </p>
      </div>

      {/* Feed */}
      <section className="space-y-3" aria-label="Recent updates">
        {loading ? (
          Array.from({length: 3}).map((_, i) => (
            <div key={i} className="h-20 rounded-xl bg-[#13151B] animate-pulse" />
          ))
        ) : items.length === 0 ? (
          <div className="rounded-2xl bg-[#13151B] p-10 text-center">
            <Bell className="mx-auto h-6 w-6 text-[#9CA3B4]" aria-hidden="true" />
            <p className="mt-3 text-sm text-[#9CA3B4]">You are all caught up.</p>
          </div>
        ) : (
          items.map((note) => (
            <div
              key={note.id}
              className={`flex items-start justify-between gap-4 rounded-xl bg-[#13151B] border p-4 ${
                note.isRead ? 'border-white/[0.04] opacity-75' : 'border-[#FF5F1F]/25'
              }`}
            >
              <div className="space-y-1 min-w-0">
                <p className="text-xs text-[#FF7E42] font-medium capitalize">
                  {note.category} · {new Date(note.createdAt).toLocaleDateString()}
                </p>
                <h2 className="text-sm font-semibold text-white">{note.title}</h2>
                <p className="text-sm text-[#9CA3B4]">{note.body}</p>
                {note.targetPath && (
                  <Link
                    to={note.targetPath}
                    className="inline-block pt-1 text-xs font-semibold text-[#FF5F1F] hover:text-[#FF7E42]"
                  >
                    Open →
                  </Link>
                )}
              </div>
              {firebaseUser && !note.isRead && (
                <button
                  type="button"
                  onClick={() => void markRead(note.id)}
                  aria-label={`Mark "${note.title}" as read`}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#1A1D26] text-[#9CA3B4] hover:text-white"
                >
                  <Check className="h-4 w-4" />
                </button>
              )}
            </div>
          ))
        )}
      </section>

      {/* Notification Preferences */}
      {profile && (
        <section className="rounded-2xl bg-[#13151B] border border-white/[0.06] p-5 space-y-4">
          <h2 className="font-display text-lg font-bold">Notification Preferences</h2>
          <div className="divide-y divide-white/[0.06]">
            {([
              {key: 'notifyNewEpisodes', label: 'New episodes', desc: 'Get alerted when new episodes release'},
              {key: 'notifyFollowedUpdates', label: 'Followed anime updates', desc: 'Season announcements and dub releases'},
              {key: 'notifyAnnouncements', label: 'Platform announcements', desc: 'App updates and new features'},
              {key: 'notifyAccount', label: 'Account notifications', desc: 'Security and library sync updates'},
            ] as const).map((pref) => (
              <label
                key={pref.key}
                className="flex items-center justify-between gap-4 py-3.5 cursor-pointer"
              >
                <div>
                  <span className="block text-sm font-medium text-white">{pref.label}</span>
                  <span className="block text-xs text-[#9CA3B4]">{pref.desc}</span>
                </div>
                <input
                  type="checkbox"
                  checked={profile[pref.key]}
                  onChange={(e) => void togglePref(pref.key, e.target.checked)}
                  className="h-5 w-5 accent-[#FF5F1F] rounded cursor-pointer"
                />
              </label>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
