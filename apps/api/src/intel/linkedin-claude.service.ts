import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { LinkedinOutreachService } from './linkedin-outreach.service.js';
import { elleHitapMi, firmaKey, hitapCinsiyeti, hitapGerekli, istanbulDayStart, renderNote } from './linkedin-outreach-rules.js';
import { blokBasligi, isGunuSonra, metneEkle } from './elle-kayit.js';
import {
  ajanCanli,
  IS_KISI_TAVANI,
  IS_ZAMAN_ASIMI_MS,
  ajanKomutu,
  epostaSerisiEngelMi,
  KABUL_KISI_TAVANI,
  kabulKomutu,
  kabulNumaralari,
  sonKabulSlotu,
  ilkAd,
  MESAJ_KISI_TAVANI,
  mesajKayitliMi,
  mesajKomutu,
  mesajlariAyikla,
  type TaranmisMesaj,
  teknikUnvanMi,
  anahtarOzeti,
  gonderenAdi,
  kisiSonucuGecerli,
  prospectGuncellemesi,
  yeniAnahtar,
  type KisiSonucu,
} from './linkedin-claude.js';

const AKTIF = ['BEKLIYOR', 'CALISIYOR'];

/**
 * Bir yoneticinin LinkedIn hesabindan giden istekler. gonderenId null (eski / elle kayit) HER hesabin
 * kotasindan sayilir: kimden gittigi bilinmeyen istek icin temkinli olan taraf.
 */
function gonderenFiltresi(userId: string) {
  return { OR: [{ gonderenId: userId }, { gonderenId: null }] };
}

type IsKisi = { id: string; not: string };
type IsSonuc = { id: string; durum: KisiSonucu; aciklama: string; at: string; maliyet?: number | null; kabul?: string[]; guncellenen?: string[] };
/** MESAJ isinde tek "kisi": tum mesaj kutusu taramasi */
const MESAJ_ID = 'mesaj';
/** KABUL isinde tek "kisi": tum kontrol */
const KABUL_ID = 'kabul';

/**
 * Claude ile LinkedIn gonderimi — is kuyrugu (bkz. linkedin-claude.ts).
 * Sunucu LinkedIn'e HIC dokunmaz; yalniz panelde onaylanan listeyi tutar ve Mac ajaninin
 * yazdigi sonucu linkedin_prospects kayitlarina isler.
 *
 * IKI YONETICI (27.11.2026): her yoneticinin kendi Mac anahtari (linkedin_claude_ajanlar), kendi
 * isleri (sahipId), kendi gunluk/haftalik kotasi (gonderenId) ve kendi kabul kontrolu vardir.
 * Ortak olan: kuyruk (bir kisi yalniz bir iste olabilir) ve firma basina gunluk fren.
 */
@Injectable()
export class LinkedinClaudeService {
  private readonly log = new Logger(LinkedinClaudeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly outreach: LinkedinOutreachService,
  ) {}

  // ── Panel ────────────────────────────────────────────────────

