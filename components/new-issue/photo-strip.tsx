import { Image } from 'expo-image';
import { useRef, type ComponentRef } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { IconSymbol } from '@/components/ui/icon-symbol';
import { Localization } from '@/constants/localization';
import { BorderRadius, Spacing } from '@/constants/spacing';
import { BrandColors } from '@/constants/theme';
import type { DraftPhoto } from '@/store/issue-draft';
import { getDraftPhotoUri } from '@/utils/draft-photos';

import type { PendingPhoto } from './photo-queue';

export const THUMBNAIL_SIZE = 64;
const DELETE_TARGET_SIZE = 44;
/**
 * The delete target sticks out of the corner by this much, into the space between the
 * photos. On the photo it covers only the visible X: there is no undo.
 */
const TARGET_OVERHANG = Spacing.xl;
export const STRIP_HEIGHT = THUMBNAIL_SIZE + TARGET_OVERHANG;

type PhotoStripProps = {
  photos: DraftPhoto[];
  pending: PendingPhoto[];
  onRemove: (photo: DraftPhoto) => void;
};

/** The photos of the report on a dark background. A pending one can't be deleted yet. */
export function PhotoStrip({ photos, pending, onRemove }: PhotoStripProps) {
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const lastWidth = useRef(0);

  const showNewest = (width: number) => {
    if (width > lastWidth.current) scrollRef.current?.scrollToEnd({ animated: true });
    lastWidth.current = width;
  };

  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      onContentSizeChange={showNewest}
      contentContainerStyle={styles.content}
    >
      {photos.map((photo, index) => (
        <View key={photo.id} style={styles.tile}>
          <Image
            source={{ uri: getDraftPhotoUri(photo) }}
            style={styles.thumbnail}
            contentFit="cover"
            accessible
            accessibilityRole="image"
            accessibilityLabel={Localization.newIssue.photo(index + 1)}
          />
          <Pressable
            onPress={() => onRemove(photo)}
            style={styles.delete}
            accessibilityRole="button"
            accessibilityLabel={Localization.newIssue.deletePhoto(index + 1)}
          >
            <View style={styles.deleteIcon}>
              <IconSymbol name="xmark" size={16} color={BrandColors.white} />
            </View>
          </Pressable>
        </View>
      ))}
      {pending.map(({ id, uri }, index) => (
        <View key={`pending-${id}`} style={styles.tile}>
          <View
            style={styles.thumbnail}
            accessible
            accessibilityRole="image"
            accessibilityLabel={Localization.newIssue.photo(photos.length + index + 1)}
            accessibilityState={{ busy: true }}
          >
            {uri != null && (
              <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
            )}
            <ActivityIndicator color={BrandColors.white} style={styles.spinner} />
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    // On the right, the last photo brings its own space.
    paddingLeft: Spacing.lg,
  },
  tile: {
    paddingTop: TARGET_OVERHANG,
    paddingRight: TARGET_OVERHANG,
  },
  thumbnail: {
    width: THUMBNAIL_SIZE,
    height: THUMBNAIL_SIZE,
    borderRadius: BorderRadius.sm,
    borderCurve: 'continuous',
    overflow: 'hidden',
    backgroundColor: BrandColors.oxfordBlue,
  },
  delete: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: DELETE_TARGET_SIZE,
    height: DELETE_TARGET_SIZE,
    alignItems: 'flex-end',
    padding: TARGET_OVERHANG,
  },
  deleteIcon: {
    padding: Spacing.xs,
    borderRadius: BorderRadius.full,
    backgroundColor: BrandColors.oxfordBlue80,
  },
  spinner: {
    flex: 1,
  },
});
