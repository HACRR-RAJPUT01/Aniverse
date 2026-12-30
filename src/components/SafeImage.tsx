import React, {useState} from 'react';
import {sanitizeHttpUrl} from '../utils/catalog';

const HERO_FALLBACK = '/src/assets/images/hero_fallback_keyart_1798469075558.jpg';
const POSTER_FALLBACK = '/src/assets/images/poster_fallback_action_1798469075237.jpg';
const AVATAR_FALLBACK = '/src/assets/images/avatar_default_fan_1798469076226.jpg';

interface SafeImageProps {
  src: string | null | undefined;
  alt: string;
  variant?: 'poster' | 'hero' | 'avatar';
  className?: string;
  eager?: boolean;
}

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt,
  variant = 'poster',
  className = '',
  eager = false,
}) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const cleanSrc = sanitizeHttpUrl(src);
  const fallback =
    variant === 'hero' ? HERO_FALLBACK : variant === 'avatar' ? AVATAR_FALLBACK : POSTER_FALLBACK;

  const isFailed = Boolean(cleanSrc && failedSrc === cleanSrc);
  const finalSrc = !isFailed && cleanSrc ? cleanSrc : fallback;

  return (
    <img
      src={finalSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={eager ? 'high' : 'low'}
      onError={() => {
        if (cleanSrc && failedSrc !== cleanSrc) {
          setFailedSrc(cleanSrc);
        }
      }}
      className={className}
    />
  );
};
