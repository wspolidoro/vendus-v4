import { useQuery } from '@tanstack/react-query';
import {
  PLATFORM_BRANDING_QUERY_OPTIONS,
  readCachedBrandingSync,
} from '@/hooks/usePlatformBranding';

/**
 * Wrapper magro em torno da mesma query canônica de branding (`platform-branding`).
 * Garante que sidebar, header, login e demais consumidores leiam exatamente
 * a mesma fonte de verdade aplicada por `usePlatformBranding`.
 */
export function usePlatformName() {
  const { data } = useQuery(PLATFORM_BRANDING_QUERY_OPTIONS);


  // Cache local serve apenas como placeholder enquanto a primeira request resolve
  const fallback = data ?? readCachedBrandingSync();

  return {
    platformName: fallback?.platform_name || 'Cecia',
    poweredByText: fallback?.powered_by_text ?? 'Powered by',
    loginHeadline: fallback?.login_headline || 'Toda a sua empresa em\numa só central.',
    loginSubheadline:
      fallback?.login_subheadline ||
      'Atendimento, vendas, automação e IA integrados em um só lugar. Opere com consistência e inteligência.',
    loginStatsEnabled: fallback?.login_stats_enabled ?? true,
    footerText: fallback?.footer_text || '',
    loginBgImageUrl: (fallback as any)?.login_bg_image_url || null,
    loginBgLayout: (fallback as any)?.login_bg_layout || 'split-left',
    loginLogoPosition: (fallback as any)?.login_logo_position || 'left',
    hideWidgetBranding: (fallback as any)?.hide_widget_branding || false,
  };
}
