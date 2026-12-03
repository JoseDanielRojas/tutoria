import { SymbolView } from 'expo-symbols';
import { View } from 'react-native';

import { AVATAR_IDS, type AvatarId } from '@/features/students/students-api';
import { colors, subjectArt } from '@/theme/tokens';

// Placeholder art until the illustrated set lands (M01 design, open items). Avatars are art, so
// they may use the cover hues (Art-Only Subject Color Rule).
const ART = Object.values(subjectArt);

/** 1-based position of an avatar in the set, for labels such as "Avatar 5". */
export function avatarNumber(avatar: AvatarId): number {
  return AVATAR_IDS.indexOf(avatar) + 1;
}

/**
 * One avatar of the illustrated set: a round art disc with its figure. Decorative by default;
 * pass `accessibilityLabel` where the avatar carries meaning on its own.
 */
export function StudentAvatar({
  avatar,
  iconSize,
  className,
  accessibilityLabel,
}: {
  /** Null before the guardian picks one: a neutral disc (student mode picker, M01-R11). */
  avatar: AvatarId | null;
  iconSize: number;
  /** Size of the disc, e.g. `h-3/4 w-3/4` or `h-[144px] w-[144px]`. */
  className: string;
  accessibilityLabel?: string;
}) {
  const index = avatar ? AVATAR_IDS.indexOf(avatar) : -1;
  const art =
    index < 0
      ? { base: colors['surface-3'], deep: colors.text }
      : (ART[index % ART.length] ?? subjectArt.spanish);
  const label = accessibilityLabel
    ? { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel }
    : {
        accessibilityElementsHidden: true,
        importantForAccessibility: 'no-hide-descendants' as const,
      };
  return (
    <View
      {...label}
      className={`items-center justify-center rounded-full ${className}`}
      style={{ backgroundColor: art.base }}
    >
      <SymbolView
        name={{
          ios: index % 2 ? 'face.smiling' : 'person.fill',
          android: index % 2 ? 'mood' : 'face',
          web: index % 2 ? 'mood' : 'face',
        }}
        size={iconSize}
        tintColor={art.deep}
      />
    </View>
  );
}
