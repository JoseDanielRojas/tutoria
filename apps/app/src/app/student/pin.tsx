import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';

import { useGuard } from '@/features/guard/RouteGuard';
import { chosenStudent, forgetChosenStudent } from '@/features/student-mode/chosen-student';
import { StudentPinEntry } from '@/features/student-mode/StudentPinEntry';

// PIN pad for the student chosen on the picker (M01-R11, M01-R12). Without one (a direct visit or
// a web reload), back to the picker.
export default function StudentPin() {
  const router = useRouter();
  const { refresh } = useGuard();
  const [student] = useState(chosenStudent);
  if (!student) return <Redirect href="/student/pick-profile" />;
  return (
    <StudentPinEntry
      student={student}
      onSignedIn={() => {
        forgetChosenStudent();
        router.replace('/student');
      }}
      onDeviceRevoked={() => {
        forgetChosenStudent();
        router.replace('/student/unlinked');
        void refresh();
      }}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/student/pick-profile'))}
    />
  );
}
