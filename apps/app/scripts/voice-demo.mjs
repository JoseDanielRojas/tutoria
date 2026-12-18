// SPIKE (ADR 0002, PR #75): try ElevenLabs voices for Frankie in /student/frankie-lab.
// Throwaway and local only: it reads the key from the ELEVENLABS_API_KEY environment variable,
// never prints it, and sends only the fixed sample lines below (no student data).
//
//   node scripts/voice-demo.mjs voices                 list the voices in your ElevenLabs account
//   node scripts/voice-demo.mjs make <voiceId> [name]  make the sample lines with that voice
//
// Optional: ELEVENLABS_MODEL (default eleven_multilingual_v2).
// Output: public/tutor/voice-demo/ (git-ignored): one mp3 per line and index.json.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const API = 'https://api.elevenlabs.io/v1';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'tutor', 'voice-demo');
const MODEL = process.env.ELEVENLABS_MODEL || 'eleven_multilingual_v2';

const LINES = [
  {
    id: 'greeting',
    state: 'greeting',
    label: 'Saludo',
    text: '¡Hola! Soy Frankie. ¡Qué alegría verte hoy! ¿Empezamos a aprender algo nuevo?',
  },
  {
    id: 'explaining',
    state: 'explaining',
    label: 'Explicación',
    text: 'Imagina que partes una pizza en cuatro pedazos iguales. Cada pedazo es un cuarto de la pizza.',
  },
  {
    id: 'hint',
    state: 'hint',
    label: 'Pista',
    text: 'Casi lo tienes. Piensa en cuántos pedazos hay en total, y cuántos te comiste.',
  },
  {
    id: 'celebrating',
    state: 'celebrating',
    label: 'Celebración',
    text: '¡Excelente trabajo! Lo lograste. ¡Me encanta cómo lo pensaste!',
  },
  {
    id: 'english',
    state: 'explaining',
    label: 'Inglés',
    text: "Great job! Now let's say it in English: one quarter of the pizza.",
  },
];

function key() {
  const value = process.env.ELEVENLABS_API_KEY;
  if (!value) {
    console.error('Set ELEVENLABS_API_KEY in this terminal first (it is never printed).');
    process.exit(1);
  }
  return value;
}

async function call(path, init = {}) {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: { 'xi-api-key': key(), 'Content-Type': 'application/json', ...init.headers },
  });
  if (!response.ok) {
    const body = await response.text();
    console.error(`ElevenLabs answered ${response.status}: ${body.slice(0, 300)}`);
    process.exit(1);
  }
  return response.json();
}

async function listVoices() {
  const { voices } = await call('/voices');
  for (const v of voices) {
    const labels = Object.entries(v.labels ?? {})
      .map(([k, val]) => `${k}: ${val}`)
      .join(', ');
    console.log(`${v.voice_id}  ${v.name}${labels ? `  (${labels})` : ''}`);
  }
}

/** Letter start times in ms for `text`, plus the end; null when the alignment does not match. */
function charTimes(text, alignment) {
  if (!alignment || alignment.characters.join('') !== text) return null;
  const starts = alignment.character_start_times_seconds.map((s) => Math.round(s * 1000));
  const ends = alignment.character_end_times_seconds;
  return [...starts, Math.round((ends[ends.length - 1] ?? 0) * 1000)];
}

/** With no voice id on the command line, ask for it (paste from ElevenLabs' "Copy voice ID"). */
async function voiceIdFrom(arg) {
  if (arg) return arg;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(
    'Pega el ID de la voz (ElevenLabs: Voces > Mi voz > ⋮ > Copiar ID de voz) y pulsa Enter: ',
  );
  rl.close();
  return answer.trim();
}

async function make(arg, name) {
  const voiceId = await voiceIdFrom(arg);
  if (!/^[A-Za-z0-9]+$/.test(voiceId ?? '')) {
    console.error('Usage: node scripts/voice-demo.mjs make <voiceId> [name]');
    process.exit(1);
  }
  await mkdir(OUT, { recursive: true });
  const clips = [];
  for (const line of LINES) {
    const result = await call(`/text-to-speech/${voiceId}/with-timestamps`, {
      method: 'POST',
      body: JSON.stringify({ text: line.text, model_id: MODEL }),
    });
    const file = `${voiceId}-${line.id}.mp3`;
    await writeFile(join(OUT, file), Buffer.from(result.audio_base64, 'base64'));
    const times = charTimes(line.text, result.alignment);
    clips.push({ ...line, audio: `/tutor/voice-demo/${file}`, charTimesMs: times });
    console.log(`${line.label}: ok${times ? '' : ' (no exact timings: the mouth will estimate)'}`);
  }
  const indexPath = join(OUT, 'index.json');
  const index = JSON.parse(await readFile(indexPath, 'utf8').catch(() => '[]'));
  const voices = index.filter((v) => v.voiceId !== voiceId);
  voices.push({ voiceId, name: name || voiceId, model: MODEL, clips });
  await writeFile(indexPath, JSON.stringify(voices, null, 2));
  const chars = LINES.reduce((sum, l) => sum + l.text.length, 0);
  console.log(`Done: ${clips.length} lines, about ${chars} characters used. Open /student/frankie-lab.`);
}

const [command, ...args] = process.argv.slice(2);
if (command === 'voices') await listVoices();
else if (command === 'make') {
  // `make "Frankie Amigable"` (a name with a space, no id) asks for the id.
  const hasId = args[0] && /^[A-Za-z0-9]+$/.test(args[0]);
  await make(hasId ? args[0] : '', (hasId ? args.slice(1) : args).join(' '));
}
else {
  console.log('node scripts/voice-demo.mjs voices | make <voiceId> [name]');
}
