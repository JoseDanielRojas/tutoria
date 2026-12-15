import { View } from 'react-native';

const CORNER = 'absolute h-[36px] w-[36px] border-focus';

/**
 * The page-frame guide of the camera (M03-R05): four mint corners of a portrait page. Decorative:
 * the text above it says what to do.
 */
export function FrameGuide() {
  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      className="flex-1 items-center justify-center p-s5"
    >
      <View style={{ aspectRatio: 3 / 4, height: '100%', maxWidth: '100%' }}>
        <View className={`${CORNER} left-0 top-0 rounded-tl-[12px] border-l-4 border-t-4`} />
        <View className={`${CORNER} right-0 top-0 rounded-tr-[12px] border-r-4 border-t-4`} />
        <View className={`${CORNER} bottom-0 left-0 rounded-bl-[12px] border-b-4 border-l-4`} />
        <View className={`${CORNER} bottom-0 right-0 rounded-br-[12px] border-b-4 border-r-4`} />
      </View>
    </View>
  );
}