  /** Bugun gonderilebilecek adaylar (kuyruk sirasi) + gunluk kalan kota */
  async adaylar(userId: string) {
    const limits = await this.outreach.getLimits();
    const gunBasi = istanbulDayStart(new Date());
    const [bugunIstekler, aktifIsler, bugunBenim, haftaBenim] = await Promise.all([
      // Firma freni ORTAK: ayni firmaya iki hesaptan ayni gun yuklenilmesin
      this.prisma.linkedinProspect.findMany({ where: { requestedAt: { gte: gunBasi } }, select: { firma: true } }),
      // Yalniz istek isleri kisiyi kilitler: kabul / mesaj taramasi salt okuma
      this.prisma.linkedinClaudeIs.findMany({ where: { durum: { in: AKTIF }, tur: 'ISTEK' }, select: { kisiler: true } }),
      // Kota HESAP BASINA: LinkedIn'in gunluk/haftalik davet siniri her hesabin kendisine
      this.prisma.linkedinProspect.count({ where: { requestedAt: { gte: gunBasi }, ...gonderenFiltresi(userId) } }),
      this.prisma.linkedinProspect.count({ where: { requestedAt: { gte: new Date(Date.now() - 7 * 86_400_000) }, ...gonderenFiltresi(userId) } }),
    ]);
    // Haftalik fren de uygulanir (26.11): LinkedIn haftalik davet siniri hesap kisitlamasinda ana esik
    const kalanBugun = Math.max(0, Math.min(
      limits.MAX_REQUESTS_PER_DAY - bugunBenim,
      limits.MAX_REQUESTS_PER_WEEK - haftaBenim,
    ));
    const firmaSayaci: Record<string, number> = {};
    for (const r of bugunIstekler) firmaSayaci[firmaKey(r.firma)] = (firmaSayaci[firmaKey(r.firma)] ?? 0) + 1;
    const islerde = new Set(aktifIsler.flatMap((i) => (i.kisiler as IsKisi[]).map((k) => k.id)));

    const sec = { id: true, ad: true, soyad: true, firma: true, unvan: true, sektor: true, kademe: true, kampanya: true, profileUrl: true, lastError: true, hitap: true } as const;
    const where = { status: 'QUEUED' as const, kanal: 'LINKEDIN' as const, elle: false };
    // En yeni ice aktarilan once (26.11: yeni listeler eski kuyrugun arkasinda kaliyordu); kademe 1 yine one
    const order = [{ kademe: 'asc' as const }, { createdAt: 'desc' as const }];
    // NEDEN genis cekim (26.11): ilk 60 kayit bugun kotasi dolan buyuk firmalardan (Akbank, Vodafone...)
    // geliyor, firma freni hepsini eliyordu; yeni ice aktarilan kisiler listeye hic giremiyordu.
    const [temiz, hatali] = await Promise.all([
      this.prisma.linkedinProspect.findMany({ where: { ...where, lastError: null }, orderBy: order, take: 1000, select: sec }),
      this.prisma.linkedinProspect.findMany({ where: { ...where, lastError: { not: null } }, orderBy: order, take: 200, select: sec }),
    ]);
    const adaylar: Array<{ id: string; ad: string; soyad: string; firma: string; unvan: string | null; profileUrl: string; not: string; lastError: string | null; hitap: string | null; hitapOtomatik: 'Bey' | 'Hanım' | null; hitapGerekli: boolean }> = [];
    for (const p of [...temiz, ...hatali]) {
      if (islerde.has(p.id)) continue;
      if (teknikUnvanMi(p.unvan)) continue;
      const fk = firmaKey(p.firma);
      // Ayni firmadan gunde en fazla N (eski botun freni) — listeye alinirken de sayilir
      if ((firmaSayaci[fk] ?? 0) >= limits.SAME_COMPANY_PER_DAY) continue;
      firmaSayaci[fk] = (firmaSayaci[fk] ?? 0) + 1;
      // hitapOtomatik: addan cikan tahmin (null = iki cinsiyetli / sozlukte yok — panel Bey / Hanim secimi gosterir)
      adaylar.push({ id: p.id, ad: p.ad, soyad: p.soyad, firma: p.firma, unvan: p.unvan, profileUrl: p.profileUrl, not: renderNote(p), lastError: p.lastError, hitap: p.hitap ?? null, hitapOtomatik: hitapCinsiyeti(p.ad), hitapGerekli: hitapGerekli(p) });
      if (adaylar.length >= 100) break;
    }
    return { kalanBugun, isTavani: IS_KISI_TAVANI, adaylar };
  }

  /**
   * Elle hitap (30.11.2026, sahip: "gönderim listesine Bey/Hanım seçimi ekle"). null = otomatik.
   * Yalniz kuyruktaki (henuz istek gitmemis) LinkedIn kaydi; yeni not hemen dondurulur.
   */
  async hitapAyarla(id: string, hitap: unknown): Promise<{ id: string; hitap: string | null; not: string; hitapGerekli: boolean }> {
    if (hitap !== null && !elleHitapMi(hitap)) throw new BadRequestException("hitap 'BEY', 'HANIM', 'AD' ya da null olmalı");
    const p = await this.prisma.linkedinProspect.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Kişi bulunamadı');
    // 30.11.2026 (sahip "nerede hanım bey seçeneği"): tablodaki her kisi icin — baglanti kurulmus kisiye
    // yazilacak mesajda da hitap gerekir; yalniz kuyruktakiyle sinirli degil
    const guncel = await this.prisma.linkedinProspect.update({ where: { id }, data: { hitap: hitap as string | null } });
    return { id, hitap: guncel.hitap ?? null, not: renderNote(guncel), hitapGerekli: hitapGerekli(guncel) };
  }

