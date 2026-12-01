import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ClientReportService } from './client-report.service.js';
import type { RaporAksiyon } from './client-report.types.js';

/**
 * YENI CIKAN YAPILACAKLAR — menude sayac + zil bildirimi.
 *
 * 01.12.2026, sahip: "yeni cikan maddeler olursa menude (1) seklinde gosterelim
 * ki gorunsun, ayrica bildirim kisminda da olsun."
 *
 * Isleyis:
 *  - Her tarama bitince (worker SITE_AUDIT) raporun TARAMADAN turetilen
 *    aksiyonlari onceki taramadakilerle karsilastirilir. Onceki listede olmayan
 *    is "yeni" sayilir; site sahibine panel ici bildirim gider.
 *  - Ilk kez gorulen sitede (durum kaydi yok) liste yalniz TABAN olarak
 *    yazilir: mevcut isler "yeni" sayilmaz, bildirim gitmez (yayin sonrasi her
 *    site birden "9 yeni is" diye bagirmasin).
 *  - Yeni isler sahip Yapılacaklar gorunumunu acana kadar menude sayilir;
 *    acinca (POST goruldu) sayac sifirlanir. Sonraki taramada cozulen is yeni
 *    listesinden de duser.
 *
 * Maliyet: yeni olcum YOK; rapor kayitli veriden derlenir (ClientReportService).
 * Durum kv_store'da: `yapilacaklar:<siteId>` → { bilinen, yeni } (is basliklari).
 */

export interface YapilacaklarDurumu {
  /** Son islenen taramadaki butun is anahtarlari */
  bilinen: string[];
  /** Sahibin henuz gormedigi yeni isler (bilinen'in alt kumesi) */
  yeni: string[];
}

/** Isin kimligi: raporun basligi (kurallardan gelir, ayni is ayni basligi tasir) */
export function isAnahtari(a: Pick<RaporAksiyon, 'baslik'>): string {
  return a.baslik.trim();
}

/** Yalniz taramadan turetilen isler takip edilir (plan maddeleri elle yazilir) */
export function takipEdilenIsler(aksiyonlar: RaporAksiyon[]): string[] {
  return [...new Set(aksiyonlar.filter((a) => a.kaynak === 'tarama').map(isAnahtari))];
}

/**
 * Yeni taramanin is listesiyle durumu gunceller. Saf.
 * eklenen: bu taramada ILK KEZ gorulen isler (bildirim bunlar icin).
 */
export function durumuGuncelle(
  onceki: YapilacaklarDurumu | null,
  guncel: string[],
): { durum: YapilacaklarDurumu; eklenen: string[] } {
  const simdi = [...new Set(guncel)];
  if (!onceki) return { durum: { bilinen: simdi, yeni: [] }, eklenen: [] };
  const bilinen = new Set(onceki.bilinen);
  const eklenen = simdi.filter((k) => !bilinen.has(k));
  const halaVar = new Set(simdi);
  const yeni = [...new Set([...onceki.yeni.filter((k) => halaVar.has(k)), ...eklenen])];
  return { durum: { bilinen: simdi, yeni }, eklenen };
}

/** kv degerini okur; bozuk / eski bicim null (yeniden taban yazilir) */
export function durumuOku(v: string | null | undefined): YapilacaklarDurumu | null {
  if (!v) return null;
  try {
    const j = JSON.parse(v) as Partial<YapilacaklarDurumu>;
    const dizi = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : null);
    const bilinen = dizi(j.bilinen);
    const yeni = dizi(j.yeni);
    return bilinen && yeni ? { bilinen, yeni } : null;
  } catch {
    return null;
  }
}

/** Bildirim metni: "KobiPratik: 2 yeni yapılacak iş" */
export function bildirimBasligi(siteAdi: string, n: number): string {
  return `${siteAdi}: ${n} yeni yapılacak iş`;
}

export const kvAnahtari = (siteId: string) => `yapilacaklar:${siteId}`;

/** Durum kaydinin omru — her taramada yenilenir */
const KAYIT_OMRU_MS = 365 * 24 * 3600_000;

@Injectable()
export class YapilacaklarTakipService {
  private readonly log = new Logger(YapilacaklarTakipService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rapor: ClientReportService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Tarama sonrasi: listeyi karsilastir, durumu yaz, yeni is varsa bildir.
   * HATA FIRLATMAZ: taramanin sonucu bu adimdan bagimsizdir.
   */
  async taramaSonrasi(siteId: string): Promise<{ eklenen: string[] } | null> {
    try {
      const site = await this.prisma.site.findUnique({ where: { id: siteId }, select: { userId: true, name: true, brandDisplay: true } });
      if (!site) return null;
      const rapor = await this.rapor.build(siteId);
      const guncel = takipEdilenIsler(rapor.aksiyonlar);
      const kayit = await this.prisma.kvStore.findUnique({ where: { key: kvAnahtari(siteId) } });
      const { durum, eklenen } = durumuGuncelle(durumuOku(kayit?.value), guncel);
      // Silinen sitenin kaydi sonsuza kalmasin: her taramada bir yil ileri atilir (kv-sweep siler)
      const expiresAt = new Date(Date.now() + KAYIT_OMRU_MS);
      await this.prisma.kvStore.upsert({
        where: { key: kvAnahtari(siteId) },
        create: { key: kvAnahtari(siteId), value: JSON.stringify(durum), expiresAt },
        update: { value: JSON.stringify(durum), expiresAt },
      });
      if (eklenen.length > 0) {
        const ad = site.brandDisplay?.trim() || site.name;
        await this.notifications.create({
          userId: site.userId,
          type: 'SYSTEM',
          title: bildirimBasligi(ad, eklenen.length),
          body: eklenen.map((b) => `• ${b}`).join('\n'),
          link: `/sites/${siteId}/report/musteri?gorunum=yapilacaklar`,
          refKind: 'yapilacaklar',
          refId: siteId,
          channels: ['inapp'],
        });
      }
      return { eklenen };
    } catch (err: any) {
      this.log.warn(`[${siteId}] yapilacaklar takibi guncellenemedi: ${String(err?.message ?? err).slice(0, 200)}`);
      return null;
    }
  }

  /** Menu sayaci: sahibin henuz gormedigi yeni isler */
  async yeniler(siteId: string): Promise<{ sayi: number; basliklar: string[] }> {
    const kayit = await this.prisma.kvStore.findUnique({ where: { key: kvAnahtari(siteId) } });
    const durum = durumuOku(kayit?.value);
    const basliklar = durum?.yeni ?? [];
    return { sayi: basliklar.length, basliklar };
  }

  /** Sahip Yapılacaklar gorunumunu acti: sayac sifirlanir (bilinen liste korunur) */
  async goruldu(siteId: string): Promise<{ ok: true }> {
    const kayit = await this.prisma.kvStore.findUnique({ where: { key: kvAnahtari(siteId) } });
    const durum = durumuOku(kayit?.value);
    if (durum && durum.yeni.length > 0) {
      await this.prisma.kvStore.update({ where: { key: kvAnahtari(siteId) }, data: { value: JSON.stringify({ ...durum, yeni: [] }) } });
    }
    return { ok: true };
  }
}
