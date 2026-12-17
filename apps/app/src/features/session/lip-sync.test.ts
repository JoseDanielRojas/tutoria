import { createLipSyncPlayer, textToVisemes, type LipSyncClock, type Mouth } from './lip-sync';

// SPIKE (X01-R18, spec PR #74): approximate lip movement kept in step by the voice's word events.

function fakeClock() {
  let time = 0;
  let timers: { at: number; run: () => void }[] = [];
  const clock: LipSyncClock = {
    now: () => time,
    after(ms, run) {
      const timer = { at: time + ms, run };
      timers.push(timer);
      return () => {
        timers = timers.filter((t) => t !== timer);
      };
    },
  };
  const advance = (ms: number) => {
    const until = time + ms;
    for (;;) {
      const due = timers.filter((t) => t.at <= until).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      timers = timers.filter((t) => t !== due);
      time = due.at;
      due.run();
    }
    time = until;
  };
  return { clock, advance };
}

describe('X01-R18 textToVisemes', () => {
  it('maps Spanish letters to mouths and records where each mouth starts in the text', () => {
    expect(textToVisemes('Hola mamá')).toEqual([
      { viseme: 3, ms: 60, at: 1 },
      { viseme: 7, ms: 60, at: 2 },
      { viseme: 1, ms: 60, at: 3 },
      { viseme: 0, ms: 120, at: 4 },
      { viseme: 5, ms: 60, at: 5 },
      { viseme: 1, ms: 60, at: 6 },
      { viseme: 5, ms: 60, at: 7 },
      { viseme: 1, ms: 60, at: 8 },
      { viseme: 0, ms: 0, at: 9 },
    ]);
  });
});

describe('X01-R18 createLipSyncPlayer', () => {
  it('plays the guessed timings when the voice reports no words', () => {
    const { clock, advance } = fakeClock();
    const mouths: Mouth[] = [];
    const player = createLipSyncPlayer((m) => mouths.push(m), clock);

    player.start('ola');
    advance(60);
    advance(60);

    expect(mouths.map((m) => m.viseme)).toEqual([3, 7, 1]);
  });

  it('jumps to the word the voice is saying', () => {
    const { clock, advance } = fakeClock();
    const mouths: Mouth[] = [];
    const player = createLipSyncPlayer((m) => mouths.push(m), clock);

    player.start('sol de mar');
    advance(10);
    player.word(7); // "mar" starts at index 7

    expect(mouths.at(-1)).toEqual({ talking: true, viseme: 5 });
  });

  it('slows the mouths down to the speed the voice really has', () => {
    const { clock, advance } = fakeClock();
    const mouths: Mouth[] = [];
    const player = createLipSyncPlayer((m) => mouths.push(m), clock);

    // "ab ab": planned 60 + 60 + 120 = 240 ms before the second word.
    player.start('ab ab');
    player.word(0);
    advance(480);
    player.word(3); // the voice took twice as long: scale 2
    mouths.length = 0;

    advance(119);
    expect(mouths).toEqual([]); // "a" now lasts 120 ms, not 60
    advance(1);
    expect(mouths.at(-1)).toEqual({ talking: true, viseme: 5 });
  });

  it('rests at a pause until the next word instead of running ahead', () => {
    const { clock, advance } = fakeClock();
    const mouths: Mouth[] = [];
    const player = createLipSyncPlayer((m) => mouths.push(m), clock);

    player.start('la la');
    player.word(0);
    advance(120 + 120); // "la" and the planned space are over
    expect(mouths.at(-1)).toEqual({ talking: true, viseme: 0 });

    advance(300); // still inside the safety margin: the mouth keeps resting
    expect(mouths.at(-1)).toEqual({ talking: true, viseme: 0 });

    player.word(3);
    expect(mouths.at(-1)).toEqual({ talking: true, viseme: 7 });
  });

  it('follows exact letter timings from a cloud voice and ignores word guesses', () => {
    const { clock, advance } = fakeClock();
    const mouths: Mouth[] = [];
    const player = createLipSyncPlayer((m) => mouths.push(m), clock);

    // "ma": m at 0 ms, a at 200 ms, end at 500 ms.
    player.start('ma', [0, 200, 500]);
    expect(mouths.at(-1)).toEqual({ talking: true, viseme: 5 });

    player.word(1); // no effect with exact timings
    advance(199);
    expect(mouths.at(-1)).toEqual({ talking: true, viseme: 5 });
    advance(1);
    expect(mouths.at(-1)).toEqual({ talking: true, viseme: 1 });
    advance(300);
    expect(mouths.at(-1)).toEqual({ talking: true, viseme: 0 });
  });

  it('closes the mouth when the voice ends', () => {
    const { clock } = fakeClock();
    const mouths: Mouth[] = [];
    const player = createLipSyncPlayer((m) => mouths.push(m), clock);

    player.start('hola');
    player.end();

    expect(mouths.at(-1)).toEqual({ talking: false, viseme: 0 });
  });
});
