import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AttemptWindow } from './public-subscribe-limits.js';
import {
  ATTEMPT_EMAIL_DAILY_CAP, ATTEMPT_GLOBAL_DAILY_CAP, ATTEMPT_INAPP_DAILY_CAP, ATTEMPT_IP_DAILY_CAP, ATTEMPT_NOTIFY_WINDOW_MS,
  attemptNotification, emailPolicy, isCappedOutcome, notifyKey,
  type AttemptOutcome, type AttemptSummary,
} from './public-check-attempt.js';
import { attemptEmailHtml, type AttemptReport } from './public-check-report-email.js';
import { ucretsizTestKarnesi } from '../prospect/ucretsiz-test-karne.js';

const GUN_MS = 24 * 60 * 60 * 1000;
/** Bildirimin panelde actigi sayfa (e-postadaki "Panelde aç" da buraya gider) */
const PANEL_LINK = '/admin/leads';

export interface AttemptInput {
  /** Normalize host (attemptHost) — ham girdi buraya GELMEZ */
  domain: string;
  outcome: AttemptOutcome;
  /** PublicCitationService.ipHash — ham IP buraya GELMEZ */
  ipHash: string;
  checkId?: string | null;
  detail?: string | null;
  summary?: AttemptSummary;
  /**
   * Ziyaretcinin gordugu sonucun e-posta raporu (public-check-report-email.ts reportOfResult).
   * Yalniz bildirim e-postasinda kullanilir; VERITABANINA YAZILMAZ (kayit: alan adi, sonuc
   * turu, IP ozeti — public-check-attempt.ts).
   */
  report?: AttemptReport | null;
  /** Kilitli sonucun anahtari (public-check-gate.ts); e-posta sonradan bu kayda yazilir */
  anahtar?: string | null;
}

/**
 * Ucretsiz testin her denemesini yazar ve yoneticiye haber verir (kurallar: public-check-attempt.ts).
 *
 * TESTI ASLA BOZMAZ: her adim yutulur; kayit ya da bildirim yazilamazsa ziyaretcinin sonucu yine
 * doner. Cagiran beklemez — e-posta gonderimi cevabi geciktirmez.
 *
 * TAVANLAR yalniz olcum YAPILMAYAN denemeler icindir; taze olcum her zaman yazilir ve bildirilir
 * (public-check-attempt.ts: kotuye kullanim). Sayaclar surec belleginde: yeniden baslatmada
 * sifirlanir (AttemptWindow notu) — emniyet siniri, muhasebe degil.
 */
@Injectable()
export class PublicCheckAttemptService {
  private readonly log = new Logger(PublicCheckAttemptService.name);
  /** IP basina 24 saatlik kayit tavani (olcum yapilmayan denemeler) */
  private readonly perIp = new AttemptWindow(GUN_MS);
  /** Butun adreslerden gunluk kayit, panel bildirimi ve e-posta tavanlari */
  private readonly global = new AttemptWindow(GUN_MS);
  /** Ayni alan adi + sonuc icin bildirim araligi: art arda denemede tek bildirim */
  private readonly perDomainNotify = new AttemptWindow(ATTEMPT_NOTIFY_WINDOW_MS);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async record(input: AttemptInput): Promise<void> {
    try {
      const tavanli = isCappedOutcome(input.outcome);
      if (tavanli) {
        if (!this.perIp.take(input.ipHash || 'bilinmiyor', ATTEMPT_IP_DAILY_CAP)) {
          this.log.debug(`IP basina deneme tavani (${ATTEMPT_IP_DAILY_CAP}) doldu; deneme yazilmadi (${input.domain})`);
          return;
        }
        if (!this.global.take('kayit', ATTEMPT_GLOBAL_DAILY_CAP)) {
          this.log.warn(`Gunluk deneme kaydi tavani (${ATTEMPT_GLOBAL_DAILY_CAP}) doldu; deneme yazilmadi (${input.domain})`);
          return;
        }
      }
      const row = await this.prisma.publicCheckAttempt.create({
        data: {
          domain: input.domain,
          outcome: input.outcome,
          checkId: input.checkId ?? null,
          ip: input.ipHash || null,
          detail: input.detail ?? null,
          anahtar: input.anahtar ?? null,
        },
        select: { id: true },
      });
      if (!this.perDomainNotify.take(notifyKey(input.domain, input.outcome), 1)) return;
      if (tavanli && !this.global.take('panel', ATTEMPT_INAPP_DAILY_CAP)) {
        this.log.warn(`Gunluk deneme bildirimi tavani (${ATTEMPT_INAPP_DAILY_CAP}) doldu; kayit yazildi, bildirim yok (${input.domain})`);
        return;
      }
      await this.notify(row.id, input);
    } catch (err: any) {
      this.log.warn(`Deneme kaydi yazilamadi (${input.domain}): ${err?.message ?? err}`);
    }
  }

