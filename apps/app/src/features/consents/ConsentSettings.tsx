import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { SettingsFrame } from '@/components/ui/SettingsFrame';
import type { ConsentType } from '@/features/guard/blocking-errors';
import type { LegalDocument } from '@/features/onboarding/onboarding-api';
import { confirmDestructive, type ConfirmDestructive } from '@/platform/confirm';
import { colors } from '@/theme/tokens';

import { buildConsentGroups, type ConsentGroup, type ConsentItem } from './consent-groups';
import {
  consentsApi,
  type ConsentsApi,
  type ConsentsError,
  type ConsentState,
  type ConsentStudent,
} from './consents-api';
import { card } from '@/theme/effects';

/** Where each consent's title, summary and acceptance text live in `packages/i18n`. */
export const CONSENT_COPY: Record<ConsentType, string> = {
  terms: 'onboarding.consents.documents.terms',
  privacy_policy: 'onboarding.consents.documents.privacyPolicy',
  minor_profile: 'studentConsents.documents.minorProfile',
  ai_processing: 'studentConsents.documents.aiProcessing',
};

export function isConsentType(value: unknown): value is ConsentType {
  return typeof value === 'string' && Object.keys(CONSENT_COPY).includes(value);
}

type Load =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; consents: ConsentState[]; groups: ConsentGroup[] };

export interface ConsentSettingsProps {
  onBack?: () => void;
  /** Opens the full document (in-app browser). */
  openDocument: (url: string) => void;
  /** The consent a `CONSENT_REQUIRED` response sent the guardian to (M01-R16). */
  focus?: { consent: ConsentType; studentId: string | null };
  api?: ConsentsApi;
  confirm?: ConfirmDestructive;
  /** The family time zone (`families.timezone`) for the dates; task 1 passes it. */
  timeZone?: string;
}

const itemKey = (item: { type: string; studentId: string | null }) =>
  `${item.type}:${item.studentId ?? 'account'}`;

/**
 * Ajustes > Autorizaciones (M01-R15): the account consents and each student's consents, with
 * their state. A consent is withdrawn only after the platform confirmation states the
 * consequence; a withdrawn, missing or outdated one can be given again for the current version.
 */
