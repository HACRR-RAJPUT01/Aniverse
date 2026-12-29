import React, {useRef} from 'react';
import {Link} from 'react-router-dom';
import {ChevronLeft, ChevronRight} from 'lucide-react';

interface HorizontalShelfProps {
  id: string;
  title: string;
  seeAllTo?: string;
  seeAllLabel?: string;
  children: React.ReactNode;
}

export const HorizontalShelf: React.FC<HorizontalShelfProps> = ({
  id,
  title,
  seeAllTo,
  seeAllLabel = 'See all',
  children,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const scrollByDirection = (direction: 'left' | 'right') => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = Math.max(320, Math.round(el.clientWidth * 0.78));
    el.scrollBy({left: direction === 'left' ? -distance : distance, behavior: 'smooth'});
  };

  return (
    <section aria-labelledby={id} className="group/shelf">
      <div className="flex items-center justify-between gap-4 mb-4">
        <h2 id={id} className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white">
          {title}
        </h2>
        <div className="flex items-center gap-2 shrink-0">
          {seeAllTo && (
            <Link
              to={seeAllTo}
              className="text-sm font-medium text-[#A5A5B0] hover:text-white transition-colors mr-1"
            >
              {seeAllLabel}
            </Link>
          )}
          <div className="hidden md:flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollByDirection('left')}
              aria-label={`Scroll ${title} left`}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#18181F] border border-white/10 text-[#A5A5B0] hover:bg-[#202027] hover:text-white transition-colors"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollByDirection('right')}
              aria-label={`Scroll ${title} right`}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#18181F] border border-white/10 text-[#A5A5B0] hover:bg-[#202027] hover:text-white transition-colors"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
      <div
        ref={scrollRef}
        className="flex gap-4 overflow-x-auto shelf-scroll pb-2 scroll-smooth"
      >
        {children}
      </div>
    </section>
  );
};
