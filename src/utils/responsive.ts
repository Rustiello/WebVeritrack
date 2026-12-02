import { useMemo } from 'react';
import { Platform, useWindowDimensions, ViewStyle } from 'react-native';

export const WEB_CONTENT_MAX_WIDTH = 1040;
export const WEB_FORM_MAX_WIDTH = 560;
export const WEB_MODAL_MAX_WIDTH = 520;

export const useResponsiveLayout = () => {
  const { width, height } = useWindowDimensions();

  return useMemo(() => {
    const isWeb = Platform.OS === 'web';
    const isCompact = width < 480;
    const isTablet = width >= 768;
    const isDesktop = width >= 1024;
    const isWide = width >= 640;

    const pageContainerStyle: ViewStyle = {
      width: '100%',
      maxWidth: WEB_CONTENT_MAX_WIDTH,
      alignSelf: 'center',
    };

    const formContainerStyle: ViewStyle = {
      width: '100%',
      maxWidth: WEB_FORM_MAX_WIDTH,
      alignSelf: 'center',
    };

    const modalCardStyle: ViewStyle = {
      width: '100%',
      maxWidth: WEB_MODAL_MAX_WIDTH,
      alignSelf: 'center',
    };

    const tabBarHorizontalInset = isWeb && width > WEB_CONTENT_MAX_WIDTH
      ? Math.floor((width - WEB_CONTENT_MAX_WIDTH) / 2)
      : 0;

    return {
      width,
      height,
      isWeb,
      isCompact,
      isWide,
      isTablet,
      isDesktop,
      pageContainerStyle,
      formContainerStyle,
      modalCardStyle,
      tabBarHorizontalInset,
      twoColumnWidth: (isWide ? '48.5%' : '100%') as ViewStyle['width'],
      statColumnWidth: (isTablet ? '23.5%' : isCompact ? '100%' : '48%') as ViewStyle['width'],
    };
  }, [width, height]);
};
