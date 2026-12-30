import React from 'react';

interface BrandLogoProps {
  compact?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({compact = false}) => {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <svg
        width="28"
        height="28"
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="8" fill="#13151B" stroke="#2C2C38" strokeWidth="1.25" />
        <path
          d="M12.2 9.4C12.2 8.6 13.1 8.1 13.8 8.5L23.4 14.3C24.1 14.7 24.1 15.7 23.4 16.1L13.8 21.9C13.1 22.3 12.2 21.8 12.2 21V9.4Z"
          fill="#FF5F1F"
          transform="translate(0 0.8)"
        />
      </svg>
      {!compact && (
        <span className="font-display text-lg font-bold tracking-tight text-white">
          Ani<span className="text-[#FF5F1F]">Verse</span>
        </span>
      )}
    </span>
  );
};