  async isOlustur(kisiIds: unknown, kuru: boolean, kullanici: { id: string; email: string }) {
    const ids = Array.isArray(kisiIds) ? [...new Set(kisiIds.filter((x): x is string => typeof x === 'string'))] : [];
    if (ids.length === 0) throw new BadRequestException('En az bir kişi seçin');
    if (ids.length > IS_KISI_TAVANI) throw new BadRequestException(`Tek seferde en fazla ${IS_KISI_TAVANI} kişi`);
    // Her yoneticinin Mac'i ayni anda tek is yurutur; digerinin isi bunu engellemez
    const aktifIsler = await this.prisma.linkedinClaudeIs.findMany({ where: { durum: { in: AKTIF } }, select: { sahipId: true, tur: true, kisiler: true } });
    if (aktifIsler.some((i) => i.sahipId === kullanici.id)) throw new BadRequestException('Bekleyen ya da süren bir işin var; bitmesini bekle ya da iptal et');
    // Ayni kisiye iki hesaptan istek gitmesin: baska yoneticinin surmekte olan isindeki kisi secilemez
    const baskasinda = new Set(aktifIsler.filter((i) => i.tur === 'ISTEK').flatMap((i) => (i.kisiler as IsKisi[]).map((k) => k.id)));
    if (ids.some((id) => baskasinda.has(id))) throw new BadRequestException('Seçilenlerden bazıları diğer yöneticinin süren işinde; listeyi yenileyin');
    if (!kuru) {
      const { kalanBugun } = await this.adaylar(kullanici.id);
      if (ids.length > kalanBugun) throw new BadRequestException(`Bugün en fazla ${kalanBugun} istek daha gönderilebilir`);
    }
    const kayitlar = await this.prisma.linkedinProspect.findMany({ where: { id: { in: ids } } });
    const uygun = kayitlar.filter((p) => p.status === 'QUEUED' && p.kanal === 'LINKEDIN' && !p.elle);
    if (uygun.length !== ids.length) throw new BadRequestException('Seçilenlerden bazıları artık kuyrukta değil; listeyi yenileyin');
    // 30.11.2026 (sahip): Bey / Hanim karari olmayan kisiye gercek istek gitmez — panelde secilir
    const hitapsiz = uygun.filter((p) => hitapGerekli(p));
    if (!kuru && hitapsiz.length) {
      throw new BadRequestException(`Önce Bey / Hanım seçin: ${hitapsiz.map((p) => `${p.ad} ${p.soyad}`.trim()).join(', ')}`);
    }
    const sira = new Map(ids.map((id, i) => [id, i]));
    uygun.sort((a, b) => (sira.get(a.id) ?? 0) - (sira.get(b.id) ?? 0));
    const kisiler: IsKisi[] = uygun.map((p) => ({ id: p.id, not: renderNote(p) }));

    const is = await this.prisma.linkedinClaudeIs.create({
      data: { kuru, kisiler, olusturan: kullanici.email.slice(0, 191), sahipId: kullanici.id },
      select: { id: true },
    });
    // Eski bot ayni kuyruga dokunmasin (gercek gonderimde iki sistem ayni kisiye istek atabilirdi)
    if (!kuru) await this.outreach.setEnabled(false).catch(() => undefined);
    this.log.log(`Claude isi acildi ${is.id} (${kisiler.length} kisi${kuru ? ', kuru' : ''})`);
    return { id: is.id, kisi: kisiler.length, kuru };
  }

  async iptal(id: string) {
    const r = await this.prisma.linkedinClaudeIs.updateMany({
      where: { id, durum: { in: AKTIF } },
      data: { durum: 'IPTAL', bittiAt: new Date() },
    });
    return { ok: r.count > 0 };
  }

  async durum(userId: string) {
    const [ajanKaydi, isler, digerAktif] = await Promise.all([
      this.prisma.linkedinClaudeAjan.findUnique({ where: { userId } }),
      this.prisma.linkedinClaudeIs.findMany({ where: { sahipId: userId }, orderBy: { createdAt: 'desc' }, take: 10 }),
      this.prisma.linkedinClaudeIs.findMany({
        where: { durum: { in: AKTIF }, NOT: { sahipId: userId } },
        orderBy: { createdAt: 'asc' },
        select: { id: true, tur: true, durum: true, kuru: true, kisiler: true, sahipId: true, olusturan: true, createdAt: true },
      }),
    ]);
    const sahipler = digerAktif.length
      ? await this.prisma.user.findMany({ where: { id: { in: digerAktif.flatMap((i) => (i.sahipId ? [i.sahipId] : [])) } }, select: { id: true, name: true, email: true } })
      : [];
    const sahipAdi = new Map(sahipler.map((u) => [u.id, gonderenAdi(u)]));
    // KABUL isinde yuzlerce kisi olabilir: yalniz kabul edenlerin adlari gerekir
    const ids = [...new Set(isler.flatMap((i) => (i.tur === 'KABUL'
      ? (((i.sonuc as IsSonuc[] | null) ?? []).find((x) => x.id === KABUL_ID)?.kabul ?? [])
      : i.tur === 'MESAJ'
        ? (((i.sonuc as IsSonuc[] | null) ?? []).find((x) => x.id === MESAJ_ID)?.guncellenen ?? [])
        : (i.kisiler as IsKisi[]).map((k) => k.id))))];
    const kisiler = ids.length
      ? await this.prisma.linkedinProspect.findMany({ where: { id: { in: ids } }, select: { id: true, ad: true, soyad: true, firma: true } })
      : [];
    const ad = new Map(kisiler.map((k) => [k.id, `${k.ad} ${k.soyad} · ${k.firma}`]));
    const isAdi = (id: string) => ad.get(id) ?? '(silinmiş kayıt)';
    const sonGorulme = ajanKaydi?.sonGorulme ?? null;
    return {
      anahtarVar: !!ajanKaydi,
      // Diger yoneticinin suren isi: yalniz bilgi (kendi Mac'inde, kendi LinkedIn hesabiyla calisir)
      digerIsler: digerAktif.map((i) => ({
        id: i.id,
        tur: i.tur,
        durum: i.durum,
        kuru: i.kuru,
        kisi: (i.kisiler as IsKisi[]).length,
        sahip: (i.sahipId && sahipAdi.get(i.sahipId)) || i.olusturan.split('@')[0],
        createdAt: i.createdAt,
      })),
      ajan: { sonGorulme: sonGorulme?.toISOString() ?? null, canli: ajanCanli(sonGorulme, isler.some((i) => i.durum === 'CALISIYOR')) },
      isler: isler.map((i) => {
        const sonuc = (i.sonuc as IsSonuc[] | null) ?? [];
        // Claude kullanimi (API fiyatiyla karsiligi; abonelik kotasindan duser, fatura cikmaz)
        const maliyet = sonuc.reduce((t, x) => t + (typeof x.maliyet === 'number' ? x.maliyet : 0), 0);
        const ortak = { id: i.id, tur: i.tur, durum: i.durum, kuru: i.kuru, hata: i.hata, createdAt: i.createdAt, alindiAt: i.alindiAt, bittiAt: i.bittiAt, maliyet: Math.round(maliyet * 1000) / 1000 };
        if (i.tur === 'KABUL') {
          const s = sonuc.find((x) => x.id === KABUL_ID);
          return {
            ...ortak,
            kontrolEdilen: (i.kisiler as IsKisi[]).length,
            aciklama: s?.aciklama ?? null,
            // Yalniz kabul edenler listelenir (kontrol edilen herkes degil)
            kisiler: (s?.kabul ?? []).map((id) => ({ id, ad: isAdi(id), not: '', durum: 'KABUL_ETTI' as const, aciklama: null, at: s?.at ?? null })),
          };
        }
        if (i.tur === 'MESAJ') {
          const s = sonuc.find((x) => x.id === MESAJ_ID);
          return {
            ...ortak,
            kontrolEdilen: (i.kisiler as IsKisi[]).length,
            aciklama: s?.aciklama ?? null,
            // Yalniz yeni mesaji kayda gecen kisiler listelenir
            kisiler: (s?.guncellenen ?? []).map((id) => ({ id, ad: isAdi(id), not: '', durum: 'MESAJ_GUNCELLENDI' as const, aciklama: null, at: s?.at ?? null })),
          };
        }
        return {
          ...ortak,
          kisiler: (i.kisiler as IsKisi[]).map((k) => {
            const s = sonuc.find((x) => x.id === k.id);
            return { id: k.id, ad: isAdi(k.id), not: k.not, durum: s?.durum ?? null, aciklama: s?.aciklama ?? null, at: s?.at ?? null };
          }),
        };
      }),
    };
  }

