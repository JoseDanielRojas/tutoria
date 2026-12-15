import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { colors } from '@/theme/tokens';

import { MIN_PASSWORD_LENGTH, type AuthErrorKey } from './auth-api';
import { useAuthApi } from './AuthProvider';
import { nightSky } from '@/theme/effects';

export interface CallbackScreenProps {
  code: string | undefined;
  onAuthenticated: () => void;
  onRetry: () => void;
}

/** Exchanges a redirect `code` for a session exactly once (M01-R01). */
export function CallbackScreen({ code, onAuthenticated, onRetry }: CallbackScreenProps) {
  const { t } = useTranslation();
  const api = useAuthApi();
  const [error, setError] = useState<AuthErrorKey | null>(code ? null : 'linkInvalid');
  // A PKCE code is single-use: StrictMode's double effect must not spend it twice.
  const started = useRef(false);

  useEffect(() => {
    if (!code || started.current) return;
    started.current = true;
    api
      .completeRedirect(code)
      .then((result) => {
        if (result.ok === true) onAuthenticated();
        else setError(result.ok === false ? result.error : 'linkInvalid');
      })
      .catch(() => setError('unknown'));
  }, [api, code, onAuthenticated]);

  return (
    <SafeAreaView className="flex-1 bg-ground" style={nightSky}>
      <View className="flex-1 justify-center gap-s5 px-s4 tablet:mx-auto tablet:w-[480px]">
        {error ? (
          <>
            <Notice
              tone="error"
              message={t(`auth.errors.${error}`, { count: MIN_PASSWORD_LENGTH })}
            />
            <Button label={t('auth.callback.retry')} onPress={onRetry} />
          </>
        ) : (
          <View className="items-center gap-s3" accessibilityLiveRegion="polite">
            <ActivityIndicator color={colors.text} />
            <Text className="font-sans text-body text-text">{t('auth.callback.loading')}</Text>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}
