'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  api,
  type LinkedinKampanya,
  type LinkedinSatisAsamasi,
  type LinkedinOverview,
  type LinkedinProspect,
  type LinkedinProspectStatus,
  type IletisimKanal,
} from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { KonusmaDialog } from './konusma-dialog';
import { ClaudeGonderimCard } from './claude-gonderim';
import { konusmaBalonlari, konusmaOzeti } from '@/lib/konusma';
import { cn } from '@/lib/utils';
import {
  IMPORT_BATCH_MAX_ROWS, IMPORT_MAX_ROWS_PER_RUN, importRunNotice, parseImportText, planImportBatches, remainingImportText, runImportBatches,
} from '@/lib/linkedin-import';
import {
  Users, RefreshCw, Pause, Play, Send, Upload,
  AlertTriangle, SkipForward, Camera, ExternalLink, MessageSquareText,
  FileBarChart, CalendarClock, Mail, PenLine, Reply,
} from 'lucide-react';

/** Cevap sonrasi satis hunisi — insan elle ilerletir (bot dokunmaz) */
const SATIS_ASAMALARI: Array<{ key: LinkedinSatisAsamasi; label: string }> = [
  { key: 'YOK', label: '—' },
  { key: 'GORUSULDU', label: 'Görüşüldü' },
  { key: 'KARNE_GONDERILDI', label: 'Karne gönderildi' },
  { key: 'TOPLANTI', label: 'Toplantı' },
  { key: 'TEKLIF', label: 'Teklif' },
  { key: 'KAZANILDI', label: 'Kazanıldı' },
  { key: 'KAYBEDILDI', label: 'Kaybedildi' },
];

/** Kampanya turleri — arka uctaki LinkedinKampanya ile birebir */
const KAMPANYA: Array<{ key: LinkedinKampanya; label: string; aciklama: string }> = [
  { key: 'MUSTERI', label: 'Müşteri adayı', aciklama: 'AI görünürlük araştırması daveti — ücretsiz karne' },
  { key: 'YATIRIMCI', label: 'Yatırımcı', aciklama: 'Ürün tanıtımı + 20 dakikalık tanışma görüşmesi' },
  { key: 'ISBIRLIGI', label: 'İş birliği', aciklama: 'Ajans / çözüm ortaklığı — ortak müşteri çalışması' },
];
const KAMPANYA_LABEL: Record<string, string> = Object.fromEntries(KAMPANYA.map((k) => [k.key, k.label]));

/**
 * LinkedIn outreach botu — kurucu hesabindan siki frenli baglanti istegi
 * ve mesaj. Bu sayfa yalniz IZLEME ve FREN icindir: kuyruk, sayaclar,
 * duraklat/devam, kuru/gercek tick, CSV ice aktarma. Bot mantigi
 * apps/api/src/intel/linkedin-outreach.service.ts'te; worker tick atar.
 *
 * NEDEN limitler arka uctan: fren sabitleri kodda ama env ile asagi
 * cekilebilir; panel kendi kopyasini tasisaydi "kac kaldi" yanlis olurdu.
 * overview.limits yoksa (eski API) kod varsayilanlari gosterilir.
 */

const VARSAYILAN_LIMIT = { dayRequests: 20, dayMessages: 15, weekRequests: 80 } as const;
/** Olgun kabul orani (72 sa–14 gun) bu esigin altina inerse bot kendini duraklatir (spam sinyali) */
const ACCEPT_RATE_FLOOR_PCT = 15;

const STATUS_META: Record<LinkedinProspectStatus, { label: string; variant: any; cls?: string }> = {
  QUEUED: { label: 'Kuyrukta', variant: 'secondary' },
  REQUESTED: { label: 'İstek gönderildi', variant: 'warning' },
  ACCEPTED: { label: 'Kabul etti', variant: 'success' },
  MESSAGED: { label: 'Mesaj gönderildi', variant: 'default' },
  REPLIED: { label: 'Cevap verdi', variant: 'success', cls: 'ring-2 ring-emerald-500/40' },
  SKIPPED: { label: 'Atlandı', variant: 'outline' },
  FAILED: { label: 'Hata', variant: 'destructive' },
};

/** "Iletisim kurulanlar" filtresi: istek gitmis, kabul etmis, mesajlasilmis ya da cevap vermis */
const ILETISIM_DURUMLARI: ReadonlySet<string> = new Set(['REQUESTED', 'ACCEPTED', 'MESSAGED', 'REPLIED']);

const SEKTOR_LABEL: Record<string, string> = {
  finans: 'Finans',
  'eticaret-perakende-teknoloji': 'E-tic/Perakende/Tek',
  'turizm-havayolu-telekom-otomotiv': 'Turizm/Hav/Tel/Oto',
};

