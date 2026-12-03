import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { OnboardingFrame } from '@/components/onboarding/OnboardingFrame';
import { Button } from '@/components/ui/Button';
import { ChoiceList } from '@/components/ui/ChoiceList';
import { TextField } from '@/components/ui/TextField';

import { familyDraftStore, type DraftStore } from './family-draft';
import { DEFAULT_TIMEZONE, TIMEZONES, timezoneLabelKey, type TimezoneId } from './timezones';

const MAX_NAME = 80;

export interface FamilyStepProps {
  /** The draft is saved; go to the account consents step. */
  onContinue: () => void;
  draftStore?: DraftStore;
}

/**
 * Onboarding step 2 (M01-R02): family name and time zone, defaulting to America/Costa_Rica.
 * Nothing is sent yet: the family is created with the account consents (task 5). The draft is
 * kept on the device so a restart does not lose it.
 */
export function FamilyStep({ onContinue, draftStore = familyDraftStore }: FamilyStepProps) {
  const { t } = useTranslation();
  const [familyName, setFamilyName] = useState('');
  const [timezone, setTimezone] = useState<TimezoneId>(DEFAULT_TIMEZONE);
  const [nameError, setNameError] = useState<string>();
  const [choosingTimezone, setChoosingTimezone] = useState(false);
  const [restored, setRestored] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    draftStore
      .load()
      .then((draft) => {
        if (!active || !draft) return;
        setFamilyName(draft.familyName);
        setTimezone(draft.timezone);
      })
      .catch(() => undefined) // No draft is a normal start.
      .finally(() => {
        if (active) setRestored(true);
      });
    return () => {
      active = false;
    };
  }, [draftStore]);

  // Save as the guardian types, but only after the stored draft was read, so it is never
  // overwritten by the empty initial state.
  useEffect(() => {
    if (!restored) return;
    draftStore.save({ familyName, timezone }).catch(() => undefined);
  }, [draftStore, restored, familyName, timezone]);

  async function submit() {
    const name = familyName.trim();
    if (!name) {
      setNameError(t('onboarding.family.nameRequired'));
      return;
    }
    setNameError(undefined);
    setSaving(true);
    try {
      await draftStore.save({ familyName: name, timezone });
    } catch {
      // The draft is a convenience: a storage failure must not block onboarding.
    } finally {
      setSaving(false);
    }
    onContinue();
  }

  return (
    <OnboardingFrame
      step="family"
      title={t('onboarding.family.title')}
      body={t('onboarding.family.body')}
      onContinue={() => void submit()}
      continueLoading={saving}
    >
      <TextField
        label={t('onboarding.family.nameLabel')}
        value={familyName}
        onChangeText={(value) => {
          setFamilyName(value);
          if (nameError && value.trim()) setNameError(undefined);
        }}
        hint={t('onboarding.family.nameHint')}
        error={nameError}
        maxLength={MAX_NAME}
        autoCapitalize="words"
        autoComplete="off"
        returnKeyType="done"
      />

      <View className="gap-s2">
        <Text className="text-secondary font-sans-semibold text-text">
          {t('onboarding.family.timezoneLabel')}
        </Text>
        {choosingTimezone ? (
          <ChoiceList
            label={t('onboarding.family.timezoneLabel')}
            choices={TIMEZONES.map((tz) => ({ value: tz.id, label: t(timezoneLabelKey(tz.id)) }))}
            selected={timezone}
            onSelect={(value) => {
              setTimezone(value);
              setChoosingTimezone(false);
            }}
          />
        ) : (
          <View className="min-h-tap flex-row items-center justify-between rounded-control bg-surface-1 pl-s3">
            <Text className="font-sans text-body text-text">{t(timezoneLabelKey(timezone))}</Text>
            <Button
              variant="text"
              label={t('onboarding.family.changeTimezone')}
              accessibilityHint={t('onboarding.family.timezoneLabel')}
              onPress={() => setChoosingTimezone(true)}
            />
          </View>
        )}
        <Text className="font-sans text-caption text-text-2">
          {t('onboarding.family.timezoneHint')}
        </Text>
      </View>
    </OnboardingFrame>
  );
}
