import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Localization } from '@/constants/localization';
import { Spacing } from '@/constants/spacing';
import { useThemeColor } from '@/hooks/use-theme-color';

import type { Point } from './place-state';

export const PIN_HEIGHT = 0;

type PlaceMapProps = {
  target: Point | null;
  onMoveStart: () => void;
  onMoveEnd: (center: Point) => void;
};

/** Web fallback: react-native-maps is native-only. The search still works. */
export function PlaceMap(_props: PlaceMapProps) {
  const textSecondary = useThemeColor({}, 'textSecondary');

  return (
    <View style={styles.container}>
      <ThemedText type="caption" style={{ color: textSecondary }}>
        {Localization.map.webUnavailable}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
  },
});