  /** Yeni ajan anahtari: bir kez dondurulur, sunucuda yalniz ozeti kalir (eskisi gecersiz olur) */
  async anahtarOlustur(userId: string) {
    const anahtar = yeniAnahtar();
    const ozet = anahtarOzeti(anahtar);
    // Yalniz BU yoneticinin anahtari degisir; diger yoneticinin Mac'i bagli kalir
    await this.prisma.linkedinClaudeAjan.upsert({
      where: { userId },
      create: { userId, anahtarOzeti: ozet },
      update: { anahtarOzeti: ozet, sonGorulme: null },
    });
    return { anahtar };
  }

  // ── Mac ajani ────────────────────────────────────────────────

  /** Anahtar → sahibi olan yonetici (users.id). Ozet benzersiz indeksle aranir (anahtar 192 bit rastgele). */
  async ajanDogrula(gelen: string | undefined): Promise<string> {
    if (!gelen || typeof gelen !== 'string' || gelen.length > 200) throw new ForbiddenException('Ajan anahtarı geçersiz');
    const ajan = await this.prisma.linkedinClaudeAjan.findUnique({ where: { anahtarOzeti: anahtarOzeti(gelen) }, select: { userId: true } });
    if (!ajan) throw new ForbiddenException('Ajan anahtarı geçersiz');
    await this.prisma.linkedinClaudeAjan.update({ where: { userId: ajan.userId }, data: { sonGorulme: new Date() } }).catch(() => undefined);
    return ajan.userId;
  }

