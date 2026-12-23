import { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';

import { AuthoritySelectCard } from '@/components/authority-select-card';
import { ErrorState } from '@/components/error-state';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { TextInput } from '@/components/ui/text-input';
import type { IssueCategory } from '@/constants/enums';
import { Localization } from '@/constants/localization';
import { Spacing } from '@/constants/spacing';
import { EMAIL_REGEX, MAX_AUTHORITIES } from '@/constants/validation';
import { useAuthorities } from '@/hooks/use-authorities';
import { toDraftAuthority, useSuggestedAuthorities } from '@/hooks/use-suggested-authorities';
import { useThemeColor } from '@/hooks/use-theme-color';
import type { DraftAuthority } from '@/store/issue-draft';

/** Limits of the server for an authority typed by the user. */
const MAX_NAME_LENGTH = 200;
const MAX_EMAIL_LENGTH = 255;

const text = Localization.newIssue;

type AuthorityPickerProps = {
  district: string;
  problemType: string | null;
  category: IssueCategory | null;
  value: DraftAuthority[];
  onChange: (authorities: DraftAuthority[]) => void;
};

const isSameEmail = (a: string, b: string) =>
  a.trim() !== '' && a.trim().toLowerCase() === b.trim().toLowerCase();

const isSameAuthority = (a: DraftAuthority, b: DraftAuthority) =>
  a.authorityId === b.authorityId && (a.authorityId != null || isSameEmail(a.email, b.email));

export function AuthorityPicker({
  district,
  problemType,
  category,
  value,
  onChange,
}: AuthorityPickerProps) {
  const accent = useThemeColor({}, 'accent');
  const suggestions = useSuggestedAuthorities({ district, problemType, category });
  // The server looks at the district only together with the city, and adds the
  // authorities of the whole city.
  const all = useAuthorities({ city: 'București', district });

  const suggested = (suggestions.data ?? []).map(toDraftAuthority);
  const others = (all.data ?? [])
    .map(toDraftAuthority)
    .filter((authority) => !suggested.some((other) => isSameAuthority(other, authority)));
  const listed = [...suggested, ...others];
  // Typed by the user, or no longer offered by the server.
  const unlisted = all.isLoading
    ? []
    : value.filter((chosen) => !listed.some((other) => isSameAuthority(other, chosen)));

  const choose = (authority: DraftAuthority): boolean => {
    const kept = value.filter(({ email }) => !isSameEmail(email, authority.email));
    if (kept.length >= MAX_AUTHORITIES) {
      Alert.alert(text.maxAuthorities(MAX_AUTHORITIES));
      return false;
    }
    onChange([...kept, authority]);
    return true;
  };

  const renderCard = (authority: DraftAuthority) => {
    const isSelected = value.some((chosen) => isSameAuthority(chosen, authority));
    return (
      <AuthoritySelectCard
        key={authority.authorityId ?? authority.email}
        name={authority.name}
        email={authority.email}
        isSelected={isSelected}
        onToggle={() => {
          if (isSelected) onChange(value.filter((chosen) => !isSameAuthority(chosen, authority)));
          else choose(authority);
        }}
      />
    );
  };

  return (
    <View style={styles.container}>
      {suggested.length > 0 ? (
        <View style={styles.group}>
          <ThemedText type="label">{text.suggestedAuthorities}</ThemedText>
          {suggested.map(renderCard)}
        </View>
      ) : null}

      {all.isLoading ? <ActivityIndicator color={accent} /> : null}
      {all.isError ? (
        <ErrorState
          message={text.authoritiesFailed}
          onRetry={() => {
            void all.refetch();
            if (suggestions.isError) void suggestions.refetch();
          }}
        />
      ) : null}

      {others.length + unlisted.length > 0 ? (
        <View style={styles.group}>
          {suggested.length > 0 ? (
            <ThemedText type="label">{text.otherAuthorities}</ThemedText>
          ) : null}
          {others.map(renderCard)}
          {unlisted.map(renderCard)}
        </View>
      ) : null}

      <AddAuthority
        chosenEmails={value.map(({ email }) => email)}
        onAdd={(typed) =>
          // The email of a known authority stands for that authority.
          choose(listed.find(({ email }) => isSameEmail(email, typed.email)) ?? typed)
        }
      />
    </View>
  );
}

function AddAuthority({
  chosenEmails,
  onAdd,
}: {
  chosenEmails: string[];
  /** False when it was not added. */
  onAdd: (authority: DraftAuthority) => boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [hasTried, setHasTried] = useState(false);

  const nameError = name.trim() ? undefined : text.authorityNameRequired;
  const emailError = !EMAIL_REGEX.test(email.trim())
    ? text.authorityEmailInvalid
    : chosenEmails.some((chosen) => isSameEmail(chosen, email))
      ? text.authorityAlreadyChosen
      : undefined;

  const add = () => {
    setHasTried(true);
    if (nameError || emailError) return;
    if (!onAdd({ authorityId: null, name: name.trim(), email: email.trim() })) return;
    setIsOpen(false);
    setName('');
    setEmail('');
    setHasTried(false);
  };

  if (!isOpen) {
    return (
      <Button
        variant="secondary"
        title={text.addAuthority}
        onPress={() => setIsOpen(true)}
      />
    );
  }

  return (
    <View style={styles.group}>
      <TextInput
        label={text.authorityName}
        value={name}
        onChangeText={setName}
        maxLength={MAX_NAME_LENGTH}
        error={hasTried ? nameError : undefined}
        autoFocus
      />
      <TextInput
        label={text.authorityEmail}
        value={email}
        onChangeText={setEmail}
        maxLength={MAX_EMAIL_LENGTH}
        error={hasTried ? emailError : undefined}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="done"
        onSubmitEditing={add}
      />
      <Button variant="secondary" title={text.add} onPress={add} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing['2xl'],
  },
  group: {
    gap: Spacing.sm,
  },
});
