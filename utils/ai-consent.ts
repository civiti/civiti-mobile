import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { Localization } from '@/constants/localization';
import { AI_TEXT_CONSENT_KEY } from '@/constants/storage-keys';

// Kept per account: one person's choice must not count for the next one on the same phone.
const keyFor = (userId: string) => `${AI_TEXT_CONSENT_KEY}/${userId}`;

export async function hasAiTextConsent(userId: string): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(keyFor(userId))) === 'yes';
  } catch (err) {
    console.warn('[ai-consent] Read failed, asking again:', err);
    return false;
  }
}

export async function withdrawAiTextConsent(userId: string): Promise<void> {
  await AsyncStorage.removeItem(keyFor(userId));
}

/** Asks before the first text goes to the AI provider. Resolves to true once the person has agreed. */
export async function ensureAiTextConsent(userId: string): Promise<boolean> {
  if (await hasAiTextConsent(userId)) return true;

  const text = Localization.aiConsent;
  const hasAgreed = await new Promise<boolean>((resolve) => {
    Alert.alert(
      text.title,
      text.message,
      [
        { text: text.decline, onPress: () => resolve(false) },
        { text: text.accept, onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
  if (!hasAgreed) return false;

  try {
    await AsyncStorage.setItem(keyFor(userId), 'yes');
  } catch (err) {
    console.warn('[ai-consent] Save failed, will ask again next time:', err);
  }
  return true;
}
