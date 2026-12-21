import { Redirect } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';

import { TutorAvatar } from '@/components/tutor/TutorAvatar';
import { speechActivity } from '@/features/session/lip-sync';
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

// Cloud voice trial (ADR 0002, PR #75), web only. Demo branch: the clips are committed in
// public/tutor/voice-samples, so no ElevenLabs key is needed.
interface DemoClip {
  id: string;
  state: AvatarState;
  label: string;
  text: string;
  audio: string;
  charTimesMs: number[] | null;
}
interface DemoVoice {
  voiceId: string;
  name: string;
  model: string;
  clips: DemoClip[];
}

function useDemoVoices(): DemoVoice[] {
  const [voices, setVoices] = useState<DemoVoice[]>([]);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    fetch('/tutor/voice-samples/index.json')
      .then((r) => (r.ok ? (r.json() as Promise<DemoVoice[]>) : []))
      .then(setVoices)
      .catch(() => setVoices([]));
  }, []);
  return voices;
}

export default function FrankieLab() {
  const { t } = useTranslation();
  const [state, setState] = useState<AvatarState>('greeting');
  const speaker = useMemo(() => createSpeaker(), []);
  const voices = useDemoVoices();
  const audio = useRef<HTMLAudioElement | null>(null);
  // Each style speaks with its own voice: "Frankie Dinámico" for dynamic, any other for friendly.
  const style =
    Platform.OS === 'web'
      ? (new URLSearchParams(window.location.search).get('frankie') ?? 'friendly')
      : 'friendly';
  const styleVoices = voices.filter(
    (v) => (/din[aá]mico/i.test(v.name) ? 'dynamic' : 'friendly') === style,
  );
  const shownVoices = styleVoices.length > 0 ? styleVoices : voices;

  const stopClip = () => {
    audio.current?.pause();
    audio.current = null;
  };

  const playClip = (clip: DemoClip) => {
    speaker.stop();
    stopClip();
    setState(clip.state);
    const player = new Audio(clip.audio);
    audio.current = player;
    const end = () => speechActivity.emit({ type: 'end' });
    player.addEventListener('playing', () =>
      speechActivity.emit({
        type: 'start',
        text: clip.text,
        ...(clip.charTimesMs ? { charTimesMs: clip.charTimesMs } : {}),
      }),
    );
    player.addEventListener('ended', end);
    player.addEventListener('pause', end);
    void player.play();
  };

  if (!__DEV__) return <Redirect href="/" />;

  return (
    <ScrollView
      className="bg-ground"
      contentContainerStyle={{ padding: 24, gap: 20, alignItems: 'center' }}
    >
      <Text className="text-text" style={{ fontSize: 20, fontWeight: '700' }}>
        Frankie (prueba Rive)
      </Text>
      {Platform.OS === 'web' ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[
            { key: 'friendly', label: 'Amigable', search: '' },
            { key: 'dynamic', label: 'Dinámico', search: '?frankie=dynamic' },
          ].map((option) => {
            const selected = style === option.key;
            return (
              <Pressable
                key={option.key}
                onPress={() => {
                  window.location.search = option.search;
                }}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                className={selected ? 'bg-progress' : 'bg-surface-2'}
                style={{ paddingHorizontal: 16, minHeight: 44, justifyContent: 'center', borderRadius: 12 }}
              >
                <Text className={selected ? 'text-on-progress' : 'text-text'}>{option.label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <TutorAvatar
        state={state}
        size={
          Platform.OS === 'web'
            ? Number(new URLSearchParams(window.location.search).get('size')) || 320
            : 320
        }
      />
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
          onPress={() => {
            speaker.stop();
            stopClip();
          }}
          accessibilityRole="button"
          className="bg-surface-2"
          style={{ paddingHorizontal: 18, minHeight: 48, justifyContent: 'center', borderRadius: 12 }}
        >
          <Text className="text-text">Callar</Text>
        </Pressable>
      </View>
      {shownVoices.map((voice) => (
        <View key={voice.voiceId} style={{ gap: 8, alignItems: 'center' }}>
          <Text className="text-text" style={{ fontWeight: '700' }}>
            Voz en la nube: {voice.name} ({voice.model})
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
            {voice.clips.map((clip) => (
              <Pressable
                key={clip.id}
                onPress={() => playClip(clip)}
                accessibilityRole="button"
                className="bg-primary"
                style={{ paddingHorizontal: 14, minHeight: 44, justifyContent: 'center', borderRadius: 12 }}
              >
                <Text className="text-text">
                  {clip.label}
                  {clip.charTimesMs ? '' : ' *'}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}
