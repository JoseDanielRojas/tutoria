import type { QuestionOption, TurnInput, UiQuestion } from '@tutoria/contracts';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { colors } from '@/theme/tokens';

import MathText from './MathText';
import { hasMath } from './math-spans';

export interface AnswerDockProps {
  /** The question waiting for an answer, or null for the free text field (M05-R12). */
  question: UiQuestion | null;
  /** A turn is in flight: the control is disabled (M05-R12). */
  busy: boolean;
  onSend: (input: TurnInput) => void;
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRST';
const MAX_TEXT = 2000;
const MATH_DOM = { matchContents: true, scrollEnabled: false } as const;

/**
 * The answer part of the dock (M05-R12, M05-R13): the control for the pending question, or the
 * free text field. Each control keeps what the student typed or picked until it is sent; a new
 * question starts empty (keyed by its id).
 */
export function AnswerDock({ question, busy, onSend }: AnswerDockProps) {
  if (!question) return <FreeText busy={busy} onSend={onSend} />;
  const props = { question, busy, onSend };
  switch (question.type) {
    case 'single_choice':
    case 'multiple_choice':
      return <ChoiceAnswer key={question.questionId} {...props} />;
    case 'true_false_justify':
      return <TrueFalseAnswer key={question.questionId} {...props} />;
    case 'short_answer':
    case 'open_answer':
      return <TextAnswer key={question.questionId} {...props} />;
    default:
      return <ComingSoonAnswer question={question} />;
  }
}

interface ControlProps {
  question: UiQuestion;
  busy: boolean;
  onSend: (input: TurnInput) => void;
}

/** The question, large: the student reads it whole before answering (mockup, step 2). */
function Stem({ question }: { question: UiQuestion }) {
  const { t } = useTranslation();
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={`${t('session.dock.question')}: ${question.stem}`}
    >
      {hasMath(question.stem) ? (
        <MathText text={question.stem} dom={MATH_DOM} />
      ) : (
        <Text className="font-sans-semibold text-lead text-text">{question.stem}</Text>
      )}
    </View>
  );
}

function ChoiceAnswer({ question, busy, onSend }: ControlProps) {
  const { t } = useTranslation();
  const many = question.type === 'multiple_choice';
  const [picked, setPicked] = useState<string[]>([]);
  const options = question.options ?? [];

  const toggle = (id: string) =>
    setPicked((current) =>
      many ? (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]) : [id],
    );

  return (
    <View className="gap-s3">
      <Stem question={question} />
      <Text className="font-sans text-caption text-text-3">
        {many ? t('session.dock.pickMany') : t('session.dock.pickOne')}
      </Text>
      <View accessibilityRole={many ? undefined : 'radiogroup'} className="gap-s2">
        {options.map((option, i) => (
          <OptionCard
            key={option.id}
            option={option}
            letter={LETTERS[i] ?? ''}
            role={many ? 'checkbox' : 'radio'}
            selected={picked.includes(option.id)}
            disabled={busy}
            onPress={() => toggle(option.id)}
          />
        ))}
      </View>
      <Button
        label={t('session.dock.send')}
        disabled={busy || picked.length === 0}
        onPress={() =>
          onSend({
            kind: 'choice',
            questionId: question.questionId,
            // Sent in the order shown, whatever order they were tapped in.
            optionIds: options.map((o) => o.id).filter((id) => picked.includes(id)),
          })
        }
      />
    </View>
  );
}

/** Two big buttons, then a required «¿Por qué?» (M05-R12, M05-AC04). Option ids `true`/`false`. */
function TrueFalseAnswer({ question, busy, onSend }: ControlProps) {
  const { t } = useTranslation();
  const [side, setSide] = useState<'true' | 'false' | null>(null);
  const [why, setWhy] = useState('');
  const sides = [
    { id: 'true', text: t('session.dock.true') },
    { id: 'false', text: t('session.dock.false') },
  ] as const;
  const ready = side !== null && why.trim().length > 0;
  return (
    <View className="gap-s3">
      <Stem question={question} />
      <View accessibilityRole="radiogroup" className="flex-row gap-s2">
        {sides.map((option) => (
          <View key={option.id} className="flex-1">
            <OptionCard
              option={option}
              role="radio"
              selected={side === option.id}
              disabled={busy}
              onPress={() => setSide(option.id)}
              centered
            />
          </View>
        ))}
      </View>
      {side ? (
        <AnswerField
          label={t('session.dock.why')}
          placeholder={t('session.dock.whyPlaceholder')}
          value={why}
          onChange={setWhy}
          disabled={busy}
        />
      ) : null}
      <Button
        label={t('session.dock.send')}
        disabled={busy || !ready}
        onPress={() =>
          side &&
          onSend({
            kind: 'choice',
            questionId: question.questionId,
            optionIds: [side],
            justification: why.trim(),
          })
        }
      />
    </View>
  );
}

