import { spawn } from 'node:child_process';

/**
 * Guvenilmeyen girdi isleyen bir betigi ayri Node surecinde, uc sinirla calistirir. Betik sonucunu
 * process.send ile bir kez yollar; sonuc vermeden biten surec hata sayilir.
 *
 * NEDEN AYRI SUREC: HTML ayristirma ve metin desenleri tek parca (senkron) kosar; dusmanca girdide
 * dakikalarca surebilir ve o sirada ayni surecteki zamanlayici da calismadigi icin is kendini
 * durduramaz. Is parcacigi (videos/brand-sandbox.ts) donguyu keser, ama bellek sinirinda tek buyuk
 * istek butun sureci dusurur; worker'da bu, o an kosan musteri islerini de yarida birakir.
 */
export interface ProcessLimits {
  /** Islemci suresi; cekirdek uygular, dongudeki sureci de durdurur */
  cpuSeconds: number;
  /** Baslangictan bitise gecen sure (yavas cevap veren siteyi de keser) */
  wallMs: number;
  /** V8 yigin siniri */
  memoryMb: number;
}

export function runLimitedProcess<T>(file: string, args: string[], limits: ProcessLimits): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    // ulimit -c 0: bellek sinirinda cokerken diske dokum yazilmasin. exec: surec numarasi node'un olur
    const child = spawn('/bin/sh', [
      '-c', `ulimit -c 0; ulimit -t ${limits.cpuSeconds}; exec "$@"`, 'sh',
      process.execPath, `--max-old-space-size=${limits.memoryMb}`, file, ...args,
    ], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    const timer = setTimeout(() => child.kill('SIGKILL'), limits.wallMs);
    let result: { value: T } | null = null;
    child.on('message', (value) => { result = { value: value as T }; });
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    // 'exit' degil 'close': 'exit' son mesajdan once gelebilir
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (result) resolve(result.value);
      else reject(new Error(`surec sonuc vermeden bitti (${signal ?? `cikis ${code}`})`));
    });
  });
}
