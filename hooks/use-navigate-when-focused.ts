import { useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useRef } from 'react';

/**
 * For leaving a screen when its work is done. A notification or a link can open another
 * screen on top at any moment, and leaving would then close that one. So it waits until the
 * user is back.
 */
export function useNavigateWhenFocused(): (navigate: () => void) => void {
  const navigation = useNavigation();
  const waiting = useRef<(() => void) | null>(null);

  useFocusEffect(
    useCallback(() => {
      const navigate = waiting.current;
      waiting.current = null;
      navigate?.();
    }, []),
  );

  return useCallback(
    (navigate) => {
      if (navigation.isFocused()) navigate();
      else waiting.current = navigate;
    },
    [navigation],
  );
}