  /**
   * Ziyaretci sonucu acmak icin e-postasini yazdi: deneme kaydina yazilir, yoneticiye haber
   * verilir (panel + e-posta; gunluk tavanli). Deneme kaydi tavana takilip yazilmadiysa yeni
   * kayit acilir — e-posta birakan kisi kaybolmaz. Hata yutulur: sonucu acmayi bozmaz.
   */
  async epostaYaz(g: { anahtar: string; domain: string; ipHash: string; outcome: AttemptOutcome; email: string; pazarlamaIzni: boolean }): Promise<void> {
    try {
      const simdi = new Date();
      const veri = { email: g.email, emailAt: simdi, pazarlamaIzni: g.pazarlamaIzni };
      const guncel = await this.prisma.publicCheckAttempt.updateMany({ where: { anahtar: g.anahtar }, data: veri });
      let id: string | null = null;
      if (guncel.count === 0) {
        const row = await this.prisma.publicCheckAttempt.create({
          data: { domain: g.domain, outcome: g.outcome, ip: g.ipHash || null, anahtar: g.anahtar, ...veri },
          select: { id: true },
        });
        id = row.id;
      } else {
        const row = await this.prisma.publicCheckAttempt.findUnique({ where: { anahtar: g.anahtar }, select: { id: true } });
        id = row?.id ?? null;
      }
      // Ayni adres + alan adi icin tek bildirim; gunde en fazla 50
      if (!this.perDomainNotify.take(`eposta:${g.domain}:${g.email}`, 1) || !this.global.take('eposta-birakan', 50)) return;
      const admin = await this.prisma.user.findFirst({ where: { role: 'ADMIN' }, orderBy: { createdAt: 'asc' }, select: { id: true } });
      if (!admin) return;
      await this.notifications.create({
        userId: admin.id,
        type: 'SYSTEM',
        title: `Ücretsiz test: ${g.domain} e-posta bıraktı`,
        body: `${g.domain} testinin sonucunu ${g.email} adresiyle açtı${g.pazarlamaIzni ? ' (ticari ileti onayı var)' : ''}. Ayrıntı: /admin/leads.`,
        link: PANEL_LINK,
        refKind: 'public_check_attempt',
        refId: id ?? undefined,
        channels: ['inapp', 'email'],
      });
    } catch (err: any) {
      this.log.warn(`Deneme e-postasi yazilamadi (${g.domain}): ${err?.message ?? err}`);
    }
  }

