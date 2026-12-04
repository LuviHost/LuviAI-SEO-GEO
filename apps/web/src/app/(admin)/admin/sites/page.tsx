'use client';

import { useEffect, useMemo, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { api } from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';

const STATUS_VARIANT: Record<string, any> = {
  ONBOARDING: 'warning',
  AUDIT_PENDING: 'secondary',
  AUDIT_COMPLETE: 'default',
  ACTIVE: 'success',
  PAUSED: 'outline',
  ERROR: 'destructive',
};

/** API (admin/google-baglanti.ts): 'yok' | 'bagli' | 'mulk_yok'. */
type Baglanti = { durum: 'yok' | 'bagli' | 'mulk_yok'; mulk: string | null; tarih: string | null };
type Suzgec = 'hepsi' | 'gsc' | 'ga' | 'hicbiri' | 'mulk_yok';

const SUZGECLER: { id: Suzgec; label: string }[] = [
  { id: 'hepsi', label: 'Tümü' },
  { id: 'gsc', label: 'Search Console bağlı' },
  { id: 'ga', label: 'Analytics bağlı' },
  { id: 'mulk_yok', label: 'Mülk seçilmemiş' },
  { id: 'hicbiri', label: 'Hiçbiri bağlı değil' },
];

const YOK: Baglanti = { durum: 'yok', mulk: null, tarih: null };

function bagliMi(b: Baglanti | undefined) {
  return !!b && b.durum !== 'yok';
}

function uygun(s: any, f: Suzgec) {
  const gsc: Baglanti = s.google?.gsc ?? YOK;
  const ga: Baglanti = s.google?.ga ?? YOK;
  switch (f) {
    case 'gsc': return bagliMi(gsc);
    case 'ga': return bagliMi(ga);
    case 'mulk_yok': return gsc.durum === 'mulk_yok' || ga.durum === 'mulk_yok';
    case 'hicbiri': return !bagliMi(gsc) && !bagliMi(ga);
    default: return true;
  }
}

function BaglantiHucresi({ b }: { b: Baglanti | undefined }) {
  if (!b || b.durum === 'yok') return <span className="text-xs text-muted-foreground">-</span>;
  return (
    <div className="space-y-1">
      {b.durum === 'bagli' ? (
        <Badge variant="success">bağlı</Badge>
      ) : (
        <Badge variant="warning" title="Google izni verilmiş ama mülk seçilmemiş; veri gelmez. Bağlanan hesabın bu siteye erişimi olmayabilir.">
          mülk seçilmemiş
        </Badge>
      )}
      {b.mulk && <div className="text-xs text-muted-foreground break-all">{b.mulk}</div>}
      {b.tarih && (
        <div className="text-xs text-muted-foreground whitespace-nowrap">
          {new Date(b.tarih).toLocaleDateString('tr-TR')}
        </div>
      )}
    </div>
  );
}

export default function AdminSitesPage() {
  const [sites, setSites] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [suzgec, setSuzgec] = useState<Suzgec>('hepsi');

  useEffect(() => {
    api.getAdminSites().then(setSites).finally(() => setLoading(false));
  }, []);

  const sayilar = useMemo(
    () => Object.fromEntries(SUZGECLER.map((x) => [x.id, sites.filter((s) => uygun(s, x.id)).length])) as Record<Suzgec, number>,
    [sites],
  );
  const gorunen = useMemo(() => sites.filter((s) => uygun(s, suzgec)), [sites, suzgec]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-[450] tracking-[-0.04em]">Tüm Siteler</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {sites.length} site kayıtlı · Search Console bağlı {sayilar.gsc ?? 0} · Analytics bağlı {sayilar.ga ?? 0}
        </p>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Google bağlantısına göre süz">
        {SUZGECLER.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => setSuzgec(x.id)}
            aria-pressed={suzgec === x.id}
            className={`rounded-full border px-3 py-1 text-xs transition-colors ${
              suzgec === x.id ? 'bg-foreground text-background border-foreground' : 'hover:bg-muted'
            }`}
          >
            {x.label} ({sayilar[x.id] ?? 0})
          </button>
        ))}
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12" />)}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left">
                  <tr>
                    <th className="p-3">Site</th>
                    <th className="p-3">Sahip</th>
                    <th className="p-3">Niş</th>
                    <th className="p-3">Dil</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-center">Makale</th>
                    <th className="p-3">Search Console</th>
                    <th className="p-3">Analytics</th>
                    <th className="p-3">Eklenme</th>
                  </tr>
                </thead>
                <tbody>
                  {gorunen.map((s) => (
                    <tr key={s.id} className="border-t hover:bg-muted/30 align-top">
                      <td className="p-3">
                        <div className="font-medium">{s.name}</div>
                        <a
                          href={s.url}
                          target="_blank"
                          rel="noopener"
                          className="text-xs text-muted-foreground hover:text-brand inline-flex items-center gap-1"
                        >
                          {s.url} <ExternalLink className="h-3 w-3" />
                        </a>
                      </td>
                      <td className="p-3 text-xs">{s.user?.email}</td>
                      <td className="p-3 text-xs text-muted-foreground">{s.niche ?? '-'}</td>
                      <td className="p-3 text-xs">{s.language}</td>
                      <td className="p-3">
                        <Badge variant={STATUS_VARIANT[s.status]}>{s.status}</Badge>
                      </td>
                      <td className="p-3 text-center font-mono">{s._count?.articles ?? 0}</td>
                      <td className="p-3"><BaglantiHucresi b={s.google?.gsc} /></td>
                      <td className="p-3"><BaglantiHucresi b={s.google?.ga} /></td>
                      <td className="p-3 text-xs text-muted-foreground whitespace-nowrap">
                        {new Date(s.createdAt).toLocaleDateString('tr-TR')}
                      </td>
                    </tr>
                  ))}
                  {gorunen.length === 0 && (
                    <tr>
                      <td colSpan={9} className="p-12 text-center text-muted-foreground">
                        {sites.length === 0 ? 'Henüz site yok.' : 'Bu süzgece uyan site yok.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