/** Short and open answers: typed text, sent as a `text` turn (M05-R12). */
function TextAnswer({ question, busy, onSend }: ControlProps) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  return (
    <View className="gap-s3">
      <Stem question={question} />
      <AnswerField
        label={t('session.dock.write')}
        placeholder={t('session.dock.writePlaceholder')}
        value={text}
        onChange={setText}
        disabled={busy}
        tall={question.type === 'open_answer'}
      />
      <Button
        label={t('session.dock.send')}
        disabled={busy || text.trim().length === 0}
        onPress={() => onSend({ kind: 'text', text: text.trim(), via: 'keyboard' })}
      />
    </View>
  );
}

/** Kinds that come in M05b (M05-R13): the question, a calm note, and the help bar stays. */
function ComingSoonAnswer({ question }: { question: UiQuestion }) {
  const { t } = useTranslation();
  return (
    <View className="gap-s3">
      <Stem question={question} />
      <Text
        accessibilityLiveRegion="polite"
        className="rounded-card bg-surface-2 p-s3 font-sans text-body text-text-2"
      >
        {t('session.dock.comingSoon')}
      </Text>
    </View>
  );
}

/** No question waiting: the student can write to Frankie. */
function FreeText({ busy, onSend }: { busy: boolean; onSend: (input: TurnInput) => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const ready = !busy && text.trim().length > 0;
  const send = () => {
    if (!ready) return;
    onSend({ kind: 'text', text: text.trim(), via: 'keyboard' });
    setText('');
  };
  return (
    <View className="flex-row items-end gap-s2">
      <View className="flex-1">
        <TextInput
          accessibilityLabel={t('session.dock.write')}
          placeholder={t('session.dock.writePlaceholder')}
          placeholderTextColor={colors['text-3']}
          selectionColor={colors.focus}
          value={text}
          onChangeText={setText}
          editable={!busy}
          maxLength={MAX_TEXT}
          multiline
          submitBehavior="submit"
          returnKeyType="send"
          onSubmitEditing={send}
          className="max-h-[120px] min-h-[52px] rounded-control border-2 border-line bg-ground px-s3 py-s3 font-sans text-body text-text"
        />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('session.dock.send')}
        accessibilityState={{ disabled: !ready }}
        disabled={!ready}
        onPress={send}
        className={`min-h-[52px] min-w-[52px] items-center justify-center rounded-control ${
          ready ? 'bg-primary active:bg-primary-press' : 'bg-surface-3'
        }`}
      >
        <Text
          importantForAccessibility="no"
          className={`text-lead ${ready ? 'text-on-primary' : 'text-text-3'}`}
        >
          {SEND_ICON}
        </Text>
      </Pressable>
    </View>
  );
}

/** Decorative: the send arrow (the button's name is «Enviar»). */
const SEND_ICON = '➤';

function AnswerField({
  label,
  placeholder,
  value,
  onChange,
  disabled,
  tall = false,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  tall?: boolean;
}) {
  return (
    <View className="gap-s1">
      <Text className="font-sans-semibold text-secondary text-text">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholder={placeholder}
        placeholderTextColor={colors['text-3']}
        selectionColor={colors.focus}
        value={value}
        onChangeText={onChange}
        editable={!disabled}
        maxLength={MAX_TEXT}
        multiline
        textAlignVertical="top"
        className={`${tall ? 'min-h-[120px]' : 'min-h-[52px]'} rounded-control border-2 border-line bg-ground px-s3 py-s3 font-sans text-body text-text`}
      />
    </View>
  );
}

/**
 * An option card (mockup): letter box and text, 56 dp minimum (M05-R21). Selected: mint ring and
 * a filled letter, plus the checked state for screen readers, not color alone.
 */
function OptionCard({
  option,
  letter,
  role,
  selected,
  disabled,
  onPress,
  centered = false,
}: {
  option: QuestionOption | { id: string; text: string };
  letter?: string;
  role: 'radio' | 'checkbox';
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
  centered?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={
        letter ? t('session.dock.option', { letter, text: option.text }) : option.text
      }
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`min-h-[56px] flex-row items-center gap-s3 rounded-card border-2 px-s3 py-s3 ${
        centered ? 'justify-center' : ''
      } ${selected ? 'border-progress bg-surface-3' : 'border-transparent bg-surface-2 active:bg-surface-3'} ${
        disabled ? 'opacity-60' : ''
      }`}
    >
      {letter ? (
        <View
          className={`h-[28px] w-[28px] items-center justify-center rounded-control border-2 ${
            selected ? 'border-progress bg-progress' : 'border-line'
          }`}
        >
          <Text
            className={`font-sans-bold text-caption ${selected ? 'text-on-progress' : 'text-text-3'}`}
          >
            {letter}
          </Text>
        </View>
      ) : null}
      <Text
        className={`font-sans-semibold text-body text-text ${centered ? 'text-center' : 'flex-1'}`}
      >
        {option.text}
      </Text>
    </Pressable>
  );
}
