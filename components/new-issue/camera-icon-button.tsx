import type { ComponentProps } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { IconSymbol } from '@/components/ui/icon-symbol';
import { BorderRadius } from '@/constants/spacing';
import { BrandColors } from '@/constants/theme';

const SIZE = 48;

type CameraIconButtonProps = {
  icon: ComponentProps<typeof IconSymbol>['name'];
  label: string;
  onPress: () => void;
};

export function CameraIconButton({ icon, label, onPress }: CameraIconButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <IconSymbol name={icon} size={24} color={BrandColors.white} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: SIZE,
    height: SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BorderRadius.full,
  },
  pressed: {
    backgroundColor: BrandColors.oxfordBlue,
  },
});