  /** Siradaki isi al (atomik). Yoksa null. */
  async isAl(userId: string) {
    // Uyuyan Mac / coken ajan: uzun suredir CALISIYOR kalan is kilit olmasin
    await this.prisma.linkedinClaudeIs.updateMany({
      where: { durum: 'CALISIYOR', alindiAt: { lt: new Date(Date.now() - IS_ZAMAN_ASIMI_MS) } },
      data: { durum: 'HATA', hata: 'Zaman aşımı: ajan işi bitirmedi', bittiAt: new Date() },
    });
    await this.kabulIsiGerekirseAc(userId);
    // Kabul kontrolu acildiysa mesaj taramasi bir sonraki yoklamada (kabul bitince) acilir
    await this.mesajIsiGerekirseAc(userId);
    // YALNIZ bu yoneticinin isi: baska yoneticinin onayladigi istek bu Mac'teki LinkedIn hesabindan gitmesin
    const is = await this.prisma.linkedinClaudeIs.findFirst({ where: { durum: 'BEKLIYOR', sahipId: userId }, orderBy: { createdAt: 'asc' } });
    if (!is) return { is: null };
    const sahip = await this.prisma.user.findUnique({ where: { id: userId }, select: { name: true, email: true } });
    const gonderen = gonderenAdi(sahip);
    const r = await this.prisma.linkedinClaudeIs.updateMany({ where: { id: is.id, durum: 'BEKLIYOR' }, data: { durum: 'CALISIYOR', alindiAt: new Date() } });
    if (r.count === 0) return { is: null };

    const kisiler = is.kisiler as IsKisi[];
    if (is.tur === 'KABUL') {
      // Numara = is.kisiler sirasi (sonucYaz ayni sirayla geri cevirir)
      const kayitlar = await this.prisma.linkedinProspect.findMany({
        where: { id: { in: kisiler.map((k) => k.id) } },
        select: { id: true, ad: true, soyad: true, profileUrl: true, status: true },
      });
      const kayit = new Map(kayitlar.map((p) => [p.id, p]));
      const liste = kisiler.flatMap((k, i) => {
        const p = kayit.get(k.id);
        return p && p.status === 'REQUESTED' ? [{ no: i + 1, adSoyad: `${p.ad} ${p.soyad}`.trim(), profileUrl: p.profileUrl }] : [];
      });
      this.log.log(`Claude kabul kontrolu alindi ${is.id} (${liste.length} kisi)`);
      return { is: { id: is.id, tur: 'KABUL', kuru: false, kisiler: [{ id: KABUL_ID, adSoyad: 'Kabul kontrolü', komut: kabulKomutu(liste, gonderen) }] } };
    }
    if (is.tur === 'MESAJ') {
      const kayitlar = await this.prisma.linkedinProspect.findMany({
        where: { id: { in: kisiler.map((k) => k.id) } },
        select: { id: true, ad: true, soyad: true, firma: true, profileUrl: true },
      });
      const kayit = new Map(kayitlar.map((p) => [p.id, p]));
      const liste = kisiler.flatMap((k, i) => {
        const p = kayit.get(k.id);
        return p ? [{ no: i + 1, adSoyad: `${p.ad} ${p.soyad}`.trim(), firma: p.firma, profileUrl: p.profileUrl }] : [];
      });
      this.log.log(`Claude mesaj taramasi alindi ${is.id} (${liste.length} kisi)`);
      return { is: { id: is.id, tur: 'MESAJ', kuru: false, kisiler: [{ id: MESAJ_ID, adSoyad: 'Mesaj taraması', komut: mesajKomutu(liste, gonderen) }] } };
    }
    const kayitlar = await this.prisma.linkedinProspect.findMany({ where: { id: { in: kisiler.map((k) => k.id) } } });
    const kayit = new Map(kayitlar.map((p) => [p.id, p]));
    const oncekiIslerde = await this.oncekiIslerdekiKisiler(is);
    const liste: Array<{ id: string; adSoyad: string; komut: string }> = [];
    for (const k of kisiler) {
      const p = kayit.get(k.id);
      // Onaydan sonra baska yoldan ilerlemis kisiye dokunulmaz (elle yazilmis, atlanmis vb.)
      if (!p || p.status !== 'QUEUED') continue;
      // Iki yonetici ayni anda ayni kisiyi sectiyse ONCE acilan is gonderir; bu is o kisiyi atlar
      if (oncekiIslerde.has(p.id)) continue;
      liste.push({
        id: p.id,
        adSoyad: `${p.ad} ${p.soyad}`.trim(),
        komut: ajanKomutu({ ad: p.ad, soyad: p.soyad, firma: p.firma, unvan: p.unvan, profileUrl: p.profileUrl, not: k.not }, is.kuru, gonderen),
      });
    }
    this.log.log(`Claude isi alindi ${is.id} (${liste.length} kisi)`);
    return { is: { id: is.id, tur: 'ISTEK', kuru: is.kuru, kisiler: liste } };
  }

  /**
   * Bu istek isinden ONCE acilmis, hala aktif (bekleyen / suren) diger istek islerindeki kisiler.
   * NEDEN (28.11): isOlustur'daki "baska yoneticinin isinde mi" kontrolu ile is kaydi tek adim degil;
   * iki yonetici ayni saniyede ayni kisiyi secerse iki is de acilabiliyordu. Ayni anda olusturulmus
   * islerde sira id ile kesinlesir, boylece iki taraf da ayni kisiyi gondermeye kalkmaz.
   */
  private async oncekiIslerdekiKisiler(is: { id: string; createdAt: Date }): Promise<Set<string>> {
    const digerleri = await this.prisma.linkedinClaudeIs.findMany({
      where: { tur: 'ISTEK', kuru: false, durum: { in: AKTIF }, NOT: { id: is.id }, createdAt: { lte: is.createdAt } },
      select: { id: true, createdAt: true, kisiler: true },
    });
    const once = digerleri.filter((d) => d.createdAt < is.createdAt || (d.createdAt.getTime() === is.createdAt.getTime() && d.id < is.id));
    return new Set(once.flatMap((d) => (d.kisiler as IsKisi[]).map((k) => k.id)));
  }

