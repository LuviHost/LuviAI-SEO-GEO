'use client';

import { useCallback, useEffect, useState } from 'react';
import { bicimDili } from '@/lib/ceviri/durum';
import Link from 'next/link';
import { toast } from 'sonner';
import { Check, Loader2, Plus, Search } from 'lucide-react';
import { api, type ComparisonQueriesResponse } from '@/lib/api';
import { formatNum } from '@/lib/format';
import { siteHref } from '@/lib/site-routes';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';

/**
 * GEO Lab "Sorular" sekmesi — Search Console'dan karsilastirma aramalari (30.11.2026).
 *
 * Google'da secenek kiyaslarken yapilan ve sitenin gorundugu aramalar; tiklama sarti yok.
 * Satirdan tek tikla takip sorusu yapilir (soru haftalik olcumde sorulur, kredi harcamaz).
 * Neden ve kalip: api analytics/comparison-queries.ts.
 *
 * METIN KURALI: "AI asistanlarinda markalar en cok bu asamada aniliyor" YAZILMAZ — Sektor
 * Istihbarati defterinde bu iddia hala EMERGING (izlemeye al, urune yazma). Kutu yalniz
 * olculebilir olani soyler: bu aramalar var, ayni soruyu AI'a sorup olcebilirsin.
 */

const FIRST_ROWS = 8;

export function GscComparisonSuggestions({ siteId, onAdded }: { siteId: string; onAdded: () => void | Promise<void> }) {
  const [data, setData] = useState<ComparisonQueriesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api.getComparisonQueries(siteId));
    } catch {
      // Oneri kutusu yardimci: yuklenemezse soru listesini bozmadan gizlenir
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [siteId]);

  useEffect(() => { void load(); }, [load]);

  if (loading) return <Skeleton className="h-28 w-full" aria-label="Search Console önerileri yükleniyor" />;
  if (!data) return null;

  const header = (
    <div className="flex items-start justify-between gap-3 flex-wrap">
      <div className="min-w-0">
        <h4 className="text-xs font-medium flex items-center gap-1.5">
          <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden /> Karşılaştırma aramaların
        </h4>
        <p className="text-label text-muted-foreground mt-0.5 max-w-xl">
          Google&apos;da seçenekleri kıyaslarken yapılan ve sitenin göründüğü aramalar (Search Console). Tıklanmamış olanlar da listede.
          Aynı soruyu AI asistanlarına sorup markanın anılıp anılmadığını ölçebilirsin.
        </p>
      </div>
      {data.connected && (
        <span className="text-label text-muted-foreground border rounded-full px-2 py-0.5 whitespace-nowrap tabular-nums">
          Soru hakkı {data.quota.active} / {data.quota.cap}
        </span>
      )}
    </div>
  );

  if (!data.connected) {
    return (
      <div className="rounded-md border border-dashed p-3 space-y-1.5">
        {header}
        <p className="text-label text-muted-foreground">
          Search Console bağlı değil. Bağlarsan &quot;en uygun, en iyi, hangisi&quot; gibi aramaların burada soru önerisi olarak çıkar.{' '}
          <Link href={siteHref(siteId, 'connections')} className="underline underline-offset-4 hover:text-foreground">Bağlantılar</Link>
        </p>
      </div>
    );
  }

  const full = data.quota.active >= data.quota.cap;
  const rows = showAll ? data.queries : data.queries.slice(0, FIRST_ROWS);

  async function save(tag: string) {
    const text = draft.trim();
    if (text.length < 5) {
      toast.error('Soru en az 5 karakter olmalı');
      return;
    }
    setSaving(true);
    try {
      await api.createPrompt(siteId, { text, intent: 'comparison', tags: [tag] });
      toast.success('Soru takibe alındı');
      setEditing(null);
      await Promise.all([onAdded(), load()]);
    } catch (err: any) {
      toast.error(err?.message ?? 'Eklenemedi');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-md border">
      <div className="p-3 space-y-2">
        {header}
        {data.error ? (
          <p className="text-label text-muted-foreground">{data.error}</p>
        ) : data.queries.length === 0 ? (
          <p className="text-label text-muted-foreground">Son 90 günde karşılaştırma araması görünmüyor.</p>
        ) : (
          <p className="text-label text-muted-foreground tabular-nums">
            {formatNum(data.totals.queries)} arama · {formatNum(data.totals.impressions)} gösterim · {formatNum(data.totals.clicks)} tık · son 90 gün
          </p>
        )}
        {full && data.queries.length > 0 && (
          <p className="text-label text-muted-foreground">
            Soru hakkın dolu ({data.quota.active} / {data.quota.cap}). Yeni soru için listeden birini pasife al ya da sil.
          </p>
        )}
      </div>

      {rows.length > 0 && (
        <div className="divide-y border-t">
          {rows.map((q) => (
            <div key={q.query} className="px-3 py-2">
              <div className="flex items-center gap-3">
                {/* Dar ekranda rakamlar sorgunun altina iner: sorgu sutunu daralip kelime kelime kirilmasin */}
                <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3">
                  <span className="block text-xs font-medium break-words sm:flex-1">{q.query}</span>
                  <span className="block text-label text-muted-foreground tabular-nums sm:whitespace-nowrap">
                    {formatNum(q.impressions)} gösterim · {formatNum(q.clicks)} tık{q.position !== null ? ` · sıra ${q.position.toLocaleString(bicimDili())}` : ''}
                  </span>
                </div>
                {q.tracked ? (
                  <span className="text-label text-success inline-flex items-center gap-1 whitespace-nowrap">
                    <Check className="h-3 w-3" aria-hidden /> Takipte
                  </span>
                ) : !full && editing !== q.query ? (
                  <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs" onClick={() => { setEditing(q.query); setDraft(q.query); }}>
                    <Plus className="h-3 w-3" /> Soru olarak ekle
                  </Button>
                ) : null}
              </div>
              {editing === q.query && !q.tracked && (
                <div className="mt-2 space-y-1">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <Input
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter' && !saving) void save(q.tag); if (e.key === 'Escape') setEditing(null); }}
                      aria-label="Takip edilecek soru"
                      className="h-9 flex-1"
                      autoFocus
                    />
                    <Button size="sm" onClick={() => save(q.tag)} disabled={saving}>
                      {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />} Takibe al
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditing(null)} disabled={saving}>Vazgeç</Button>
                  </div>
                  <p className="text-label text-muted-foreground">
                    Arama kelimesini soru cümlesine çevirebilirsin. Soru haftalık ölçümde sorulur.
                  </p>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {data.queries.length > FIRST_ROWS && (
        <div className="border-t px-3 py-2">
          <button type="button" onClick={() => setShowAll((v) => !v)} className="text-label text-muted-foreground underline underline-offset-4 hover:text-foreground">
            {showAll ? 'Daha az göster' : `İlk ${data.queries.length} aramayı göster`}
          </button>
        </div>
      )}

      {data.terms.length > 0 && !data.error && data.queries.length > 0 && (
        <p className="border-t px-3 py-2 text-label text-muted-foreground">Aranan kelimeler: {data.terms.join(' · ')}</p>
      )}
    </div>
  );
}
