'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { bicimDili } from '@/lib/ceviri/durum';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { ChartContainer, ChartTooltip, CHART_AXIS, CHART_GRID } from '@/components/ui/chart-container';
import { CHART } from '@/lib/chart-colors';
import { formatNum, formatPct } from '@/lib/format';
import { shortDay } from '@/lib/ai-traffic';
import { coverageRange } from '@/lib/gsc-coverage';
import { googleAiPeriodLabel, googleAiView, type GoogleAiSeriesResponse } from '@/lib/google-ai-surface';
import { siteHref } from '@/lib/site-routes';
import { Sparkles, Upload, Copy, ExternalLink, Info } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { AsyncState } from '@/components/ui/async-state';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { YeniRozet } from '@/components/yeni-rozet';
import { GOOGLE_AI_ARALIK_2026_BITIS, GOOGLE_AI_OTOMATIK_BITIS, OCAK_2027_BITIS } from '@/lib/yeni-rozet';
import { Badge } from '@/components/ui/badge';

/**
 * Google AI yüzeyi — AI Overviews / AI Mode.
 *
 * Gösterim + tıklama Search Console API'sinden kendiliğinden gelir (09.12.2026'dan beri,
 * sunucu gsc-ai-daily.ts). Google'dan satır gelmezse nedeni yazılır ve yedek yol açılır:
 * "Üretken AI" raporunun CSV export'u → önizleme (yanlış dosya koruması) → içe aktar.
 * Yanında: AI-Mode-şüpheli sorgular (sezgisel) ve Favoriler rehberi (eski adı Preferred
 * Sources; enjeksiyon yok, kopyala-yapıştır). Kaynak:
 * developers.google.com/search/docs/appearance/favorites
 */

// Dogru dosya (tarih tablosu, Dates.csv) birkac KB; 200 KB ustu yanlis tablodur
// ve sunucuya gitmeden uyarilir. API'nin JSON govde siniri 2 MiB
// (apps/api/src/request-body.ts): 200 KB'lik CSV kacislarla bile rahat sigar.
// Eski not siniri 100 KB yaziyordu (gercekten oyleydi) ve 100-200 KB arasi
// dosyalar "yanlis tablo" uyarisi yerine sunucudan genel hata aliyordu.
const MAX_CSV_BYTES = 200_000;

const SIGNAL_LABEL: Record<string, string> = {
  'question': 'soru',
  'long-tail': 'uzun kuyruk',
  'zero-click-ranked': 'iyi sırada, tıklanmıyor',
  'comparison': 'karşılaştırma',
};

