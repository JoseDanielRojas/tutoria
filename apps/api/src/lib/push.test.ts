import { describe, expect, it } from 'vitest';
import { createExpoPushSender, DEVICE_NOT_REGISTERED, FakePushSender } from './push.ts';

const msg = (to: string) => ({ to, title: 't', body: 'b', data: { id: 'x' } });

describe('Expo push sender [BE-NOT-03] [BE-NOT-04]', () => {
  it('BE-NOT-04 maps Expo tickets in order, including DeviceNotRegistered', async () => {
    const calls: { url: string; body: string; auth: string | null }[] = [];
    const sender = createExpoPushSender({
      accessToken: 'secret',
      fetchImpl: (url, init) => {
        calls.push({
          url,
          body: typeof init.body === 'string' ? init.body : '',
          auth: new Headers(init.headers).get('authorization'),
        });
        return Promise.resolve(
          Response.json({
            data: [
              { status: 'ok', id: '1' },
              { status: 'error', details: { error: DEVICE_NOT_REGISTERED } },
            ],
          }),
        );
      },
    });
    const tickets = await sender.send([msg('ExponentPushToken[a]'), msg('ExponentPushToken[b]')]);
    expect(tickets).toEqual([{ status: 'ok' }, { status: 'error', error: DEVICE_NOT_REGISTERED }]);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.auth).toBe('Bearer secret');
  });

  it('BE-NOT-03 batches by 100 and turns HTTP errors into error tickets', async () => {
    let n = 0;
    const sender = createExpoPushSender({
      fetchImpl: () => {
        n++;
        return Promise.resolve(new Response('nope', { status: 500 }));
      },
    });
    const tickets = await sender.send(
      Array.from({ length: 150 }, (_, i) => msg(`ExponentPushToken[${i}]`)),
    );
    expect(n).toBe(2);
    expect(tickets).toHaveLength(150);
    expect(tickets[0]).toEqual({ status: 'error', error: 'http_500' });
  });

  it('fake sender records messages and rejects unregistered tokens', async () => {
    const fake = new FakePushSender();
    fake.unregistered.add('ExponentPushToken[dead]');
    const t = await fake.send([msg('ExponentPushToken[ok]'), msg('ExponentPushToken[dead]')]);
    expect(t.map((x) => x.status)).toEqual(['ok', 'error']);
    expect(fake.sent).toHaveLength(1);
  });
});
