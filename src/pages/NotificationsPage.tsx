import React, {useEffect, useState} from 'react';
import {Link} from 'react-router-dom';
import {Bell, Check} from 'lucide-react';
import {useAuth} from '../context/AuthContext';
import {apiFetch} from '../lib/firebase';
import type {NotificationItem} from '../types/aniverse';

export const NotificationsPage: React.FC = () => {
  const {firebaseUser, profile, refreshAccount, showToast} = useAuth();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await apiFetch('/api/notifications');
        if (res.ok) {
          const data = (await res.json()) as {notifications: NotificationItem[]};
          setItems(data.notifications ?? []);
        }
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
    const res = await apiFetch('/api/me', {
      method: 'PATCH',
      body: JSON.stringify({[key]: value}),
    });
    if (res.ok) {
      await refreshAccount();
      showToast('Preferences saved.', 'success');
    }
  };

  const markRead = async (id: number) => {
    const res = await apiFetch(`/api/notifications/${id}/read`, {method: 'POST'});
    if (res.ok) {
      setItems((prev) => prev.map((n) => (n.id === id ? {...n, isRead: true} : n)));
    }
  };

  return (
    <div className="mx-auto max-w-[1000px] px-4 sm:px-6 lg:px-8 pt-6 pb-12 space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">Notifications</h1>
        <p className="mt-1 text-sm text-[#A5A5B0]">
          New episodes, followed anime updates, announcements, and account alerts.
        </p>
      </div>

      {/* Feed */}
      <section className="space-y-3" aria-label="Recent updates">
        {loading ? (
          Array.from({length: 3}).map((_, i) => (
            <div key={i} className="h-20 rounded-xl bg-[#18181F] animate-pulse" />
          ))
        ) : items.length === 0 ? (
          <div className="rounded-2xl bg-[#18181F] p-10 text-center">
            <Bell className="mx-auto h-6 w-6 text-[#A5A5B0]" aria-hidden="true" />
            <p className="mt-3 text-sm text-[#A5A5B0]">You are all caught up.</p>
          </div>
        ) : (
          items.map((note) => (
            <div
              key={note.id}
              className="flex items-start justify-between gap-4 rounded-xl bg-[#18181F] border border-white/[0.06] p-4"
            >
              <div className="space-y-1 min-w-0">
                <p className="text-xs text-[#FF8747] font-medium capitalize">
                  {note.category} · {new Date(note.createdAt).toLocaleDateString()}
                </p>
                <h2 className="text-sm font-semibold text-white">{note.title}</h2>
                <p className="text-sm text-[#A5A5B0]">{note.body}</p>
                {note.targetPath && (
                  <Link
                    to={note.targetPath}
                    className="inline-block pt-1 text-xs font-semibold text-[#FF6B24] hover:text-[#FF8747]"
                  >
                    Open →
                  </Link>
                )}
              </div>
              {firebaseUser && !note.isGlobal && !note.isRead && (
                <button
                  type="button"
                  onClick={() => void markRead(note.id)}
                  aria-label={`Mark "${note.title}" as read`}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#202027] text-[#A5A5B0] hover:text-white"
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
        <section className="rounded-2xl bg-[#18181F] border border-white/[0.06] p-5 space-y-4">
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
                  <span className="block text-xs text-[#A5A5B0]">{pref.desc}</span>
                </div>
                <input
                  type="checkbox"
                  checked={profile[pref.key]}
                  onChange={(e) => void togglePref(pref.key, e.target.checked)}
                  className="h-5 w-5 accent-[#FF6B24] rounded cursor-pointer"
                />
              </label>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
