'use client';

import { siteHref } from '@/lib/site-routes';
import { bicimDili } from '@/lib/ceviri/durum';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Plus, Trash2, Edit2, CheckCircle2, XCircle, Star, Power, Loader2, BarChart3, Link2, Unlink, Activity, Lock } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { finishOAuthConnect, oauthCallbackErrorText } from '@/lib/oauth-connect';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { GoogleAdsOAuthCard, MetaAdsOAuthCard } from '@/components/ads-lab-panel';
import { AiKeysPanel } from '@/components/ai-keys-panel';
import { SiteAuthorCard } from '@/components/site-author-card';
import { BrandIcon } from '@/components/brand-icon';
import { refreshGenerationReadiness } from '@/lib/use-article-allowance';
import { openUpgrade } from '@/components/upgrade-gate';
import { lockedGroupTitle, lockedTargetRequest, splitCatalogByLock } from '@/lib/publish-target-lock';

type CatalogField = {
  key: string;
  label: string;
  type: 'text' | 'password' | 'number' | 'select' | 'textarea';
  required?: boolean;
  default?: string | number;
  placeholder?: string;
  hint?: string;
  options?: Array<{ value: string; label: string }>;
};

type CatalogItem = {
  type: string;
  label: string;
  icon: string;
  description: string;
  fields: CatalogField[];
  configFields: CatalogField[];
  adminOnly?: boolean;
  /**
   * Bu hesap bu turu ekleyemez (api publish-target-plan-lock.ts; karar sunucuda). Kutu kilitli
   * cizilir; tiklayinca form yerine plan penceresi acilir (lib/publish-target-lock.ts).
   */
  locked?: boolean;
  upgrade?: unknown;
  lockedReason?: string;
};

type Target = {
  id: string;
  type: string;
  name: string;
  isDefault: boolean;
  isActive: boolean;
  config?: Record<string, unknown>;
  lastUsedAt?: string | null;
};

