import React, {useEffect, useRef, useState} from 'react';

interface LazyShelfProps {
  children: React.ReactNode;
  minHeightClass?: string;
  rootMargin?: string;
  eager?: boolean;
}

/**
 * Only mounts off-screen sections (and their images/DOM) once they scroll near the viewport.
 */
export const LazyShelf: React.FC<LazyShelfProps> = ({
  children,
  minHeightClass = 'min-h-[260px]',
  rootMargin = '180px 0px',
  eager = false,
}) => {
  const [visible, setVisible] = useState(eager);
  const holderRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (visible) return;
    const el = holderRef.current;
    if (!el) return;

    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      {rootMargin, threshold: 0.01},
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [visible, rootMargin]);

  if (visible) {
    return <>{children}</>;
  }

  return (
    <div
      ref={holderRef}
      aria-hidden="true"
      className={`w-full ${minHeightClass} rounded-2xl bg-[#13151B]/60 animate-pulse`}
    />
  );
};