export function GoogleAiSurfaceCard({ siteId, site }: { siteId: string; site?: any }) {
  const [data, setData] = useState<GoogleAiSeriesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [aiMode, setAiMode] = useState<any>(null);
  const [preview, setPreview] = useState<any>(null);
  const [csvText, setCsvText] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    api.getGscAiSeries(siteId, 90)
      .then((d) => { if (alive) setData(d); })
      .catch((e) => { if (alive) setError(e); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [siteId]);
  useEffect(() => load(), [load]);

  // Ayrı istek: canlı Google okuması saniyeler sürebilir, sorgu listesi onu beklemesin
  useEffect(() => {
    let alive = true;
    api.getAiModeQueries(siteId, 28).then((m) => { if (alive) setAiMode(m); }, () => { if (alive) setAiMode(null); });
    return () => { alive = false; };
  }, [siteId]);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_CSV_BYTES) {
      toast.error('Dosya çok büyük — Üretken AI raporunun TARİH tablosunu (Dates.csv) yükleyin, sayfa tablosunu değil.');
      return;
    }
    const text = await file.text();
    setCsvText(text);
    setFileName(file.name);
    setBusy(true);
    try {
      const p = await api.previewGscAiCsv(siteId, text);
      setPreview(p);
    } catch (err: any) {
      setPreview(null);
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const doImport = async () => {
    setBusy(true);
    try {
      const r = await api.importGscAiCsv(siteId, csvText, fileName);
      toast.success(`${r.saved} gün içe aktarıldı (${r.from} → ${r.to})`);
      setPreview(null); setCsvText(''); setFileName('');
      if (fileRef.current) fileRef.current.value = '';
      load();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const host = (() => {
    try { return new URL(site?.url ?? '').hostname.replace(/^www\./, ''); } catch { return ''; }
  })();
  const lang = site?.language === 'en' ? 'en' : 'tr';
  const snippet = `<script async src="https://news.google.com/swg/js/v1/publisher.js"></script>\n<div google-add-preferred-source-btn data-lang="${lang}"></div>`;
  const deepLink = host ? `https://www.google.com/preferences/favorites?q=${host}` : 'https://www.google.com/preferences/favorites';
  const copy = (text: string) => navigator.clipboard.writeText(text).then(() => toast.success('Kopyalandı'), () => toast.error('Kopyalanamadı'));

  const view = data && googleAiView(data);
  const range = coverageRange(data?.totals.coverage);

  return (
    <div className="space-y-6">
      {/* ── AIO / AI Mode gösterimleri ── */}
      <Card>
        <CardHeader>
          <h3 className="text-panel-3 flex items-start gap-2">
            <Sparkles className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            {/* Ayrı kutu: telefonda başlık alt satıra inerken simge üst satırda yalnız kalmasın */}
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              Google üretken AI görünümleri (AI Overviews + AI Mode)
              <YeniRozet bitis={GOOGLE_AI_OTOMATIK_BITIS} title="Google bu veriyi 9 Aralık 2026’da API’ye açtı; artık dosya yüklemeden geliyor" />
            </span>
          </h3>
          <p className="text-xs text-muted-foreground mt-1 max-w-2xl">
            Yazılı aramalarda, Google’ın AI cevaplarında sitene giden bağlantıların kaç kez göründüğü ve tıklandığı; görselle arama ve Keşfet dahil değil. Search Console bağlantından kendiliğinden gelir, dosya yüklemen gerekmez. Google, AI Overviews ile AI Mode’u ayırmıyor; hangi soruda göründüğünü ve ortalama sırayı da vermiyor.
          </p>
        </CardHeader>
        <CardContent>
          <AsyncState loading={loading} error={error} onRetry={load}>
            {data && view && (
              <>
                {view.reason && (
                  <div className="mb-4 flex flex-wrap items-start justify-between gap-3 rounded-lg border border-dashed p-4">
                    <div className="min-w-0 max-w-xl">
                      <p className="text-sm font-medium">{view.reason.title}</p>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{view.reason.body}</p>
                    </div>
                    {view.reason.cta ? (
                      <Button asChild size="sm" variant="outline">
                        <Link href={siteHref(siteId, 'connections') as any}>Bağlantılara git</Link>
                      </Button>
                    ) : view.retry && (
                      <Button size="sm" variant="outline" onClick={() => load()}>Tekrar dene</Button>
                    )}
                  </div>
                )}

                {view.numbers && (
                  <>
                    {/* Renkli noktalar grafiğin açıklaması: iki çizginin hangisi ne, fareyle gezmeden okunur */}
                    <div className="flex items-baseline gap-4 mb-3 flex-wrap">
                      <div>
                        <div className="text-metric-lg tabular-nums">{formatNum(data.totals.last28)}</div>
                        <div className="v-rail mt-1 flex items-center gap-1.5"><span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: CHART[1] }} aria-hidden /><span>AI gösterimi</span></div>
                      </div>
                      {data.totals.clicks28 !== null && (
                        <div>
                          <div className="text-metric-lg tabular-nums">{formatNum(data.totals.clicks28)}</div>
                          <div className="v-rail mt-1 flex items-center gap-1.5"><span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: CHART[2] }} aria-hidden /><span>AI tıklaması{data.totals.ctr28 !== null ? ` · TO ${formatPct(data.totals.ctr28 / 100)}` : ''}</span></div>
                        </div>
                      )}
                      {data.totals.deltaPct !== null && (
                        <Badge variant={data.totals.deltaPct >= 0 ? 'success' : 'warning'}>{data.totals.deltaPct >= 0 ? '+' : ''}{data.totals.deltaPct}% önceki 28 güne göre</Badge>
                      )}
                    </div>
                    {/* Dönem etiketi verinin gerçek kapsamını söyler: kısa seride ya da eski dosyada "Son 28 gün" tek başına yanıltır */}
                    <p className="mb-3 text-xs text-muted-foreground">
                      {googleAiPeriodLabel(data)}{range ? ` · ${range}` : ''}
                      {data.source === 'csv' && data.lastImportAt ? ` · son yükleme ${new Date(data.lastImportAt).toLocaleDateString(bicimDili())}` : ''}
                    </p>
                    <ChartContainer height={208}>
                      <LineChart data={data.series.map((d) => ({ ...d, label: shortDay(d.date) }))}>
                        <CartesianGrid {...CHART_GRID} strokeDasharray="3 3" />
                        <XAxis dataKey="label" {...CHART_AXIS} minTickGap={24} />
                        <YAxis {...CHART_AXIS} width={44} allowDecimals={false} />
                        <Tooltip content={<ChartTooltip />} />
                        <Line type="monotone" dataKey="impressions" stroke={CHART[1]} strokeWidth={2} name="AI gösterimi" dot={false} />
                        {view.clicks && (
                          <Line type="monotone" dataKey="clicks" stroke={CHART[2]} strokeWidth={2} name="AI tıklaması" dot={false} connectNulls={false} />
                        )}
                      </LineChart>
                    </ChartContainer>
                  </>
                )}

                {/* Yedek yol: Google'dan satır gelmediyse rapor elle yüklenebilir */}
                {view.upload && (
                  <div className="mt-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="min-w-0 max-w-xl text-xs text-muted-foreground [&_strong]:font-medium [&_strong]:text-foreground">
                        Rakamları Search Console’da görüyorsan dosyayla da ekleyebilirsin: Performans → <strong>Üretken AI</strong> raporu → Dışa aktar → <strong>tarih tablosu (CSV)</strong>.
                      </p>
                      <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
                      <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()} disabled={busy}>
                        <Upload className="h-3.5 w-3.5 mr-1.5" /> CSV yükle
                      </Button>
                    </div>
                    {preview && (
                      <div className="rounded-md border p-3 text-sm space-y-1.5 bg-muted/40">
                        <div className="font-medium">Önizleme — {fileName}</div>
                        <div className="text-xs text-muted-foreground">
                          {preview.rows} gün · {preview.from} → {preview.to} · toplam {formatNum(preview.totalImpressions)} gösterim
                          {preview.totalClicks !== null && preview.totalClicks !== undefined ? ` · ${formatNum(preview.totalClicks)} tıklama` : ''}
                          · kolon: {Object.entries(preview.mapping ?? {}).map(([k, v]) => `${k}=${v}`).join(', ')}
                        </div>
                        {preview.suspiciousNote && (
                          <div className="text-xs text-warning flex items-start gap-1.5"><Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />{preview.suspiciousNote}</div>
                        )}
                        {preview.warnings?.length > 0 && (
                          <div className="text-xs text-muted-foreground">Uyarılar: {preview.warnings.slice(0, 3).join(' · ')}</div>
                        )}
                        <div className="flex gap-2 pt-1">
                          <Button size="sm" onClick={doImport} disabled={busy}>İçe aktar</Button>
                          <Button size="sm" variant="ghost" onClick={() => { setPreview(null); setCsvText(''); if (fileRef.current) fileRef.current.value = ''; }}>Vazgeç</Button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </AsyncState>

          {/* Kaynak: Search Central blogu 01.12.2026 (search-generative-ai-insights) — Insights'taki
              "Generative AI features" karti; Search Analytics API'de karsiligi yok, panele alinamaz. */}
          <div className="mt-4 rounded-md border p-3 text-xs text-muted-foreground flex items-start gap-1.5 [&_strong]:font-medium [&_strong]:text-foreground">
            <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            <span className="flex-1">
              <strong>Soru grupları ve gösterim payı:</strong> Search Console → Insights raporundaki “Queries leading to your site” bölümüne Google’ın yeni “Generative AI features” kartı kademeli olarak ekleniyor. Kart, AI Bakışı ve AI Modu’nda göründüğün soru gruplarını ve her grup için gösterim payını gösteriyor: o gruptaki AI cevaplarının yüzde kaçında sitene bağlantı olduğu, %0–20 ile %80–100 arası beş aralıktan biri olarak ve yalnız 100’den fazla gösterimi olan gruplarda. Search Console API’sinde bu veri için bir yöntem yok; bu yüzden panele alınamıyor, Search Console’dan bakmalısın.
            </span>
            <YeniRozet bitis={OCAK_2027_BITIS} />
          </div>
        </CardContent>
      </Card>

      {/* ── AI-Mode şüpheli sorgular ── */}
      {aiMode && aiMode.summary?.total > 0 && (
        <Card>
          <CardHeader>
            <h3 className="text-panel-3">AI Mode'dan gelmiş olabilecek sorgular <span className="text-xs font-normal tracking-normal text-muted-foreground">(sezgisel tahmin · son {aiMode.days} gün)</span></h3>
            <p className="text-xs text-muted-foreground mt-0.5 max-w-2xl">
              {aiMode.summary.likely}/{aiMode.summary.total} sorgu (%{aiMode.summary.sharePct}) soru kalıbı + uzun kuyruk ya da "iyi sırada ama tıklanmıyor" deseni taşıyor. {aiMode.note}
            </p>
          </CardHeader>
          <CardContent className="p-0">
            {aiMode.queries.length === 0 ? (
              <div className="p-6 text-center text-sm text-muted-foreground">Bu dönemde deseni taşıyan sorgu yok.</div>
            ) : (
              <div className="divide-y">
                {aiMode.queries.slice(0, 20).map((q: any, i: number) => (
                  <div key={i} className="px-5 py-2.5 text-sm flex items-center justify-between gap-3 flex-wrap">
                    <span className="font-medium min-w-0 truncate">{q.query}</span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {q.signals.map((sg: string) => <Badge key={sg} variant="secondary" className="text-label">{SIGNAL_LABEL[sg] ?? sg}</Badge>)}
                      <span className="text-label font-normal text-muted-foreground tabular-nums">{formatNum(q.impressions)} gösterim · {formatNum(q.clicks)} tık{q.position !== null ? ` · sıra ${q.position}` : ''}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* ── Favoriler rehberi (eski adı Preferred Sources; enjeksiyon yok — kopyala-yapıştır) ── */}
      <Card>
        <CardHeader>
          <h3 className="text-panel-3 flex items-center gap-2 flex-wrap">Google "Favorilere ekle" butonu <YeniRozet bitis={GOOGLE_AI_ARALIK_2026_BITIS} title="Google Aralık 2026’da Preferred Sources adını Favorites yaptı; kart güncellendi" /></h3>
          <p className="text-xs text-muted-foreground mt-0.5 max-w-2xl">
            Okuyucu siteni favorilerine eklerse içeriğin o kişiye Top Stories'te ve AI Overviews / AI Mode'da destekleyen bağlantı olarak daha sık, <em>Favori</em> rozetiyle çıkar. Google Aralık 2026'da “Preferred Sources” adını “Favorites” yaptı; eski “Tercih edilen kaynak” metinli düğme ya da bağlantı kullanıyorsan “Favorilere ekle” olarak güncelle. Düğme zorunlu değil, okuyucuya kolaylık. Butonu site chrome'una (başlık/altbilgi, takip modülü) koy — makale gövdesine değil.
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="text-xs text-muted-foreground flex items-start gap-1.5">
            <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            <span>Uygunluk: yalnız alan adı / alt alan adı seviyesinde (alt dizin olmaz), sitenin Google'ın favoriler aracında listelenmiş olması ve AI Overviews / AI Mode için Search Console'da üretken AI özelliklerinden çıkarılmamış olması gerekir. Kodu eklemeden önce alttaki bağlantıyı açıp sitenin favoriler aracında çıkıp çıkmadığına bak; çıkmıyorsa Google siteni henüz listelememiş demektir.</span>
          </div>
          <pre className="font-mono text-vitrin-rail rounded-md border bg-muted/40 p-3 overflow-x-auto whitespace-pre">{snippet}</pre>
          <div className="flex items-center gap-2 flex-wrap">
            <Button size="sm" variant="outline" onClick={() => copy(snippet)}><Copy className="h-3.5 w-3.5 mr-1.5" /> Kodu kopyala</Button>
            <Button size="sm" variant="outline" onClick={() => copy(deepLink)}><Copy className="h-3.5 w-3.5 mr-1.5" /> Bağlantıyı kopyala</Button>
            <a href={deepLink} target="_blank" rel="noreferrer" className="font-mono text-vitrin-rail text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground inline-flex items-center gap-1 break-all">{deepLink} <ExternalLink className="h-3 w-3" /></a>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
