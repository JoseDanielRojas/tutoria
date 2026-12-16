import { fakeByteStream, startTurnEvents, toSseText } from '@/api/mocks/m5';

import { parseSse, readText, toTutorEvent, type SseMessage } from './sse';

async function collect<T>(items: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const item of items) out.push(item);
  return out;
}

async function* from(chunks: string[]): AsyncGenerator<string> {
  for (const chunk of chunks) yield chunk;
}

const parse = (chunks: string[]) => collect(parseSse(from(chunks)));

describe('M05-R04 SSE parser', () => {
  it('reads event and data lines into messages', async () => {
    expect(await parse(['event: message.delta\ndata: {"text":"Hola"}\n\n'])).toEqual([
      { event: 'message.delta', data: '{"text":"Hola"}' },
    ]);
  });

  it('gives the same messages whatever the chunk boundaries', async () => {
    const text = toSseText(startTurnEvents);
    const whole = await parse([text]);
    expect(whole).toHaveLength(startTurnEvents.length);
    expect(await parse(text.split(''))).toEqual(whole);
    expect(await parse([text.slice(0, 37), text.slice(37, 90), text.slice(90)])).toEqual(whole);
  });

  it('accepts CRLF and CR line breaks, including a CRLF split across chunks', async () => {
    const expected: SseMessage[] = [
      { event: 'a', data: '1' },
      { event: 'b', data: '2' },
    ];
    expect(await parse(['event: a\r\ndata: 1\r\n\r\nevent: b\rdata: 2\r\r'])).toEqual(expected);
    expect(await parse(['event: a\r', '\ndata: 1\r', '\n\r', '\nevent: b\ndata: 2\n\n'])).toEqual(
      expected,
    );
  });

  it('ignores comments, id and retry, and joins data lines', async () => {
    expect(
      await parse([': keep-alive\nid: 7\nretry: 100\nevent: x\ndata: one\ndata: two\n\n']),
    ).toEqual([{ event: 'x', data: 'one\ntwo' }]);
  });

  it('drops an event cut off by the end of the stream', async () => {
    expect(await parse(['event: a\ndata: 1\n\nevent: b\ndata: 2\n'])).toEqual([
      { event: 'a', data: '1' },
    ]);
  });

  it('skips blank blocks and names a nameless event "message"', async () => {
    expect(await parse(['\n\ndata: x\n\n'])).toEqual([{ event: 'message', data: 'x' }]);
  });
});

describe('M05-R04 reading the response body', () => {
  it('keeps a multi-byte character split across chunks whole', async () => {
    const bytes = new TextEncoder().encode('¡Más!');
    const { body } = fakeByteStream([bytes.slice(0, 1), bytes.slice(1, 4), bytes.slice(4)]);
    expect((await collect(readText(body))).join('')).toBe('¡Más!');
  });

  it('cancels the reader when the consumer stops early', async () => {
    const { body, state } = fakeByteStream(['a', 'b', 'c']);
    for await (const chunk of readText(body)) {
      expect(chunk).toBe('a');
      break;
    }
    expect(state.cancelled).toBe(true);
  });

  it('passes a dropped connection on to the caller', async () => {
    const { body } = fakeByteStream(['a'], { breaks: true });
    await expect(collect(readText(body))).rejects.toThrow('Network request failed');
  });
});

describe('M05-R04 events parsed with the contract', () => {
  it('turns each recorded event back into the same TutorEvent', async () => {
    const messages = await parse([toSseText(startTurnEvents)]);
    expect(messages.map(toTutorEvent)).toEqual(startTurnEvents);
  });

  it('returns null for an unknown event, bad JSON or data outside the schema', () => {
    expect(toTutorEvent({ event: 'tutor.dance', data: '{}' })).toBeNull();
    expect(toTutorEvent({ event: 'message.delta', data: '{"text":' })).toBeNull();
    expect(toTutorEvent({ event: 'message.delta', data: '{"text":3}' })).toBeNull();
  });
});
