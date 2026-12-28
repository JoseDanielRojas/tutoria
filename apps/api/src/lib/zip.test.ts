import { describe, expect, it } from 'vitest';
import { readZip } from '../testing/zip.ts';
import { buildZip } from './zip.ts';

describe('BE-PRV-01 export ZIP writer', () => {
  it('BE-PRV-01 round-trips UTF-8 names, JSON and binary entries', () => {
    const json = Buffer.from(JSON.stringify({ alumno: 'Sofía', n: 1 }));
    const photo = new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x01, 0x02]);
    const zip = buildZip([
      { name: 'datos.json', data: json },
      { name: 'fotos/página-1.jpg', data: photo },
    ]);
    const files = readZip(zip);
    expect([...files.keys()]).toEqual(['datos.json', 'fotos/página-1.jpg']);
    expect(files.get('datos.json')?.toString()).toBe(json.toString());
    expect([...(files.get('fotos/página-1.jpg') ?? [])]).toEqual([...photo]);
  });

  it('BE-PRV-01 an empty archive is valid', () => {
    expect(readZip(buildZip([])).size).toBe(0);
  });

  it('BE-PRV-01 rejects unsafe or duplicate names', () => {
    const data = new Uint8Array([1]);
    expect(() => buildZip([{ name: '../x', data }])).toThrow();
    expect(() => buildZip([{ name: '/x', data }])).toThrow();
    expect(() =>
      buildZip([
        { name: 'a', data },
        { name: 'a', data },
      ]),
    ).toThrow();
  });
});
