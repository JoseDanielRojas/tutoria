import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { TextField } from '@/components/ui/TextField';
import { AUTH_PROVIDERS, type OAuthProvider } from '@/platform/auth-providers';

import {
  isEmail,
  MIN_PASSWORD_LENGTH,
  type AuthErrorKey,
  type AuthResult,
  type SignUpResult,
} from './auth-api';
import { useAuthApi } from './AuthProvider';
import { nightSky } from '@/theme/effects';

type Mode = 'signIn' | 'signUp';
type Busy = 'password' | 'magic' | OAuthProvider | null;
type Sent = { kind: 'magicLink' | 'confirm'; email: string } | null;

export interface AuthScreenProps {
  mode: Mode;
  /** A session exists: leave the auth flow. */
  onAuthenticated: () => void;
  /** Go to the other mode (sign-in ↔ sign-up). Without it the switch is hidden. */
  onSwitchMode?: () => void;
  onBack: () => void;
  /** Replaces the sign-in title, with a body below it: the exit flow's sign-in (M01-R13). */
  intro?: { title: string; body: string };
}

/** Guardian sign-in and sign-up (M01-R01): Google, Apple, email + password, magic link. */
export function AuthScreen({
  mode,
  onAuthenticated,
  onSwitchMode,
  onBack,
  intro,
}: AuthScreenProps) {
  const { t } = useTranslation();
  const api = useAuthApi();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string>();
  const [passwordError, setPasswordError] = useState<string>();
  const [error, setError] = useState<AuthErrorKey | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [sent, setSent] = useState<Sent>(null);

  const errorText = (key: AuthErrorKey) => t(`auth.errors.${key}`, { count: MIN_PASSWORD_LENGTH });

  async function run(kind: Exclude<Busy, null>, call: () => Promise<AuthResult | SignUpResult>) {
    setError(null);
    setBusy(kind);
    try {
      const result = await call();
      if (result.ok === true) onAuthenticated();
      else if (result.ok === 'confirmEmail') setSent({ kind: 'confirm', email: email.trim() });
      else if (result.ok === false) setError(result.error);
    } catch {
      setError('unknown');
    } finally {
      setBusy(null);
    }
  }

  function validEmail(): boolean {
    const ok = isEmail(email);
    setEmailError(ok ? undefined : t('auth.errors.emailRequired'));
    return ok;
  }

  function submitPassword() {
    const emailOk = validEmail();
    let passwordMessage: string | undefined;
    if (mode === 'signIn' && password.length === 0)
      passwordMessage = t('auth.errors.passwordRequired');
    if (mode === 'signUp' && password.length < MIN_PASSWORD_LENGTH)
      passwordMessage = errorText('weakPassword');
    setPasswordError(passwordMessage);
    if (!emailOk || passwordMessage) return;
    void run('password', () =>
      mode === 'signIn' ? api.signInWithPassword(email, password) : api.signUp(email, password),
    );
  }

  async function sendMagicLink() {
    // The magic link needs no password: drop a leftover password error.
    setPasswordError(undefined);
    if (!validEmail()) return;
    setError(null);
    setBusy('magic');
    try {
      const result = await api.sendMagicLink(email);
      if (result.ok === true) setSent({ kind: 'magicLink', email: email.trim() });
      else if (result.ok === false) setError(result.error);
    } catch {
      setError('unknown');
    } finally {
      setBusy(null);
    }
  }

  if (sent) {
    return (
      <Shell onBack={() => setSent(null)} backLabel={t('common.back')}>
        <Text accessibilityRole="header" className="font-display text-title text-text">
          {t('auth.checkEmail.title')}
        </Text>
        <Text className="font-sans text-body text-text-2">
          {t(sent.kind === 'magicLink' ? 'auth.checkEmail.magicLink' : 'auth.checkEmail.confirm', {
            email: sent.email,
          })}
        </Text>
      </Shell>
    );
  }

  const prefix = mode === 'signIn' ? 'auth.signIn' : 'auth.signUp';
  return (
    <Shell onBack={onBack} backLabel={t('common.back')}>
      <View className="gap-s2">
        <Text accessibilityRole="header" className="font-display text-title text-text">
          {intro?.title ?? t(`${prefix}.title`)}
        </Text>
        {intro ? <Text className="font-sans text-body text-text-2">{intro.body}</Text> : null}
        {mode === 'signUp' ? (
          <Text className="font-sans text-body text-text-2">{t('auth.signUp.body')}</Text>
        ) : null}
      </View>

      {error ? <Notice tone="error" message={errorText(error)} /> : null}

      <View className="gap-s3">
        {AUTH_PROVIDERS.map((provider) => (
          <Button
            key={provider}
            variant="outline"
            label={t(`auth.providers.${provider}`)}
            loading={busy === provider}
            disabled={busy !== null}
            onPress={() => void run(provider, () => api.signInWithProvider(provider))}
          />
        ))}
      </View>

      <View
        className="flex-row items-center gap-s3"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <View className="h-px flex-1 bg-line" />
        <Text className="font-sans text-caption text-text-2">{t('auth.providers.divider')}</Text>
        <View className="h-px flex-1 bg-line" />
      </View>

      <View className="gap-s4">
        <TextField
          label={t('auth.fields.email')}
          value={email}
          onChangeText={setEmail}
          error={emailError}
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="next"
        />
        <TextField
          label={t('auth.fields.password')}
          value={password}
          onChangeText={setPassword}
          error={passwordError}
          hint={
            mode === 'signUp'
              ? t('auth.fields.passwordHint', { count: MIN_PASSWORD_LENGTH })
              : undefined
          }
          secure
          revealLabels={{
            show: t('auth.fields.showPassword'),
            hide: t('auth.fields.hidePassword'),
          }}
          autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
          textContentType={mode === 'signIn' ? 'password' : 'newPassword'}
          returnKeyType="go"
          onSubmitEditing={submitPassword}
        />
        <Button
          label={t(`${prefix}.submit`)}
          loading={busy === 'password'}
          disabled={busy !== null}
          onPress={submitPassword}
        />
        {mode === 'signIn' ? (
          <Button
            variant="outline"
            label={t('auth.signIn.magicLink')}
            loading={busy === 'magic'}
            disabled={busy !== null}
            onPress={() => void sendMagicLink()}
          />
        ) : null}
      </View>

      {onSwitchMode ? (
        <Button variant="text" label={t(`${prefix}.switch`)} onPress={onSwitchMode} />
      ) : null}
    </Shell>
  );
}

function Shell({
  children,
  onBack,
  backLabel,
}: {
  children: React.ReactNode;
  onBack: () => void;
  backLabel: string;
}) {
  return (
    <SafeAreaView className="flex-1 bg-ground" style={nightSky}>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="grow px-s4 pb-s6"
        >
          <View className="w-full gap-s5 tablet:mx-auto tablet:w-[480px]">
            <View className="items-start">
              <Button variant="text" label={backLabel} onPress={onBack} />
            </View>
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