// ──────────────────────────────────────────────────────────────────────
// PUBLISH TARGETS MANAGER — kendi sayfasinda (/publish-targets) cizilir; sayfa 14.11.2026'dan
// beri Ayarlar catisinin bir sekmesi (lib/site-nav SITE_ROOFS.settings). Once Icerik grubunda
// ayri menu ogesiydi; sahip "ayarlar kismina alalim" dedi.
// ──────────────────────────────────────────────────────────────────────
export function PublishTargetsManager({
  siteId,
  defaultSiteUrl,
}: {
  siteId: string;
  defaultSiteUrl?: string;
}) {
  const { data: session } = useSession();
  const isAdmin = session?.user?.role === 'ADMIN';
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [targets, setTargets] = useState<Target[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Target | null>(null);
  const [adding, setAdding] = useState<CatalogItem | null>(null);
  const [showCatalog, setShowCatalog] = useState(false);
  // Ayni anda tek baglanti testi: FTP/SFTP'de ust uste oturum acilmasin
  const [testingId, setTestingId] = useState<string | null>(null);

  const refresh = async () => {
    try {
      const [c, t] = await Promise.all([
        // siteId: sunucu sitenin sahibinin planinda eklenemeyen turleri kilitli isaretler
        api.getPublishTargetsCatalog(siteId),
        api.listPublishTargets(siteId),
      ]);
      // Defensive client-side filter — backend de zaten role'e gore filter ediyor,
      // bu sadece bir double-check (admin-only hedef yanlislikla gelirse gizle).
      const filtered = isAdmin ? c : (c as CatalogItem[]).filter((item) => !item.adminOnly);
      setCatalog(filtered);
      setTargets(t);
      // Hedef eklendi/silindi/pasiflesti: denemedeki "Önce yayın hedefini bağla" kilidi tazelensin
      refreshGenerationReadiness(siteId);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteId, isAdmin]);

  // hash watcher — #publish-targets ile bu section'a scroll
  useEffect(() => {
    if (loading) return;
    if (typeof window === 'undefined') return;
    const hash = window.location.hash?.replace('#', '');
    if (!hash) return;
    const t = setTimeout(() => {
      const el = document.getElementById(hash);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
    return () => clearTimeout(t);
  }, [loading]);

  const remove = async (id: string, name: string) => {
    if (!confirm(`"${name}" yayın hedefini silmek istediğine emin misin?`)) return;
    try {
      await api.deletePublishTarget(id);
      toast.success('Yayın hedefi silindi');
      refresh();
    } catch (err: any) { toast.error(err.message); }
  };

  const setDefault = async (id: string) => {
    try {
      await api.updatePublishTarget(id, { isDefault: true });
      toast.success('Varsayılan hedef güncellendi');
      refresh();
    } catch (err: any) { toast.error(err.message); }
  };

  const toggleActive = async (target: Target) => {
    try {
      await api.updatePublishTarget(target.id, { isActive: !target.isActive });
      toast.success(target.isActive ? 'Pasifleştirildi' : 'Aktifleştirildi');
      refresh();
    } catch (err: any) { toast.error(err.message); }
  };

  const test = async (target: Target) => {
    if (testingId) return;
    setTestingId(target.id);
    // Test 30 sn'ye kadar surebilir: sonuc gelene kadar bekleme bildirimi acik kalir
    const pending = toast.loading(`"${target.name}" bağlantısı test ediliyor…`);
    try {
      const res = await api.testPublishTarget(target.id);
      toast.dismiss(pending);
      const message = res?.message ?? (res?.ok ? 'Bağlantı başarılı' : 'Bağlantı başarısız');
      // tested:false + ok:true → istek atilmadi (or. Markdown ZIP'in uzak sunucusu
      // yok): yesil "basarili" degil, notr bilgi. ok:false (adres reddi, okunamayan
      // kimlik) tested:false olsa da gercek sorundur — hata gosterilir.
      if (res?.ok && res?.tested === false) toast.message(message, { duration: 8000 });
      else if (res?.ok) toast.success(message, { duration: 8000 });
      else toast.error(message, { duration: 12000 });
    } catch (err: any) {
      toast.dismiss(pending);
      toast.error(err.message);
    } finally {
      setTestingId(null);
    }
  };

  // Acik turler once, bu planda eklenemeyenler ayri grupta (lib/publish-target-lock.ts)
  const catalogGroups = useMemo(() => splitCatalogByLock(catalog), [catalog]);

  const catalogByType = useMemo(() => {
    const m = new Map<string, CatalogItem>();
    catalog.forEach((c) => m.set(c.type, c));
    return m;
  }, [catalog]);

  return (
    <Card id="publish-targets" className="scroll-mt-24">
      <CardHeader>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h3 className="text-panel-3">Bağlı hedefler</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Birden fazla hedef ekleyebilir, birini varsayılan yapabilirsin.
            </p>
          </div>
          {!loading && targets.length > 0 && !showCatalog && (
            <Button size="sm" variant="outline" onClick={() => setShowCatalog(true)}>
              <Plus className="h-4 w-4 mr-1" /> Yeni hedef
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {loading ? (
          <div className="p-6 space-y-3">
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        ) : targets.length === 0 && !showCatalog ? (
          <div className="p-10 text-center border-t">
            <p className="text-muted-foreground mb-4 text-sm">
              Henüz yayın hedefi yok.
            </p>
            <Button onClick={() => setShowCatalog(true)} size="lg">
              <Plus className="h-4 w-4 mr-1.5" /> Yayın hedefi ekle
            </Button>
          </div>
        ) : null}

        {!loading && targets.length > 0 && (
          <ul className="divide-y border-t">
            {targets.map((t) => {
              const meta = catalogByType.get(t.type);
              return (
                <li
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-4 transition-colors hover:bg-muted/50"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <BrandIcon type={meta?.type ?? t.type} fallback={meta?.icon} className="h-6 w-6" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-panel-3">{t.name}</span>
                        {t.isDefault && (
                          <Badge variant="brand">Varsayılan</Badge>
                        )}
                        {!t.isActive && (
                          <Badge variant="secondary">Pasif</Badge>
                        )}
                      </div>
                      <div className="v-rail mt-0.5">
                        {meta?.label ?? t.type}
                        {t.lastUsedAt && ` · son kullanım ${new Date(t.lastUsedAt).toLocaleDateString(bicimDili())}`}
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-1.5 flex-wrap">
                    <Button size="sm" variant="outline" onClick={() => test(t)} disabled={testingId !== null}>
                      {testingId === t.id && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
                      Test Et
                    </Button>
                    {!t.isDefault && (
                      <Button size="sm" variant="outline" onClick={() => setDefault(t.id)} title="Varsayılan yap">
                        <Star className="h-4 w-4" />
                      </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => toggleActive(t)} title={t.isActive ? 'Pasifleştir' : 'Aktifleştir'}>
                      <Power className="h-4 w-4" />
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setEditing(t)} title="Düzenle">
                      <Edit2 className="h-4 w-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => remove(t.id, t.name)}
                      className="text-danger hover:border-danger/50 hover:bg-danger/10"
                      title="Sil"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* Catalog — collapse panel, "+ Yeni Hedef" tıklayınca açılır */}
        {showCatalog && !loading && (
          <div className="space-y-3 border-t p-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <p className="text-panel-3">Hedef tipini seç</p>
                <p className="text-xs text-muted-foreground">14 farklı yayın hedefi destekleniyor</p>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setShowCatalog(false)}>
                <XCircle className="h-4 w-4 mr-1" /> Kapat
              </Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
              {catalogGroups.open.map((c) => (
                <button
                  key={c.type}
                  onClick={() => setAdding(c)}
                  className="flex items-start gap-3 rounded-md border p-3 text-left transition-colors hover:border-foreground/30 hover:bg-muted"
                >
                  <BrandIcon type={c.type} fallback={c.icon} className="h-7 w-7 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{c.label}</div>
                    <div className="mt-0.5 line-clamp-2 text-xs leading-snug text-muted-foreground">
                      {c.description}
                    </div>
                  </div>
                </button>
              ))}
            </div>
            {/* Bu planda eklenemeyen turler (15.11.2026): BASTAN kilitli. Eskiden hepsi acik
                gorunuyor, musteri formu doldurup "Ekle"ye basinca kirmizi bildirim aliyordu.
                Tiklayinca form degil plan penceresi acilir; hangi plan actigi sunucudan. */}
            {catalogGroups.locked.length > 0 && (
              <div className="space-y-2 pt-3">
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Lock className="h-3.5 w-3.5" aria-hidden />
                  {lockedGroupTitle(catalogGroups.locked)}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {catalogGroups.locked.map((c) => (
                    <button
                      key={c.type}
                      type="button"
                      onClick={() => {
                        const request = lockedTargetRequest(c);
                        if (request) openUpgrade(request);
                        else toast.message(c.lockedReason || `${c.label} bu planda eklenemiyor.`);
                      }}
                      title={c.lockedReason}
                      className="flex items-start gap-3 rounded-md border border-dashed p-3 text-left transition-colors hover:border-foreground/30 hover:bg-muted"
                    >
                      <span className="shrink-0 opacity-50 grayscale" aria-hidden>
                        <BrandIcon type={c.type} fallback={c.icon} className="h-7 w-7" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-muted-foreground">{c.label}</div>
                        <div className="mt-0.5 line-clamp-2 text-xs leading-snug text-muted-foreground/70">
                          {c.description}
                        </div>
                      </div>
                      <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="sr-only">{c.lockedReason}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>

      {(adding || editing) && (
        <TargetForm
          siteId={siteId}
          defaultSiteUrl={defaultSiteUrl}
          catalog={adding ?? catalogByType.get(editing!.type) ?? null}
          existing={editing}
          onClose={() => { setAdding(null); setEditing(null); }}
          onSaved={() => {
            setAdding(null);
            setEditing(null);
            setShowCatalog(false); // form kayıt sonrası catalog'u kapat
            refresh();
          }}
        />
      )}
    </Card>
  );
}

// onRefresh imzada kalir (cagiranlar geciyor); kartlar kendi verisini tazeler
export function SettingsTab({ siteId }: { siteId: string; onRefresh?: () => void }) {
  return (
    <div className="space-y-6">
      <GscConnectionCard siteId={siteId} />
      <Ga4ConnectionCard siteId={siteId} />
      <AdsAccountsCard siteId={siteId} />
      <AiKeysPanel siteId={siteId} />
      <SiteAuthorCard siteId={siteId} />
      {/* "Sosyal Kanallar" karti kaldirildi: icerigi bostu ve sosyal modul olmadigi halde
          "makaleler secili kanallarda otomatik paylasilir" vaadi veriyordu. */}
    </div>
  );
}

// Per-target adım adım kurulum rehberi (ilk açıldığında popup'ta gösterilir)
const TARGET_GUIDES: Record<string, { title: string; steps: string[]; tip?: string }> = {
  WORDPRESS_REST: {
    title: 'WordPress (REST API) Kurulumu',
    steps: [
      'WordPress yönetici paneline (wp-admin) giriş yap',
      'Sol menüden Kullanıcılar → Profil ekranına git',
      'Sayfanın altında "Application Passwords" bölümünü bul',
      'Etiket olarak "RanksUp" yaz (sadece şifreyi tanımak için, kullanıcı oluşturmaz) → "Add New Application Password" tıkla',
      'Çıkan xxxx xxxx xxxx xxxx formatlı parolayı kopyala (boşluklarla beraber)',
      'Bu pencerede: Site URL = sadece domain (örn https://ranksup.ai — /wp-admin veya /wp-json EKLEME, backend otomatik ekler. Bağlandığın site varsa otomatik gelir) · Kullanıcı adı = SENİN WP login\'in (admin/email vb., "RanksUp" DEĞİL) · App Password = az önce kopyaladığın 24 haneli parola',
      '"Yayın durumu": Taslak → sen WP\'de inceleyip yayınlarsın · Yayında → otomatik canlıya çıkar',
      'Kaydettikten sonra "Test Et" kullanıcı adı ve uygulama şifresini doğrular',
    ],
    tip: '"RanksUp" sadece şifrenin etiketi — gerçek WP kullanıcısı oluşturmaz. Kullanıcı adı alanına kendi WP login\'ini yaz.',
  },
  WORDPRESS_XMLRPC: {
    title: 'WordPress (XML-RPC) Kurulumu',
    steps: [
      // Uygulama sifresi WordPress 5.6+ ve XML-RPC'de de gecer (make.wordpress.org/core/2020/11/05/
      // application-passwords-integration-guide); XML-RPC 3.5'ten beri varsayilan acik, ayar ekrani
      // yok — yalniz xmlrpc_enabled filtresiyle kapanir (class-wp-xmlrpc-server.php set_is_enabled)
      'Uygulama şifresi (Application Password) olmayan eski WordPress sürümleri (5.6 öncesi) için — WordPress 5.6 ve sonrasında REST API hedefini kullan',
      'XML-RPC WordPress 3.5\'ten beri varsayılan olarak açıktır; bir güvenlik eklentisiyle kapattıysan o eklentinin ayarından aç',
      'Site URL = WP site adresin (xmlrpc.php otomatik eklenir)',
      'Kullanıcı + Şifre = WordPress kullanıcı adın ve şifren (WordPress 5.6 ve sonrasında uygulama şifresi de kullanılabilir)',
      'Kaydettikten sonra "Test Et" kullanıcı adı ve şifreni XML-RPC ile doğrular',
    ],
    tip: 'Güvenlik için modern WP\'de REST API tercih edilir.',
  },
  FTP: {
    title: 'FTP Kurulumu (Static HTML)',
    steps: [
      'Hosting sağlayıcının cPanel/Plesk panelinden FTP hesap bilgilerini al',
      'Host = ftp.alanadi.com (veya server IP)',
      'Port: 21 (default)',
      'Kullanıcı + Şifre = FTP hesabın',
      'Remote path: /public_html/blog gibi makalelerin yükleneceği klasör (önceden oluşturulmuş olmalı)',
    ],
    tip: 'Şifrelenmemiş bağlantı — mümkünse SFTP tercih et.',
  },
  SFTP: {
    title: 'SFTP / SSH Kurulumu',
    steps: [
      'Sunucunda SSH erişimi olmalı (cPanel SSH Access bölümünden aktif et)',
      'Host = sunucu IP veya domain',
      'Port: 22 (default)',
      'Kullanıcı + Şifre veya Private Key (key tercih edilir)',
      'Remote path: /home/user/public_html/blog gibi tam path',
    ],
    tip: 'Private key kullanıyorsan: ~/.ssh/id_rsa içeriğini yapıştır.',
  },
  CPANEL_API: {
    title: 'cPanel API Kurulumu',
    steps: [
      'cPanel hesabına gir → Security → Manage API Tokens',
      'Yeni token oluştur ("RanksUp" adıyla)',
      'Host = cpanel.alanadi.com (genelde)',
      'Kullanıcı = cPanel username',
      'API Token = az önce kopyaladığın token',
    ],
    tip: 'cPanel 11+ gerek. Eski cPanel için FTP/SFTP kullan.',
  },
  WEBHOOK: {
    title: 'Webhook (Custom HTTP)',
    steps: [
      'Kendi sunucunda makaleyi alacak bir endpoint hazırla (POST kabul eden)',
      'URL = https://your-server.com/api/articles',
      'Secret = endpoint\'in beklediği authorization header (opsiyonel)',
      'Payload: makale title, slug, body_html, body_md, faqs olarak gelir',
    ],
    tip: 'Custom Headless CMS, Notion, Airtable, Webflow için.',
  },
  GITHUB_PAGES: {
    title: 'GitHub Pages Kurulumu',
    steps: [
      'GitHub\'da Personal Access Token oluştur (Settings > Developer > Tokens > "repo" izni)',
      'Owner = GitHub kullanıcı adın',
      'Repo = pages repo adı (kullanici.github.io)',
      'Branch = main (veya gh-pages)',
      'Path = makalenin gideceği klasör (örn /blog)',
    ],
    tip: 'Jekyll/Hugo gibi static site generator kullanıyorsan _posts/ path\'ine yaz.',
  },
  STATIC_LOCAL: {
    title: 'Local Static (Bu sunucuya yaz)',
    steps: [
      'Makale dosyaları RanksUp sunucusunun /var/www/published/<slug>/ klasörüne yazılır',
      'Sonradan rsync veya manuel kopyalayabilirsin',
      'Path = base klasör adı (örn "luvihost")',
    ],
    tip: 'Geliştirme veya manuel deploy senaryoları için.',
  },
};

function TargetForm({
  siteId,
  defaultSiteUrl,
  catalog,
  existing,
  onClose,
  onSaved,
}: {
  siteId: string;
  defaultSiteUrl?: string;
  catalog: CatalogItem | null;
  existing: Target | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(existing?.name ?? catalog?.label ?? '');

  // Info popup — sadece ilk açılışta (yeni hedef ekleniyorken) ve seen olmamışsa göster
  const guide = catalog ? TARGET_GUIDES[catalog.type] : null;
  const seenKey = catalog ? `luviai-target-guide-seen:${catalog.type}` : null;
  const [showGuide, setShowGuide] = useState(() => {
    if (!catalog || !guide || existing) return false;
    if (typeof window === 'undefined') return false;
    try {
      return !window.localStorage.getItem(`luviai-target-guide-seen:${catalog.type}`);
    } catch { return false; }
  });
  const dismissGuide = () => {
    if (seenKey) {
      try { window.localStorage.setItem(seenKey, '1'); } catch {/* noop */}
    }
    setShowGuide(false);
  };
  const [credentials, setCredentials] = useState<Record<string, string>>({});
  // Duzenlemede istege bagli alanin kayitli degerini silmek: sunucuya null gider.
  // Bos birakilan alan "degistirme" demektir (sunucuda kayitli degerle birlesir —
  // publish-target-credentials.ts sozlesmesi); silmenin tek yolu bu kutu.
  const [cleared, setCleared] = useState<Record<string, boolean>>({});

  // siteUrl alanını parent site'tan otomatik doldur (yeni hedef için)
  useEffect(() => {
    if (existing) return; // mevcut hedefi düzenliyorsa dokunma
    if (!catalog || !defaultSiteUrl) return;
    const hasSiteUrlField = catalog.fields.some((f) => f.key === 'siteUrl');
    if (!hasSiteUrlField) return;
    setCredentials((prev) => {
      if (prev.siteUrl) return prev; // user zaten yazdıysa override etme
      return { ...prev, siteUrl: defaultSiteUrl };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog?.type, defaultSiteUrl]);

  const [config, setConfig] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    if (existing?.config) {
      Object.entries(existing.config).forEach(([k, v]) => {
        initial[k] = v == null ? '' : String(v);
      });
    } else if (catalog) {
      catalog.configFields.forEach((f) => {
        if (f.default !== undefined) initial[f.key] = String(f.default);
      });
    }
    return initial;
  });
  const [isDefault, setIsDefault] = useState(existing?.isDefault ?? false);
  const [saving, setSaving] = useState(false);

  if (!catalog) return null;

  const updateField = (key: string, value: string) =>
    setCredentials((p) => ({ ...p, [key]: value }));
  const updateConfig = (key: string, value: string) =>
    setConfig((p) => ({ ...p, [key]: value }));
  const toggleCleared = (key: string, on: boolean) => {
    setCleared((p) => ({ ...p, [key]: on }));
    if (on) updateField(key, '');
  };

  const save = async () => {
    if (!name.trim()) {
      toast.error('İsim zorunlu');
      return;
    }
    // Required field check (yeni eklemede; düzenlemede credentials boşsa pas geç)
    if (!existing) {
      const missing = catalog.fields
        .filter((f) => f.required && !credentials[f.key])
        .map((f) => f.label);
      if (missing.length > 0) {
        toast.error(`Eksik alan: ${missing.join(', ')}`);
        return;
      }
    }
    const missingConfig = catalog.configFields
      .filter((f) => f.required && !config[f.key])
      .map((f) => f.label);
    if (missingConfig.length > 0) {
      toast.error(`Eksik ayar: ${missingConfig.join(', ')}`);
      return;
    }

    setSaving(true);
    try {
      // Bos alan gonderilmez: duzenlemede sunucu yalniz gonderilen alanlari
      // kayitli bilgilerle birlestirir. "Kayıtlı değeri sil" isaretli alan null gider.
      const credsToSend: Record<string, string | null> = {};
      Object.entries(credentials).forEach(([k, v]) => {
        if (v) credsToSend[k] = v;
      });
      if (existing) {
        Object.entries(cleared).forEach(([k, on]) => {
          if (on) credsToSend[k] = null;
        });
      }

      if (existing) {
        await api.updatePublishTarget(existing.id, {
          name: name.trim(),
          credentials: Object.keys(credsToSend).length > 0 ? credsToSend : undefined,
          config,
          isDefault,
        });
        toast.success('Yayın hedefi güncellendi');
      } else {
        await api.createPublishTarget(siteId, {
          type: catalog.type,
          name: name.trim(),
          credentials: credsToSend,
          config,
          isDefault,
        });
        toast.success('Yayın hedefi eklendi');
      }
      onSaved();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-start sm:items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <Card className="my-4 flex max-h-[95vh] w-full max-w-xl flex-col overflow-hidden bg-popover sm:my-8">
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <BrandIcon type={catalog.type} fallback={catalog.icon} className="mt-0.5 h-8 w-8 shrink-0" />
              <div>
                <h3 className="text-panel-3">
                  {existing ? `${catalog.label} — Düzenle` : `${catalog.label} ekle`}
                </h3>
                <p className="mt-0.5 text-sm text-muted-foreground">{catalog.description}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {guide && (
                <button
                  type="button"
                  onClick={() => setShowGuide(true)}
                  className="inline-flex items-center gap-1 rounded border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground"
                  title="Adım adım rehber"
                >
                  <Activity className="h-3 w-3" /> Rehber
                </button>
              )}
              <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
                <XCircle className="h-5 w-5" />
              </button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 overflow-y-auto flex-1 relative">
          {/* Step-by-step rehber overlay — ilk açılışta otomatik */}
          {showGuide && guide && (
            <div
              className="absolute inset-0 z-10 overflow-y-auto bg-popover p-5 animate-[fadeInUp_320ms_ease-out]"
              style={{ animation: 'fadeInUp 320ms ease-out' }}
            >
              <style>{`@keyframes fadeInUp { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } } @keyframes stepIn { from { opacity: 0; transform: translateX(-12px); } to { opacity: 1; transform: translateX(0); } }`}</style>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <BrandIcon type={catalog.type} fallback={catalog.icon} className="h-7 w-7 shrink-0" />
                  <div>
                    <p className="text-panel-3">{guide.title}</p>
                    <p className="text-xs text-muted-foreground">Adım adım kurulum</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={dismissGuide}
                  className="text-muted-foreground hover:text-foreground text-xs"
                  title="Kapat"
                >
                  <XCircle className="h-5 w-5" />
                </button>
              </div>

              <ol className="space-y-2.5 mb-4">
                {guide.steps.map((step, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-3"
                    style={{
                      animation: `stepIn 360ms ease-out ${i * 80}ms both`,
                    }}
                  >
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded border font-mono text-xs text-muted-foreground">
                      {i + 1}
                    </span>
                    <span className="text-sm leading-relaxed text-foreground/90 pt-0.5">{step}</span>
                  </li>
                ))}
              </ol>

              {guide.tip && (
                <div
                  className="mb-4 rounded-md border border-warning/30 bg-warning/5 p-3 text-xs text-muted-foreground"
                  style={{ animation: `stepIn 360ms ease-out ${guide.steps.length * 80}ms both` }}
                >
                  <strong className="font-medium text-warning">İpucu:</strong> {guide.tip}
                </div>
              )}

              <div className="flex items-center justify-end gap-2">
                <Button variant="outline" size="sm" onClick={dismissGuide}>
                  Atla
                </Button>
                <Button size="sm" variant="secondary" onClick={dismissGuide}>
                  Anladım, devam et →
                </Button>
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-label text-muted-foreground">Hedef adı *</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Production WordPress"
            />
          </div>

          {catalog.fields.length > 0 && (
            <div>
              <h4 className="v-rail mb-2">
                Bağlantı Bilgileri
              </h4>
              {existing && (
                <p className="mb-2 text-xs text-muted-foreground">
                  Mevcut giriş bilgilerini değiştirmek istemiyorsan boş bırak; yalnız doldurduğun alanlar güncellenir.
                </p>
              )}
              <div className="space-y-3">
                {catalog.fields.map((f) => (
                  <div key={f.key}>
                    <FormField
                      field={f}
                      value={cleared[f.key] ? '' : (credentials[f.key] ?? '')}
                      onChange={(v) => updateField(f.key, v)}
                      placeholder={existing ? (cleared[f.key] ? 'Kayıtlı değer silinecek' : '••••••••• (değişmeyecek)') : f.placeholder}
                      disabled={!!cleared[f.key]}
                    />
                    {/* Zorunlu alan silinemez: hedef baglanamaz hale gelirdi */}
                    {existing && !f.required && (
                      <label className="mt-1 inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                        <input
                          type="checkbox"
                          checked={!!cleared[f.key]}
                          onChange={(e) => toggleCleared(f.key, e.target.checked)}
                          className="h-3.5 w-3.5"
                        />
                        Kayıtlı değeri sil
                      </label>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {catalog.configFields.length > 0 && (
            <div>
              <h4 className="v-rail mb-2">
                Yayın Ayarları
              </h4>
              <div className="space-y-3">
                {catalog.configFields.map((f) => (
                  <FormField
                    key={f.key}
                    field={f}
                    value={config[f.key] ?? ''}
                    onChange={(v) => updateConfig(f.key, v)}
                  />
                ))}
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-sm cursor-pointer pt-2 border-t">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              className="h-4 w-4"
            />
            <span>Varsayılan yayın hedefi yap</span>
            <CheckCircle2
              className={`h-4 w-4 ml-auto ${isDefault ? 'text-success' : 'text-muted-foreground/30'}`}
            />
          </label>
        </CardContent>
        <div className="flex shrink-0 justify-end gap-2 border-t px-4 py-4 sm:px-6">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            İptal
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            {saving ? 'Kaydediliyor…' : existing ? 'Güncelle' : 'Ekle'}
          </Button>
        </div>
      </Card>
    </div>
  );
}

function FormField({
  field,
  value,
  onChange,
  placeholder,
  disabled,
}: {
  field: CatalogField;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <div>
      <label className="mb-1.5 block text-label text-muted-foreground">
        {field.label} {field.required && <span className="text-danger">*</span>}
      </label>
      {field.type === 'select' ? (
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground transition-colors focus-visible:border-foreground/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50"
        >
          {(field.options ?? []).map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      ) : field.type === 'textarea' ? (
        <Textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder ?? field.placeholder}
          disabled={disabled}
          rows={4}
          className="font-mono"
        />
      ) : (
        <Input
          type={field.type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder ?? field.placeholder}
          disabled={disabled}
        />
      )}
      {field.hint && (
        <p className="mt-1 text-xs text-muted-foreground">{field.hint}</p>
      )}
    </div>
  );
}

/**
 * Google Search Console bağlama kartı.
 * - GSC olmadan da pipeline çalışır (audit + brain + topic engine plan/GEO/rakip
 *   katmanları + makale üretimi). Sadece "GSC fırsatları" katmanı ve analytics
 *   sekmesindeki günlük snapshot çalışmaz.
 * - Bağlanmak isteyen kullanıcı butona basar → backend OAuth state üretip
 *   Google consent URL döner → kullanıcı Google'da onaylar →
 *   /api/auth/gsc/callback bu sayfaya `?gsc=connected` ile döner.
 */
function GscConnectionCard({ siteId }: { siteId: string }) {
  const search = useSearchParams();
  const [site, setSite] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [properties, setProperties] = useState<Array<{ siteUrl: string; permissionLevel: string | null }> | null>(null);
  const [loadingProps, setLoadingProps] = useState(false);
  const [savingProp, setSavingProp] = useState(false);

  const refresh = async () => {
    try {
      const s = await api.getSite(siteId);
      setSite(s);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadProperties = async () => {
    setLoadingProps(true);
    try {
      const list = await api.listGscProperties(siteId);
      setProperties(list);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoadingProps(false);
    }
  };

  useEffect(() => {
    refresh();
  }, [siteId]);

  useEffect(() => {
    if (site?.gscConnectedAt && properties === null) {
      loadProperties();
    }
  }, [site?.gscConnectedAt]);

  const selectProperty = async (propertyUrl: string) => {
    if (propertyUrl === site?.gscPropertyUrl) return;
    setSavingProp(true);
    try {
      await api.setGscProperty(siteId, propertyUrl);
      toast.success('Property güncellendi');
      refresh();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSavingProp(false);
    }
  };

  // Callback'ten dönüldüyse kullanıcıya bilgi ver, URL'i temizle.
  // 'finish': API oturumu goremedi, kodu park etti — oturumlu istekle tamamla (lib/oauth-connect.ts)
  useEffect(() => {
    const state = search.get('gsc');
    if (state === 'connected') {
      toast.success('Google Search Console bağlandı');
      window.history.replaceState({}, '', siteHref(siteId, 'connections'));
      refresh();
    } else if (state === 'finish') {
      const key = search.get('k') ?? '';
      window.history.replaceState({}, '', siteHref(siteId, 'connections'));
      finishOAuthConnect('gsc', key)
        .then((r) => { if (r) { toast.success('Google Search Console bağlandı'); refresh(); } })
        .catch((err: any) => toast.error(err.message));
    } else if (state === 'error') {
      toast.error(oauthCallbackErrorText('gsc', search.get('gscerror')));
      window.history.replaceState({}, '', siteHref(siteId, 'connections'));
    }
  }, [search, siteId]);

  const connect = async () => {
    setBusy(true);
    try {
      const { url } = await api.getGscAuthUrl(siteId);
      window.location.href = url;
    } catch (err: any) {
      toast.error(err.message);
      setBusy(false);
    }
  };

  const disconnect = async () => {
    if (!confirm('Google Search Console bağlantısını kesmek istediğine emin misin? Analytics verisi durdurulur.')) return;
    setBusy(true);
    try {
      await api.disconnectGsc(siteId);
      toast.success('GSC bağlantısı kesildi');
      refresh();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const connected = !!site?.gscConnectedAt;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-border text-muted-foreground" aria-hidden>
              <BarChart3 className="h-[18px] w-[18px]" />
            </span>
            <div className="min-w-0">
              <h2 className="text-panel-3">Google Search Console</h2>
              <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
                Konu önerilerine gerçek arama verisini katar ve Performans sekmesini açar. İsteğe bağlı; bağlamasan da RanksUp çalışır.
                Not: Search Console AI cevaplarında görünüp görünmediğini ve tıklamayı nerede kaybettiğini söyleyemez — RanksUp bunu AI asistanlarına (ChatGPT, Gemini, Claude, Perplexity; Profesyonel ve üstü planlarda ayrıca Grok ve DeepSeek) doğrudan sorarak ölçer; GSC bunun yanına Google'daki gerçek tıklamayı koyar (markalı/markasız ayrımıyla).
              </p>
            </div>
          </div>
          {!loading && (
            <Badge variant={connected ? ('success' as any) : ('outline' as any)}>
              {connected ? 'Bağlı' : 'Bağlı değil'}
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-10 w-full" />
        ) : connected ? (
          <div className="space-y-3">
            <div className="space-y-2">
              <div className="v-rail">
                Seçili mülk
              </div>
              {loadingProps ? (
                <Skeleton className="h-9 w-full" />
              ) : properties && properties.length > 0 ? (
                <select
                  value={site.gscPropertyUrl ?? ''}
                  onChange={(e) => selectProperty(e.target.value)}
                  disabled={savingProp}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground transition-colors focus-visible:border-foreground/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {!site.gscPropertyUrl && <option value="">— Property seç —</option>}
                  {properties.map((p) => (
                    <option key={p.siteUrl} value={p.siteUrl}>
                      {p.siteUrl}{p.permissionLevel ? ` · ${p.permissionLevel}` : ''}
                    </option>
                  ))}
                </select>
              ) : properties && properties.length === 0 ? (
                <p className="text-xs text-danger">
                  Bu Google hesabı GSC'de hiçbir property'e erişim sahibi değil.
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">Yükleniyor…</p>
              )}
              <div className="v-rail">
                Bağlandı: {new Date(site.gscConnectedAt).toLocaleString(bicimDili())}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={loadProperties} disabled={loadingProps || savingProp}>
                Listeyi Yenile
              </Button>
              <Button size="sm" variant="outline" onClick={disconnect} disabled={busy}>
                <Unlink className="h-4 w-4 mr-2" />
                {busy ? 'İşlem devam ediyor…' : 'Bağlantıyı Kes'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 flex-wrap text-sm">
            <p className="text-muted-foreground">
              Sitenin Google Search Console hesabını bağla; RanksUp <strong>{site?.url}</strong> property'sinin
              tıklama, gösterim ve sıralama verisini çeker.
            </p>
            <Button variant="outline" onClick={connect} disabled={busy}>
              <Link2 className="h-4 w-4 mr-2" />
              {busy ? 'Yönlendiriliyor…' : 'Google ile Bağla'}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * Google Analytics 4 baglama karti — GSC ile ayni pattern.
 * Opsiyonel: bagli degilse pipeline calisiyor, bagliysa bounce/conversion
 * verisi topic engine ranker'ina sinyal olarak girer.
 */
function Ga4ConnectionCard({ siteId }: { siteId: string }) {
  const search = useSearchParams();
  const [site, setSite] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [properties, setProperties] = useState<Array<{ propertyId: string; displayName: string; accountName: string }> | null>(null);
  const [loadingProps, setLoadingProps] = useState(false);
  const [savingProp, setSavingProp] = useState(false);

  const refresh = async () => {
    try {
      const s = await api.getSite(siteId);
      setSite(s);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadProperties = async () => {
    setLoadingProps(true);
    try {
      const list = await api.listGaProperties(siteId);
      setProperties(list);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoadingProps(false);
    }
  };

  useEffect(() => {
    refresh();
  }, [siteId]);

  useEffect(() => {
    if (site?.gaConnectedAt && properties === null) {
      loadProperties();
    }
  }, [site?.gaConnectedAt]);

  const selectProperty = async (propertyId: string) => {
    if (propertyId === site?.gaPropertyId) return;
    setSavingProp(true);
    try {
      await api.setGaProperty(siteId, propertyId);
      toast.success('Property güncellendi');
      refresh();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSavingProp(false);
    }
  };

  useEffect(() => {
    const state = search.get('ga');
    if (state === 'connected') {
      toast.success('Google Analytics bağlandı');
      window.history.replaceState({}, '', siteHref(siteId, 'connections'));
      refresh();
    } else if (state === 'finish') {
      const key = search.get('k') ?? '';
      window.history.replaceState({}, '', siteHref(siteId, 'connections'));
      finishOAuthConnect('ga', key)
        .then((r) => { if (r) { toast.success('Google Analytics bağlandı'); refresh(); } })
        .catch((err: any) => toast.error(err.message));
    } else if (state === 'error') {
      toast.error(oauthCallbackErrorText('ga', search.get('gaerror')));
      window.history.replaceState({}, '', siteHref(siteId, 'connections'));
    }
  }, [search, siteId]);

  const connect = async () => {
    setBusy(true);
    try {
      const { url } = await api.getGaAuthUrl(siteId);
      window.location.href = url;
    } catch (err: any) {
      toast.error(err.message);
      setBusy(false);
    }
  };

  const disconnect = async () => {
    if (!confirm('Google Analytics bağlantısını kesmek istediğine emin misin?')) return;
    setBusy(true);
    try {
      await api.disconnectGa(siteId);
      toast.success('GA bağlantısı kesildi');
      refresh();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const connected = !!site?.gaConnectedAt;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-border text-muted-foreground" aria-hidden>
              <Activity className="h-[18px] w-[18px]" />
            </span>
            <div className="min-w-0">
              <h2 className="text-panel-3">Google Analytics</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Hemen çıkma oranı, oturum süresi ve dönüşüm verisi konu önerilerini iyileştirir. İsteğe bağlı.
              </p>
            </div>
          </div>
          {!loading && (
            <Badge variant={connected ? ('success' as any) : ('outline' as any)}>
              {connected ? 'Bağlı' : 'Bağlı değil'}
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-10 w-full" />
        ) : connected ? (
          <div className="space-y-3">
            <div className="space-y-2">
              <div className="v-rail">
                Seçili mülk
              </div>
              {loadingProps ? (
                <Skeleton className="h-9 w-full" />
              ) : properties && properties.length > 0 ? (
                <select
                  value={site.gaPropertyId ?? ''}
                  onChange={(e) => selectProperty(e.target.value)}
                  disabled={savingProp}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground transition-colors focus-visible:border-foreground/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {!site.gaPropertyId && <option value="">— Property seç —</option>}
                  {properties.map((p) => (
                    <option key={p.propertyId} value={p.propertyId}>
                      {p.displayName} · {p.accountName} ({p.propertyId})
                    </option>
                  ))}
                </select>
              ) : properties && properties.length === 0 ? (
                <p className="text-xs text-danger">
                  Bu Google hesabı GA4'te hiçbir property'e erişim sahibi değil.
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">Yükleniyor…</p>
              )}
              <div className="v-rail">
                Bağlandı: {new Date(site.gaConnectedAt).toLocaleString(bicimDili())}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={loadProperties} disabled={loadingProps || savingProp}>
                Listeyi Yenile
              </Button>
              <Button size="sm" variant="outline" onClick={disconnect} disabled={busy}>
                <Unlink className="h-4 w-4 mr-2" />
                {busy ? 'İşlem devam ediyor…' : 'Bağlantıyı Kes'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 flex-wrap text-sm">
            <p className="text-muted-foreground">
              Sitenin GA4 property'sini bağla; RanksUp bounce/oturum/conversion verisini çeker, makale önerisinde kullanır.
            </p>
            <Button variant="outline" onClick={connect} disabled={busy}>
              <Link2 className="h-4 w-4 mr-2" />
              {busy ? 'Yönlendiriliyor…' : 'Google ile Bağla'}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * Reklam Hesapları (Google Ads + Meta Ads) — Ayarlar > Entegrasyonlar altına taşındı.
 * Ads Lab paneli artık bu kartı tekrar göstermiyor — kullanıcı tek bir yerden hepsini yönetir.
 */
function AdsAccountsCard({ siteId }: { siteId: string }) {
  const [site, setSite] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [conn, setConn] = useState<{ google: boolean; meta: boolean }>({ google: false, meta: false });

  const refresh = async () => {
    try {
      const [s, c] = await Promise.all([
        api.getSite(siteId),
        api.getAdsConnections(siteId).catch(() => ({ google: false, meta: false })),
      ]);
      setSite(s);
      setConn(c as any);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { refresh(); }, [siteId]);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-panel-3">Reklam Hesapları</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Google Ads + Meta Ads — tek tıkla bağla, otomatik kampanya yönetimi için kullanılır.
              <br />
              Bu hesaplar bağlandığında <strong>Ads Lab</strong> sekmesindeki kampanya wizard'ı aktif olur.
            </p>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {loading || !site ? (
          <Skeleton className="h-24 w-full" />
        ) : (
          <>
            <GoogleAdsOAuthCard site={site} connected={conn.google} onChanged={refresh} />
            <MetaAdsOAuthCard site={site} connected={conn.meta} onChanged={refresh} />
          </>
        )}
      </CardContent>
    </Card>
  );
}

