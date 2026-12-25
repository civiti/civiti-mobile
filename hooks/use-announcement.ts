import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Has VoiceOver read a message when it appears. Android reads it from the screen, where
 * the text needs `accessibilityLiveRegion`. iOS knows neither that nor the role "alert".
 */
export function useAnnouncement(message: string | null) {
  useEffect(() => {
    if (message && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
  }, [message]);
}
