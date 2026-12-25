import { Keyboard, TextInput } from 'react-native';

/** In case nothing says that the keyboard is gone, for example with a separate keyboard. */
const MAX_CLOSE_MS = 500;

/**
 * Closes the keyboard and waits until it is gone. iOS corrects the last word when its field
 * loses the focus and reports that change only afterwards. Whoever goes on right away works
 * with the old text and takes the correction for typing.
 */
export async function closeKeyboard(): Promise<void> {
  // Does not exist on web.
  if (!TextInput.State.currentlyFocusedInput?.()) return;
  await new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      subscription.remove();
      resolve();
    };
    const timer = setTimeout(finish, MAX_CLOSE_MS);
    const subscription = Keyboard.addListener('keyboardDidHide', finish);
    Keyboard.dismiss();
  });
}
