import { Alert, Linking, Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { PRIVACY_POLICY_URL } from '@/constants/api';
import { Localization } from '@/constants/localization';

/** For the screens before sign-in: Settings, which also has the policy, needs an account. */
export function PrivacyPolicyLink() {
  return (
    <Pressable
      onPress={() =>
        Linking.openURL(PRIVACY_POLICY_URL).catch(() => Alert.alert(Localization.errors.generic))
      }
      hitSlop={12}
      accessibilityRole="link"
    >
      <ThemedText type="link" style={styles.text}>
        {Localization.settings.privacyPolicy}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  text: {
    textAlign: 'center',
  },
});
