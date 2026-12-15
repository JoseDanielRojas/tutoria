import { MAX_MATERIAL_PAGES } from '@tutoria/contracts';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { M1Api } from '@/api/m1';
import type { M3Api, MaterialAuth } from '@/api/m3';
import { PageSourceButtons } from '@/components/materials/PageSourceButtons';
import { PageTray } from '@/components/materials/PageTray';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { PillRadioGroup } from '@/components/ui/PillRadioGroup';
import { useFamilyStudents } from '@/features/students/family-students';
import { hasCamera as deviceHasCamera } from '@/platform/camera-availability';
import { confirmDestructive, type ConfirmDestructive } from '@/platform/confirm';
import { deleteFile, type DeleteFile } from '@/platform/upload';
import { colors } from '@/theme/tokens';

import { cameraHandoff, type CameraHandoff } from './camera-handoff';
import { useStudentSubjects } from './materials-api';
import { devicePageSources, type PageSources } from './page-sources';
import { addPhotos, isPdfTray, movePage, photosLeft, removePage, type Tray } from './page-tray';
import { preparePage, type PickedPage, type PreparedPage } from './prepare-image';
import { uploadQueue, type UploadQueue } from './upload-queue';
import { glassBar, nightSky } from '@/theme/effects';

type Problem = 'photoTooLarge' | 'pdfTooLarge' | 'failed' | 'maxPages' | 'pending';

const NO_HINT = 'none';

export interface NewUploadProps {
  /** The student chosen on the Material tab, preselected here. */
  initialStudentId?: string | undefined;
  /**
   * Student mode (M03-R16): the student is fixed (no "¿Para quién?"), the calls use the student
   * session and the text says "tú".
   */
  student?: { id: string } | undefined;
  /** The subject of a failed material uploaded again (M03-R15), preselected as the hint. */
  initialSubjectHint?: string | undefined;
  onBack: () => void;
  /** The upload is queued; it keeps going after this screen closes (M03-R07). */
  onStarted: () => void;
  /**
   * Opens the in-app camera for at most `limit` photos, which come back through `handoff`;
   * without it (or without a camera) the source is hidden.
   */
  onOpenCamera?: (limit: number) => void;
  handoff?: Pick<CameraHandoff, 'listen'>;
  sources?: PageSources;
  prepare?: (page: PickedPage) => ReturnType<typeof preparePage>;
  queue?: Pick<UploadQueue, 'start'>;
  hasCamera?: () => Promise<boolean>;
  confirm?: ConfirmDestructive;
  removeFile?: DeleteFile;
  m1?: Pick<M1Api, 'listStudents'>;
  api?: M3Api;
}

/**
 * New upload, guardian (M03-R03, R04, R17): for which student, the subject if known ("No sé" by
 * default), and the pages, up to 10 photos or one PDF. Each page is prepared as it is picked, so
 * a file over the limit is refused before any request (M03-AC09). "Subir" hands the pages to the
 * upload queue.
 */
