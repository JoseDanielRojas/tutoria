import { useLocalSearchParams, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';

import { ConsentSettings, isConsentType } from '@/features/consents/ConsentSettings';

// Ajustes > Autorizaciones (M01-R15). `CONSENT_REQUIRED` lands here with `?consent=` (and
// `studentId` for a per-student consent, M01-R16).
export default function GuardianConsents() {
  const router = useRouter();
  const { consent, studentId } = useLocalSearchParams<{ consent?: string; studentId?: string }>();
  return (
    <ConsentSettings
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/guardian/settings'))}
      openDocument={(url) => void WebBrowser.openBrowserAsync(url)}
      focus={isConsentType(consent) ? { consent, studentId: studentId ?? null } : undefined}
    />
  );
}
