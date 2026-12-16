import type { WhiteboardBlock } from '@tutoria/contracts';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, View } from 'react-native';

import Whiteboard from './Whiteboard';

export interface BoardPanelProps {
  blocks: WhiteboardBlock[];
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
 */
export function BoardPanel({ blocks, open, wide, onToggle }: BoardPanelProps) {
  const { t } = useTranslation();
  const shown = wide || open;
  return (
    <View className={`gap-s2 rounded-card bg-surface-1 p-s3 ${wide ? 'flex-1' : ''}`}>
      <View className="flex-row items-center">
        <Text
          accessibilityRole="header"
          className="flex-1 font-sans text-caption font-bold uppercase tracking-wider text-text-3"
        >
          {t('session.board.title')}
        </Text>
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
      {shown ? (
        blocks.length === 0 ? (
          <Text className="font-sans text-secondary text-text-3">{t('session.board.empty')}</Text>
        ) : (
          <ScrollView
            className={wide ? 'flex-1' : 'max-h-[240px]'}
            contentContainerClassName="gap-s3"
          >
            <Whiteboard
              blocks={blocks}
              labels={{ page: t('session.board.page') }}
              dom={BOARD_DOM}
            />
          </ScrollView>
        )
      ) : null}
    </View>
  );
}
