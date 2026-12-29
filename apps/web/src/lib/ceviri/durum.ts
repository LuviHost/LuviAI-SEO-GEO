/** Etkin panel cevirici — yalniz tarayicida, yalniz Ingilizce secili ve sozluk yukluyken dolu (components/panel-ceviri.tsx). */
import type { Cevirici } from './cekirdek';

let etkin: Cevirici | null = null;

export const etkinCevirici = () => etkin;
export const ceviriciSec = (c: Cevirici | null) => { etkin = c; };

/** JSX disinda kalan metin (tarayici penceresi, bildirim): karsiligi yoksa oldugu gibi */
export const panelMetni = (s: string): string => etkin?.metin(s) ?? s;

/** Sayi ve tarih bicimi: panel Ingilizceyken 1,234.5 ve 7 Dec 2026 */
export const bicimDili = (): 'tr-TR' | 'en-GB' => (etkin ? 'en-GB' : 'tr-TR');