export function NewUpload({
  initialStudentId,
  student,
  initialSubjectHint,
  onBack,
  onStarted,
  onOpenCamera,
  handoff = cameraHandoff,
  sources = devicePageSources,
  prepare = preparePage,
  queue = uploadQueue,
  hasCamera = deviceHasCamera,
  confirm = confirmDestructive,
  removeFile = deleteFile,
  m1,
  api,
}: NewUploadProps) {
  const { t } = useTranslation();
  const auth = student ? 'student' : 'guardian';
  const context = student ? 'student' : undefined;
  const students = useFamilyStudents({ ...(m1 ? { api: m1 } : {}), enabled: !student });
  const list = student ? [] : (students.data ?? []);
  const [chosen, setChosen] = useState<string | null>(initialStudentId ?? null);
  const studentId =
    student?.id ??
    list.find(({ id }) => id === chosen)?.id ??
    (list.length === 1 ? list[0]!.id : null);

  const [hint, setHint] = useState<string>(initialSubjectHint ?? NO_HINT);
  const [tray, setTray] = useState<Tray>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [camera, setCamera] = useState(false);

  useEffect(() => {
    let active = true;
    void hasCamera().then((available) => {
      if (active) setCamera(available);
    });
    return () => {
      active = false;
    };
  }, [hasCamera]);

  // Pages left behind (back without uploading) are deleted; uploaded ones belong to the queue.
  const trayRef = useRef(tray);
  useEffect(() => {
    trayRef.current = tray;
  }, [tray]);
  const handedOff = useRef(false);
  useEffect(
    () => () => {
      if (!handedOff.current) trayRef.current.forEach((page) => void removeFile(page.uri));
    },
    [removeFile],
  );

  const drop = (pages: readonly PreparedPage[]) =>
    pages.forEach((page) => void removeFile(page.uri));

  async function prepareAll(picked: readonly PickedPage[]) {
    const ready: PreparedPage[] = [];
    let failure: Problem | null = null;
    for (const page of picked) {
      const result = await prepare(page);
      if (result.ok) ready.push(result.page);
      else if (result.reason === 'tooLarge') {
        failure = page.kind === 'pdf' ? 'pdfTooLarge' : 'photoTooLarge';
      } else failure ??= 'failed';
    }
    return { ready, failure };
  }

  /** Photos replace a PDF only after confirming; `null` when there is no room or no consent. */
  async function roomForPhotos(): Promise<number | null> {
    setProblem(null);
    if (isPdfTray(tray)) {
      const replace = await confirm({
        title: t('materialUpload.replacePdf.title'),
        message: t('materialUpload.replacePdf.message'),
        confirmLabel: t('materialUpload.replacePdf.confirm'),
        cancelLabel: t('materialUpload.cancel'),
      });
      if (!replace) return null;
    }
    const left = photosLeft(tray);
    if (left === 0) {
      setProblem('maxPages');
      return null;
    }
    return left;
  }

  /**
   * Prepares photos and adds them after the current pages. Camera originals are deleted once
   * prepared: only the re-encoded copy (no EXIF) is kept until the upload (M03-R20).
   */
  async function addPhotoPages(picked: readonly PickedPage[], deleteOriginals: boolean) {
    setBusy(true);
    try {
      const { ready, failure } = await prepareAll(picked);
      if (deleteOriginals) picked.forEach((page) => void removeFile(page.uri));
      const current = trayRef.current;
      if (ready.length === 0 && !failure) return;
      const { tray: next, dropped } = addPhotos(current, ready);
      if (isPdfTray(current) && ready.length > 0) drop(current);
      drop(ready.slice(ready.length - dropped));
      trayRef.current = next;
      setTray(next);
      setProblem(failure ?? (dropped > 0 ? 'maxPages' : null));
    } finally {
      setBusy(false);
    }
  }

  async function addFromGallery() {
    const left = await roomForPhotos();
    if (left === null) return;
    await addPhotoPages(await sources.pickPhotos(left), false);
  }

  async function openCamera() {
    const left = await roomForPhotos();
    if (left !== null) onOpenCamera?.(left);
  }

  // Photos taken in the camera screen arrive here while this screen is under it.
  const receive = useRef(addPhotoPages);
  useEffect(() => {
    receive.current = addPhotoPages;
  });
  useEffect(() => handoff.listen((pages) => void receive.current(pages, true)), [handoff]);

  async function addPdf() {
    setProblem(null);
    if (tray.length > 0 && !isPdfTray(tray)) {
      const replace = await confirm({
        title: t('materialUpload.replacePhotos.title'),
        message: t('materialUpload.replacePhotos.message'),
        confirmLabel: t('materialUpload.replacePhotos.confirm'),
        cancelLabel: t('materialUpload.cancel'),
      });
      if (!replace) return;
    }
    setBusy(true);
    try {
      const picked = await sources.pickPdf();
      if (!picked) return;
      const { ready, failure } = await prepareAll([picked]);
      if (ready.length > 0) {
        drop(tray);
        setTray(ready);
      }
      setProblem(failure);
    } finally {
      setBusy(false);
    }
  }

  function remove(index: number) {
    const page = tray[index];
    if (page) void removeFile(page.uri);
    setTray(removePage(tray, index));
    setProblem(null);
  }

  function submit() {
    if (!studentId || tray.length === 0) return;
    const started = queue.start({
      auth,
      studentId,
      ...(hint === NO_HINT ? {} : { subjectHint: hint }),
      pages: tray.map((page) => ({ page, deleteAfterUpload: true })),
    });
    if (!started) return setProblem('pending');
    handedOff.current = true;
    onStarted();
  }

  const pdf = isPdfTray(tray);
  const submitLabel = pdf
    ? t('materialUpload.submitPdf')
    : t('materialUpload.submit', { count: tray.length });

  return (
    <SafeAreaView
      edges={['top', 'left', 'right', 'bottom']}
      className="flex-1 bg-ground"
      style={nightSky}
    >
      <ScrollView contentContainerClassName="px-s4 pb-s5 pt-s4 tablet:px-s5">
        <View className="w-full gap-s5 tablet:mx-auto tablet:w-[640px]">
          <View className="self-start">
            <Button variant="text" label={t('common.back')} onPress={onBack} />
          </View>
          <Text accessibilityRole="header" className="font-display text-title text-text">
            {t('materialUpload.title')}
          </Text>

          {!student && students.isPending ? (
            <ActivityIndicator color={colors.text} accessibilityLabel={t('common.loading')} />
          ) : null}
          {!student && students.isError ? (
            <View className="gap-s3">
              <Notice tone="error" message={t('materials.studentsError')} />
              <View className="self-start">
                <Button
                  variant="outline"
                  label={t('common.retry')}
                  onPress={() => void students.refetch()}
                />
              </View>
            </View>
          ) : null}
          {list.length > 0 ? (
            <PillRadioGroup
              label={t('materialUpload.who')}
              options={list.map(({ id, displayName }) => ({ value: id, label: displayName }))}
              selected={studentId}
              onSelect={(id) => {
                setChosen(id);
                setHint(NO_HINT);
              }}
            />
          ) : null}
          {studentId ? (
            <SubjectHint auth={auth} studentId={studentId} hint={hint} onHint={setHint} api={api} />
          ) : null}

          <View className="gap-s3">
            <Text className="text-secondary font-sans-semibold text-text">
              {t('materialUpload.pages', {
                count: pdf ? 1 : tray.length,
                max: pdf ? 1 : MAX_MATERIAL_PAGES,
              })}
            </Text>
            {tray.length === 0 && !busy ? (
              <Text className="font-sans text-body text-text-2">
                {t('materialUpload.emptyTray', { context })}
              </Text>
            ) : null}
            <PageTray
              pages={tray}
              onMove={(index, by) => setTray(movePage(tray, index, by))}
              onRemove={remove}
            />
            {busy ? (
              <View className="flex-row items-center gap-s2">
                <ActivityIndicator color={colors.text} />
                <Text className="font-sans text-body text-text-2">
                  {t('materialUpload.preparing')}
                </Text>
              </View>
            ) : null}
            {problem ? (
              <Notice
                tone="error"
                message={t(`materialUpload.errors.${problem}`, {
                  max: MAX_MATERIAL_PAGES,
                  context,
                })}
              />
            ) : null}
          </View>

          <PageSourceButtons
            onCamera={camera && onOpenCamera ? () => void openCamera() : undefined}
            onGallery={() => void addFromGallery()}
            onPdf={() => void addPdf()}
            disabled={busy}
            student={student !== undefined}
          />
        </View>
      </ScrollView>
      <View style={glassBar} className="px-s4 py-s3 tablet:px-s5">
        <View className="w-full tablet:mx-auto tablet:w-[640px]">
          <Button
            label={submitLabel}
            onPress={submit}
            disabled={!studentId || tray.length === 0 || busy}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

/** The optional subject hint: "No sé" plus the student's enrolled subjects (M03-R03). */
function SubjectHint({
  auth,
  studentId,
  hint,
  onHint,
  api,
}: {
  auth: MaterialAuth;
  studentId: string;
  hint: string;
  onHint: (hint: string) => void;
  api: M3Api | undefined;
}) {
  const { t } = useTranslation();
  const subjects = useStudentSubjects(auth, studentId, api ? { api } : {});
  const all = subjects.data ?? [];
  const enrolled = all.filter((subject) => subject.enrolled);
  const listed = enrolled.length > 0 ? enrolled : all;
  // A preselected hint stays visible even when that subject is not enrolled any more.
  const shown = [...listed, ...all.filter((s) => s.id === hint && !listed.includes(s))];
  return (
    <PillRadioGroup
      label={t('materialUpload.subject')}
      options={[
        { value: NO_HINT, label: t('materialUpload.dontKnow') },
        ...shown.map(({ id, nameEs }) => ({ value: id, label: nameEs })),
      ]}
      selected={hint}
      onSelect={onHint}
    />
  );
}
