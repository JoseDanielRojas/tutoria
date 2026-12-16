import { PlaceholderScreen } from '@/components/ui/PlaceholderScreen';

// The assessment start screen (M06-R02, params: topicId, mode). M05 only navigates here
// (M05-R17); M06 builds the screen.
export default function StudentAssessmentStart() {
  return <PlaceholderScreen titleKey="session.assessment.start" />;
}
