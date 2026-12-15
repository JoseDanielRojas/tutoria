import type { Topic } from '@tutoria/contracts';
import { SymbolView } from 'expo-symbols';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { Notice } from '@/components/ui/Notice';
import { TextField } from '@/components/ui/TextField';
import { isTopicTitleValid } from '@/features/materials/review-form';
import { colors } from '@/theme/tokens';

export type TopicMode = 'existing' | 'new';

export interface TopicChoiceProps {
  mode: TopicMode | null;
  onMode: (mode: TopicMode) => void;
  /** The AI's proposal: only marked "Sugerido", never preselected (M03-R10). */
  suggestedMode: TopicMode;
  suggestedTopicId: string | null;
  topics: readonly Topic[] | undefined;
  topicsLoading: boolean;
  topicsError: boolean;
  topicId: string | null;
  onTopic: (topicId: string) => void;
  newTitle: string;
  onNewTitle: (title: string) => void;
}

function Radio({
  label,
  checked,
  suggested,
  disabled = false,
  onPress,
}: {
  label: string;
  checked: boolean;
  suggested: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={suggested ? `${label}, ${t('materialReview.suggested')}` : label}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`min-h-tap flex-row items-center gap-s3 rounded-control px-s3 py-s2 ${
        checked
          ? 'border-[3px] border-focus bg-surface-3'
          : 'border-2 border-line active:bg-surface-2'
      } ${disabled ? 'opacity-50' : ''}`}
    >
      <View
        className={`h-[22px] w-[22px] items-center justify-center rounded-full border-2 ${
          checked ? 'border-focus' : 'border-text-3'
        }`}
      >
        {checked ? <View className="h-[10px] w-[10px] rounded-full bg-focus" /> : null}
      </View>
      <Text className="flex-1 font-sans text-body text-text">{label}</Text>
      {suggested ? (
        <View className="flex-row items-center gap-s1 rounded-full border border-focus px-s2 py-[2px]">
          <SymbolView
            name={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }}
            size={12}
            tintColor={colors.focus}
            accessibilityElementsHidden
          />
          <Text className="font-sans-semibold text-caption text-focus">
            {t('materialReview.suggested')}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/**
 * "Agregar a un tema existente" or "Tema nuevo", nothing preselected (M03-R10). The existing
 * option lists the subject's topics; the new one has the detected title, editable.
 */
export function TopicChoice(props: TopicChoiceProps) {
  const { t } = useTranslation();
  const { mode, topics } = props;
  const noTopics = topics !== undefined && topics.length === 0;

  return (
    <View className="gap-s3">
      <View className="gap-s1">
        <Text accessibilityRole="header" className="font-sans-semibold text-body text-text">
          {t('materialReview.topic')}
        </Text>
        <Text className="font-sans text-caption text-text-2">{t('materialReview.topicHint')}</Text>
      </View>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={t('materialReview.topic')}
        className="gap-s2"
      >
        <Radio
          label={t('materialReview.existing')}
          checked={mode === 'existing'}
          suggested={props.suggestedMode === 'existing'}
          disabled={noTopics}
          onPress={() => props.onMode('existing')}
        />
        {noTopics ? (
          <Text className="font-sans text-caption text-text-2">{t('materialReview.noTopics')}</Text>
        ) : null}
        <Radio
          label={t('materialReview.newTopic')}
          checked={mode === 'new'}
          suggested={props.suggestedMode === 'new'}
          onPress={() => props.onMode('new')}
        />
      </View>

      {mode === 'existing' ? (
        <View className="gap-s2 border-l-2 border-line pl-s3">
          {props.topicsLoading ? (
            <ActivityIndicator color={colors.text} accessibilityLabel={t('common.loading')} />
          ) : null}
          {props.topicsError ? (
            <Notice tone="error" message={t('materialReview.topicsError')} />
          ) : null}
          {topics && topics.length > 0 ? (
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel={t('materialReview.existing')}
              className="gap-s2"
            >
              {topics.map((topic) => (
                <Radio
                  key={topic.id}
                  label={topic.title}
                  checked={props.topicId === topic.id}
                  suggested={props.suggestedTopicId === topic.id}
                  onPress={() => props.onTopic(topic.id)}
                />
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {mode === 'new' ? (
        <View className="border-l-2 border-line pl-s3">
          <TextField
            label={t('materialReview.newTopicTitle')}
            value={props.newTitle}
            onChangeText={props.onNewTitle}
            maxLength={120}
            autoCapitalize="sentences"
            error={
              isTopicTitleValid(props.newTitle) ? undefined : t('materialReview.topicTitleError')
            }
          />
        </View>
      ) : null}
    </View>
  );
}
