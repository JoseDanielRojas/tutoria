import { useLocalSearchParams, useRouter } from 'expo-router';

import { SessionScreen } from '@/features/session/SessionScreen';

// The tutoring session (M05), full screen outside the tabs. «Pausa» and the load error go back to
// Hoy; the session stays open for «Continuar» (M05-R15). «Hacer la evaluación» opens M06 on top,
// so back returns to the class.
export default function StudentSession() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const toToday = () => router.replace('/student');
  return (
    <SessionScreen
      sessionId={id}
      onPause={toToday}
      onBackToToday={toToday}
      onStartAssessment={(topicId) =>
        router.push({
          pathname: '/student/assessment/start',
          params: { topicId, mode: 'practice' },
        })
      }
    />
  );
}
