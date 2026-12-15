import { useEffect, useState } from 'react';

import { studentSessionStore, type StudentSessionStore } from './student-session';

export type ActiveStudent =
  { status: 'loading' } | { status: 'none' } | { status: 'ready'; studentId: string };

/**
 * The student signed in on this device, from the stored student session (M01-R11). Read on
 * mount, never cached, so a profile switch never uploads for the previous student (M03-R16).
 */
export function useActiveStudent(
  store: Pick<StudentSessionStore, 'load'> = studentSessionStore,
): ActiveStudent {
  const [active, setActive] = useState<ActiveStudent>({ status: 'loading' });
  useEffect(() => {
    let current = true;
    store.load().then(
      (session) => {
        if (!current) return;
        setActive(session ? { status: 'ready', studentId: session.studentId } : { status: 'none' });
      },
      () => {
        if (current) setActive({ status: 'none' });
      },
    );
    return () => {
      current = false;
    };
  }, [store]);
  return active;
}