  /**
   * /ucretsiz-analiz taramasi basladi, e-posta HENUZ birakilmadi (01.12.2026, sahip: "tarama
   * baslatip birakanlari da gorelim, kendimiz ulasalim"). Satir `scanned` ("Yarım kaldı") olarak
   * yazilir; e-posta gelirse talepYaz ayni satiri `requested` yapar.
   *  - Bildirim YOK: e-posta birakmayan her tarama zile dusse zil gurultuye doner.
   *  - Ayni alan adi + ayni IP ozeti 24 saatte bir kez yazilir (sayfa yenileme cift satir acmaz).
   *  - Tavanlar ucuz denemelerle ayni (IP basina / gunluk toplam).
   * Hata yutulur: tarama ziyaretciye sonucunu yine gosterir.
   */
  async yarimYaz(g: { domain: string; ipHash: string; kaynak?: string | null }): Promise<void> {
    try {
      if (await this.yarimSatiri(g.domain, g.ipHash)) return;
      if (!this.perIp.take(g.ipHash || 'bilinmiyor', ATTEMPT_IP_DAILY_CAP)) return;
      if (!this.global.take('kayit', ATTEMPT_GLOBAL_DAILY_CAP)) {
        this.log.warn(`Gunluk deneme kaydi tavani (${ATTEMPT_GLOBAL_DAILY_CAP}) doldu; yarim tarama yazilmadi (${g.domain})`);
        return;
      }
      await this.prisma.publicCheckAttempt.create({
        data: {
          domain: g.domain,
          outcome: 'scanned',
          ip: g.ipHash || null,
          detail: g.kaynak ? `kaynak: ${g.kaynak}`.slice(0, 190) : null,
        },
        select: { id: true },
      });
    } catch (err: any) {
      this.log.warn(`Yarim tarama yazilamadi (${g.domain}): ${err?.message ?? err}`);
    }
  }