function fmtDate(d?: string | null) {
  if (!d) return null;
  try {
    return new Date(d).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch {
    return d;
  }
}

/** Arka uc ORAN (0-1) doner — sozlesme api.ts LinkedinOverview.acceptRate7d */
function ratePct(r: number | null | undefined): number | null {
  if (r === null || r === undefined || Number.isNaN(r)) return null;
  return r * 100;
}

/** Arka uc limit anahtarlari (rules: MAX_REQUESTS_PER_DAY vb.); yoksa kod varsayilani */
function limitOf(limits: Record<string, number> | undefined, keys: string[], fallback: number): number {
  for (const k of keys) {
    const v = limits?.[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return fallback;
}

// CSV ayristirma ve partili gonderim: lib/linkedin-import.ts (saf, test edilir)

// ═══════════════════════════════════════════════════════════════
//  SAYFA
// ═══════════════════════════════════════════════════════════════


export default function AdminLinkedinPage() {
  const [overview, setOverview] = useState<LinkedinOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  // Sohbet penceresinde acik kayit (id; veri her yenilemede listeden taze okunur)
  const [konusmaId, setKonusmaId] = useState<string | null>(null);
  const [firmaFiltre, setFirmaFiltre] = useState<string>('hepsi');
  // Varsayilan: iletisim kurulanlar (istek / kabul / mesaj / cevap) — kuyruk ve atlananlar gizli
  const [durumFiltre, setDurumFiltre] = useState<string>('iletisim');
  // Iki yonetici (28.11.2026): "Emir mi gonderdi, Talat mi" — 'hepsi' | gonderenId | 'yok'
  const [gonderenFiltre, setGonderenFiltre] = useState<string>('hepsi');

  const load = useCallback(async (sessiz = false) => {
    try {
      setOverview(await api.getLinkedinOverview());
    } catch (err: any) {
      if (!sessiz) toast.error(`Genel durum alınamadı: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Worker arka planda tick atiyor; sayfa acikken sayaclar kendiliginden tazelensin
  useEffect(() => {
    const t = setInterval(() => load(true), 60_000);
    return () => clearInterval(t);
  }, [load]);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (err: any) {
      toast.error(err?.message ?? 'İşlem başarısız');
    } finally {
      setBusy(null);
    }
  };

  // "Konuşmaları güncelle" (28.11.2026): her yoneticinin Mac'i kendi LinkedIn mesaj kutusunu tarar;
  // sonuc birkac dakikada listeye duser (sayfa dakikada bir kendini tazeler)
  const konusmalariGuncelle = () => run('konusma', async () => {
    const { sonuc } = await api.linkedinKonusmalariGuncelle();
    const satir = sonuc.map((x) => (x.durum === 'ZATEN_SIRADA'
      ? `${x.ad}: tarama zaten sırada`
      : x.durum === 'KISI_YOK'
        ? `${x.ad}: taranacak kişi yok`
        : `${x.ad}: ${x.macAcik ? 'taranıyor (birkaç dakika)' : 'Mac kapalı, açılınca taranır'}`));
    toast.success('Konuşmalar güncelleniyor', { description: `${satir.join(' · ')}. Bitince liste kendiliğinden yenilenir.` });
  });

  const cevapGeldi = (p: LinkedinProspect) => run(`cevap:${p.id}`, async () => {
    const r = await api.cevapGeldiLinkedin(p.id);
    if (r.ok) toast.success(`${p.ad} ${p.soyad}: cevap verdi olarak işaretlendi`);
    else toast.error('Bu kayıt işaretlenemedi (zaten cevaplı ya da atlanmış olabilir)');
    await load();
  });

  const skip = (p: LinkedinProspect) => run(`skip:${p.id}`, async () => {
    await api.skipLinkedinProspect(p.id);
    toast.success(`${p.ad} ${p.soyad} atlandı`);
    await load();
  });

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-64" />
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-24" />)}
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }

  const enabled = overview?.enabled ?? true;

  /** Gonderimi ac/kapat — dis dunyaya cikan eylem, onay ister */
  /**
   * Bu aday için ücretsiz karne üret. Host panelden sorulur: kayıtta alan adı yok
   * (LinkedIn araştırması firma adı verir, alan adı vermez).
   */
  const karneUret = async (p: LinkedinProspect) => {
    const host = window.prompt(`${p.firma} için kurum alan adı (örn. papara.com):`, '');
    if (!host?.trim()) return;
    const sektor = p.sektor?.trim() || window.prompt('Sektör (finans | eticaret-perakende-teknoloji | turizm-havayolu-telekom-otomotiv):', 'finans') || '';
    if (!sektor.trim()) return;
    setBusy(`karne:${p.id}`);
    try {
      const res = await api.uretLinkedinKarne(p.id, { host: host.trim(), sektor: sektor.trim() });
      if (!res?.started) {
        toast.error(res?.reason ?? 'Karne başlatılamadı');
        return;
      }
      toast.success(res.reason ?? 'Karne üretiliyor — bitince bildirim gelecek');
    } catch (err: any) {
      toast.error(`Karne üretilemedi: ${err.message}`);
    } finally {
      setBusy(null);
    }
  };

  /** Eski botu kapat (acma dugmesi yok: bozuk bot kisileri hatali isaretleyip kuyruktan dusuruyordu) */
  const eskiBotuKapat = async () => {
    setBusy('enabled');
    try {
      await api.setLinkedinEnabled(false);
      toast.success('Eski bot kapatıldı — gönderim yalnız Claude ile');
      await load();
    } catch (err: any) {
      toast.error(`Kapatılamadı: ${err.message}`);
    } finally {
      setBusy(null);
    }
  };
  const claudeKartinaGit = () => {
    document.getElementById('claude-gonderim')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const today = overview?.today ?? { requests: 0, messages: 0 };
  const week = overview?.week ?? { requests: 0 };
  const acceptPct = ratePct(overview?.acceptRate7d);
  const base = overview?.acceptRateBase;
  const recentAll = overview?.recent ?? [];
  const byFirma = overview?.byFirma ?? [];
  // NEDEN filtre: kuyruk 100+ satira cikti; firma/durum secmeden gozden gecirmek zor (30.08)
  const recent = recentAll.filter(
    (p) => (firmaFiltre === 'hepsi' || p.firma === firmaFiltre)
      && (durumFiltre === 'hepsi'
        || (durumFiltre === 'iletisim' ? ILETISIM_DURUMLARI.has(p.status) : p.status === durumFiltre))
      && (gonderenFiltre === 'hepsi' || (gonderenFiltre === 'yok' ? !p.gonderenId : p.gonderenId === gonderenFiltre)),
  );
  const gonderenler = overview?.gonderenler ?? {};
  const toplamKayit = overview?.recentTotal ?? recentAll.length;
  const L = overview?.limits;
  const limit = {
    dayRequests: limitOf(L, ['MAX_REQUESTS_PER_DAY', 'maxRequestsPerDay'], VARSAYILAN_LIMIT.dayRequests),
    dayMessages: limitOf(L, ['MAX_MESSAGES_PER_DAY', 'maxMessagesPerDay'], VARSAYILAN_LIMIT.dayMessages),
    weekRequests: limitOf(L, ['MAX_REQUESTS_PER_WEEK', 'maxRequestsPerWeek'], VARSAYILAN_LIMIT.weekRequests),
  };

  return (
    <div className="space-y-6">
      {/* ── Başlık + düğmeler ── */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-[450] tracking-[-0.04em] flex items-center gap-2">
            <Users className="h-6 w-6 text-primary" />
            LinkedIn Outreach
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Her yönetici kendi LinkedIn hesabından, sıkı frenle bağlantı isteği gönderir. Listeyi ve notları sen onaylarsın,
            istekleri senin Mac&apos;inde Claude gönderir; cevap gelince konuşmayı sen sürdürürsün.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <Button size="sm" variant="outline" onClick={() => load()} disabled={!!busy}>
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
            Yenile
          </Button>
          {/* Gonderim artik yalniz Claude ile (26.11): eski botun tick/duraklat dugmeleri kaldirildi */}
          <Button size="sm" onClick={claudeKartinaGit}>
            <Send className="h-3.5 w-3.5 mr-1.5" />
            Claude ile gönder
          </Button>
        </div>
      </div>

      {/* ── Uyarı ── */}
      <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
        <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
        <div>
          <span className="font-medium">LinkedIn otomasyonu kullanım koşullarına aykırıdır; hesap kısıtlanabilir.</span>{' '}
          Günde ≤{limit.dayRequests} istek, ≤{limit.dayMessages} mesaj; haftada ≤{limit.weekRequests} istek. Limit/captcha/giriş duvarı
          görülürse Claude durur. DM de ticari elektronik ileti sayılabilir — İYS/KVKK rejimi e-posta listesiyle aynıdır.
        </div>
      </div>

      {/* ── Sayaçlar ── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* Istek sayaclari panele bakan yoneticinin LinkedIn hesabi (27.11.2026, iki yonetici) */}
        <Counter label="Bugün istek (hesabın)" value={today.requests} limit={limit.dayRequests} />
        <Counter label="Bugün mesaj" value={today.messages} limit={limit.dayMessages} />
        <Counter label="Hafta istek (hesabın)" value={week.requests} limit={limit.weekRequests} />
        <Counter label="Kuyruk" value={overview?.queued ?? 0} />
        <Card className={cn('border', acceptPct !== null && acceptPct < ACCEPT_RATE_FLOOR_PCT && 'border-rose-500/40 bg-rose-500/5')}>
          <CardContent className="p-4">
            <div className="text-xs font-medium text-muted-foreground">Kabul oranı (olgun 72s–14g)</div>
            <div className="text-3xl font-[450] tracking-[-0.04em] mt-2 tabular-nums">
              {acceptPct === null ? '—' : `%${acceptPct.toFixed(0)}`}
            </div>
            <div className="text-xs text-muted-foreground mt-1">
              {acceptPct === null
                ? `henüz örnek yok${base ? ` (${base.requests}/${base.minRequests} olgun istek)` : ''}`
                : `${base ? `${base.accepted}/${base.requests} · ` : ''}%${ACCEPT_RATE_FLOOR_PCT} altı → oto-duraklama`}
            </div>
          </CardContent>
        </Card>
        <Card className={cn('border md:col-span-1', enabled ? 'border-rose-500/40 bg-rose-500/5' : 'border-emerald-500/40 bg-emerald-500/5')}>
          <CardContent className="p-4">
            <div className="text-xs font-medium text-muted-foreground">Gönderim</div>
            {enabled ? (
              <>
                {/* Eski bot (OpenClaw) bozuk: aciksa kisileri hatali isaretleyip kuyruktan dusurur */}
                <div className="text-xl font-[450] tracking-[-0.04em] mt-2 flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
                  <AlertTriangle className="h-4 w-4" /> Eski bot açık
                </div>
                <div className="text-xs text-muted-foreground mt-1">Eski bot çalışmıyor ve kişileri kuyruktan düşürebilir. Kapat, gönderimi Claude ile yap.</div>
                <Button size="sm" variant="destructive" className="mt-3 w-full" onClick={eskiBotuKapat} disabled={!!busy}>
                  {busy === 'enabled' ? <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Pause className="h-3.5 w-3.5 mr-1.5" />}
                  Eski botu kapat
                </Button>
              </>
            ) : (
              <>
                <div className="text-xl font-[450] tracking-[-0.04em] mt-2 flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                  <Send className="h-4 w-4" /> Claude ile
                </div>
                <div className="text-xs text-muted-foreground mt-1">
                  Son başarılı istek: <span className="text-foreground">{overview?.sonBasariliIstek ? new Date(overview.sonBasariliIstek).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'hiç'}</span>
                </div>
                <Button size="sm" className="mt-3 w-full" onClick={claudeKartinaGit}>
                  <Play className="h-3.5 w-3.5 mr-1.5" />
                  Yeni tur başlat
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      </div>


      {/* ── Claude ile gönderim (Mac'te, kurucunun Chrome'unda) ── */}
      <div id="claude-gonderim" className="scroll-mt-4">
        <ClaudeGonderimCard onDone={load} />
      </div>

      {/* ── Bugün ilgilenilecekler ── */}
      <TakipCard overview={overview ?? undefined} onDone={load} disabled={!!busy} onKonusma={setKonusmaId} />

      {/* ── Elle kayıt: kendi attığın LinkedIn / e-posta mesajı ── */}
      <ElleKayitCard onDone={load} disabled={!!busy} />

      {/* Calisma ayarlari, mesaj sablonlari ve arama linkiyle tarama kaldirildi (26.11, sahip):
          eski bota aitti; Claude gonderiminin frenleri (gunluk / haftalik / ayni firma) sunucuda */}
      {/* ── CSV içe aktar ── */}
      <ImportCard onDone={load} disabled={!!busy} />

      {/* ── Firma dağılımı ── */}
      {byFirma.length > 0 && (
        <Card>
          <CardContent className="p-4">
            <div className="text-sm font-medium mb-3">Firma dağılımı <span className="text-muted-foreground font-normal">— {byFirma.length} firma, {byFirma.reduce((a, f) => a + f.kuyrukta, 0)} kişi kuyrukta</span></div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setFirmaFiltre('hepsi')}
                className={cn('px-2.5 py-1.5 rounded-md border text-xs transition-colors', firmaFiltre === 'hepsi' ? 'bg-foreground text-background border-foreground' : 'hover:bg-muted')}
              >
                Hepsi <span className="opacity-70">({toplamKayit})</span>
              </button>
              {byFirma.map((f) => (
                <button
                  key={f.firma}
                  type="button"
                  onClick={() => setFirmaFiltre(firmaFiltre === f.firma ? 'hepsi' : f.firma)}
                  className={cn('px-2.5 py-1.5 rounded-md border text-xs transition-colors', firmaFiltre === f.firma ? 'bg-foreground text-background border-foreground' : 'hover:bg-muted')}
                  title={`${f.toplam} kayıt, ${f.kuyrukta} kuyrukta`}
                >
                  {f.firma} <span className="opacity-70">({f.kuyrukta})</span>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── Son kayıtlar ── */}
      <Card>
        <CardContent className="p-0 overflow-x-auto">
          <div className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-medium">
              {recent.length} kayıt gösteriliyor
              <span className="text-muted-foreground font-normal"> — toplam {toplamKayit}{recentAll.length < toplamKayit ? ` (son ${recentAll.length} yüklendi)` : ''}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                className="h-8"
                onClick={konusmalariGuncelle}
                disabled={busy === 'konusma'}
                title="Her yöneticinin Mac'i kendi LinkedIn mesaj kutusunu okur (yalnız okuma); listedeki kişilerle yazışmalar konuşmalara eklenir"
              >
                <RefreshCw className={cn('h-3.5 w-3.5 mr-1.5', busy === 'konusma' && 'animate-spin')} /> Konuşmaları güncelle
              </Button>
              <select
                value={gonderenFiltre}
                onChange={(e) => setGonderenFiltre(e.target.value)}
                className="h-8 rounded-md border bg-background px-2 text-xs"
                aria-label="Gönderen filtresi"
              >
                <option value="hepsi">Tüm gönderenler</option>
                {Object.entries(gonderenler).map(([id, ad]) => (
                  <option key={id} value={id}>{ad}</option>
                ))}
                <option value="yok">Gönderen yok</option>
              </select>
              <select
                value={durumFiltre}
                onChange={(e) => setDurumFiltre(e.target.value)}
                className="h-8 rounded-md border bg-background px-2 text-xs"
                aria-label="Durum filtresi"
              >
                <option value="iletisim">İletişim kurulanlar</option>
                <option value="hepsi">Tüm durumlar</option>
                {Object.entries(STATUS_META).map(([k, m]) => (
                  <option key={k} value={k}>{m.label}</option>
                ))}
              </select>
              <div className="text-xs text-muted-foreground">Ekran görüntüleri <span className="font-mono">data/linkedin/</span></div>
            </div>
          </div>
          {recent.length === 0 ? (
            <div className="p-10 text-center text-muted-foreground text-sm">
              Henüz kayıt yok. Yukarıdan CSV yapıştırıp içe aktar; ilk denemeyi <span className="font-medium">Kuru tick</span> ile yap.
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Kişi</th>
                  <th className="px-4 py-3 font-medium">Firma / Ünvan</th>
                  <th className="px-4 py-3 font-medium">Sektör</th>
                  <th className="px-4 py-3 font-medium">Durum</th>
                  <th className="px-4 py-3 font-medium">Gönderen</th>
                  <th className="px-4 py-3 font-medium">Tarihler</th>
                  <th className="px-4 py-3 font-medium">Hata</th>
                  <th className="px-4 py-3 font-medium">Metin</th>
                  <th className="px-4 py-3 font-medium">Görüntü</th>
                  <th className="px-4 py-3 font-medium text-right">İşlem</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((p) => {
                  const meta = STATUS_META[p.status] ?? { label: p.status, variant: 'outline' };
                  const tarihler = [
                    ['istek', p.requestedAt], ['kabul', p.acceptedAt], ['mesaj', p.messagedAt], ['cevap', p.repliedAt],
                  ].filter(([, d]) => !!d) as Array<[string, string]>;
                  const skipDisabled = p.status === 'SKIPPED' || busy === `skip:${p.id}`;
                  const ozet = konusmaOzeti(konusmaBalonlari(p));
                  return (
                    <tr key={p.id} className="border-b last:border-0 hover:bg-muted/30 align-top">
                      <td className="px-4 py-3">
                        <div className="font-medium whitespace-nowrap">{p.ad} {p.soyad}</div>
                        <HitapSecimi p={p} onDegisti={(h) => setOverview((o) => o && { ...o, recent: o.recent.map((x) => (x.id === p.id ? { ...x, hitap: h } : x)) })} />
                        <KisiLinki profileUrl={p.profileUrl} kanal={p.kanal} eposta={p.eposta} />
                        {p.elle && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-muted text-label" title="Elle gönderildi; bot bu kişiye yazmaz">elle</span>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium flex items-center gap-2">
                          {p.firma}
                          {p.kampanya && p.kampanya !== 'MUSTERI' && (
                            <span className="px-1.5 py-0.5 rounded bg-muted text-[10px]">{KAMPANYA_LABEL[p.kampanya] ?? p.kampanya}</span>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground">{p.unvan || '—'}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                        {p.sektor ? (SEKTOR_LABEL[p.sektor] ?? p.sektor) : '—'}
                        {p.kademe ? <span className="ml-1 px-1.5 py-0.5 rounded bg-muted text-[10px]">K{p.kademe}</span> : null}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={meta.variant} className={cn('whitespace-nowrap', meta.cls)}>{meta.label}</Badge>
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        {p.gonderenId
                          ? <span className="px-1.5 py-0.5 rounded bg-muted font-medium">{gonderenler[p.gonderenId] ?? 'yönetici'}</span>
                          : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                        {tarihler.length === 0 ? '—' : tarihler.map(([k, d]) => (
                          <div key={k}><span className="inline-block w-10 opacity-70">{k}</span>{fmtDate(d)}</div>
                        ))}
                      </td>
                      <td className="px-4 py-3 text-xs text-rose-600 dark:text-rose-400 max-w-[220px]">
                        {p.lastError ? <span className="line-clamp-2" title={p.lastError}>{p.lastError}</span> : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-4 py-3 text-xs max-w-[260px]">
                        {/* NEDEN: gercek tick oncesi DM'nin kimlik + "istemezseniz bir daha yazmayacagim" cumlesini tasidigi panelden dogrulanabilmeli */}
                        {/* Sohbet penceresi: giden sagda, gelen solda; buradan yeni mesaj/cevap da kaydedilir */}
                        <button type="button" className="inline-flex items-center gap-1 text-brand-600 hover:underline whitespace-nowrap" onClick={() => setKonusmaId(p.id)}>
                          <MessageSquareText className="h-3 w-3" /> {ozet === '—' ? 'Konuşma' : ozet}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-xs font-mono text-muted-foreground max-w-[180px]">
                        {p.screenshotPath ? (
                          <span className="inline-flex items-center gap-1 truncate" title={p.screenshotPath}>
                            <Camera className="h-3 w-3 shrink-0" />
                            <span className="truncate">{p.screenshotPath.split('/').pop()}</span>
                          </span>
                        ) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => skip(p)}
                          disabled={skipDisabled || !!busy}
                          title="Kuyruktan çıkar; bot bu kişiye bir daha yazmaz"
                        >
                          <SkipForward className="h-3.5 w-3.5 mr-1" />
                          Atla
                        </Button>
                        {/* Elle ve e-posta kayitlarinda cevap kontrolu insanda: tek tikla "Cevap verdi" */}
                        {p.status === 'MESSAGED' && (p.elle || p.kanal === 'EPOSTA') && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="ml-2"
                            onClick={() => cevapGeldi(p)}
                            disabled={!!busy}
                            title="Bu kişi cevap verdi — hatırlatma kalkar, kişi 'Bugün ilgilenilecekler'e düşer"
                          >
                            <Reply className="h-3.5 w-3.5 mr-1" />
                            Cevap geldi
                          </Button>
                        )}
                        {/* Cevap gelmis kayitta ucretsiz karne — satisin acilis hamlesi */}
                        {(p.status === 'REPLIED' || p.status === 'MESSAGED' || p.status === 'ACCEPTED') && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="ml-2"
                            onClick={() => karneUret(p)}
                            disabled={!!busy}
                            title="Bu kurum için ücretsiz AI görünürlük karnesi üret (paylaşılabilir link)"
                          >
                            {busy === `karne:${p.id}` ? (
                              <RefreshCw className="h-3.5 w-3.5 mr-1 animate-spin" />
                            ) : (
                              <FileBarChart className="h-3.5 w-3.5 mr-1" />
                            )}
                            Karne
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      <KonusmaDialog
        p={konusmaId ? recentAll.find((r) => r.id === konusmaId) ?? null : null}
        gonderen={(() => { const g = recentAll.find((r) => r.id === konusmaId)?.gonderenId; return g ? gonderenler[g] ?? null : null; })()}
        onClose={() => setKonusmaId(null)}
        onDone={() => load(true)}
      />
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  YARDIMCI BILESENLER
// ═══════════════════════════════════════════════════════════════

function Counter({ label, value, limit }: { label: string; value: number; limit?: number }) {
  const dolu = limit !== undefined && value >= limit;
  const yakin = limit !== undefined && !dolu && value >= limit * 0.8;
  return (
    <Card className={cn('border', dolu && 'border-rose-500/40 bg-rose-500/5', yakin && 'border-amber-500/40 bg-amber-500/5')}>
      <CardContent className="p-4">
        <div className="text-xs font-medium text-muted-foreground">{label}</div>
        <div className="text-3xl font-[450] tracking-[-0.04em] mt-2 tabular-nums">
          {value}
          {limit !== undefined && <span className="text-base font-normal text-muted-foreground">/{limit}</span>}
        </div>
        {limit !== undefined && (
          <div className="text-xs text-muted-foreground mt-1">{dolu ? 'limit doldu' : `${limit - value} kaldı`}</div>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * Cevap verip beklemede kalanlar + hatirlatmasi gelenler. NEDEN ayri kart: cevap geldiginde
 * bot susuyor ve is insana geciyor; bu liste olmadan cevaplar 148 satirlik tablonun icinde kayboluyordu.
 */
function TakipCard({ overview, onDone, disabled, onKonusma }: { overview?: LinkedinOverview; onDone: () => Promise<void>; disabled: boolean; onKonusma: (id: string) => void }) {
  const liste = overview?.ilgilenilecek ?? [];
  const [calisan, setCalisan] = useState<string | null>(null);
  if (liste.length === 0) return null;

  const asamaYaz = async (id: string, asama: LinkedinSatisAsamasi) => {
    setCalisan(id);
    try {
      await api.setLinkedinSatis(id, { asama });
      toast.success('Aşama güncellendi');
      await onDone();
    } catch (err: any) {
      toast.error(`Güncellenemedi: ${err.message}`);
    } finally {
      setCalisan(null);
    }
  };

  return (
    <Card className="border-emerald-500/40 bg-emerald-500/5">
      <CardContent className="p-4 space-y-3">
        <div className="text-sm font-medium flex items-center gap-2">
          <CalendarClock className="h-4 w-4" />
          Bugün ilgilenilecekler <span className="text-muted-foreground font-normal">({liste.length})</span>
        </div>
        <div className="text-xs text-muted-foreground">
          Cevap verip beklemede kalanlar ve hatırlatma tarihi gelenler. Bot bu kişilere bir daha yazmaz — konuşmayı sen sürdürürsün.
        </div>
        <div className="space-y-2">
          {liste.map((k) => (
            <div key={k.id} className="flex flex-wrap items-center gap-2 rounded-md border bg-background p-2.5">
              <div className="min-w-[190px] flex-1">
                <div className="text-sm font-medium">{k.ad} {k.soyad}</div>
                <div className="text-xs text-muted-foreground">{k.firma}{k.unvan ? ` · ${k.unvan}` : ''}</div>
              </div>
              <KisiLinki profileUrl={k.profileUrl} kanal={k.kanal} eposta={k.eposta} />
              <button type="button" className="text-xs text-brand-600 hover:underline inline-flex items-center gap-1" onClick={() => onKonusma(k.id)}>
                <MessageSquareText className="h-3 w-3" /> konuşma
              </button>
              {k.hatirlatmaAt && (
                <span className="text-xs text-muted-foreground">hatırlatma: {fmtDate(k.hatirlatmaAt)}</span>
              )}
              <select
                value={k.satisAsamasi ?? 'YOK'}
                onChange={(e) => asamaYaz(k.id, e.target.value as LinkedinSatisAsamasi)}
                disabled={disabled || calisan === k.id}
                className="h-8 rounded-md border bg-background px-2 text-xs"
                aria-label="Satış aşaması"
              >
                {SATIS_ASAMALARI.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}
              </select>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function ImportCard({ onDone, disabled }: { onDone: () => Promise<void>; disabled: boolean }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  // Partili gonderimde ilerleme (tamamlanan / toplam parti)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const parsed = useMemo(() => parseImportText(text), [text]);
  // Dosyadan yukleme (26.11): tablo programindan kopyalayip yapistirmak sutunlari kaydirabiliyordu
  const dosyaRef = useRef<HTMLInputElement>(null);
  const [dosyaAdi, setDosyaAdi] = useState<string | null>(null);
  const dosyaOku = async (f: File | undefined | null) => {
    if (!f) return;
    if (f.size > 2_000_000) { toast.error('Dosya çok büyük (en fazla 2 MB)'); return; }
    if (/\.(xlsx?|numbers)$/i.test(f.name)) { toast.error('Excel / Numbers dosyası okunamaz — CSV olarak dışa aktarıp onu seç'); return; }
    try {
      // BOM (Excel "CSV UTF-8" disa aktarimi) basliktaki ilk sutunu bozmasin
      const metin = (await f.text()).replace(/^\uFEFF/, '');
      setText(metin);
      setDosyaAdi(f.name);
    } catch {
      toast.error('Dosya okunamadı');
    }
  };
  const gonderilecek = parsed.rows.length > IMPORT_MAX_ROWS_PER_RUN ? IMPORT_MAX_ROWS_PER_RUN : parsed.rows.length;
  const partiSayisi = useMemo(() => planImportBatches(parsed.rows.slice(0, IMPORT_MAX_ROWS_PER_RUN)).length, [parsed.rows]);

  /**
   * Satirlar en fazla 400'luk partiler halinde SIRAYLA gider (lib/linkedin-import.ts).
   * NEDEN: tek istek 100 KB govde sinirina ~575 satirda takiliyor, ice aktarma tumden 413
   * aliyordu. Bir parti hata verirse durulur. Metin kutusundan YALNIZ aktarilan satirlar
   * cikar; baslik, sorunlu ve gonderilmeyen satirlar kalir (remainingImportText). Eskiden kutu
   * yalniz gonderilmeyen gecerli satirlarla yeniden yaziliyor, baslik ve sorunlu satirlar
   * sessizce siliniyordu (S17 yan etkisi). Kutu gonderim boyunca kilitli; metin yine de
   * degistiyse dokunulmaz (sunucu profileUrl ile upsert eder: yeniden deneme kopya uretmez).
   */
  const submit = async () => {
    if (parsed.rows.length === 0) return;
    // Gonderim anindaki metin ve ayristirmasi: kalan metin bunlardan hesaplanir
    const gonderilenMetin = text;
    const p = parsed;
    const rows = p.rows.slice(0, IMPORT_MAX_ROWS_PER_RUN);
    setSending(true);
    setProgress(null);
    try {
      const res = await runImportBatches({
        rows,
        send: (batch) => api.importLinkedinProspects(batch),
        onProgress: (done, total) => setProgress({ done, total }),
      });
      // Gonderilen satirlar tam olarak ilk sentRows gecerli satir (partiler sirali)
      const kalan = remainingImportText(gonderilenMetin, p, res.sentRows);
      setText((cur) => (cur === gonderilenMetin ? kalan.text : cur));
      const n = importRunNotice(res, { leftover: p.rows.length - rows.length, unsent: rows.length - res.sentRows, invalid: kalan.invalidLines });
      if (n.tone === 'error') toast.error(n.title, { description: n.description, duration: 15_000 });
      else if (n.tone === 'warning') toast.warning(n.title, { description: n.description, duration: 15_000 });
      else toast.success(n.title, { description: n.description });
      if (res.sentRows > 0) {
        await onDone();
        // Claude kartinin aday listesi ayri yuklenir: haber ver
        window.dispatchEvent(new Event('linkedin-kuyruk-degisti'));
      }
    } catch (err: any) {
      toast.error(`İçe aktarılamadı: ${err?.message ?? 'beklenmeyen hata'}`);
    } finally {
      setSending(false);
      setProgress(null);
    }
  };

  return (
    <Card>
      <CardContent className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <div className="text-sm font-medium flex items-center gap-2">
              <Upload className="h-4 w-4" />
              CSV içe aktar
            </div>
            <div className="text-xs text-muted-foreground mt-0.5">
              Sütunlar: <span className="font-mono">ad,soyad,firma,unvan,sektor,kademe,profileUrl[,kampanya]</span> — kampanya isteğe bağlı (MUSTERI | YATIRIMCI | ISBIRLIGI); başlık satırı isteğe bağlı,
              ayırıcı virgül/noktalı virgül/sekme. Profil URL&apos;si kanonik hale getirilir (www, dil alt alanı, ?trk, büyük harf farkı kopya oluşturmaz).
              Uzun listeler en fazla {IMPORT_BATCH_MAX_ROWS} satırlık partiler halinde sırayla gönderilir (tek seferde en fazla {IMPORT_MAX_ROWS_PER_RUN.toLocaleString('tr-TR')} satır).
              Aktarılan satırlar metin kutusundan çıkarılır; başlık, sorunlu satırlar ve bir parti hata verirse gönderilmeyen satırlar kutuda kalır, tekrar denemek kopya oluşturmaz.
            </div>
          </div>
          <div className="flex items-center gap-2">
          <input
            ref={dosyaRef}
            type="file"
            accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
            className="hidden"
            onChange={(e) => { void dosyaOku(e.target.files?.[0]); e.target.value = ''; }}
          />
          <Button size="sm" variant="outline" onClick={() => dosyaRef.current?.click()} disabled={disabled || sending}>
            <Upload className="h-3.5 w-3.5 mr-1.5" />
            Dosya seç
          </Button>
          <Button size="sm" onClick={submit} disabled={disabled || sending || parsed.rows.length === 0}>
            {sending ? <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Upload className="h-3.5 w-3.5 mr-1.5" />}
            {sending && progress && progress.total > 1
              ? `Gönderiliyor… (${Math.min(progress.done + 1, progress.total)}/${progress.total}. parti)`
              : `İçe aktar${gonderilecek > 0 ? ` (${gonderilecek}${partiSayisi > 1 ? `, ${partiSayisi} parti` : ''})` : ''}`}
          </Button>
          </div>
        </div>
        {dosyaAdi && text.trim() && (
          <div className="text-xs text-muted-foreground">Dosya: <span className="text-foreground">{dosyaAdi}</span> — satırları kontrol edip &quot;İçe aktar&quot;a bas.</div>
        )}
        {/* Gonderim boyunca kilitli: partiler birkac istek surer, arada yazilan kaybolmasin */}
        <Textarea
          value={text}
          onChange={(e) => { setText(e.target.value); setDosyaAdi(null); }}
          onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }}
          onDrop={(e) => { const f = e.dataTransfer.files?.[0]; if (f) { e.preventDefault(); void dosyaOku(f); } }}
          disabled={sending}
          rows={6}
          spellCheck={false}
          placeholder={'Dosyayı buraya sürükle ya da "Dosya seç"e bas. Elle: Ayşe,Yılmaz,Örnek Bank,Dijital Pazarlama Direktörü,finans,1,https://www.linkedin.com/in/ayse-yilmaz'}
          className="font-mono text-xs"
        />
        {text.trim() && (
          <div className="text-xs flex flex-wrap gap-x-4 gap-y-1">
            <span className="text-emerald-600 dark:text-emerald-400">{parsed.rows.length} geçerli satır</span>
            {parsed.hatalar.length > 0 && (
              <span className="text-rose-600 dark:text-rose-400">{parsed.hatalar.length} sorunlu satır</span>
            )}
            {parsed.rows.length > IMPORT_MAX_ROWS_PER_RUN && (
              <span className="text-muted-foreground">
                Bu seferde ilk {IMPORT_MAX_ROWS_PER_RUN.toLocaleString('tr-TR')} satır aktarılır; kalan {parsed.rows.length - IMPORT_MAX_ROWS_PER_RUN} satır metin kutusunda kalır.
              </span>
            )}
          </div>
        )}
        {parsed.hatalar.length > 0 && (
          <ul className="text-xs text-muted-foreground space-y-0.5 max-h-24 overflow-y-auto">
            {parsed.hatalar.slice(0, 8).map((h, i) => <li key={i}>• {h}</li>)}
            {parsed.hatalar.length > 8 && <li>… ve {parsed.hatalar.length - 8} satır daha</li>}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * Bey / Hanim secimi (30.11.2026, sahip: "nerede hanım bey seçeneği?"). Etkin hitap koyu gorunur;
 * addan cikmiyorsa ve secilmemisse uyari. Ayni dugmeye tekrar basmak secimi kaldirir (otomatige doner).
 */
function HitapSecimi({ p, onDegisti }: { p: LinkedinProspect; onDegisti: (h: string | null) => void }) {
  const [bekliyor, setBekliyor] = useState(false);
  const elle = p.hitap === 'BEY' || p.hitap === 'HANIM' ? p.hitap : null;
  const etkin = elle ?? (p.hitapOtomatik === 'Bey' ? 'BEY' : p.hitapOtomatik === 'Hanım' ? 'HANIM' : null);
  const sec = async (h: 'BEY' | 'HANIM') => {
    const yeni = elle === h ? null : h;
    setBekliyor(true);
    try {
      const r = await api.linkedinHitap(p.id, yeni);
      onDegisti(r.hitap);
    } catch (err: any) {
      toast.error(err?.message ?? 'Hitap kaydedilemedi');
    } finally {
      setBekliyor(false);
    }
  };
  return (
    <span className="mt-0.5 flex items-center gap-1 text-xs" role="group" aria-label={`${p.ad} için hitap`}>
      {(['BEY', 'HANIM'] as const).map((h) => (
        <button
          key={h}
          type="button"
          disabled={bekliyor}
          onClick={() => sec(h)}
          aria-pressed={etkin === h}
          title={elle === h ? 'Elle seçildi — kaldırmak için tekrar bas' : etkin === h ? 'Addan otomatik' : undefined}
          className={cn('rounded border px-1.5 py-0.5', etkin === h ? (elle ? 'border-foreground font-medium' : 'border-muted-foreground/60') : 'text-muted-foreground hover:text-foreground')}
        >
          {h === 'BEY' ? 'Bey' : 'Hanım'}
        </button>
      ))}
      {!etkin && <span className="text-amber-600 dark:text-amber-400">seçin</span>}
    </span>
  );
}

/** LinkedIn kaydinda profil linki, e-posta kaydinda mailto */
function KisiLinki({ profileUrl, kanal, eposta }: { profileUrl: string; kanal?: IletisimKanal; eposta?: string | null }) {
  if (kanal === 'EPOSTA') {
    return (
      <a href={profileUrl} className="text-xs text-brand-600 hover:underline inline-flex items-center gap-1" title={eposta ?? undefined}>
        e-posta <Mail className="h-3 w-3" />
      </a>
    );
  }
  return (
    <a href={profileUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-brand-600 hover:underline inline-flex items-center gap-1">
      profil <ExternalLink className="h-3 w-3" />
    </a>
  );
}

const BOS_FORM = {
  kanal: 'LINKEDIN' as IletisimKanal,
  adSoyad: '',
  firma: '',
  unvan: '',
  adres: '',
  konu: '',
  mesaj: '',
  tarih: '',
  hatirlatma: '',
  cevapGeldi: false,
};

/**
 * ELLE KAYIT — kurucunun kendi attigi mesaj (LinkedIn'den elle / Chrome eklentisiyle ya da e-postayla).
 * NEDEN: takip listesi yalniz botun gonderdiklerini tutuyordu; elle gidenler hicbir yerde kayitli
 * degildi (23.11). Bu form GONDERMEZ, yalniz kaydeder. Ayni kisiye ikinci mesaj (hatirlatma) ayni
 * kartin metnine tarihli eklenir. Hatirlatma bos birakilirsa 4 is gunu sonra 10:00.
 */
function ElleKayitCard({ onDone, disabled }: { onDone: () => Promise<void>; disabled: boolean }) {
  const [acik, setAcik] = useState(false);
  const [f, setF] = useState(BOS_FORM);
  const [gonderiyor, setGonderiyor] = useState(false);
  const set = <K extends keyof typeof BOS_FORM>(k: K, v: (typeof BOS_FORM)[K]) => setF((x) => ({ ...x, [k]: v }));
  const eposta = f.kanal === 'EPOSTA';
  const hazir = !!(f.adSoyad.trim() && f.firma.trim() && f.adres.trim() && f.mesaj.trim());

  const kaydet = async () => {
    if (!hazir) return;
    setGonderiyor(true);
    try {
      // datetime-local / date girdisi tarayicinin saat diliminde; ISO'ya cevrilir
      const iso = (v: string) => (v ? new Date(v).toISOString() : null);
      const r = await api.elleKayitLinkedin({
        kanal: f.kanal,
        ad: f.adSoyad.trim(),
        firma: f.firma.trim(),
        unvan: f.unvan.trim() || null,
        profileUrl: eposta ? null : f.adres.trim(),
        eposta: eposta ? f.adres.trim() : null,
        konu: f.konu.trim() || null,
        mesaj: f.mesaj,
        gonderimAt: iso(f.tarih),
        hatirlatmaAt: f.hatirlatma ? new Date(`${f.hatirlatma}T10:00:00`).toISOString() : null,
        cevapGeldi: f.cevapGeldi,
      });
      toast.success(r.yeni ? 'Kayıt eklendi' : 'Bu kişi zaten kayıtlıydı — mesaj kartına eklendi');
      setF({ ...BOS_FORM, kanal: f.kanal });
      await onDone();
    } catch (err: any) {
      toast.error(`Kaydedilemedi: ${err?.message ?? 'beklenmeyen hata'}`);
    } finally {
      setGonderiyor(false);
    }
  };

  return (
    <Card>
      <CardContent className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <div className="text-sm font-medium flex items-center gap-2">
              <PenLine className="h-4 w-4" />
              Elle kayıt ekle
            </div>
            <div className="text-xs text-muted-foreground mt-0.5">
              Kendi attığın LinkedIn ya da e-posta mesajını takip listesine ekler — hiçbir şey göndermez.
              Aynı kişiye ikinci mesajı (hatırlatma) eklersen aynı karta tarihiyle yazılır. Hatırlatma boşsa 4 iş günü sonra 10:00.
            </div>
          </div>
          <Button size="sm" variant={acik ? 'ghost' : 'outline'} onClick={() => setAcik(!acik)}>
            {acik ? 'Kapat' : 'Yeni kayıt'}
          </Button>
        </div>
        {acik && (
          <div className="space-y-3">
            <div className="flex gap-2" role="radiogroup" aria-label="Kanal">
              {(['LINKEDIN', 'EPOSTA'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={f.kanal === k}
                  onClick={() => set('kanal', k)}
                  className={cn('px-3 py-1.5 rounded-md border text-xs transition-colors', f.kanal === k ? 'bg-foreground text-background border-foreground' : 'hover:bg-muted')}
                >
                  {k === 'LINKEDIN' ? 'LinkedIn' : 'E-posta'}
                </button>
              ))}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Input value={f.adSoyad} onChange={(e) => set('adSoyad', e.target.value)} placeholder="Ad Soyad" aria-label="Ad Soyad" />
              <Input value={f.firma} onChange={(e) => set('firma', e.target.value)} placeholder="Firma" aria-label="Firma" />
              <Input
                value={f.adres}
                onChange={(e) => set('adres', e.target.value)}
                placeholder={eposta ? 'E-posta adresi' : 'LinkedIn profil linki (linkedin.com/in/...)'}
                aria-label={eposta ? 'E-posta adresi' : 'LinkedIn profil linki'}
              />
              <Input value={f.unvan} onChange={(e) => set('unvan', e.target.value)} placeholder="Ünvan (isteğe bağlı)" aria-label="Ünvan" />
              {eposta && (
                <Input className="sm:col-span-2" value={f.konu} onChange={(e) => set('konu', e.target.value)} placeholder="E-posta konusu" aria-label="E-posta konusu" />
              )}
            </div>
            <Textarea value={f.mesaj} onChange={(e) => set('mesaj', e.target.value)} rows={5} placeholder="Gönderdiğin mesajın tam metni" aria-label="Mesaj metni" />
            <div className="flex flex-wrap items-end gap-3 text-xs">
              <label className="space-y-1">
                <span className="block text-muted-foreground">Gönderim (boş = şimdi)</span>
                <Input type="datetime-local" value={f.tarih} onChange={(e) => set('tarih', e.target.value)} className="h-8 w-[200px]" />
              </label>
              <label className="space-y-1">
                <span className="block text-muted-foreground">Hatırlatma günü (boş = 4 iş günü)</span>
                <Input type="date" value={f.hatirlatma} onChange={(e) => set('hatirlatma', e.target.value)} className="h-8 w-[170px]" />
              </label>
              <label className="inline-flex items-center gap-2 h-8">
                <input type="checkbox" checked={f.cevapGeldi} onChange={(e) => set('cevapGeldi', e.target.checked)} />
                Cevap da geldi
              </label>
              <Button size="sm" className="ml-auto" onClick={kaydet} disabled={disabled || gonderiyor || !hazir}>
                {gonderiyor ? <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <PenLine className="h-3.5 w-3.5 mr-1.5" />}
                Kaydet
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
