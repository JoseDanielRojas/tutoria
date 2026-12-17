import { Redirect } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { TutorAvatar } from '@/components/tutor/TutorAvatar';
import { createSpeaker } from '@/features/session/read-aloud';
import type { AvatarState } from '@/features/session/session-reducer';

/**
 * SPIKE, development builds only (spec PR #74): try the Rive Frankie's states and lip movement
 * without a real session. Throwaway: the text here is not in i18n on purpose and never ships.
 */
const STATES: AvatarState[] = [
  'greeting',
  'listening',
  'explaining',
  'thinking',
  'hint',
  'celebrating',
  'resting',
  'error',
];

const SAMPLE =
  'Hola, soy Frankie. Hoy vamos a aprender fracciones. Imagina que partes una pizza en cuatro pedazos iguales.';

export default function FrankieLab() {
  const { t } = useTranslation();
  const [state, setState] = useState<AvatarState>('greeting');
  const speaker = useMemo(() => createSpeaker(), []);

  if (!__DEV__) return <Redirect href="/" />;

  return (
    <ScrollView
      className="bg-ground"
      contentContainerStyle={{ padding: 24, gap: 20, alignItems: 'center' }}
    >
      <Text className="text-text" style={{ fontSize: 20, fontWeight: '700' }}>
        Frankie (prueba Rive)
      </Text>
      <TutorAvatar state={state} size={320} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
        {STATES.map((s) => (
          <Pressable
            key={s}
            onPress={() => setState(s)}
            accessibilityRole="button"
            accessibilityState={{ selected: s === state }}
            className={s === state ? 'bg-primary' : 'bg-surface-2'}
            style={{ paddingHorizontal: 14, minHeight: 44, justifyContent: 'center', borderRadius: 12 }}
          >
            <Text className="text-text">{t(`tutor.avatar.states.${s}`)}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable
          onPress={() => {
            setState('explaining');
            void speaker.speak(SAMPLE, { detect: false });
          }}
          accessibilityRole="button"
          className="bg-progress"
          style={{ paddingHorizontal: 18, minHeight: 48, justifyContent: 'center', borderRadius: 12 }}
        >
          <Text className="text-on-progress" style={{ fontWeight: '700' }}>
            Hablar
          </Text>
        </Pressable>
        <Pressable
          onPress={() => speaker.stop()}
          accessibilityRole="button"
          className="bg-surface-2"
          style={{ paddingHorizontal: 18, minHeight: 48, justifyContent: 'center', borderRadius: 12 }}
        >
          <Text className="text-text">Callar</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
