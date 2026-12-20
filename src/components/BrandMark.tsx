import { useState } from 'react';

export const BRAND_LOGO_URL = '/assets/aistudio/image_c2c9a583.png';

export function BrandMark({ className = 'w-7 h-7' }: { className?: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <svg
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <rect x="2" y="2" width="28" height="28" rx="8" fill="#193c3a" stroke="#8feecb" strokeWidth="1.5" />
        <path
          d="M10.5 21.5L19.5 12.5M18 10.5L21.5 14M10.5 10.5L14.5 14.5M17.5 17.5L21.5 21.5"
          stroke="#8feecb"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <img
      src={BRAND_LOGO_URL}
      alt="Dicksword logo"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} object-contain shrink-0 select-none`}
    />
  );
}
