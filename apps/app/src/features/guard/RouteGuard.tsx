import { usePathname, useRouter } from 'expo-router';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { useAuthApi } from '@/features/auth/AuthProvider';
import { hasDeviceSecret } from '@/features/student-mode/device-secret';
import { isGuardianUnlocked } from '@/features/student-mode/guardian-unlock';
import { leaveRevokedDevice } from '@/features/student-mode/leave-device';

import { onBlockingError, type BlockingError } from './blocking-errors';
import { meApi, type MeApi } from './me-api';
import { blockingErrorRoute, resolveRoute, type GuardState } from './resolve-route';
import { nightSky } from '@/theme/effects';

interface GuardContextValue {
  /**
   * Re-reads the session, device secret and `GET /v1/me` (after sign-in or an onboarding step).
   * Resolves once the new state is set, so a screen can navigate after it.
   */
  refresh: () => Promise<void>;
  /**
   * `DEVICE_REVOKED` (M01-R14): forgets the pairing and the student tokens, signs the guardian out
   * on this device and shows the unlinked state. For screens that handle the error themselves.
   */
  deviceRevoked: () => Promise<void>;
}

const GuardContext = createContext<GuardContextValue | null>(null);

export function useGuard(): GuardContextValue {
  const value = useContext(GuardContext);
  if (!value) throw new Error('useGuard must be used inside <RouteGuard>');
  return value;
}

export interface RouteGuardProps {
  children: ReactNode;
  me?: MeApi;
  deviceSecret?: () => Promise<boolean>;
  /** Whether the guardian unlocked guardian mode on this paired device (M01-R13). */
  guardianUnlocked?: () => boolean;
  /** Forgets the pairing and the student tokens after `DEVICE_REVOKED` (M01-R14). */
  leaveDevice?: () => Promise<void>;
}

/**
 * Root route guard (M01-R03, M01-R14, M01-R16). It also routes the blocking API errors
 * (`reportBlockingError`), whichever screen made the call. It always renders the navigator, because
 * Expo Router cannot navigate before the root layout mounts, and covers it while the state loads
 * or a redirect is pending, so a protected screen never flashes.
 */
export function RouteGuard({
  children,
  me = meApi,
  deviceSecret = hasDeviceSecret,
  guardianUnlocked = isGuardianUnlocked,
  leaveDevice = leaveRevokedDevice,
}: RouteGuardProps) {
  const { t } = useTranslation();
  const auth = useAuthApi();
  const router = useRouter();
  const pathname = usePathname();
  const [state, setState] = useState<GuardState>({ status: 'loading' });
  const run = useRef(0);

  const refresh = useCallback(() => {
    const id = ++run.current;
    const settle = (next: GuardState) => {
      if (id === run.current) setState(next); // A newer refresh wins over a slow older one.
    };
    return (async () => {
      try {
        if ((await deviceSecret()) && !guardianUnlocked()) {
          return settle({ status: 'studentDevice' });
        }
        if (!(await auth.hasSession())) return settle({ status: 'signedOut' });
        settle({ status: 'guardian', me: await me.getGuardianMe() });
      } catch {
        settle({ status: 'error' });
      }
    })();
  }, [auth, me, deviceSecret, guardianUnlocked]);

  useEffect(() => {
    void refresh();
    return auth.onSessionChange(() => void refresh());
  }, [auth, refresh]);

  const target = resolveRoute(state, pathname, { devStudentPreview: __DEV__ });

  // The latest state, for errors reported outside a render.
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const deviceRevoked = useCallback(async () => {
    try {
      await leaveDevice();
    } finally {
      // A revoked device never stays in guardian mode: the guardian signs in again (M01-R14).
      await auth.signOut().catch(() => undefined);
      router.replace('/student/unlinked');
      await refresh();
    }
  }, [auth, leaveDevice, refresh, router]);

  useEffect(
    () =>
      onBlockingError((error: BlockingError) => {
        if (error.code === 'DEVICE_REVOKED') {
          void deviceRevoked();
          return;
        }
        const route = blockingErrorRoute(error, stateRef.current);
        if (route) router.replace(route);
      }),
    [deviceRevoked, router],
  );

  useEffect(() => {
    if (target) router.replace(target);
  }, [router, target]);

  const context = useMemo(() => ({ refresh, deviceRevoked }), [refresh, deviceRevoked]);
  const covered = state.status === 'loading' || state.status === 'error' || target !== null;

  return (
    <GuardContext.Provider value={context}>
      {children}
      {covered ? (
        <View
          style={nightSky}
          className="absolute inset-0 justify-center gap-s5 bg-ground px-s4 tablet:items-center"
        >
          {state.status === 'error' ? (
            <View className="w-full gap-s4 tablet:w-[480px]">
              <Notice tone="error" message={t('common.error')} />
              <Button label={t('common.retry')} onPress={() => void refresh()} />
            </View>
          ) : null}
        </View>
      ) : null}
    </GuardContext.Provider>
  );
}
