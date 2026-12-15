import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';

import { devicePairingStore, type DevicePairingStore } from './device-secret';
import { lockGuardianMode } from './guardian-unlock';
import { card } from '@/theme/effects';

export interface StudentModeReturnProps {
  /** Guardian mode is locked again: the route re-runs the guard, which opens the picker. */
  onLocked: () => void;
  /** Bumped when the home regains focus, to re-read the pairing. */
  refreshKey?: number;
  pairingStore?: DevicePairingStore;
  lock?: () => void;
}

/**
 * On the guardian home of a device that stays paired after the exit (M01-R13): a way back to
 * student mode that only locks guardian mode again, without pairing the device a second time.
 * Renders nothing on a device that is not paired.
 */
export function StudentModeReturn({
  onLocked,
  refreshKey = 0,
  pairingStore = devicePairingStore,
  lock = lockGuardianMode,
}: StudentModeReturnProps) {
  const { t } = useTranslation();
  const [paired, setPaired] = useState(false);

  useEffect(() => {
    let active = true;
    pairingStore
      .load()
      .then((pairing) => {
        if (active) setPaired(pairing !== null);
      })
      .catch(() => {
        if (active) setPaired(false);
      });
    return () => {
      active = false;
    };
  }, [pairingStore, refreshKey]);

  if (!paired) return null;
  return (
    <View style={card} className="gap-s3 rounded-card bg-surface-1 p-s4">
      <View className="gap-s1">
        <Text accessibilityRole="header" className="font-sans-semibold text-row text-text">
          {t('studentModeReturn.title')}
        </Text>
        <Text className="font-sans text-body text-text-2">{t('studentModeReturn.body')}</Text>
      </View>
      <Button
        variant="outline"
        label={t('studentModeReturn.action')}
        onPress={() => {
          lock();
          onLocked();
        }}
      />
    </View>
  );
}
