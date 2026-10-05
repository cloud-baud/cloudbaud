import React from 'react';
import { useTheme } from 'next-themes';

import logoDarkForLightBg from '@/assets/images/CB_transparent_dark_navy_cropped.png';
import logoCyanForDarkBg from '@/assets/images/CB_transparent_cyan.png';

const CloudBaudLogo = ({ className = "h-full w-auto" }) => {
  const { resolvedTheme } = useTheme();
  const logoSrc = resolvedTheme === 'light' ? logoDarkForLightBg : logoCyanForDarkBg;

  return (
    <img
      src={logoSrc}
      alt="CB"
      className={`${className} object-contain`}
      // Prevent layout shift, keep aspect ratio
      style={{ display: 'block' }}
    />
  );
};

export default CloudBaudLogo;
