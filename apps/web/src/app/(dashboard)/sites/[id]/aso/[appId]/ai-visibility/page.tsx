'use client';

import { useEffect, useState } from 'react';
import { bicimDili } from '@/lib/ceviri/durum';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { api } from '@/lib/api';
import { MeasurementLimitNote } from '@/components/measurement-limit-note';
import { isWeeklyMeasurementLimitError, refreshMeasurementAllowance, useMeasurementAllowance } from '@/lib/measurement-allowance';
import { SectionHeader } from '@/components/ui/section-header';
import { cn } from '@/lib/utils';
import { displayProbeText } from '@/lib/probe-error-text';
import {
  Sparkles, Plus, Loader2, Play, Trash2,
  Check, X, Wand2, PackageOpen, Copy,
} from 'lucide-react';
import { GuardIssues } from '../../_components/guard-issues';

/**
 * App AI Görünürlük — App Prompt Lab (GEO ⨉ ASO, rakipte yok).
 *
 * "en iyi X uygulaması" sorusunu olculen AI asistanlarina sorar (saglayici listesi API'den,
 * ai-citation.service.ts runPublicProbes; Meta (Muse) yalniz META_MODEL_API_KEY tanimliyken):
 * uygulama önerildi mi, store linki verildi mi, rakip appler kim?
 * + Review → İçerik Paketi (What's New + FAQ + blog konusu).
 */

