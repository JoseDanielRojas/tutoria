import type { WhiteboardBlock } from '@tutoria/contracts';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { TutorAvatar } from '@/components/tutor/TutorAvatar';
import type { AvatarState } from '@/features/session/session-reducer';
import { useAvatarPlacement } from '@/features/session/spike-placement';

import Whiteboard from './Whiteboard';

export interface BoardPanelProps {
  blocks: WhiteboardBlock[];
  /** Frankie's state, or null when Frankie must not be on screen (M05-R09, X01-AC08). */
  avatar: AvatarState | null;
  /** Phone only: whether the board is open (M05-R06). Tablets always show it. */
  open: boolean;
  wide: boolean;
  onToggle: (open: boolean) => void;
}

/** The native web view sizes itself to the blocks; the ScrollView around it scrolls. */
const BOARD_DOM = { matchContents: true, scrollEnabled: false } as const;

/**
 * The whiteboard zone (M05-R02, M05-R06). On the phone it can be hidden and opens by itself when
 * a new whiteboard arrives (the reducer sets `open`). The blocks render in `Whiteboard`: in the
 * page on web, in one web view on iOS/Android (decision A).
 *
 * Frankie sits at the top of the board (M05-R08), in the header row so the phone shows them even
 * with the board hidden, and leaves while a verification question waits for an answer.
 */
/**
 * SPIKE (spec PR #74): Frankie larger, as a teacher at the board. On wide screens he stands to the
 * left of the board; on the phone he leads the header row. The spec sizes (72/48) are unchanged
 * until Jose agrees.
 */
const TEACHER_WIDE = 200;
const TEACHER_PHONE = 120;

export function BoardPanel({ blocks, avatar: frankie, open, wide, onToggle }: BoardPanelProps) {
  const { t } = useTranslation();
  const placement = useAvatarPlacement();
  // In the `chat` placement Frankie lives in the conversation zone, not here.
  const avatar = placement === 'chat' ? null : frankie;
  const teacher = placement === 'teacher';
  const shown = wide || open;
  const board = shown ? (
    blocks.length === 0 ? (
      <Text className="font-sans text-secondary text-text-3">{t('session.board.empty')}</Text>
    ) : (
      <ScrollView className={wide ? 'flex-1' : 'max-h-[240px]'} contentContainerClassName="gap-s3">
        <Whiteboard blocks={blocks} labels={{ page: t('session.board.page') }} dom={BOARD_DOM} />
      </ScrollView>
    )
  ) : null;

  if (wide && teacher) {
    return (
      <View className="flex-1 gap-s2 rounded-card bg-surface-1 p-s3">
        <View className="gap-s1">
          <Text
            accessibilityRole="header"
            className="font-sans text-caption font-bold uppercase tracking-wider text-text-3"
          >
            {t('session.board.title')}
          </Text>
          {avatar ? (
            <Text
              importantForAccessibility="no"
              accessibilityElementsHidden
              className="font-sans text-caption text-text-2"
            >
              {t('tutor.avatar.caption', { state: t(`tutor.avatar.states.${avatar}`) })}
            </Text>
          ) : null}
        </View>
        <View className="flex-1 flex-row gap-s3">
          {avatar ? (
            <View style={{ width: TEACHER_WIDE, justifyContent: 'flex-end' }}>
              <TutorAvatar state={avatar} size={TEACHER_WIDE} />
            </View>
          ) : null}
          <View className="flex-1">{board}</View>
        </View>
      </View>
    );
  }

  return (
    <View className={`gap-s2 rounded-card bg-surface-1 p-s3 ${wide ? 'flex-1' : ''}`}>
      <View className="flex-row items-center gap-s3">
        {avatar ? (
          <TutorAvatar state={avatar} size={teacher ? TEACHER_PHONE : wide ? 72 : 48} />
        ) : null}
        <View className="flex-1 gap-s1">
          <Text
            accessibilityRole="header"
            className="font-sans text-caption font-bold uppercase tracking-wider text-text-3"
          >
            {t('session.board.title')}
          </Text>
          {avatar ? (
            // The avatar's label already says it: shown, not read twice.
            <Text
              importantForAccessibility="no"
              accessibilityElementsHidden
              className="font-sans text-caption text-text-2"
            >
              {t('tutor.avatar.caption', { state: t(`tutor.avatar.states.${avatar}`) })}
            </Text>
          ) : null}
        </View>
        {wide ? null : (
          <Pressable
            onPress={() => onToggle(!open)}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            accessibilityLabel={`${t('session.board.title')}: ${
              open ? t('session.board.hide') : t('session.board.show')
            }`}
            hitSlop={8}
            className="min-h-tap min-w-tap items-end justify-center"
          >
            <Text className="font-sans text-secondary text-text-2">
              {open ? `▲ ${t('session.board.hide')}` : `▼ ${t('session.board.show')}`}
            </Text>
          </Pressable>
        )}
      </View>
      {board}
    </View>
  );
}
