import type { WhiteboardBlock } from '@tutoria/contracts';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';

export interface BoardPanelProps {
  blocks: WhiteboardBlock[];
  /** Phone only: whether the board is open (M05-R06). Tablets always show it. */
  open: boolean;
  wide: boolean;
  onToggle: (open: boolean) => void;
}

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

/**
 * The whiteboard zone (M05-R02, M05-R06). On the phone it can be hidden and opens by itself when
 * a new whiteboard arrives (the reducer sets `open`). Blocks show their source text, the
 * spec's fallback, until the renderer of task 4 (KaTeX, Markdown, Mermaid) replaces it.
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
            {blocks.map((block, i) => (
              <Block key={i} block={block} />
            ))}
          </ScrollView>
        )
      ) : null}
    </View>
  );
}

function Block({ block }: { block: WhiteboardBlock }) {
  const { t } = useTranslation();
  switch (block.kind) {
    case 'markdown':
      return <Text className="font-sans text-body text-text">{block.text}</Text>;
    case 'steps':
      return (
        <View className="gap-s1">
          {block.steps.map((step, i) => (
            <Text key={i} className="font-sans text-body text-text-2">
              {i + 1}. {step}
            </Text>
          ))}
        </View>
      );
    case 'formula':
      return (
        <Text
          style={{ fontFamily: MONO }}
          className="rounded-control bg-ground p-s3 text-center text-body text-text"
        >
          {block.latex}
        </Text>
      );
    case 'diagram':
      return (
        <Text
          style={{ fontFamily: MONO }}
          className="rounded-control bg-ground p-s3 text-secondary text-text-2"
        >
          {block.mermaid}
        </Text>
      );
    case 'image':
      // M05-R07: until the app can get a page's signed URL.
      return (
        <View className="h-[120px] items-center justify-center rounded-control bg-surface-2">
          <Text className="font-sans text-secondary text-text-2">{t('session.board.page')}</Text>
        </View>
      );
  }
}