export default function AppAiVisibilityPage() {
  const params = useParams();
  const siteId = params.id as string;
  const appId = params.appId as string;

  const [prompts, setPrompts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [newText, setNewText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const { blocked: measurementBlocked } = useMeasurementAllowance();
  const [suggesting, setSuggesting] = useState(false);
  const [runResult, setRunResult] = useState<any>(null);
  const [pack, setPack] = useState<any>(null);
  const [packLoading, setPackLoading] = useState(false);

  const load = async () => {
    try {
      setPrompts(await api.listAppPrompts(siteId, appId));
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [siteId, appId]);

  const add = async () => {
    if (newText.trim().length < 5) return;
    try {
      await api.addAppPrompt(siteId, appId, newText.trim());
      setNewText('');
      await load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const suggest = async () => {
    setSuggesting(true);
    try {
      const res = await api.suggestAppPrompts(siteId, appId);
      toast.success(`${res.created} yeni soru eklendi`);
      await load();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSuggesting(false);
    }
  };

  const run = async (promptId: string) => {
    setBusy(promptId);
    setRunResult(null);
    try {
      const res = await api.runAppPrompt(siteId, appId, promptId);
      setRunResult(res);
      toast.success(`Ölçüm bitti: ${res.summary.mentioned}/${res.summary.total} sağlayıcı uygulamayı andı`);
      refreshMeasurementAllowance();
      await load();
    } catch (err: any) {
      if (isWeeklyMeasurementLimitError(err)) refreshMeasurementAllowance();
      toast.error(err.message);
    } finally {
      setBusy(null);
    }
  };

  const remove = async (promptId: string) => {
    try {
      await api.deleteAppPrompt(siteId, appId, promptId);
      await load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const buildPack = async () => {
    setPackLoading(true);
    try {
      const res = await api.buildReviewContentPack(siteId, appId);
      setPack(res);
      toast.success('İçerik paketi hazır');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setPackLoading(false);
    }
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text).then(
      () => toast.success(`${label} kopyalandı`),
      () => toast.error('Kopyalanamadı'),
    );
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        as="h3"
        icon={Sparkles}
        title="AI görünürlük"
        description={<>Kullanıcılar uygulama tavsiyesini artık ChatGPT&apos;ye soruyor. &quot;En iyi X uygulaması&quot; sorularında uygulaman öneriliyor mu — ChatGPT, Claude, Gemini, Perplexity, Grok ve DeepSeek&apos;te ölç.</>}
      />
      <MeasurementLimitNote />

      {/* Soru ekleme */}
      <Card>
        <CardContent className="p-3 flex items-center gap-2 flex-wrap">
          <input
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && add()}
            placeholder='Soru ekle… (ör. "en iyi ASO takip uygulaması hangisi?")'
            className="flex-1 min-w-[220px] bg-transparent outline-none text-sm px-2 py-1.5"
          />
          <Button size="sm" onClick={add} disabled={newText.trim().length < 5}>
            <Plus className="h-3.5 w-3.5 mr-1" /> Ekle
          </Button>
          <Button size="sm" variant="outline" onClick={suggest} disabled={suggesting}>
            {suggesting ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5 mr-1.5" />}
            AI Önersin
          </Button>
        </CardContent>
      </Card>

      {/* Prompt listesi */}
      {loading ? (
        <div className="text-sm text-muted-foreground p-6 text-center">Yükleniyor…</div>
      ) : prompts.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center space-y-3">
            <Sparkles className="h-10 w-10 mx-auto text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">Henüz izlenen soru yok. "AI Önersin" ile kategoriye özel 8 soru üret.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {prompts.map((p) => (
            <Card key={p.id}>
              <CardContent className="p-3.5 flex items-center gap-3 flex-wrap">
                <div className="flex-1 min-w-[200px]">
                  <div className="text-sm font-medium">"{p.text}"</div>
                  <div className="text-label text-muted-foreground mt-0.5">
                    {p.lastRunAt
                      ? <>Son ölçüm: {new Date(p.lastRunAt).toLocaleDateString(bicimDili())} · store linki {p.lastLinkedCount}/{p.lastTotalCount}</>
                      : 'Henüz ölçülmedi'}
                    {p.source === 'suggested' && <Badge variant="outline" className="ml-2 text-label">AI önerdi</Badge>}
                  </div>
                </div>
                {p.lastScore !== null && (
                  <Badge variant={p.lastScore >= 50 ? 'success' : p.lastScore > 0 ? 'warning' : 'danger'} className="px-2 text-label">
                    %{p.lastScore}
                  </Badge>
                )}
                <div className="flex gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => run(p.id)} disabled={busy !== null || measurementBlocked}>
                    {busy === p.id ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Play className="h-3.5 w-3.5 mr-1" />}
                    Ölç
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => remove(p.id)}>
                    <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Son ölçüm sonucu */}
      {runResult && (
        <Card>
          <CardContent className="p-4 space-y-3">
            <div className="text-panel-3">
              Ölçüm sonucu — "{runResult.text}"
              <span className="text-muted-foreground font-normal tracking-normal ml-2 text-xs">
                {runResult.summary.mentioned}/{runResult.summary.total} anıldı · {runResult.summary.storeLinked}/{runResult.summary.total} store linki
                {/* Hata veren asistan toplama girmez; kaç tane olduğu açıkça söylenir (eski API'de alan yok) */}
                {runResult.summary.unmeasured > 0 && <> · {runResult.summary.unmeasured} asistan ölçülemedi</>}
              </span>
            </div>
            <div className="grid md:grid-cols-2 gap-2">
              {runResult.providers.map((pr: any) => (
                <div key={pr.provider} className={cn('rounded-md border p-3', !pr.available && 'opacity-60')}>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-medium">{pr.label}</span>
                    {pr.available ? (
                      <div className="flex gap-1.5">
                        <Badge variant={pr.appMentioned ? 'success' : 'danger'} className="px-1.5 text-label">
                          {pr.appMentioned ? <Check className="h-2.5 w-2.5 mr-0.5" /> : <X className="h-2.5 w-2.5 mr-0.5" />} anıldı
                        </Badge>
                        <Badge variant={pr.storeLinked ? 'success' : 'secondary'} className="px-1.5 text-label">
                          {pr.storeLinked ? <Check className="h-2.5 w-2.5 mr-0.5" /> : <X className="h-2.5 w-2.5 mr-0.5" />} link
                        </Badge>
                      </div>
                    ) : (
                      // Ölçülemeyen asistan "anılmadı" sayılmaz: kırmızı ✗ yerine nötr etiket
                      <Badge variant="secondary" className="px-1.5 text-label">ölçülemedi</Badge>
                    )}
                  </div>
                  {pr.available
                    ? <p className="text-label text-muted-foreground line-clamp-4">{pr.excerpt}</p>
                    : <p className="text-label text-muted-foreground">Ölçülemedi: {displayProbeText(pr.reason) ?? 'sağlayıcı yanıt vermedi'}</p>}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Review → İçerik Paketi */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <div className="text-panel-3 flex items-center gap-2">
                <PackageOpen className="h-4 w-4 text-muted-foreground" /> Review → İçerik Paketi
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Olumsuz yorum temalarından What's New metni + web FAQ + blog konusu üret. Blog konuları İçerik Fırsatları'na düşer.
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={buildPack} disabled={packLoading}>
              {packLoading ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5 mr-1.5" />}
              Paket Üret
            </Button>
          </div>

          {pack && (
            <div className="space-y-3 pt-2 border-t">
              <div className="text-label text-muted-foreground">
                {pack.basedOn.negativeCount} yorum · temalar: {pack.basedOn.themes.map((t: any) => `${t.theme}(${t.count})`).join(', ') || '—'}
              </div>

              <div className="rounded-md bg-muted/40 p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-vitrin-rail text-muted-foreground">What's New (store)</span>
                  <Button size="sm" variant="ghost" onClick={() => copyText(pack.whatsNew, "What's New")}>
                    <Copy className="h-3 w-3" />
                  </Button>
                </div>
                <p className="text-xs whitespace-pre-wrap">{pack.whatsNew}</p>
                {/* API taslak uyarısı: AI hangi düzeltmenin yayınlandığını bilmez */}
                {pack.whatsNewNote && <p className="text-label text-warning">{pack.whatsNewNote}</p>}
              </div>
              <GuardIssues issues={pack.whatsNewIssues} />

              {pack.faqs.length > 0 && (
                <div className="rounded-md bg-muted/40 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-vitrin-rail text-muted-foreground">Web FAQ (FAQPage schema için)</span>
                    <Button size="sm" variant="ghost" onClick={() => copyText(pack.faqs.map((f: any) => `S: ${f.q}\nC: ${f.a}`).join('\n\n'), 'FAQ')}>
                      <Copy className="h-3 w-3" />
                    </Button>
                  </div>
                  {pack.faqs.map((f: any, i: number) => (
                    <div key={i} className="text-xs">
                      <div className="font-medium">{f.q}</div>
                      <div className="text-muted-foreground">{f.a}</div>
                    </div>
                  ))}
                </div>
              )}

              {pack.blogTopics.length > 0 && (
                <div className="rounded-md bg-muted/40 p-3 space-y-1.5">
                  <span className="font-mono text-vitrin-rail text-muted-foreground">Blog Konuları → İçerik Fırsatları</span>
                  {pack.blogTopics.map((t: any, i: number) => (
                    <div key={i} className="text-xs flex items-center gap-2">
                      <Sparkles className="h-3 w-3 text-muted-foreground shrink-0" />
                      <span className="flex-1">{t.title}</span>
                      {t.opportunityId && (
                        <Link href={`/sites/${siteId}/opportunities` as any} className="text-foreground underline underline-offset-2 text-label shrink-0">
                          Fırsatlarda →
                        </Link>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
