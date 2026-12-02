import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { ConsentCard } from '@/components/onboarding/ConsentCard';
import { OnboardingFrame } from '@/components/onboarding/OnboardingFrame';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { colors } from '@/theme/tokens';

import { familyDraftStore, type DraftStore } from './family-draft';
import {
  pendingOnboardingApi,
  type AccountConsentType,
  type CreateFamilyError,
  type LegalDocument,
  type OnboardingApi,
} from './onboarding-api';

/** Account-level consents, in display order (M01-R04). */
const ACCOUNT_CONSENTS: readonly { type: AccountConsentType; key: string }[] = [
  { type: 'terms', key: 'terms' },
  { type: 'privacy_policy', key: 'privacyPolicy' },
];

type Documents =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; byType: Map<AccountConsentType, LegalDocument> };

export interface ConsentsStepProps {
  /** The family exists now: the guard moves on to the student step. */
  onCreated: () => void;
  /** No family draft on this device (e.g. opened directly): go back to the family step. */
  onMissingFamily: () => void;
  onBack: () => void;
  /** Opens the full document (in-app browser). */
  openDocument: (url: string) => void;
  api?: OnboardingApi;
  draftStore?: DraftStore;
}

const ERROR_KEY: Record<CreateFamilyError, string> = {
  alreadyCreated: 'auth.errors.unknown',
  validation: 'auth.errors.unknown',
  offline: 'auth.errors.offline',
  unknown: 'auth.errors.unknown',
};

/**
 * Onboarding step 3 (M01-R04): `terms` and `privacy_policy` as separate, unchecked cards with
 * their version; "Continuar" stays disabled until both are checked, then
 * `POST /v1/onboarding {familyName, timezone, consents}` creates the family.
 */
export function ConsentsStep({
  onCreated,
  onMissingFamily,
  onBack,
  openDocument,
  api = pendingOnboardingApi,
  draftStore = familyDraftStore,
}: ConsentsStepProps) {
  const { t } = useTranslation();
  const [documents, setDocuments] = useState<Documents>({ status: 'loading' });
  const [checked, setChecked] = useState<Record<AccountConsentType, boolean>>({
    terms: false,
    privacy_policy: false,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<CreateFamilyError | null>(null);

  // Fetch only: the state starts as `loading`, and `reload` sets it before a later fetch.
  const fetchDocuments = useCallback(() => {
    api
      .getLegalDocuments()
      .then((docs) => {
        const byType = new Map<AccountConsentType, LegalDocument>();
        for (const { type } of ACCOUNT_CONSENTS) {
          const doc = docs.find((d) => d.type === type);
          if (doc) byType.set(type, doc);
        }
        // Without both documents the guardian cannot give an informed consent: treat as an error.
        setDocuments(
          byType.size === ACCOUNT_CONSENTS.length
            ? { status: 'ready', byType }
            : { status: 'error' },
        );
      })
      .catch(() => setDocuments({ status: 'error' }));
  }, [api]);

  useEffect(fetchDocuments, [fetchDocuments]);

  const reload = () => {
    setDocuments({ status: 'loading' });
    fetchDocuments();
  };

  const allChecked = ACCOUNT_CONSENTS.every(({ type }) => checked[type]);

  async function submit() {
    if (documents.status !== 'ready' || !allChecked) return;
    setError(null);
    setSubmitting(true);
    try {
      const draft = await draftStore.load().catch(() => null);
      if (!draft || !draft.familyName.trim()) {
        onMissingFamily();
        return;
      }
      const result = await api.createFamily({
        familyName: draft.familyName.trim(),
        timezone: draft.timezone,
        consents: ACCOUNT_CONSENTS.map(({ type }) => ({
          type,
          version: documents.byType.get(type)?.version ?? '',
          granted: true,
        })),
      });
      if (result.ok || result.error === 'alreadyCreated') {
        await draftStore.clear().catch(() => undefined);
        onCreated();
        return;
      }
      // A changed document version is the likely validation cause: reload what is shown.
      if (result.error === 'validation') reload();
      setError(result.error);
    } catch {
      setError('unknown');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <OnboardingFrame
      step="consents"
      title={t('onboarding.consents.title')}
      body={t('onboarding.consents.body')}
      onContinue={() => void submit()}
      continueLoading={submitting}
      continueDisabled={documents.status !== 'ready' || !allChecked}
      onBack={onBack}
      footerNotice={error ? <Notice tone="error" message={t(ERROR_KEY[error])} /> : null}
    >
      {documents.status === 'loading' ? (
        <View className="items-center py-s6">
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : null}

      {documents.status === 'error' ? (
        <View className="gap-s3">
          <Notice tone="error" message={t('onboarding.consents.loadError')} />
          <Button variant="outline" label={t('common.retry')} onPress={reload} />
        </View>
      ) : null}

      {documents.status === 'ready'
        ? ACCOUNT_CONSENTS.map(({ type, key }) => {
            const doc = documents.byType.get(type);
            if (!doc) return null;
            return (
              <ConsentCard
                key={type}
                title={t(`onboarding.consents.documents.${key}.title`)}
                version={doc.version}
                summary={t(`onboarding.consents.documents.${key}.summary`)}
                acceptLabel={t(`onboarding.consents.documents.${key}.accept`)}
                checked={checked[type]}
                onChange={(value) => setChecked((prev) => ({ ...prev, [type]: value }))}
                onReadFull={() => openDocument(doc.url)}
              />
            );
          })
        : null}
    </OnboardingFrame>
  );
}
