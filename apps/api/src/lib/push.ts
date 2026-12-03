// Push delivery behind an interface [BE-NOT-03] [BE-NOT-04]. Production uses the Expo Push API;
// tests use `FakePushSender`. Messages carry ids only in `data`; titles/bodies come from
// packages/i18n and never contain names or content.
import { z } from 'zod';

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data: Record<string, string | number | null>;
}

/** Per-message result, in the order of the input. */
export type PushTicket =
  | { status: 'ok' }
  | { status: 'error'; /** Expo error code, e.g. DeviceNotRegistered. */ error: string };

export interface PushSender {
  send(messages: readonly PushMessage[]): Promise<PushTicket[]>;
}

export const DEVICE_NOT_REGISTERED = 'DeviceNotRegistered';

const ExpoResponse = z.object({
  data: z.array(
    z.object({
      status: z.enum(['ok', 'error']),
      details: z.object({ error: z.string().optional() }).optional(),
    }),
  ),
});

export interface ExpoPushSenderOptions {
  accessToken?: string;
  fetchImpl?: (url: string, init: RequestInit) => Promise<Response>;
  endpoint?: string;
}

/** Expo Push API (https://exp.host/--/api/v2/push/send), batches of 100. */
export function createExpoPushSender(options: ExpoPushSenderOptions = {}): PushSender {
  const endpoint = options.endpoint ?? 'https://exp.host/--/api/v2/push/send';
  const fetchImpl = options.fetchImpl ?? ((url, init) => fetch(url, init));
  return {
    async send(messages) {
      const tickets: PushTicket[] = [];
      for (let i = 0; i < messages.length; i += 100) {
        const batch = messages.slice(i, i + 100);
        const res = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            ...(options.accessToken ? { authorization: `Bearer ${options.accessToken}` } : {}),
          },
          body: JSON.stringify(batch.map((m) => ({ ...m, sound: 'default' }))),
          signal: AbortSignal.timeout(15_000),
        });
        if (!res.ok) {
          tickets.push(
            ...batch.map((): PushTicket => ({ status: 'error', error: `http_${res.status}` })),
          );
          continue;
        }
        const parsed = ExpoResponse.safeParse(await res.json());
        for (let j = 0; j < batch.length; j++) {
          const t = parsed.success ? parsed.data.data[j] : undefined;
          tickets.push(
            t?.status === 'ok'
              ? { status: 'ok' }
              : { status: 'error', error: t?.details?.error ?? 'invalid_response' },
          );
        }
      }
      return tickets;
    },
  };
}

/** Test double: records messages; tokens in `unregistered` answer DeviceNotRegistered. */
export class FakePushSender implements PushSender {
  readonly sent: PushMessage[] = [];
  readonly unregistered = new Set<string>();

  send(messages: readonly PushMessage[]): Promise<PushTicket[]> {
    return Promise.resolve(
      messages.map((m): PushTicket => {
        if (this.unregistered.has(m.to)) return { status: 'error', error: DEVICE_NOT_REGISTERED };
        this.sent.push(m);
        return { status: 'ok' };
      }),
    );
  }
}
