import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { UrgencyLevel } from '@/constants/enums';
import { Localization } from '@/constants/localization';
import { BorderRadius, Spacing } from '@/constants/spacing';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

type UrgencySelectorProps = {
  value: UrgencyLevel;
  onValueChange: (value: UrgencyLevel) => void;
};

const BACKGROUNDS = {
  Low: 'successMuted',
  Medium: 'warningMuted',
  High: 'cautionMuted',
  Urgent: 'errorMuted',
} as const;

const LEVELS = [
  UrgencyLevel.Low,
  UrgencyLevel.Medium,
  UrgencyLevel.High,
  UrgencyLevel.Urgent,
] as const;

export function UrgencySelector({ value, onValueChange }: UrgencySelectorProps) {
  const colors = Colors[useColorScheme() ?? 'light'];

  return (
    <View
      style={[
        styles.container,
        { borderColor: colors.border, backgroundColor: colors.surface },
      ]}
      accessibilityRole="radiogroup"
    >
      {LEVELS.map((level) => {
        const isSelected = level === value;

        return (
          <Pressable
            key={level}
            style={[
              styles.segment,
              isSelected && { backgroundColor: colors[BACKGROUNDS[level]] },
            ]}
            onPress={() => onValueChange(level)}
            accessibilityRole="radio"
            accessibilityState={{ checked: isSelected }}
            accessibilityLabel={Localization.urgency[level]}
          >
            <ThemedText
              type="label"
              style={{ color: isSelected ? colors.text : colors.textSecondary }}
            >
              {Localization.urgency[level]}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    // Large text on a small screen takes a second row instead of breaking the words.
    flexWrap: 'wrap',
    borderRadius: BorderRadius.sm,
    borderCurve: 'continuous',
    borderWidth: 1,
    overflow: 'hidden',
  },
  segment: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.xs,
    minHeight: 44,
  },
});
