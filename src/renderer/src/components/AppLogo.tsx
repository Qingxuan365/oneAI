import React from 'react';

interface AppLogoProps {
  size?: number;
  className?: string;
}

export const AppLogo: React.FC<AppLogoProps> = ({ size = 20, className = '' }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
    >
      {/* 深色圆角底座 */}
      <rect x="0.5" y="0.5" width="31" height="31" rx="7.5" fill="url(#oneai-logo-bg)" stroke="#123A40" />
      {/* 青绿渐变六边芯片外框 */}
      <polygon
        points="16,3.6 26.7,9.8 26.7,22.2 16,28.4 5.3,22.2 5.3,9.8"
        fill="#0B2328"
        stroke="url(#oneai-logo-hex)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* 芯片中心的终端提示符 >_ */}
      <path d="M11.6 12.4L15.4 16L11.6 19.6" stroke="#ECFEFF" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M17 19.6H21" stroke="#ECFEFF" strokeWidth="2.3" strokeLinecap="round" />
      <defs>
        <linearGradient id="oneai-logo-bg" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#06141A" />
          <stop offset="1" stopColor="#020608" />
        </linearGradient>
        <linearGradient id="oneai-logo-hex" x1="5.3" y1="3.6" x2="26.7" y2="28.4" gradientUnits="userSpaceOnUse">
          <stop stopColor="#34D399" />
          <stop offset="1" stopColor="#06B6D4" />
        </linearGradient>
      </defs>
    </svg>
  );
};
