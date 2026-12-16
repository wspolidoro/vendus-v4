import { useTheme } from 'next-themes';
import { useQuery } from '@tanstack/react-query';
import ceciaLogoDarkBg from '@/assets/cecia-logo-dark-bg.svg';
import ceciaLogoLightBg from '@/assets/cecia-logo-light-bg.svg';
import ceciaIcon from '@/assets/cecia-icone-gradiente.svg';
import { cn } from '@/lib/utils';
import { useMemo } from 'react';
import {
  PLATFORM_BRANDING_QUERY_OPTIONS,
  readCachedBrandingSync,
} from '@/hooks/usePlatformBranding';

interface LogoProps {
  className?: string;
  showText?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export function Logo({ className, showText = true, size = 'md' }: LogoProps) {
  const { resolvedTheme } = useTheme();

  // Mesma query canônica de branding — garante consistência entre Sidebar,
  // Login, Header etc. e captura mudanças feitas no Super Admin.
  const { data: settings } = useQuery(PLATFORM_BRANDING_QUERY_OPTIONS);

  const effective = settings ?? readCachedBrandingSync();

  const logoSrc = useMemo(() => {
    if (!showText) {
      return ceciaIcon;
    }

    const isDark = resolvedTheme === 'dark' || resolvedTheme === undefined;

    if (effective?.logo_url || effective?.logo_dark_url) {
      if (isDark) {
        return effective.logo_dark_url || effective.logo_url || ceciaLogoDarkBg;
      }
      return effective.logo_url || effective.logo_dark_url || ceciaLogoLightBg;
    }

    return isDark ? ceciaLogoDarkBg : ceciaLogoLightBg;
  }, [resolvedTheme, effective, showText]);

  const sizeClasses = {
    sm: 'h-5',
    md: 'h-6',
    lg: 'h-8',
  };

  return (
    <div className={cn('flex items-center gap-2', className)}>
      <img
        src={logoSrc}
        alt={effective?.platform_name || 'Cecia'}
        className={cn(sizeClasses[size], 'w-auto object-contain')}
      />
    </div>
  );
}
