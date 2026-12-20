import { memo, useState } from 'react';
import { getInitials } from '../utils/dickswordCore';

const LOGO_URL = '/assets/aistudio/image_c2c9a583.png';

interface AvatarProps {
  name: string;
  color: string;
  kind?: 'initials' | 'logo' | 'photo';
  dataUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-16 h-16 text-xl',
};

export const Avatar = memo(function Avatar({
  name,
  color,
  kind = 'initials',
  dataUrl,
  size = 'sm',
  className = '',
}: AvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const sizeClass = SIZE_CLASSES[size];

  const src = kind === 'logo' ? LOGO_URL : kind === 'photo' && dataUrl ? dataUrl : null;

  if (src && !imgFailed) {
    return (
      <span
        className={`${sizeClass} rounded-lg overflow-hidden shrink-0 inline-flex items-center justify-center border border-[var(--border-strong)] bg-[var(--bg-panel)] ${className}`}
      >
        <img
          src={src}
          alt={`${name} avatar`}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </span>
    );
  }

  return (
    <span
      style={{ backgroundColor: color }}
      aria-label={`${name} avatar`}
      className={`${sizeClass} rounded-lg shrink-0 inline-flex items-center justify-center font-semibold text-white tracking-tight select-none border border-black/15 ${className}`}
    >
      {getInitials(name)}
    </span>
  );
});
