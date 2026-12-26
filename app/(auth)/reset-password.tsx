import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  type TextInputInstance,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { TextInput } from '@/components/ui/text-input';
import { MIN_PASSWORD_LENGTH } from '@/constants/validation';
import { Localization } from '@/constants/localization';
import { BorderRadius, Spacing } from '@/constants/spacing';
import { useThemeColor } from '@/hooks/use-theme-color';
import { signInWithResetCode, updatePassword } from '@/services/auth';

export default function ResetPasswordScreen() {
  const insets = useSafeAreaInsets();
  const backgroundColor = useThemeColor({}, 'background');
  const successColor = useThemeColor({}, 'success');
  const successBg = useThemeColor({}, 'successMuted');
  const errorColor = useThemeColor({}, 'error');
  const errorMutedBg = useThemeColor({}, 'errorMuted');

  const confirmRef = useRef<TextInputInstance>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  // The code comes from the link in the email. It can be tried only once.
  const { code } = useLocalSearchParams<{ code?: string }>();
  const triedCode = useRef<string>(undefined);
  const [checked, setChecked] = useState<{ code: string; isValid: boolean } | null>(null);
  useEffect(() => {
    if (!code || triedCode.current === code) return;
    triedCode.current = code;
    signInWithResetCode(code)
      .then(({ error: linkError, isReset }) => {
        if (linkError) console.warn('[auth] Reset link refused:', linkError.message);
        else if (!isReset) {
          // A Google sign-in that worked, or a link from before.
          router.dismissTo('/');
          return;
        }
        setChecked({ code, isValid: !linkError });
      })
      .catch((err) => {
        console.warn('[auth] Reset link check failed:', err);
        setChecked({ code, isValid: false });
      });
  }, [code]);
  const isChecking = !!code && checked?.code !== code;
  // Opening the used link again brings no code. The session of the first time still works.
  const isLinkValid = !!checked?.isValid && (!code || checked.code === code);

  const handleSubmit = useCallback(async () => {
    setError(null);

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(Localization.resetPassword.errors.passwordTooShort);
      return;
    }
    if (password !== confirmPassword) {
      setError(Localization.resetPassword.errors.passwordsMismatch);
      return;
    }

    setIsLoading(true);
    try {
      const { error: updateError } = await updatePassword(password);
      if (updateError) {
        console.warn('[auth] Password update error:', updateError.message);
        const msg = updateError.message.toLowerCase();
        if (updateError.code === 'same_password') {
          setError(Localization.resetPassword.errors.samePassword);
        } else if (msg.includes('session') || msg.includes('not authenticated') || msg.includes('token')) {
          setError(Localization.resetPassword.errors.sessionExpired);
        } else {
          setError(Localization.resetPassword.errors.updateFailed);
        }
      } else {
        setIsSuccess(true);
      }
    } catch (err) {
      console.warn('[auth] Password update failed:', err);
      setError(Localization.errors.generic);
    } finally {
      setIsLoading(false);
    }
  }, [password, confirmPassword]);

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor }]}
      behavior="padding"
      // On iOS the list moves by itself: this view would ignore that the window starts lower.
      enabled={Platform.OS !== 'ios'}
    >
      <ScrollView
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + Spacing['3xl'], paddingBottom: insets.bottom + Spacing.lg },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <ThemedText type="h1">{Localization.resetPassword.header}</ThemedText>

        {isSuccess ? (
          <View style={styles.form}>
            <View
              style={[styles.successBox, { backgroundColor: successBg }]}
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
            >
              <ThemedText type="body" style={{ color: successColor }}>
                {Localization.resetPassword.success}
              </ThemedText>
            </View>
            <Button
              variant="primary"
              title={Localization.resetPassword.continue}
              onPress={() => router.dismissTo('/')}
            />
          </View>
        ) : isChecking ? (
          <ActivityIndicator accessibilityLabel={Localization.states.loading} />
        ) : !isLinkValid ? (
          <View style={styles.form}>
            <View
              style={[styles.errorBox, { backgroundColor: errorMutedBg }]}
              accessibilityRole="alert"
              accessibilityLiveRegion="assertive"
            >
              <ThemedText type="caption" style={{ color: errorColor }}>
                {Localization.resetPassword.invalidLink}
              </ThemedText>
            </View>
            <Button
              variant="primary"
              title={Localization.resetPassword.requestNewLink}
              onPress={() => router.replace('/forgot-password')}
            />
          </View>
        ) : (
          <View style={styles.form}>
            <TextInput
              label={Localization.resetPassword.newPasswordLabel}
              placeholder={Localization.placeholders.password}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="next"
              onSubmitEditing={() => confirmRef.current?.focus()}
              editable={!isLoading}
            />
            <TextInput
              ref={confirmRef}
              label={Localization.resetPassword.confirmPasswordLabel}
              placeholder={Localization.placeholders.password}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="done"
              onSubmitEditing={handleSubmit}
              editable={!isLoading}
            />

            {error && (
              <View
                style={[styles.errorBox, { backgroundColor: errorMutedBg }]}
                accessibilityRole="alert"
                accessibilityLiveRegion="assertive"
              >
                <ThemedText type="caption" style={{ color: errorColor }}>
                  {error}
                </ThemedText>
              </View>
            )}

            <Button
              variant="primary"
              title={Localization.resetPassword.submitButton}
              onPress={handleSubmit}
              isLoading={isLoading}
            />
          </View>
        )}

        {!isSuccess && (
          <Pressable
            onPress={() => router.dismissTo('/')}
            disabled={isLoading}
            hitSlop={12}
            accessibilityRole="link"
            accessibilityLabel={Localization.actions.back}
          >
            <ThemedText type="link" style={styles.backLink}>
              {Localization.actions.back}
            </ThemedText>
          </Pressable>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: Spacing.lg,
    gap: Spacing['2xl'],
  },
  form: {
    gap: Spacing.lg,
  },
  successBox: {
    padding: Spacing.lg,
    borderRadius: BorderRadius.sm,
    borderCurve: 'continuous',
  },
  errorBox: {
    padding: Spacing.md,
    borderRadius: BorderRadius.sm,
    borderCurve: 'continuous',
  },
  backLink: {
    textAlign: 'center',
  },
});