export function ConsentSettings({
  onBack,
  openDocument,
  focus,
  api = consentsApi,
  confirm = confirmDestructive,
  timeZone,
}: ConsentSettingsProps) {
  const { t, i18n } = useTranslation();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [students, setStudents] = useState<ConsentStudent[]>([]);
  const [documents, setDocuments] = useState<LegalDocument[]>([]);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<ConsentsError | null>(null);

  const fetchAll = useCallback(() => {
    let active = true;
    Promise.all([api.listConsents(), api.listStudents(), api.getLegalDocuments()]).then(
      ([consents, loadedStudents, loadedDocuments]) => {
        if (!active) return;
        setStudents(loadedStudents);
        setDocuments(loadedDocuments);
        setLoad({
          status: 'ready',
          consents,
          groups: buildConsentGroups(consents, loadedStudents, loadedDocuments),
        });
      },
      () => {
        if (active) setLoad({ status: 'error' });
      },
    );
    return () => {
      active = false;
    };
  }, [api]);

  useEffect(fetchAll, [fetchAll]);

  const reload = () => {
    setLoad({ status: 'loading' });
    fetchAll();
  };

  const day = (iso: string) =>
    new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeZone }).format(new Date(iso));

  const nameOf = (studentId: string | null) =>
    students.find((s) => s.id === studentId)?.displayName ?? t('studentConsents.nameFallback');

  const titleOf = (type: ConsentType) => t(`${CONSENT_COPY[type]}.title`);

  async function decide(item: ConsentItem, granted: boolean) {
    if (!item.currentVersion) return;
    setError(null);
    if (!granted) {
      const confirmed = await confirm({
        title: t('guardianConsents.confirm.title', { consent: titleOf(item.type) }),
        message: item.studentId
          ? t('guardianConsents.confirm.student', { name: nameOf(item.studentId) })
          : t('guardianConsents.confirm.account'),
        confirmLabel: t('guardianConsents.confirm.action'),
        cancelLabel: t('guardianConsents.confirm.cancel'),
      });
      if (!confirmed) return;
    }
    setBusyKey(itemKey(item));
    const result = await api
      .record({
        type: item.type,
        version: item.currentVersion,
        granted,
        ...(item.studentId ? { studentId: item.studentId } : {}),
      })
      .catch(() => ({ ok: false as const, error: 'unknown' as const }));
    setBusyKey(null);
    if (!result.ok) {
      // A new document version came out while the screen was open: show it.
      if (result.error === 'outdated') reload();
      setError(result.error);
      return;
    }
    setLoad((current) => {
      if (current.status !== 'ready') return current;
      const consents = [
        ...current.consents.filter((c) => itemKey(c) !== itemKey(result.state)),
        result.state,
      ];
      return {
        status: 'ready',
        consents,
        groups: buildConsentGroups(consents, students, documents),
      };
    });
  }

  const statusText = (item: ConsentItem) => {
    switch (item.status) {
      case 'granted':
        return t('guardianConsents.status.granted', {
          date: day(item.state?.decidedAt ?? ''),
          version: item.state?.version,
        });
      case 'outdated':
        return t('guardianConsents.status.outdated', { version: item.currentVersion });
      case 'revoked':
        return t('guardianConsents.status.revoked', { date: day(item.state?.decidedAt ?? '') });
      case 'missing':
        return t('guardianConsents.status.missing');
    }
  };

  const renderItem = (item: ConsentItem) => {
    const title = titleOf(item.type);
    const name = item.studentId ? nameOf(item.studentId) : null;
    const action =
      item.status === 'granted'
        ? t('guardianConsents.revoke')
        : t(`guardianConsents.grant.${item.status}`);
    const actionLabel = name
      ? t('guardianConsents.actionLabelFor', { action, consent: title, name })
      : t('guardianConsents.actionLabel', { action, consent: title });
    const key = itemKey(item);
    return (
      <View
        key={key}
        testID={`consent-${key}`}
        style={card}
        className="gap-s3 rounded-card bg-surface-1 p-s4"
      >
        <View className="gap-s1">
          <Text className="font-sans-semibold text-body text-text">{title}</Text>
          <Text className="text-secondary font-sans text-text-2">{statusText(item)}</Text>
        </View>
        <Text className="font-sans text-body text-text-2">
          {t(`${CONSENT_COPY[item.type]}.summary`, { name })}
        </Text>
        {item.url ? (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`${t('onboarding.consents.readFull')}: ${title}`}
            accessibilityHint={t('onboarding.consents.readFullHint')}
            onPress={() => openDocument(item.url ?? '')}
            className="min-h-tap justify-center self-start"
          >
            <Text className="text-secondary font-sans-semibold text-text underline">
              {t('onboarding.consents.readFull')}
            </Text>
          </Pressable>
        ) : null}
        {item.currentVersion ? (
          <View className="self-start">
            <Button
              variant={item.status === 'granted' ? 'outline' : 'primary'}
              label={action}
              accessibilityLabel={actionLabel}
              loading={busyKey === key}
              disabled={busyKey !== null}
              onPress={() => void decide(item, item.status !== 'granted')}
            />
          </View>
        ) : null}
      </View>
    );
  };

  let content;
  if (load.status === 'loading') {
    content = <ActivityIndicator color={colors.text} accessibilityLabel={t('common.loading')} />;
  } else if (load.status === 'error') {
    content = (
      <View className="gap-s4">
        <Notice tone="error" message={t('guardianConsents.errors.load')} />
        <Button label={t('common.retry')} onPress={reload} />
      </View>
    );
  } else {
    content = (
      <View className="gap-s5">
        {focus ? (
          <Notice
            tone="info"
            message={
              focus.studentId
                ? t('guardianConsents.requiredFor', {
                    consent: titleOf(focus.consent),
                    name: nameOf(focus.studentId),
                  })
                : t('guardianConsents.required', { consent: titleOf(focus.consent) })
            }
          />
        ) : null}
        {error ? <Notice tone="error" message={t(`guardianConsents.errors.${error}`)} /> : null}
        {load.groups.map((group) => (
          <View key={group.student?.id ?? 'account'} className="gap-s3">
            <Text accessibilityRole="header" className="font-display text-row text-text">
              {group.student ? group.student.displayName : t('guardianConsents.account')}
            </Text>
            {group.items.map(renderItem)}
          </View>
        ))}
      </View>
    );
  }

  return (
    <SettingsFrame
      title={t('guardianConsents.title')}
      body={t('guardianConsents.body')}
      onBack={onBack}
    >
      {content}
    </SettingsFrame>
  );
}
