import { Redirect } from 'expo-router';

// Shell entry. The real route guard (session, onboarding step, student mode) is M01 task 3.
export default function Index() {
  return <Redirect href="/welcome" />;
}