  /** Son 24 saatte ayni alan adi + IP ozeti icin acik "yarim kaldi" satiri (IP ozeti yoksa eslesme yok) */
  private async yarimSatiri(domain: string, ipHash: string): Promise<{ id: string } | null> {
    if (!ipHash) return null;
    return this.prisma.publicCheckAttempt.findFirst({
      where: { domain, ip: ipHash, outcome: 'scanned', createdAt: { gte: new Date(Date.now() - GUN_MS) } },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
  }

  /**
   * /ucretsiz-analiz talebi (01.12.2026, sahip: "olcum baslatma, sadece veri al; analiz sonucunu
   * paylasacagiz de"). OLCUM YAPILMAZ, para harcanmaz: site + e-posta deneme tablosuna
   * `requested` olarak yazilir, yoneticiye panel + e-posta bildirimi gider (gunde en fazla 50).
   * Hata yutulmaz: ziyaretci "aldik" mesajini ancak kayit yazildiysa gorur.
   */
  async talepYaz(g: { domain: string; ipHash: string; email: string; pazarlamaIzni: boolean; marka?: string | null; kaynak?: string | null }): Promise<void> {
    const simdi = new Date();
    const veri = {
      domain: g.domain,
      outcome: 'requested',
      ip: g.ipHash || null,
      detail: g.kaynak ? `kaynak: ${g.kaynak}`.slice(0, 190) : null,
      email: g.email,
      emailAt: simdi,
      pazarlamaIzni: g.pazarlamaIzni,
    };
    // Ayni kisinin "yarim kaldi" satiri varsa o satir talebe doner: listede ayni site iki kez durmaz
    const yarim = await this.yarimSatiri(g.domain, g.ipHash);
    const row = yarim
      ? await this.prisma.publicCheckAttempt.update({ where: { id: yarim.id }, data: veri, select: { id: true } })
      : await this.prisma.publicCheckAttempt.create({ data: veri, select: { id: true } });
    try {
      if (!this.perDomainNotify.take(`talep:${g.domain}:${g.email}`, 1) || !this.global.take('talep', 50)) return;
      const admin = await this.prisma.user.findFirst({ where: { role: 'ADMIN' }, orderBy: { createdAt: 'asc' }, select: { id: true } });
      if (!admin) return;
      const kim = g.marka && g.marka.toLocaleLowerCase('tr-TR') !== g.domain ? `${g.marka} (${g.domain})` : g.domain;
      await this.notifications.create({
        userId: admin.id,
        type: 'SYSTEM',
        title: `Analiz talebi: ${g.domain}`.slice(0, 190),
        body: `${kim} için ${g.email} adresi yapay zekâ görünürlük analizi istedi${g.kaynak ? ` (kaynak: ${g.kaynak})` : ''}${g.pazarlamaIzni ? '; ticari ileti onayı var' : ''}. Ölçüm yapılmadı. Ayrıntı: /admin/leads.`,
        link: PANEL_LINK,
        refKind: 'public_check_attempt',
        refId: row.id,
        channels: ['inapp', 'email'],
      });
      await this.prisma.publicCheckAttempt.update({ where: { id: row.id }, data: { notifiedAt: new Date() } });
    } catch (err: any) {
      this.log.warn(`Analiz talebi bildirimi yazilamadi (${g.domain}): ${err?.message ?? err}`);
    }
  }

  /** E-posta: taze olcumde her zaman; ucuz denemelerde gunluk tavana kadar; tamamlanamayanda hic */
  private emailAllowed(outcome: AttemptOutcome, domain: string): boolean {
    const kural = emailPolicy(outcome);
    if (kural === 'always') return true;
    if (kural === 'never') return false;
    const izin = this.global.take('eposta', ATTEMPT_EMAIL_DAILY_CAP);
    if (!izin) this.log.warn(`Gunluk deneme e-postasi tavani (${ATTEMPT_EMAIL_DAILY_CAP}) doldu; bildirim yalniz panelde (${domain})`);
    return izin;
  }

  /** Bildirim e-postasinin govdesi; hata yutulur (undefined → NotificationsService genel kalibi) */
  /**
   * Olculmus testin karnesi (sahip 30.11.2026: "yeni tarama yapan hepsi için otomatik karne oluşsun").
   * Yeni olcum ve maliyet yok — kayitli cevaplardan cizilir; ayni test ayni linki verir. Hata yutulur:
   * karne cikmazsa bildirim yine gider.
   */
  private async karneUrl(input: AttemptInput): Promise<string | null> {
    if (!input.checkId || (input.outcome !== 'measured' && input.outcome !== 'cached')) return null;
    try {
      return (await ucretsizTestKarnesi(this.prisma, input.checkId)).url;
    } catch (err: any) {
      this.log.warn(`Ücretsiz test karnesi oluşturulamadı (${input.domain}): ${err?.message ?? err}`);
      return null;
    }
  }

  private emailHtml(n: { title: string; note: string }, input: AttemptInput, karneUrl: string | null = null): string | undefined {
    try {
      const base = process.env.WEB_BASE_URL ?? 'https://ranksup.ai';
      return attemptEmailHtml({
        title: n.title,
        domain: input.domain,
        outcome: input.outcome,
        note: n.note,
        summary: input.summary,
        report: input.report ?? null,
        panelUrl: `${base}${PANEL_LINK}`,
        baseUrl: base,
        karneUrl,
      });
    } catch (err: any) {
      this.log.warn(`Deneme e-postasi govdesi kurulamadi (${input.domain}): ${err?.message ?? err}`);
      return undefined;
    }
  }

  /** Panel (+ e-posta); alici ilk ADMIN hesap (LinkedIn bildirimleriyle ayni kural) */
  private async notify(attemptId: string, input: AttemptInput): Promise<void> {
    try {
      const admin = await this.prisma.user.findFirst({ where: { role: 'ADMIN' }, orderBy: { createdAt: 'asc' }, select: { id: true } });
      if (!admin) { this.log.warn('Deneme bildirimi icin ADMIN kullanici yok'); return; }
      const n = attemptNotification(input);
      const eposta = this.emailAllowed(input.outcome, input.domain);
      const karne = await this.karneUrl(input);
      await this.notifications.create({
        userId: admin.id,
        type: 'SYSTEM',
        title: n.title,
        body: karne ? `${n.body}\nKarne: ${karne}` : n.body,
        link: PANEL_LINK,
        refKind: 'public_check_attempt',
        refId: attemptId,
        channels: eposta ? ['inapp', 'email'] : ['inapp'],
        // E-posta site diliyle ve RAPORLA gider (sahip istegi 15.11.2026); panel bildirimi
        // ayni kisa metin. Govde kurulamazsa bildirim dusmez: genel kaliba doner.
        emailHtml: eposta ? this.emailHtml(n, input, karne) : undefined,
      });
      await this.prisma.publicCheckAttempt.update({ where: { id: attemptId }, data: { notifiedAt: new Date() } });
    } catch (err: any) {
      this.log.warn(`Deneme bildirimi yazilamadi (${input.domain}): ${err?.message ?? err}`);
    }
  }
}
