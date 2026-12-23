import { ScrollView, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Spacing } from '@/constants/spacing';
import { BrandColors } from '@/constants/theme';

type CameraMessageProps = {
  message: string;
  actionLabel: string;
  onAction: () => void;
};

/** Takes the place of the live view when there is none. */
export function CameraMessage({ message, actionLabel, onAction }: CameraMessageProps) {
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <ThemedText type="body" style={styles.message}>
        {message}
      </ThemedText>
      <Button title={actionLabel} onPress={onAction} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.lg,
    padding: Spacing['2xl'],
  },
  message: {
    maxWidth: 480,
    color: BrandColors.white,
    textAlign: 'center',
  },
});
