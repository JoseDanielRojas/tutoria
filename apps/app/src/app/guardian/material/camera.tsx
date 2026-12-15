import { MAX_MATERIAL_PAGES } from '@tutoria/contracts';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';

import { cameraHandoff } from '@/features/materials/camera-handoff';
import { MaterialCamera } from '@/features/materials/MaterialCamera';
import { deleteFile } from '@/platform/upload';

// The in-app camera (M03-R05), full screen over the new-upload screen, which receives the photos.
export default function GuardianCamera() {
  const router = useRouter();
  const { left } = useLocalSearchParams<{ left?: string }>();
  const room = Number.parseInt(left ?? '', 10);
  const maxPages = Number.isNaN(room)
    ? MAX_MATERIAL_PAGES
    : Math.min(Math.max(room, 1), MAX_MATERIAL_PAGES);
  const close = () =>
    router.canGoBack() ? router.back() : router.replace('/guardian/material/new');
  return (
    <>
      <Stack.Screen options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
      <MaterialCamera
        maxPages={maxPages}
        onCancel={close}
        onDone={(pages) => {
          // Nobody to receive them (the new-upload screen closed): they are deleted.
          if (!cameraHandoff.deliver(pages)) pages.forEach((page) => void deleteFile(page.uri));
          close();
        }}
      />
    </>
  );
}
