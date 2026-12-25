import * as Haptics from 'expo-haptics';
import { useNavigation, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { BackHandler, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Localization } from '@/constants/localization';
import { BorderRadius, Spacing } from '@/constants/spacing';
import { useThemeColor } from '@/hooks/use-theme-color';

const CHECK_SIZE = 80;

export default function SuccessScreen() {
  const router = useRouter();
  const flow = useNavigation().getParent();
  const insets = useSafeAreaInsets();
  const success = useThemeColor({}, 'success');
  const surface = useThemeColor({}, 'surface');
  const textSecondary = useThemeColor({}, 'textSecondary');

  useEffect(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, []);

  // Nothing of this flow makes sense after sending, so going back closes all of it.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      flow?.goBack();
      return true;
    });
    return () => subscription.remove();
  }, [flow]);

  return (
    <ThemedView
      style={[
        styles.screen,
        { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, Spacing.lg) },
      ]}
    >
      <ScrollView contentContainerStyle={styles.message}>
        <View style={[styles.check, { backgroundColor: success }]}>
          <IconSymbol name="checkmark" size={40} color={surface} />
        </View>
        <ThemedText type="h2" style={styles.text} accessibilityRole="header">
          {Localization.newIssue.sentTitle}
        </ThemedText>
        <ThemedText style={[styles.text, { color: textSecondary }]}>
          {Localization.newIssue.sentMessage}
        </ThemedText>
      </ScrollView>
      <View style={styles.buttons}>
        <Button
          title={Localization.newIssue.viewMyIssues}
          onPress={() => router.dismissTo('/my-issues')}
        />
        <Button
          variant="ghost"
          title={Localization.actions.close}
          onPress={() => flow?.goBack()}
        />
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  message: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.lg,
    padding: Spacing['2xl'],
  },
  check: {
    width: CHECK_SIZE,
    height: CHECK_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BorderRadius.full,
  },
  text: {
    maxWidth: 480,
    textAlign: 'center',
  },
  buttons: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
  },
});
