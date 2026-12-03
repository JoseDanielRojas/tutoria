import type { Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { SetupChecklist } from '@/components/guardian/SetupChecklist';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';

import { checklistVisibilityStore, type ChecklistVisibilityStore } from './checklist-visibility';
import { pendingSetupApi, type SetupApi, type SetupStatus } from './setup-api';
import {
  CALENDAR_SETUP_AVAILABLE,
  buildSetupItems,
  hasPendingItems,
  type SetupItemId,
} from './setup-items';

/** Where each item's flow lives. Calendar: M02; notifications run in place. */
const FLOW: Partial<Record<SetupItemId, Href>> = {
  // The availability editor sits in the weekly plan (FE-PLN-01).
  availability: '/guardian/plan',
  calendar: '/guardian/calendar',
  studentMode: '/student/setup-guardian-pin',
};

type Load =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; setup: SetupStatus; hidden: boolean };

type NoticeKey = 'notificationsDenied' | 'notificationsError';

export interface GuardianSetupProps {
  onNavigate: (href: Href) => void;
  /** Changes when the home gets focus again, so a finished flow shows as done (M01-AC04). */
  refreshKey: number;
  api?: SetupApi;
  store?: ChecklistVisibilityStore;
  calendarAvailable?: boolean;
}

/**
 * The setup checklist on the guardian home (M01-R07, M01-R08): loads the completion signals and
 * the "Ocultar" flag, and shows the panel while an item is pending and the guardian has not hidden
 * it. The notification permission is asked only when the guardian presses that item.
 */
export function GuardianSetup({
  onNavigate,
  refreshKey,
  api = pendingSetupApi,
  store = checklistVisibilityStore,
  calendarAvailable = CALENDAR_SETUP_AVAILABLE,
}: GuardianSetupProps) {
  const { t } = useTranslation();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [busyItem, setBusyItem] = useState<SetupItemId | null>(null);
  const [notice, setNotice] = useState<NoticeKey | null>(null);

  const fetchStatus = useCallback(() => {
    let active = true;
    Promise.all([api.getStatus(), store.isHidden().catch(() => false)]).then(
      ([setup, hidden]) => {
        if (active) setLoad({ status: 'ready', setup, hidden });
      },
      () => {
        if (active) setLoad({ status: 'error' });
      },
    );
    return () => {
      active = false;
    };
  }, [api, store]);

  // refreshKey re-runs the fetch on focus; the current state stays on screen meanwhile.
  useEffect(fetchStatus, [fetchStatus, refreshKey]);

  const retry = () => {
    setLoad({ status: 'loading' });
    fetchStatus();
  };

  const hide = () => {
    setLoad((prev) => (prev.status === 'ready' ? { ...prev, hidden: true } : prev));
    void store.setHidden(true);
  };

  async function enableNotifications() {
    setNotice(null);
    setBusyItem('notifications');
    try {
      const result = await api.enableNotifications();
      if (result === 'denied') setNotice('notificationsDenied');
      else fetchStatus();
    } catch {
      setNotice('notificationsError');
    } finally {
      setBusyItem(null);
    }
  }

  const open = (id: SetupItemId) => {
    if (id === 'notifications') {
      void enableNotifications();
      return;
    }
    const href = FLOW[id];
    if (href) onNavigate(href);
  };

  if (load.status === 'loading') return null;

  if (load.status === 'error') {
    return (
      <View className="gap-s3">
        <Notice tone="error" message={t('setupChecklist.loadError')} />
        <Button variant="outline" label={t('common.retry')} onPress={retry} />
      </View>
    );
  }

  const items = buildSetupItems(load.setup, { calendarAvailable });
  if (load.hidden || !hasPendingItems(items)) return null;

  return (
    <SetupChecklist
      items={items}
      onOpen={open}
      onHide={hide}
      busyItem={busyItem}
      notice={notice ? <Notice tone="error" message={t(`setupChecklist.${notice}`)} /> : null}
    />
  );
}
