import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { Notice } from '@/components/ui/Notice';
import { PlaceholderScreen } from '@/components/ui/PlaceholderScreen';
import type { ConsentType } from '@/features/guard/blocking-errors';

const CONSENT_TITLE: Record<ConsentType, string> = {
  terms: 'onboarding.consents.documents.terms.title',
  privacy_policy: 'onboarding.consents.documents.privacyPolicy.title',
  minor_profile: 'studentConsents.documents.minorProfile.title',
  ai_processing: 'studentConsents.documents.aiProcessing.title',
};

function isConsentType(value: unknown): value is ConsentType {
  return typeof value === 'string' && Object.keys(CONSENT_TITLE).includes(value);
}

// Consents in Ajustes: view, revoke and re-grant are M01 task 13 (M01-R15). `CONSENT_REQUIRED`
// already lands here with `?consent=` (and `studentId` for a per-student consent, M01-R16).
export default function GuardianConsents() {
  const { t } = useTranslation();
  const { consent } = useLocalSearchParams<{ consent?: string }>();
  return (
    <PlaceholderScreen titleKey="guardianConsents.title">
      {isConsentType(consent) ? (
        <Notice
          tone="info"
          message={t('guardianConsents.required', { consent: t(CONSENT_TITLE[consent]) })}
        />
      ) : null}
    </PlaceholderScreen>
  );
}
