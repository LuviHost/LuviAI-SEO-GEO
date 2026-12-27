import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runLimitedProcess, type ProcessLimits } from './limited-process.js';

let klasor: string;
beforeAll(() => { klasor = mkdtempSync(join(tmpdir(), 'limited-process-')); });
afterAll(() => rmSync(klasor, { recursive: true, force: true }));

const calistir = (kod: string, args: string[] = [], sinir: Partial<ProcessLimits> = {}) => {
  const dosya = join(klasor, `${Math.random().toString(36).slice(2)}.mjs`);
  writeFileSync(dosya, kod);
  return runLimitedProcess<any>(dosya, args, { cpuSeconds: 20, wallMs: 20_000, memoryMb: 128, ...sinir });
};

describe('runLimitedProcess', () => {
  it('betigin yolladigi sonucu, argumani oldugu gibi gecirerek dondurur', async () => {
    const kotu = 'a b"; $(touch x) \'c';
    await expect(calistir('process.send({ gelen: process.argv[2] }, () => process.exit(0));', [kotu])).resolves.toEqual({ gelen: kotu });
  });

  it('buyuk sonuc bitisten hemen once yollansa da kaybolmaz', async () => {
    const r = await calistir('process.send({ m: "x".repeat(3_000_000) }, () => process.exit(0));');
    expect(r.m).toHaveLength(3_000_000);
  });

  it('bellek siniri V8 yiginina uygulanir', async () => {
    const kod = 'import v8 from "node:v8"; process.send(v8.getHeapStatistics().heap_size_limit / 1048576, () => process.exit(0));';
    const mb = await calistir(kod, [], { memoryMb: 64 });
    expect(mb).toBeGreaterThanOrEqual(64);
    expect(mb).toBeLessThan(200);
  });

  it('islemciyi birakmayan dongu islemci sinirinda durur, ana surec bu sirada calismaya devam eder', async () => {
    let vurus = 0;
    const saat = setInterval(() => { vurus++; }, 20);
    const basla = Date.now();
    // Linux SIGKILL, macOS SIGXCPU yollar
    await expect(calistir('for (;;) {}', [], { cpuSeconds: 1 })).rejects.toThrow(/sonuc vermeden bitti \(SIG(XCPU|KILL)\)/);
    clearInterval(saat);
    expect(Date.now() - basla).toBeLessThan(15_000);
    expect(vurus).toBeGreaterThan(10);
  }, 20_000);

  it('islemci harcamadan bekleyen betik toplam surede durur', async () => {
    await expect(calistir('setInterval(() => {}, 1000);', [], { wallMs: 700 })).rejects.toThrow('sonuc vermeden bitti (SIGKILL)');
  });

  it('sonuc yollamadan cikan betik hata sayilir', async () => {
    await expect(calistir('process.exit(3);')).rejects.toThrow('sonuc vermeden bitti (cikis 3)');
    await expect(calistir('process.exit(0);')).rejects.toThrow('sonuc vermeden bitti (cikis 0)');
  });
});
