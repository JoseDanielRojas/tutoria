import { TutorEvent } from '@tutoria/contracts';

/**
 * A small Server-Sent Events reader for the tutor's turns (M05-R04, specs/backend.md §6.2). Only
 * `event:` and `data:` matter; comments, `id:` and `retry:` are ignored. An event cut off by the
 * end of the stream is dropped: the turn runner then retries the whole turn.
 */
export interface SseMessage {
  event: string;
  data: string;
}

/** The body's text as it arrives, with multi-byte characters split across chunks kept whole. */
export async function* readText(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let done = false;
  try {
    for (;;) {
      const read = await reader.read();
      if (read.done) {
        done = true;
        break;
      }
      const text = decoder.decode(read.value, { stream: true });
      if (text) yield text;
    }
    const rest = decoder.decode();
    if (rest) yield rest;
  } finally {
    // Leaving early (turn finished, screen closed) closes the connection.
    if (!done) await reader.cancel().catch(() => undefined);
  }
}

const LINE_BREAK = /\r\n|\r|\n/;

export async function* parseSse(chunks: AsyncIterable<string>): AsyncGenerator<SseMessage> {
  let buffer = '';
  let event = '';
  let data: string[] = [];

  /** One complete line; returns the message a blank line dispatches. */
  function line(text: string): SseMessage | null {
    if (text === '') {
      const message = data.length > 0 ? { event: event || 'message', data: data.join('\n') } : null;
      event = '';
      data = [];
      return message;
    }
    if (text.startsWith(':')) return null;
    const colon = text.indexOf(':');
    const field = colon === -1 ? text : text.slice(0, colon);
    let value = colon === -1 ? '' : text.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') event = value;
    else if (field === 'data') data.push(value);
    return null;
  }

  for await (const chunk of chunks) {
    buffer += chunk;
    // A trailing CR may be the first half of a CRLF: keep it for the next chunk.
    const held = buffer.endsWith('\r');
    const lines = (held ? buffer.slice(0, -1) : buffer).split(LINE_BREAK);
    buffer = (lines.pop() ?? '') + (held ? '\r' : '');
    for (const text of lines) {
      const message = line(text);
      if (message) yield message;
    }
  }
  // The stream ended on a held CR: it was a line break after all.
  if (buffer.endsWith('\r')) {
    const message = line(buffer.slice(0, -1));
    if (message) yield message;
  }
}

/** The message as a contract event, or null when it is not one (unknown name, bad JSON). */
export function toTutorEvent(message: SseMessage): TutorEvent | null {
  let data: unknown;
  try {
    data = JSON.parse(message.data);
  } catch {
    return null;
  }
  const parsed = TutorEvent.safeParse({ event: message.event, data });
  return parsed.success ? parsed.data : null;
}
