import React from 'react';

const BrandLogo = ({ size = 28, showText = true, compact = false }) => {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: compact ? '0.5rem' : '0.625rem',
        fontWeight: 800,
        letterSpacing: '-0.03em',
        fontSize: compact ? '1rem' : '1.125rem',
        color: 'var(--text-primary)',
        userSelect: 'none',
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="fl-brand-grad" x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="100%" stopColor="#2563EB" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="28" height="28" rx="8" fill="url(#fl-brand-grad)" />
        <path
          d="M9 12V9H12M20 9H23V12M23 20V23H20M12 23H9V20"
          stroke="#FFFFFF"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="16" cy="16" r="3.5" stroke="#FFFFFF" strokeWidth="2" />
        <circle cx="16" cy="16" r="1.25" fill="#FFFFFF" />
      </svg>
      {showText && <span>FrameLens</span>}
    </span>
  );
};

export default BrandLogo;
