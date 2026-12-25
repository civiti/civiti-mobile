import { StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useThemeColor } from '@/hooks/use-theme-color';

/** The credit of the address data. Its licences ask for it wherever the data is shown. */
export function PlaceAttribution({ children }: { children: string }) {
  const color = useThemeColor({}, 'textSecondary');

  return (
    <ThemedText type="caption" style={[styles.text, { color }]} maxFontSizeMultiplier={1.3}>
      {children}
    </ThemedText>
  );
}

const styles = StyleSheet.create({
  text: {
    fontSize: 12,
    lineHeight: 16,
  },
});