  /**
   * Hafta ici 10/14/17 kontrol saati geldiyse ve o saatten beri kabul kontrolu acilmadiysa acar.
   * Cron yerine ajanin yoklamasinda: Mac kapaliysa kontrol bekler, acilinca bir kez yapilir
   * (kacirilan saatler birikmez). Baska is bekliyor/suruyorsa sirasini bekler.
   * Yonetici basina: her Mac yalniz KENDI hesabindan gonderilen istekleri kontrol eder (baska hesabin
   * davetlisi bu hesabin baglantilarinda hic gorunmez). gonderenId null eski kayitlar herkeste bakilir
   * (salt okuma; yanlis "kabul" uretmez, eslesme profil adresiyle).
   */
  private async kabulIsiGerekirseAc(userId: string) {
    const slot = sonKabulSlotu(new Date());
    if (!slot) return;
    const [acilmis, aktif] = await Promise.all([
      this.prisma.linkedinClaudeIs.count({ where: { tur: 'KABUL', sahipId: userId, createdAt: { gte: slot } } }),
      this.prisma.linkedinClaudeIs.count({ where: { durum: { in: AKTIF }, sahipId: userId } }),
    ]);
    if (acilmis > 0 || aktif > 0) return;
    const bekleyen = await this.prisma.linkedinProspect.findMany({
      where: { status: 'REQUESTED', kanal: 'LINKEDIN', ...gonderenFiltresi(userId) },
      orderBy: { requestedAt: 'desc' },
      take: KABUL_KISI_TAVANI,
      select: { id: true },
    });
    if (bekleyen.length === 0) return;
    await this.prisma.linkedinClaudeIs.create({
      data: { tur: 'KABUL', kuru: false, kisiler: bekleyen.map((p) => ({ id: p.id, not: '' })), olusturan: 'otomatik (kabul kontrolü)', sahipId: userId },
    });
    this.log.log(`Kabul kontrolu acildi (${bekleyen.length} kisi)`);
  }

  /**
   * Mesaj taramasi (28.11.2026): kabul kontrolu ile ayni saatlerde (10/14/17), kabulden sonra.
   * Bu yoneticinin LinkedIn mesaj kutusu okunur; takip listesindeki (istek gitmis / kabul etmis /
   * yazisilmis) kisilerle yapilan konusmalar kayda gecer. Sahip: "Talat LinkedIn'den mesaj attiysa
   * ben de panelde gorebileyim."
   */
  private async mesajIsiGerekirseAc(userId: string) {
    const slot = sonKabulSlotu(new Date());
    if (!slot) return;
    const [acilmis, aktif] = await Promise.all([
      this.prisma.linkedinClaudeIs.count({ where: { tur: 'MESAJ', sahipId: userId, createdAt: { gte: slot } } }),
      this.prisma.linkedinClaudeIs.count({ where: { durum: { in: AKTIF }, sahipId: userId } }),
    ]);
    if (acilmis > 0 || aktif > 0) return;
    await this.mesajIsiAc(userId, 'otomatik (mesaj taraması)');
  }

  /** Mesaj taramasi isi acar; listede kimse yoksa acmaz. Donus: taranacak kisi sayisi */
  private async mesajIsiAc(userId: string, olusturan: string): Promise<number> {
    const kisiler = await this.prisma.linkedinProspect.findMany({
      where: { kanal: 'LINKEDIN', status: { in: ['REQUESTED', 'ACCEPTED', 'MESSAGED', 'REPLIED'] } },
      orderBy: { updatedAt: 'desc' },
      take: MESAJ_KISI_TAVANI,
      select: { id: true },
    });
    if (kisiler.length === 0) return 0;
    await this.prisma.linkedinClaudeIs.create({
      data: { tur: 'MESAJ', kuru: false, kisiler: kisiler.map((p) => ({ id: p.id, not: '' })), olusturan: olusturan.slice(0, 191), sahipId: userId },
    });
    this.log.log(`Mesaj taramasi acildi (${kisiler.length} kisi, ${olusturan})`);
    return kisiler.length;
  }

