import { Alert, Linking, Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Localization } from '@/constants/localization';

type LegalLinkProps = {
  title: string;
  url: string;
};

/** For the screens before sign-in: Settings, which also has these pages, needs an account. */
export function LegalLink({ title, url }: LegalLinkProps) {
  return (
    <Pressable
      onPress={() => Linking.openURL(url).catch(() => Alert.alert(Localization.errors.generic))}
      hitSlop={12}
      accessibilityRole="link"
    >
      <ThemedText type="link" style={styles.text}>
        {title}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  text: {
    textAlign: 'center',
  },
});
