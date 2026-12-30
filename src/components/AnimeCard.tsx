import React from 'react';
import {Link} from 'react-router-dom';
import {Play, Star} from 'lucide-react';
import type {AnimeSummary} from '../types/aniverse';
import {prefetchJson} from '../utils/apiCache';
import {formatScore} from '../utils/catalog';
import {SafeImage} from './SafeImage';

interface AnimeCardProps {
  item: AnimeSummary;
  compact?: boolean;
}

export const AnimeCard: React.FC<AnimeCardProps> = ({item, compact = false}) => {
  const score = formatScore(item.score);
  const metaParts: string[] = [];
  if (item.year) metaParts.push(String(item.year));
  if (item.mediaType === 'movie') {
    metaParts.push('Movie');
  } else if (item.episodesCount && item.episodesCount > 0) {
    metaParts.push(`${item.episodesCount} ep`);
  } else if (item.format) {
    metaParts.push(item.format);
  }

  const handlePrefetch = () => {
    prefetchJson(`/api/anime/${encodeURIComponent(item.id)}`, 5 * 60 * 1000);
  };

  return (
    <Link
      to={`/anime/${encodeURIComponent(item.id)}`}
      onPointerEnter={handlePrefetch}
      onFocus={handlePrefetch}
      className={`group block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF5F1F] rounded-xl ${
        compact ? 'w-[144px] sm:w-[168px] shrink-0' : 'w-full'
      }`}
      aria-label={`Open ${item.title}`}
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-[#1A1D26] ring-1 ring-white/[0.06] transition-all duration-200 group-hover:ring-[#FF5F1F]/50 group-hover:-translate-y-0.5 group-hover:shadow-lg group-hover:shadow-black/40">
        <SafeImage
          src={item.posterUrl}
          alt={item.title}
          variant="poster"
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-3 right-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#FF5F1F] text-white opacity-0 scale-90 shadow-lg transition-all duration-200 group-hover:opacity-100 group-hover:scale-100"
        >
          <Play className="h-4 w-4 fill-white ml-0.5" />
        </span>
      </div>

      <div className="mt-2.5 space-y-1">
        <h3 className="truncate text-sm font-semibold text-white group-hover:text-[#FF7E42] transition-colors">
          {item.title}
        </h3>
        <div className="flex items-center gap-1.5 text-xs text-[#9CA3B4] tabular-nums">
          {score !== '—' && (
            <>
              <span className="inline-flex items-center gap-1 text-white/90 font-medium">
                <Star className="h-3 w-3 fill-[#FF5F1F] text-[#FF5F1F]" aria-hidden="true" />
                {score}
              </span>
              {metaParts.length > 0 && <span aria-hidden="true">·</span>}
            </>
          )}
          <span className="truncate">{metaParts.join(' · ') || (item.sourceKind === 'cinema' ? 'Cinema' : 'Series')}</span>
        </div>
      </div>
    </Link>
  );
};
