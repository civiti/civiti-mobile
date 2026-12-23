import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { Localization } from '@/constants/localization';
import { AI_PHOTO_CONSENT_KEY } from '@/constants/storage-keys';

// Kept per account: one person's choice must not count for the next one on the same phone.
const keyFor = (userId: string) => `${AI_PHOTO_CONSENT_KEY}/${userId}`;

/** True or false once the person has chosen, null before. */
export async function getAiConsent(userId: string): Promise<boolean | null> {
  try {
    const choice = await AsyncStorage.getItem(keyFor(userId));
    return choice == null ? null : choice === 'yes';
  } catch (err) {
    console.warn('[ai-consent] Read failed, asking again:', err);
    return null;
  }
}

export async function setAiConsent(userId: string, isAllowed: boolean): Promise<void> {
  await AsyncStorage.setItem(keyFor(userId), isAllowed ? 'yes' : 'no');
}

/**
 * Asks before the first photos go to the AI provider. Resolves to true once the
 * person has agreed. A "no" is remembered too, and only asked again on request.
 */
export async function ensureAiConsent(
  userId: string,
  { askAgain = false } = {},
): Promise<boolean> {
  const choice = await getAiConsent(userId);
  if (choice === true || (choice === false && !askAgain)) return choice;

  const text = Localization.aiConsent;
  const answer = await new Promise<boolean | null>((resolve) => {
    Alert.alert(
      text.title,
      text.message,
      [
        { text: text.decline, onPress: () => resolve(false) },
        { text: text.accept, onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(null) },
    );
  });
  if (answer == null) return false;

  try {
    await setAiConsent(userId, answer);
  } catch (err) {
    console.warn('[ai-consent] Save failed, will ask again next time:', err);
  }
  return answer;
}