  /**
   * "Konuşmaları güncelle" dugmesi (28.11.2026, sahip istegi): Mac ajani kurulu HER yonetici icin
   * hemen bir mesaj taramasi acar. Her Mac yalniz kendi LinkedIn mesaj kutusunu okur; kapali Mac
   * acilinca tarar. Zaten bekleyen / suren taramasi olana ikinci is acilmaz. Suren gonderim isi
   * varsa tarama onun ardindan yapilir.
   */
  async konusmalariGuncelle(isteyen: { id: string; email: string }) {
    const ajanlar = await this.prisma.linkedinClaudeAjan.findMany({ select: { userId: true, sonGorulme: true } });
    if (ajanlar.length === 0) throw new BadRequestException('Bağlı Mac yok: önce "Claude ile gönderim" kartından Mac servisini kur');
    const ids = ajanlar.map((a) => a.userId);
    const [aktifler, kullanicilar] = await Promise.all([
      this.prisma.linkedinClaudeIs.findMany({ where: { durum: { in: AKTIF }, sahipId: { in: ids } }, select: { sahipId: true, tur: true, durum: true } }),
      this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true } }),
    ]);
    const ad = new Map(kullanicilar.map((u) => [u.id, ilkAd(u)]));
    const sonuc: Array<{ ad: string; durum: 'SIRADA' | 'ZATEN_SIRADA' | 'KISI_YOK'; macAcik: boolean; kisi: number }> = [];
    for (const a of ajanlar) {
      const onun = aktifler.filter((i) => i.sahipId === a.userId);
      const macAcik = ajanCanli(a.sonGorulme, onun.some((i) => i.durum === 'CALISIYOR'));
      const kim = ad.get(a.userId) ?? 'yönetici';
      if (onun.some((i) => i.tur === 'MESAJ')) {
        sonuc.push({ ad: kim, durum: 'ZATEN_SIRADA', macAcik, kisi: 0 });
        continue;
      }
      const kisi = await this.mesajIsiAc(a.userId, `elle: ${isteyen.email}`);
      sonuc.push({ ad: kim, durum: kisi ? 'SIRADA' : 'KISI_YOK', macAcik, kisi });
    }
    return { sonuc };
  }

  /** Tek kisinin sonucu. Donus: devam edilsin mi (iptal / ENGEL → hayir) */
  async sonucYaz(userId: string, isId: string, kisiId: string, durum: unknown, aciklama: unknown, veri?: unknown, maliyetHam?: unknown) {
    if (!kisiSonucuGecerli(durum)) throw new BadRequestException('Geçersiz durum');
    const metin = String(aciklama ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
    const maliyet = typeof maliyetHam === 'number' && Number.isFinite(maliyetHam) && maliyetHam >= 0 && maliyetHam < 100 ? maliyetHam : null;
    const is = await this.prisma.linkedinClaudeIs.findUnique({ where: { id: isId } });
    // Baska yoneticinin isine sonuc yazilamaz (yanlis hesabin sonucu kayda gecmesin)
    if (!is || is.sahipId !== userId) throw new NotFoundException('İş yok');
    if (is.tur === 'KABUL') return this.kabulSonucu(is, kisiId, durum, metin, veri, maliyet);
    if (is.tur === 'MESAJ') return this.mesajSonucu(userId, is, kisiId, durum, metin, veri, maliyet);
    const kisi = (is.kisiler as IsKisi[]).find((k) => k.id === kisiId);
    if (!kisi) throw new BadRequestException('Kişi bu işte yok');

    const simdi = new Date();
    const onceki = ((is.sonuc as IsSonuc[] | null) ?? []).filter((s) => s.id !== kisiId);
    const sonuc = [...onceki, { id: kisiId, durum, aciklama: metin, at: simdi.toISOString(), maliyet }];
    const epostaSerisi = epostaSerisiEngelMi(onceki, durum);
    const engel = durum === 'ENGEL' || epostaSerisi;
    await this.prisma.linkedinClaudeIs.update({
      where: { id: isId },
      data: {
        sonuc,
        ...(engel && is.durum === 'CALISIYOR'
          ? {
              durum: 'HATA',
              hata: (epostaSerisi
                ? 'Üst üste 2 kişide LinkedIn e-posta istedi — hesap düzeyinde davet uyarısı olabilir; birkaç gün ara verin'
                : `LinkedIn engeli: ${metin}`).slice(0, 1000),
              bittiAt: simdi,
            }
          : {}),
      },
    });

    // Iptal edilmis iste Gonder'e basilmis olabilir: kayit yine de gercegi yansitmali
    const g = prospectGuncellemesi(durum, is.kuru, kisi.not, metin || durum, simdi);
    // Istek / baglanti bu yoneticinin hesabinda: kota ve kabul kontrolu ona yazilir
    if (g) await this.prisma.linkedinProspect.updateMany({ where: { id: kisiId, status: 'QUEUED' }, data: g.status ? { ...g, gonderenId: userId } : g });
    if (engel) this.log.warn(`Claude isi ${isId}: LinkedIn engeli — is durduruldu`);
    return { devam: is.durum === 'CALISIYOR' && !engel };
  }

  /** Kabul kontrolu sonucu: numaralar → REQUESTED kayitlar ACCEPTED + bugune hatirlatma (Takip listesine duser) */
  private async kabulSonucu(is: { id: string; durum: string; kisiler: unknown }, kisiId: string, durum: KisiSonucu, metin: string, veri: unknown, maliyet: number | null) {
    if (kisiId !== KABUL_ID) throw new BadRequestException('Kabul kontrolünde tek sonuç olur');
    const kisiler = is.kisiler as IsKisi[];
    const simdi = new Date();
    let kabulIds: string[] = [];
    if (durum === 'KABUL_TAMAM') {
      const adaylar = kabulNumaralari(veri, kisiler.length).map((no) => kisiler[no - 1].id);
      // Yalniz hala REQUESTED olanlar (arada elle ilerletilmis kayda dokunma)
      const uygun = adaylar.length
        ? await this.prisma.linkedinProspect.findMany({ where: { id: { in: adaylar }, status: 'REQUESTED' }, select: { id: true } })
        : [];
      kabulIds = uygun.map((p) => p.id);
      if (kabulIds.length) {
        await this.prisma.linkedinProspect.updateMany({
          where: { id: { in: kabulIds }, status: 'REQUESTED' },
          data: { status: 'ACCEPTED', acceptedAt: simdi, hatirlatmaAt: simdi, lastError: null },
        });
      }
    }
    const engel = durum === 'ENGEL';
    await this.prisma.linkedinClaudeIs.update({
      where: { id: is.id },
      data: {
        sonuc: [{ id: KABUL_ID, durum, aciklama: metin, at: simdi.toISOString(), maliyet, kabul: kabulIds }],
        ...(engel && is.durum === 'CALISIYOR' ? { durum: 'HATA', hata: `LinkedIn engeli: ${metin}`.slice(0, 1000), bittiAt: simdi } : {}),
        ...(!engel && durum !== 'KABUL_TAMAM' && is.durum === 'CALISIYOR' ? { durum: 'HATA', hata: `Kabul kontrolü yapılamadı: ${metin}`.slice(0, 1000), bittiAt: simdi } : {}),
      },
    });
    this.log.log(`Kabul kontrolu ${is.id}: ${kabulIds.length} kabul`);
    // Tek adimli is: devam bayragi yalniz engel bilgisini tasir (ajan log'u "durduruldu" demesin)
    return { devam: !engel };
  }

  /**
   * Mesaj taramasi sonucu: kayitta olmayan mesajlar tarihli basligiyla kisinin konusmasina eklenir
   * (giden mesajda "Yazan: <yonetici>"). Gelen mesaj → "Cevap verdi"; yalniz giden → "Mesaj gönderildi"
   * + 4 is gunu sonra hatirlatma. Gonderen bossa bu yonetici yazilir.
   */
  private async mesajSonucu(userId: string, is: { id: string; durum: string; kisiler: unknown }, kisiId: string, durum: KisiSonucu, metin: string, veri: unknown, maliyet: number | null) {
    if (kisiId !== MESAJ_ID) throw new BadRequestException('Mesaj taramasında tek sonuç olur');
    const kisiler = is.kisiler as IsKisi[];
    const simdi = new Date();
    const guncellenen: string[] = [];
    if (durum === 'MESAJ_TAMAM') {
      const mesajlar = mesajlariAyikla(veri, kisiler.length, simdi);
      const kisiye = new Map<string, TaranmisMesaj[]>();
      for (const m of mesajlar) {
        const id = kisiler[m.no - 1].id;
        kisiye.set(id, [...(kisiye.get(id) ?? []), m]);
      }
      if (kisiye.size) {
        const [kayitlar, yonetici] = await Promise.all([
          this.prisma.linkedinProspect.findMany({
            where: { id: { in: [...kisiye.keys()] } },
            select: { id: true, status: true, noteText: true, messageText: true, messagedAt: true, repliedAt: true, acceptedAt: true, gonderenId: true },
          }),
          this.prisma.user.findUnique({ where: { id: userId }, select: { name: true, email: true } }),
        ]);
        const yazan = ilkAd(yonetici);
        for (const p of kayitlar) {
          let metinKaydi = p.messageText ?? '';
          const yeni: TaranmisMesaj[] = [];
          for (const m of kisiye.get(p.id) ?? []) {
            if (mesajKayitliMi(m.metin, [metinKaydi, p.noteText])) continue;
            metinKaydi = metneEkle(metinKaydi, `${blokBasligi('LINKEDIN', m.at, null, m.yon, m.yon === 'GIDEN' ? yazan : null)}\n${m.metin}`);
            yeni.push(m);
          }
          if (!yeni.length) continue;
          const gelen = yeni.filter((m) => m.yon === 'GELEN');
          const giden = yeni.filter((m) => m.yon === 'GIDEN');
          const sonGiden = giden.length ? giden[giden.length - 1].at : null;
          const data: Record<string, unknown> = { messageText: metinKaydi, lastError: null };
          if (!p.gonderenId) data.gonderenId = userId;
          // Mesajlasildiysa baglanti kurulmus demektir
          if ((p.status === 'REQUESTED' || p.status === 'QUEUED') && !p.acceptedAt) data.acceptedAt = yeni[0].at;
          if (sonGiden && (!p.messagedAt || p.messagedAt < sonGiden)) data.messagedAt = sonGiden;
          if (gelen.length) {
            data.status = 'REPLIED';
            data.repliedAt = p.repliedAt ?? gelen[0].at;
            data.hatirlatmaAt = null;
          } else if (sonGiden && p.status !== 'REPLIED') {
            data.status = 'MESSAGED';
            data.hatirlatmaAt = isGunuSonra(sonGiden);
          }
          await this.prisma.linkedinProspect.update({ where: { id: p.id }, data });
          guncellenen.push(p.id);
        }
      }
    }
    const engel = durum === 'ENGEL';
    await this.prisma.linkedinClaudeIs.update({
      where: { id: is.id },
      data: {
        sonuc: [{ id: MESAJ_ID, durum, aciklama: metin, at: simdi.toISOString(), maliyet, guncellenen }],
        ...(engel && is.durum === 'CALISIYOR' ? { durum: 'HATA', hata: `LinkedIn engeli: ${metin}`.slice(0, 1000), bittiAt: simdi } : {}),
        ...(!engel && durum !== 'MESAJ_TAMAM' && is.durum === 'CALISIYOR' ? { durum: 'HATA', hata: `Mesaj taraması yapılamadı: ${metin}`.slice(0, 1000), bittiAt: simdi } : {}),
      },
    });
    this.log.log(`Mesaj taramasi ${is.id}: ${guncellenen.length} kisi guncellendi`);
    return { devam: !engel };
  }

  async bitir(userId: string, isId: string, hata: unknown) {
    const h = typeof hata === 'string' && hata.trim() ? hata.trim().slice(0, 1000) : null;
    await this.prisma.linkedinClaudeIs.updateMany({
      where: { id: isId, durum: 'CALISIYOR', sahipId: userId },
      data: { durum: h ? 'HATA' : 'BITTI', hata: h, bittiAt: new Date() },
    });
    return { ok: true };
  }
}
