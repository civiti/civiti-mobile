import { Image } from 'expo-image';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Localization } from '@/constants/localization';
import { BorderRadius, Spacing } from '@/constants/spacing';
import { BrandColors, Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import type { DraftAutofill } from '@/store/issue-draft';
import { useIssueDraft } from '@/store/issue-draft-context';
import { getDraftPhotoUri } from '@/utils/draft-photos';

const PHOTO_SIZE = 72;
/** Here the number plate is the evidence. */
const PLATE_PROBLEMS = ['illegalParking', 'abandonedVehicle'];

const text = Localization.newIssue;

/** What others will be able to see in the photos, at most one sentence of warning. */
function getPrivacyNote(autofill: DraftAutofill | null): string | null {
  if (!autofill) return null;
  const { facesVisible, licensePlatesVisible, problemType } = autofill;
  const hasPlates = licensePlatesVisible && !PLATE_PROBLEMS.includes(problemType ?? '');
  if (facesVisible && hasPlates) return text.facesAndPlatesVisible;
  if (facesVisible) return text.facesVisible;
  return hasPlates ? text.platesVisible : null;
}

/** The photos with their upload state. A tap changes them, or uploads a failed one again. */
export function DetailsPhotos({ onChange }: { onChange: () => void }) {
  const scheme = useColorScheme() ?? 'light';
  const { draft, isAutofilling, getUploadState, retryUpload } = useIssueDraft();
  const privacyNote = isAutofilling ? null : getPrivacyNote(draft.autofill);

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.strip}
        contentContainerStyle={styles.stripContent}
      >
        {draft.photos.map((photo, index) => {
          const state = getUploadState(photo);
          const hasFailed = state === 'failed';
          return (
            <Pressable
              key={photo.id}
              style={styles.photo}
              onPress={hasFailed ? () => retryUpload(photo) : onChange}
              accessibilityRole="button"
              accessibilityLabel={hasFailed ? text.retryPhoto(index + 1) : text.photo(index + 1)}
              accessibilityHint={hasFailed ? undefined : text.changePhotos}
              accessibilityState={{ busy: state === 'uploading' }}
            >
              <Image
                source={{ uri: getDraftPhotoUri(photo) }}
                style={styles.image}
                contentFit="cover"
                accessible={false}
              />
              {state === 'done' ? null : (
                <View style={styles.photoState}>
                  {hasFailed ? (
                    <IconSymbol name="arrow.clockwise" size={24} color={BrandColors.white} />
                  ) : (
                    <ActivityIndicator color={BrandColors.white} />
                  )}
                </View>
              )}
            </Pressable>
          );
        })}
        <Pressable
          style={[
            styles.photo,
            styles.changeButton,
            { backgroundColor: Colors[scheme].surface, borderColor: Colors[scheme].border },
          ]}
          onPress={onChange}
          accessibilityRole="button"
          accessibilityLabel={text.changePhotos}
        >
          <IconSymbol name="camera.fill" size={24} color={Colors[scheme].textSecondary} />
        </Pressable>
      </ScrollView>

      {privacyNote ? (
        <View style={styles.note}>
          <IconSymbol
            name="exclamationmark.triangle.fill"
            size={16}
            color={Colors[scheme].textSecondary}
          />
          <ThemedText type="caption" style={styles.noteText}>
            {privacyNote}
          </ThemedText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.sm,
  },
  // Lets the photos scroll to the edges of the screen.
  strip: {
    marginHorizontal: -Spacing.lg,
  },
  stripContent: {
    paddingHorizontal: Spacing.lg,
    gap: Spacing.sm,
  },
  photo: {
    width: PHOTO_SIZE,
    height: PHOTO_SIZE,
    borderRadius: BorderRadius.sm,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  photoState: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BrandColors.oxfordBlue50,
  },
  changeButton: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  note: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  noteText: {
    flex: 1,
  },
});
