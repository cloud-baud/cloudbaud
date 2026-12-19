import React from 'react';
import { useTheme } from 'next-themes';

import logoDarkPurpleForLightBg from '@/assets/images/CB_transparent_dark_purple.png';
import logoWhiteForDarkBg from '@/assets/images/CB_transparent_white_cropped.png';

const CloudBaudLogo = ({ className = "h-full w-auto", forceDark = false }) => {
  const { resolvedTheme } = useTheme();
  const logoSrc = !forceDark && resolvedTheme === 'light' ? logoDarkPurpleForLightBg : logoWhiteForDarkBg;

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
