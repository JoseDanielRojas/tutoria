import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { SettingsFrame } from '@/components/ui/SettingsFrame';
import { confirmDestructive, type ConfirmDestructive } from '@/platform/confirm';
import { colors } from '@/theme/tokens';

import { devicesApi, type Device, type DevicesApi, type DevicesError } from './devices-api';
import { card } from '@/theme/effects';

type Load = { status: 'loading' } | { status: 'error' } | { status: 'ready'; devices: Device[] };

export interface DeviceListProps {
  onBack?: () => void;
  api?: DevicesApi;
  confirm?: ConfirmDestructive;
  /**
   * The family time zone (`families.timezone`) for the dates. Task 1 passes it from `GET /v1/me`;
   * until then the device's own zone is used.
   */
  timeZone?: string;
}

/**
 * Ajustes > Dispositivos (M01-R15): every device paired for student mode, with its name,
 * platform, paired date and last use. A device is revoked only after the platform confirmation
 * states the consequence; revoked devices stay listed without actions.
 */
export function DeviceList({
  onBack,
  api = devicesApi,
  confirm = confirmDestructive,
  timeZone,
}: DeviceListProps) {
  const { t, i18n } = useTranslation();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<DevicesError | null>(null);

  const fetchDevices = useCallback(() => {
    let active = true;
    api.list().then(
      (result) => {
        if (active)
          setLoad(result.ok ? { status: 'ready', devices: result.devices } : { status: 'error' });
      },
      () => {
        if (active) setLoad({ status: 'error' });
      },
    );
    return () => {
      active = false;
    };
  }, [api]);

  useEffect(fetchDevices, [fetchDevices]);

  const day = (iso: string) =>
    new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeZone }).format(new Date(iso));

  async function revoke(device: Device) {
    setError(null);
    const confirmed = await confirm({
      title: t('devices.confirm.title', { name: device.name }),
      message: t('devices.confirm.message'),
      confirmLabel: t('devices.confirm.action'),
      cancelLabel: t('devices.confirm.cancel'),
    });
    if (!confirmed) return;
    setBusyId(device.id);
    const result = await api
      .revoke(device.id)
      .catch(() => ({ ok: false as const, error: 'unknown' as const }));
    setBusyId(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    const revokedAt = new Date().toISOString();
    setLoad((current) =>
      current.status === 'ready'
        ? {
            status: 'ready',
            devices: current.devices.map((d) => (d.id === device.id ? { ...d, revokedAt } : d)),
          }
        : current,
    );
  }

  const renderDevice = (device: Device) => (
    <View
      key={device.id}
      testID={`device-${device.id}`}
      style={card}
      className="gap-s3 rounded-card bg-surface-1 p-s4"
    >
      <View className="gap-s1">
        <Text className="font-sans-semibold text-body text-text">{device.name}</Text>
        <Text className="text-secondary font-sans text-text-2">
          {t(`devices.platform.${device.platform}`)}
        </Text>
        <Text className="text-secondary font-sans text-text-2">
          {t('devices.pairedOn', { date: day(device.createdAt) })}
        </Text>
        <Text className="text-secondary font-sans text-text-2">
          {device.revokedAt
            ? t('devices.revokedOn', { date: day(device.revokedAt) })
            : device.lastSeenAt
              ? t('devices.lastSeen', { date: day(device.lastSeenAt) })
              : t('devices.neverSeen')}
        </Text>
      </View>
      {device.revokedAt ? null : (
        <View className="self-start">
          <Button
            variant="outline"
            label={t('devices.revoke')}
            accessibilityLabel={t('devices.revokeLabel', { name: device.name })}
            loading={busyId === device.id}
            disabled={busyId !== null}
            onPress={() => void revoke(device)}
          />
        </View>
      )}
    </View>
  );

  let content;
  if (load.status === 'loading') {
    content = <ActivityIndicator color={colors.text} accessibilityLabel={t('common.loading')} />;
  } else if (load.status === 'error') {
    content = (
      <View className="gap-s4">
        <Notice tone="error" message={t('devices.errors.load')} />
        <Button
          label={t('common.retry')}
          onPress={() => {
            setLoad({ status: 'loading' });
            fetchDevices();
          }}
        />
      </View>
    );
  } else {
    const active = load.devices.filter((d) => !d.revokedAt);
    const revoked = load.devices.filter((d) => d.revokedAt);
    content = (
      <View className="gap-s5">
        {error ? <Notice tone="error" message={t(`devices.errors.${error}`)} /> : null}
        {active.length === 0 ? (
          <Text className="font-sans text-body text-text-2">{t('devices.empty')}</Text>
        ) : (
          <View className="gap-s3">{active.map(renderDevice)}</View>
        )}
        {revoked.length > 0 ? (
          <View className="gap-s3">
            <Text accessibilityRole="header" className="font-display text-row text-text">
              {t('devices.revokedTitle')}
            </Text>
            {revoked.map(renderDevice)}
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <SettingsFrame title={t('devices.title')} body={t('devices.body')} onBack={onBack}>
      {content}
    </SettingsFrame>
  );
}
