import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';

import { DoneStep } from '@/features/onboarding/DoneStep';
import { createdStudent, forgetCreatedStudent } from '@/features/students/created-student';

// Done screen after the first student (M01-R06). Without a just-created student (a direct visit
// or a web reload), it goes to the student step; the guard moves on to the home if one exists.
export default function OnboardingDone() {
  const router = useRouter();
  const [student] = useState(createdStudent);
  if (!student) return <Redirect href="/onboarding/student" />;
  const leave = (href: '/student/setup-guardian-pin' | '/guardian') => {
    forgetCreatedStudent();
    router.replace(href);
  };
  return (
    <DoneStep
      student={student}
      onStartStudentMode={() => leave('/student/setup-guardian-pin')}
      onGoHome={() => leave('/guardian')}
    />
  );
}
