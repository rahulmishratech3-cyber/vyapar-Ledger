import React from 'react';

export const N3RAH_LOGO_SRC =
  '/assets/aistudio/Gemini_Generated_Image_w0rlftw0rlftw0rl_1ff23e8b.png';

interface BrandLogoProps {
  variant?: 'icon' | 'full';
  className?: string;
  alt?: string;
}

/**
 * Displays the official N3Rah Ledger brand logo cropped tightly around either
 * the N3 open-book emblem (`icon`) or the full logo lockup (`full`).
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'icon',
  className = '',
  alt = 'N3Rah Ledger logo',
}) => {
  if (variant === 'full') {
    return (
      <div
        className={`relative aspect-square overflow-hidden rounded-xl bg-[#fafbf5] select-none ${className}`}
      >
        <img
          src={N3RAH_LOGO_SRC}
          alt={alt}
          draggable={false}
          className="absolute left-[-71.3%] top-[-17.3%] w-[242.8%] max-w-none pointer-events-none"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative aspect-square shrink-0 overflow-hidden rounded-lg bg-[#fafbf5] border border-slate-200/80 select-none ${className}`}
    >
      <img
        src={N3RAH_LOGO_SRC}
        alt={alt}
        draggable={false}
        className="absolute left-[-135.1%] top-[-25.5%] w-[370.5%] max-w-none pointer-events-none"
      />
    </div>
  );
};
