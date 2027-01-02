import React, {useEffect, useState} from 'react';
import {Film, ShieldCheck, Sparkles, Tv} from 'lucide-react';
import {AuthPanel} from '../components/AuthPanel';
import {BrandLogo} from '../components/BrandLogo';
import {SafeImage} from '../components/SafeImage';
import type {HomeFeed} from '../types/aniverse';
import {cachedGetJson} from '../utils/apiCache';

export const LoginGatePage: React.FC = () => {
  const [posters, setPosters] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    cachedGetJson<HomeFeed>('/api/anime/home', 5 * 60 * 1000)
      .then((feed) => {
        if (!active) return;
        const seen = new Set<string>();
        const urls: string[] = [];
        for (const item of [...(feed.trending ?? []), ...(feed.popular ?? [])]) {
          if (item.posterUrl && !seen.has(item.posterUrl)) {
            seen.add(item.posterUrl);
            urls.push(item.posterUrl);
          }
          if (urls.length >= 6) break;
        }
        setPosters(urls);
      })
      .catch(() => {
        // Fallback smoothly to dark ember gradient backdrop if catalog is unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div
      data-testid="login-gate"
      className="relative min-h-screen w-full overflow-hidden bg-[#0B0C10] text-white flex flex-col justify-center"
    >
      {/* Subtle ambient Warm Ember horizon backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 18% 22%, rgba(255,95,31,0.18), transparent 46%), radial-gradient(circle at 82% 78%, rgba(255,126,66,0.12), transparent 50%), linear-gradient(135deg, #090A0F 0%, #0D0F16 55%, #090A0E 100%)',
        }}
      />

      {/* Subtle blurred poster mosaic on mobile background */}
      {posters.length > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 grid grid-cols-3 gap-2 opacity-[0.07] lg:hidden overflow-hidden"
        >
          {posters.slice(0, 6).map((url, idx) => (
            <SafeImage key={idx} src={url} alt="" className="h-full w-full object-cover" />
          ))}
        </div>
      )}

      <div className="relative z-10 mx-auto w-full max-w-[1220px] px-4 sm:px-6 lg:px-10 py-8 lg:py-10 grid grid-cols-1 lg:grid-cols-[1.12fr_0.88fr] gap-8 lg:gap-14 items-center">
        {/* Desktop Editorial Showcase Column */}
        <section className="hidden lg:flex flex-col space-y-5">
          <div className="w-fit">
            <BrandLogo />
          </div>

          <div className="space-y-3 max-w-xl">
            <h1 className="font-display text-5xl font-extrabold leading-[1.06] tracking-tight text-white">
              Your Anime Universe.{' '}
              <span className="text-[#FF5F1F]">Anytime.</span>
            </h1>
            <p className="text-[15px] text-[#9CA3B4] leading-relaxed">
              Sign in once to unlock Sub, English Dub, and Hindi audio streams, resume right where
              you left off, and sync your watchlist across every device.
            </p>
          </div>

          {/* Crisp Feature Highlights */}
          <div className="grid grid-cols-3 gap-3 max-w-xl">
            <div className="rounded-2xl bg-[#13151B]/90 border border-white/[0.07] p-3.5 space-y-1.5">
              <Tv className="h-5 w-5 text-[#FF5F1F]" aria-hidden="true" />
              <p className="text-sm font-semibold text-white">Sub · Dub · Hindi</p>
              <p className="text-xs text-[#9CA3B4] leading-snug">Multi-audio streaming with fast servers</p>
            </div>
            <div className="rounded-2xl bg-[#13151B]/90 border border-white/[0.07] p-3.5 space-y-1.5">
              <Sparkles className="h-5 w-5 text-[#FF5F1F]" aria-hidden="true" />
              <p className="text-sm font-semibold text-white">Cloud Sync</p>
              <p className="text-xs text-[#9CA3B4] leading-snug">Watch history &amp; lists saved securely</p>
            </div>
            <div className="rounded-2xl bg-[#13151B]/90 border border-white/[0.07] p-3.5 space-y-1.5">
              <Film className="h-5 w-5 text-[#FF5F1F]" aria-hidden="true" />
              <p className="text-sm font-semibold text-white">Cinema Player</p>
              <p className="text-xs text-[#9CA3B4] leading-snug">Lights Off, Theater &amp; Auto-next</p>
            </div>
          </div>

          {/* Live Poster Strip */}
          {posters.length >= 4 && (
            <div className="grid grid-cols-4 gap-3 max-w-xl pt-1">
              {posters.slice(0, 4).map((url, idx) => (
                <div
                  key={idx}
                  className="aspect-[2/3] overflow-hidden rounded-xl border border-white/10 shadow-[0_14px_34px_rgba(0,0,0,0.5)] bg-[#13151B]"
                >
                  <SafeImage
                    src={url}
                    alt=""
                    className="h-full w-full object-cover transition-transform duration-500 hover:scale-105"
                  />
                </div>
              ))}
            </div>
          )}

          <p className="inline-flex items-center gap-2 text-xs text-[#7D8496]">
            <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            Protected by Google &amp; Firebase Authentication
          </p>
        </section>

        {/* Sign In / Create Account Card */}
        <section className="w-full flex flex-col items-center">
          <AuthPanel
            title="Sign in to AniVerse"
            subtitle="Login first to watch anime, switch between Sub, Dub & Hindi, and save your progress."
          />
          <p className="mt-5 text-center text-[11px] text-[#7D8496] lg:hidden inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            Secured with Firebase Authentication
          </p>
        </section>
      </div>
    </div>
  );
};
