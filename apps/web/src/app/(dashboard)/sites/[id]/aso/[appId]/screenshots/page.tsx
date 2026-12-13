'use client';

import { use, useEffect, useRef, useState } from 'react';
import { bicimDili } from '@/lib/ceviri/durum';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useSiteContext } from '../../../site-context';
import { api } from '@/lib/api';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusBanner } from '@/components/ui/status-banner';
import { FilterChip } from '@/components/ui/filter-chip';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  ArrowLeft, Sparkles, Download, Image as ImageIcon, Type, Palette,
  Smartphone, RotateCw, Loader2, Upload, Trash2, Copy, Eye,
  Star, AlertCircle, CheckCircle2, Wand2, ChevronDown,
} from 'lucide-react';
import { PHONE_FRAMES, FRAME_STYLE_OPTIONS } from './phone-frames';
import { TEMPLATES } from './templates';
import { PANORAMA_THEMES, computeSlotDecorations, type Decoration } from './panorama-themes';
import { GuardIssues } from '../../_components/guard-issues';
import { APP_STORE_LIMITS, GOOGLE_PLAY_LIMITS } from '../../_components/store-limits';
import type { GuardIssue } from '../../_components/types';
import type Konva from 'konva';

// Tüm Konva component'leri tek dynamic import ile (proper Next.js + react-konva pattern)
const ScreenshotStage = dynamic(
  () => import('./screenshot-stage').then(m => m.ScreenshotStage),
  { ssr: false, loading: () => <div className="bg-muted/40 rounded animate-pulse" style={{ width: 320, height: 692 }} /> }
);

// Boyutlar Apple "Screenshot specifications" + asc CLI katalogu ile ayni:
// 6.9" grubu 1320×2868 / 1290×2796, iPad 13" 2064×2752 / 2048×2732.
const PRESETS = [
  { id: 'ios-69', label: 'iPhone 6.9" (iOS)', width: 1320, height: 2868, store: 'IOS' as const },
  { id: 'ios-67', label: 'iPhone 6.7" (iOS)', width: 1290, height: 2796, store: 'IOS' as const },
  { id: 'ios-65', label: 'iPhone 6.5" (iOS)', width: 1242, height: 2688, store: 'IOS' as const },
  { id: 'android-phone', label: 'Android Phone', width: 1080, height: 1920, store: 'ANDROID' as const },
  { id: 'ipad-13', label: 'iPad 13" (M4)', width: 2064, height: 2752, store: 'IOS' as const },
  { id: 'ipad', label: 'iPad Pro 12.9"', width: 2048, height: 2732, store: 'IOS' as const },
];

// shots.so'da olan 15 Google Font seçeneği — Konva PNG export için tarayıcıya yüklenmesi şart.
const FONT_FAMILIES = [
  { id: 'Inter',        label: 'Inter (default)' },
  { id: 'Poppins',      label: 'Poppins' },
  { id: 'Montserrat',   label: 'Montserrat' },
  { id: 'Roboto',       label: 'Roboto' },
  { id: 'Open Sans',    label: 'Open Sans' },
  { id: 'Lato',         label: 'Lato' },
  { id: 'Raleway',      label: 'Raleway' },
  { id: 'Nunito',       label: 'Nunito' },
  { id: 'Oswald',       label: 'Oswald (condensed)' },
  { id: 'Bebas Neue',   label: 'Bebas Neue (display)' },
  { id: 'Playfair Display', label: 'Playfair Display (serif)' },
  { id: 'Merriweather', label: 'Merriweather (serif)' },
  { id: 'DM Sans',      label: 'DM Sans' },
  { id: 'Space Grotesk', label: 'Space Grotesk' },
  { id: 'Manrope',      label: 'Manrope' },
];

interface SlotState {
  index: number;
  background: { type: 'gradient' | 'solid' | 'image'; value: string; image?: HTMLImageElement };
  bgOverlay?: 'none' | 'dark' | 'light' | 'top-fade' | 'bottom-fade';
  hook: string;
  subtitle: string;
  hookFontSize: number;
  textColor: string;
  textPosition: 'top' | 'bottom';
  textAlign?: 'left' | 'center' | 'right';
  phoneFrameId: string;
  phoneFrameStyle?: 'solid' | 'glass' | 'outline';
  phoneTilt: number;
  phoneScale: number;
  phoneLayout?: 'single' | 'duo' | 'trio';
  phoneVerticalAlign?: 'top' | 'center' | 'bottom';
  // Gölge yoğunlukları (0-100) — ScreenshotStage SlotData ile aynı alanlar;
  // tipte eksik oldukları için kaydırıcılar derlenmiyordu
  phoneShadow?: number;
  textShadow?: number;
  // Reflection (shots.so polish)
  phoneReflection?: boolean;
  phoneReflectionOpacity?: number;
  // Typography
  fontFamily?: string;
  textGradient?: { from: string; to: string };
  screenshot?: HTMLImageElement;
  screenshotUrl?: string;
  screenshot2?: HTMLImageElement;
  screenshot2Url?: string;
  screenshot3?: HTMLImageElement;
  screenshot3Url?: string;
  // Hand-photo bg seçildi mi — true ise üst-üste telefon olmaması için phoneScale=0 ve
  // screenshot upload edilince AI multimodal ile içine yerleştirilir.
  backgroundIsHand?: boolean;
  // Panorama temasından üretilmiş dekoratif şekiller. Slot sınırlarını aşan şekiller
  // komşu slotlarda da yarım yarım görünür → birleşik tasarım hissi.
  decorations?: Decoration[];
}

function makeSlot(i: number): SlotState {
  return {
    index: i,
    background: { type: 'gradient', value: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)' },
    bgOverlay: 'none',
    hook: '',
    subtitle: '',
    hookFontSize: 110,
    textColor: '#ffffff',
    textPosition: 'top',
    textAlign: 'center',
    phoneFrameId: 'iphone-15-pro-black',
    phoneTilt: 0,
    phoneScale: 0.7,
    phoneLayout: 'single',
    phoneVerticalAlign: 'center',
    backgroundIsHand: false,
  };
}

// Layout presets — Hero (text top + single phone), Showcase (2 phones), Comparison (3 phones)
const LAYOUT_PRESETS = [
  {
    id: 'hero',
    name: 'Hero',
    description: 'Tek telefon ortada, üstte hook',
    config: { phoneLayout: 'single' as const, textPosition: 'top' as const, phoneVerticalAlign: 'center' as const, phoneScale: 0.75, phoneTilt: 0 },
  },
  {
    id: 'showcase',
    name: 'Showcase',
    description: '2 telefon yan yana',
    config: { phoneLayout: 'duo' as const, textPosition: 'top' as const, phoneVerticalAlign: 'center' as const, phoneScale: 0.7, phoneTilt: 0 },
  },
  {
    id: 'comparison',
    name: 'Comparison',
    description: '3 telefon kademeli',
    config: { phoneLayout: 'trio' as const, textPosition: 'top' as const, phoneVerticalAlign: 'center' as const, phoneScale: 0.75, phoneTilt: 0 },
  },
  {
    id: 'tilted-right',
    name: 'Tilted Right',
    description: 'Sağa eğik tek telefon',
    config: { phoneLayout: 'single' as const, textPosition: 'top' as const, phoneVerticalAlign: 'bottom' as const, phoneScale: 0.85, phoneTilt: 12 },
  },
  {
    id: 'tilted-left',
    name: 'Tilted Left',
    description: 'Sola eğik tek telefon',
    config: { phoneLayout: 'single' as const, textPosition: 'top' as const, phoneVerticalAlign: 'bottom' as const, phoneScale: 0.85, phoneTilt: -12 },
  },
  {
    id: 'phone-top',
    name: 'Phone Top',
    description: 'Telefon üstte, yazı altta',
    config: { phoneLayout: 'single' as const, textPosition: 'bottom' as const, phoneVerticalAlign: 'top' as const, phoneScale: 0.7, phoneTilt: 0 },
  },
];

// 10 slot için kanıtlanmış sıralama — App Store top app'lerinde yaygın akış:
// hero (intro) → tilted variations (feature highlight) → multi-phone (depth) → variety
const AUTO_LAYOUT_PATTERN = [
  'hero', 'tilted-right', 'showcase', 'tilted-left', 'phone-top',
  'hero', 'comparison', 'tilted-right', 'tilted-left', 'showcase',
];

// Panorama için: tüm telefonlar dikey ortada (kayıklık yok), sadece tilt + scale + sayı değişir.
// Hareket hissini scale/tilt verir, vertical baseline sabit kalır.
type PanoramaSlotLayout = {
  phoneLayout: 'single' | 'duo' | 'trio';
  phoneTilt: number;
  phoneScale: number;
  phoneVerticalAlign: 'top' | 'center' | 'bottom';
  textPosition: 'top' | 'bottom';
};
const PANORAMA_LAYOUT_PATTERN: PanoramaSlotLayout[] = [
  { phoneLayout: 'single', phoneTilt: -8,  phoneScale: 0.78, phoneVerticalAlign: 'center', textPosition: 'top' },
  { phoneLayout: 'single', phoneTilt: 12,  phoneScale: 0.72, phoneVerticalAlign: 'center', textPosition: 'top' },
  { phoneLayout: 'duo',    phoneTilt: 0,   phoneScale: 0.68, phoneVerticalAlign: 'center', textPosition: 'top' },
  { phoneLayout: 'single', phoneTilt: -12, phoneScale: 0.78, phoneVerticalAlign: 'center', textPosition: 'top' },
  { phoneLayout: 'single', phoneTilt: 0,   phoneScale: 0.82, phoneVerticalAlign: 'center', textPosition: 'top' },
  { phoneLayout: 'single', phoneTilt: 8,   phoneScale: 0.74, phoneVerticalAlign: 'center', textPosition: 'top' },
  { phoneLayout: 'trio',   phoneTilt: 0,   phoneScale: 0.58, phoneVerticalAlign: 'center', textPosition: 'top' },
  { phoneLayout: 'single', phoneTilt: -15, phoneScale: 0.78, phoneVerticalAlign: 'center', textPosition: 'top' },
  { phoneLayout: 'single', phoneTilt: 14,  phoneScale: 0.72, phoneVerticalAlign: 'center', textPosition: 'top' },
  { phoneLayout: 'single', phoneTilt: 0,   phoneScale: 0.85, phoneVerticalAlign: 'center', textPosition: 'top' },
];

// Panorama theme preview — temsili 1 slot'luk mini SVG, ilk 6 shape'i gösterir.
function PanoramaPreview({ theme }: { theme: typeof PANORAMA_THEMES[number] }) {
  const W = 100, H = 178;
  // Tema'nın orta slot'una düşen shape'leri al (vx 400-600 → slot ~5)
  const sample = theme.shapes
    .filter(s => s.vx >= 350 && s.vx <= 650)
    .slice(0, 6);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 w-full h-full" preserveAspectRatio="xMidYMid slice">
      {sample.map((s, i) => {
        const cx = ((s.vx - 400) / 200) * W;        // 400-600 range → 0-W
        const cy = (s.vy / 100) * H;
        const size = (s.vsize / 100) * W * 0.6;     // hafif küçültülmüş
        if (s.type === 'circle') return <circle key={i} cx={cx} cy={cy} r={size} fill={s.fill} opacity={s.opacity ?? 1} />;
        if (s.type === 'ring')   return <circle key={i} cx={cx} cy={cy} r={size} fill="none" stroke={s.stroke ?? s.fill} strokeWidth={(s.strokeWidth ?? 4) / 4} opacity={s.opacity ?? 1} />;
        if (s.type === 'triangle') {
          const pts = [
            [cx, cy - size],
            [cx + size * 0.866, cy + size * 0.5],
            [cx - size * 0.866, cy + size * 0.5],
          ].map(p => p.join(',')).join(' ');
          return <polygon key={i} points={pts} fill={s.fill} opacity={s.opacity ?? 1} transform={`rotate(${s.rotation ?? 0} ${cx} ${cy})`} />;
        }
        return null;
      })}
    </svg>
  );
}

// AI suggestion alanı — label + value + char counter + tek-tık kopyala.
function SuggestionField({ label, value, limit, multiline }: {
  label: string; value: string; limit: number; multiline?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  // Mağazalar karakter sayar: emoji gibi çift birimli karakter 2 sayılmasın
  const len = [...value].length;
  const overLimit = len > limit;
  const handleCopy = () => {
    navigator.clipboard.writeText(value).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <div className="rounded-md border bg-background p-2.5">
      <div className="flex items-center justify-between mb-1">
        <div className="text-label flex items-center gap-1.5">
          {label}
          <span className={`text-label font-normal ${overLimit ? 'text-danger' : 'text-muted-foreground'}`}>
            ({len}/{limit})
          </span>
        </div>
        <button
          onClick={handleCopy}
          className={`text-label px-2 py-0.5 rounded border transition-colors flex items-center gap-1 ${
            copied ? 'border-success text-success bg-success/10' : 'border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground'
          }`}
        >
          {copied ? <><CheckCircle2 className="h-3 w-3" /> Kopyalandı</> : <><Copy className="h-3 w-3" /> Kopyala</>}
        </button>
      </div>
      {multiline ? (
        <textarea
          readOnly
          value={value}
          onFocus={e => e.target.select()}
          className="w-full text-label leading-relaxed bg-transparent resize-none max-h-32 outline-none cursor-text"
          rows={Math.min(6, value.split('\n').length + 1)}
        />
      ) : (
        <input
          readOnly
          value={value}
          onFocus={e => e.target.select()}
          className="w-full text-label bg-transparent outline-none cursor-text"
        />
      )}
    </div>
  );
}

// Layout preset preview — config'e göre minik SVG mockup. Telefon, yazı bloğu pozisyonu görünür.
// Önizleme tüm hizalama kombinasyonlarını çizebilmeli — preset literal'lerinin
// birleşimi değil (o birleşim 'top'+'top' durumunu 'never' yapıyordu)
type LayoutConfig = {
  phoneLayout: 'single' | 'duo' | 'trio';
  textPosition: 'top' | 'bottom';
  phoneVerticalAlign: 'top' | 'center' | 'bottom';
  phoneScale: number;
  phoneTilt: number;
};

function LayoutPreview({ config }: { config: LayoutConfig }) {
  const W = 60, H = 100;
  const textY = config.textPosition === 'top' ? 6 : H - 16;

  const phoneCount = config.phoneLayout === 'single' ? 1 : config.phoneLayout === 'duo' ? 2 : 3;
  const baseW = config.phoneLayout === 'single' ? 22 : config.phoneLayout === 'duo' ? 16 : 13;
  const baseH = baseW * 2.05;
  const scaleMul = Math.min(config.phoneScale / 0.75, 1.15);
  const phoneW = baseW * scaleMul;
  const phoneH = baseH * scaleMul;

  // phoneCenterY hesabı — gerçek render'a yakın
  let phoneCenterY: number;
  if (config.textPosition === 'top') {
    const top = 22, bottom = H - 6;
    phoneCenterY = config.phoneVerticalAlign === 'top' ? top + (bottom - top) * 0.3
                 : config.phoneVerticalAlign === 'bottom' ? top + (bottom - top) * 0.7
                 : (top + bottom) / 2;
  } else {
    const top = 6, bottom = H - 22;
    phoneCenterY = config.phoneVerticalAlign === 'top' ? top + (bottom - top) * 0.3
                 : config.phoneVerticalAlign === 'bottom' ? top + (bottom - top) * 0.7
                 : (top + bottom) / 2;
  }

  const phones: Array<{ cx: number; cy: number; tilt: number; w: number; h: number; opacity: number }> = [];
  if (phoneCount === 1) {
    phones.push({ cx: W / 2, cy: phoneCenterY, tilt: config.phoneTilt, w: phoneW, h: phoneH, opacity: 1 });
  } else if (phoneCount === 2) {
    phones.push({ cx: W / 2 - 10, cy: phoneCenterY, tilt: config.phoneTilt - 8, w: phoneW * 0.9, h: phoneH * 0.9, opacity: 1 });
    phones.push({ cx: W / 2 + 10, cy: phoneCenterY + 3, tilt: config.phoneTilt + 8, w: phoneW * 0.9, h: phoneH * 0.9, opacity: 1 });
  } else {
    phones.push({ cx: W / 2 - 14, cy: phoneCenterY + 4, tilt: config.phoneTilt - 12, w: phoneW * 0.78, h: phoneH * 0.78, opacity: 0.7 });
    phones.push({ cx: W / 2,      cy: phoneCenterY,     tilt: config.phoneTilt,       w: phoneW,        h: phoneH,        opacity: 1 });
    phones.push({ cx: W / 2 + 14, cy: phoneCenterY + 4, tilt: config.phoneTilt + 12, w: phoneW * 0.78, h: phoneH * 0.78, opacity: 0.7 });
  }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto rounded" preserveAspectRatio="xMidYMid meet">
      {/* canvas bg */}
      <rect width={W} height={H} className="fill-muted" rx={2} />
      {/* text bars */}
      <rect x={8} y={textY} width={44} height={3} rx={1} className="fill-foreground" opacity={0.55} />
      <rect x={8} y={textY + 5} width={32} height={2} rx={1} className="fill-foreground" opacity={0.3} />
      {/* phones */}
      {phones.map((p, i) => (
        <g key={i} transform={`rotate(${p.tilt} ${p.cx} ${p.cy})`} opacity={p.opacity}>
          <rect
            x={p.cx - p.w / 2} y={p.cy - p.h / 2}
            width={p.w} height={p.h}
            rx={2.2}
            className="fill-background stroke-foreground"
            strokeOpacity={0.7}
            strokeWidth={0.6}
          />
          <rect
            x={p.cx - p.w / 2 + 1} y={p.cy - p.h / 2 + 1.5}
            width={p.w - 2} height={p.h - 3}
            rx={1.5}
            className="fill-foreground"
            opacity={0.28}
          />
        </g>
      ))}
    </svg>
  );
}

const GRADIENTS = [
  'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
  'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
  'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
  'linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)',
  'linear-gradient(135deg, #fa709a 0%, #fee140 100%)',
  'linear-gradient(135deg, #30cfd0 0%, #330867 100%)',
  'linear-gradient(135deg, #a8edea 0%, #fed6e3 100%)',
  'linear-gradient(135deg, #ff9a9e 0%, #fecfef 100%)',
  'linear-gradient(135deg, #1e3c72 0%, #2a5298 100%)',
  'linear-gradient(135deg, #232526 0%, #414345 100%)',
  'linear-gradient(135deg, #ffecd2 0%, #fcb69f 100%)',
  'linear-gradient(135deg, #ff0844 0%, #ffb199 100%)',
];

const SOLID_COLORS = [
  { name: 'Red (Media Markt)', value: '#E20613' },
  { name: 'Orange', value: '#FF6B00' },
  { name: 'Yellow', value: '#FFC700' },
  { name: 'Green', value: '#00A859' },
  { name: 'Cyan', value: '#00BCD4' },
  { name: 'Blue', value: '#1976D2' },
  { name: 'Indigo', value: '#3F51B5' },
  { name: 'Purple', value: '#7B1FA2' },
  { name: 'Pink', value: '#E91E63' },
  { name: 'Black', value: '#0a0a0a' },
  { name: 'White', value: '#ffffff' },
  { name: 'LuviHost Brand', value: '#6c5ce7' },
];

/** AI arka plan stilleri — API anahtarlari Ingilizce, ekranda Turkce */
const BG_STYLE_LABEL: Record<'gradient' | 'mesh' | 'minimalist' | 'bold' | 'illustrative', string> = {
  gradient: 'Renk geçişi',
  mesh: 'Yumuşak doku',
  minimalist: 'Sade',
  bold: 'Canlı',
  illustrative: 'Çizim',
};

export default function ScreenshotStudioPage({ params }: { params: Promise<{ id: string; appId: string }> }) {
  const { id: siteId, appId } = use(params);
  const { site } = useSiteContext();

  const [app, setApp] = useState<any>(null);
  const [appLoading, setAppLoading] = useState(true);

  const [presetId, setPresetId] = useState<string>('ios-67');
  const preset = PRESETS.find(p => p.id === presetId)!;
  // Slot sayısı: 5 (App Store typical), 8 (Play Store max), 10 (Apple max)
  const [slotCount, setSlotCount] = useState<5 | 8 | 10>(5);
  const [slots, setSlots] = useState<SlotState[]>(() => Array.from({ length: 5 }, (_, i) => makeSlot(i)));
  const [activeSlot, setActiveSlot] = useState(0);
  const slot = slots[activeSlot] ?? slots[0];

  const [generatingBg, setGeneratingBg] = useState(false);
  const [generatingCaptions, setGeneratingCaptions] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [bulkExporting, setBulkExporting] = useState(false);
  const [bulkExportingAllPresets, setBulkExportingAllPresets] = useState(false);
  const [bulkExportProgress, setBulkExportProgress] = useState<{ current: number; total: number; label: string } | null>(null);

  const [sidebar, setSidebar] = useState<'ai' | 'templates' | 'layout' | 'phone' | 'background' | 'text'>('ai');

  // Panorama slot pattern — toplamı slotCount olan grup boyutları array'i.
  // Örn (slotCount=5): [5] = tek panorama, [2,1,1,1] = ikili+tekli karma.
  const [panoramaPattern, setPanoramaPattern] = useState<number[]>([5]);
  const [customPatternInput, setCustomPatternInput] = useState<string>('');
  // Son uygulanan panorama teması — pattern/slotCount değişince otomatik re-apply için.
  const [lastAppliedTheme, setLastAppliedTheme] = useState<string | null>(null);
  // applyPanoramaTheme'ı ref'le tutuyoruz ki useEffect içinden stale closure olmadan çağrılabilsin.
  const applyPanoramaThemeRef = useRef<((id: string) => void) | null>(null);

  // Google Fonts yükle — Konva canvas font'un DOM'da yüklü olmasını şart koşar.
  // Tek bir <link> tag ile tüm seçenekleri preload eder; tekrar bağlanmasın diye id ile guard.
  useEffect(() => {
    const id = 'aso-google-fonts';
    if (document.getElementById(id)) return;
    const families = FONT_FAMILIES.map(f => `family=${encodeURIComponent(f.id)}:wght@400;600;700;800`).join('&');
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?${families}&display=swap`;
    document.head.appendChild(link);
  }, []);

  // Slot sayısı değişince slots array'i yeniden boyutlandır (mevcut slot verileri korunur)
  // ve default pattern'i [slotCount] yap (tek büyük panorama).
  useEffect(() => {
    setSlots(prev => {
      if (prev.length === slotCount) return prev;
      if (prev.length > slotCount) return prev.slice(0, slotCount);
      const extras = Array.from({ length: slotCount - prev.length }, (_, i) => makeSlot(prev.length + i));
      return [...prev, ...extras];
    });
    setPanoramaPattern(p => {
      const sum = p.reduce((a, b) => a + b, 0);
      return sum === slotCount ? p : [slotCount];
    });
    setActiveSlot(a => Math.min(a, slotCount - 1));
  }, [slotCount]);

  // Store preview modal
  const [showPreview, setShowPreview] = useState(false);
  const [previewStore, setPreviewStore] = useState<'IOS' | 'ANDROID'>('IOS');
  const [audit, setAudit] = useState<{ findings: Array<{ severity: string; store: string; field: string; label: string; current: any; message?: string; recommendation?: string }>; score?: number } | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  // Öneri hangi mağaza için üretildiyse onunla saklanır: önizlemede mağaza değişince
  // iOS önerisi Android alanlarında (ya da tersi) gösterilmesin.
  const [aiSuggestion, setAiSuggestion] = useState<{ store: 'IOS' | 'ANDROID'; title?: string; subtitle?: string; description?: string; keywordField?: string; issues?: GuardIssue[] } | null>(null);

  // AI screenshot library — daha önce üretilmiş background'lar
  const [library, setLibrary] = useState<Array<{ filename: string; url: string; timestamp: number; type: 'standard' | 'hand' }>>([]);
  const [libraryLoading, setLibraryLoading] = useState(false);

  const stageRef = useRef<Konva.Stage>(null);

  const loadLibrary = async () => {
    setLibraryLoading(true);
    try {
      const r = await api.request<{ items: typeof library }>(`/sites/${siteId}/aso/apps/${appId}/screenshots/library`);
      setLibrary(r.items);
    } catch {
      // silent — first time has no items
    } finally {
      setLibraryLoading(false);
    }
  };

  const applyLibraryItem = (item: { url: string; type: 'standard' | 'hand' }) => {
    const fullUrl = process.env.NEXT_PUBLIC_API_URL ? `${process.env.NEXT_PUBLIC_API_URL}${item.url}` : item.url;
    const isHand = item.type === 'hand';
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      updateSlot({
        background: { type: 'image', value: fullUrl, image: img },
        phoneScale: isHand ? 0 : (slot.phoneScale === 0 ? 0.7 : slot.phoneScale),
        backgroundIsHand: isHand,
        decorations: undefined,
      });
    };
    img.onerror = () => toast.error('Image yüklenemedi');
    img.src = fullUrl;
  };

  const deleteLibraryItem = async (filename: string) => {
    if (!confirm('Bu üretimi silmek istediğine emin misin?')) return;
    try {
      await api.request(`/sites/${siteId}/aso/apps/${appId}/screenshots/library/${encodeURIComponent(filename)}`, { method: 'DELETE' });
      setLibrary(prev => prev.filter(i => i.filename !== filename));
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  // Auto-load library on AI tab open
  useEffect(() => {
    if (sidebar !== 'ai') return;
    loadLibrary();
  }, [sidebar, appId]);

  // Load app
  useEffect(() => {
    api.request<any>(`/sites/${siteId}/aso/apps/${appId}`)
      .then(setApp)
      .catch(err => toast.error(err.message))
      .finally(() => setAppLoading(false));
  }, [siteId, appId]);

  const updateSlot = (patch: Partial<SlotState>) => {
    setSlots(prev => prev.map((s, i) => i === activeSlot ? { ...s, ...patch } : s));
  };

  const updateAllSlots = (patch: Partial<SlotState>) => {
    setSlots(prev => prev.map(s => ({ ...s, ...patch })));
  };

  // 10 slot için AUTO_LAYOUT_PATTERN'a göre her slota farklı preset uygular.
  // App Store'da yaygın akış: hero → tilted → multi-phone → variety. Token harcamaz, anlık.
  const applyAutoLayout = () => {
    setSlots(prev => prev.map((s, i) => {
      const presetId = AUTO_LAYOUT_PATTERN[i % AUTO_LAYOUT_PATTERN.length];
      const lp = LAYOUT_PRESETS.find(p => p.id === presetId);
      return lp ? { ...s, ...lp.config } : s;
    }));
  };

  // panoramaPattern'a göre slot'un hangi gruba ait olduğunu hesaplar.
  // Örn: pattern=[2,1,3,1,3], slot 4 → groupIndex=2 (3'lü grup), slotInGroup=1, groupSize=3
  const getSlotGroupInfo = (pattern: number[], slotIndex: number) => {
    let cumSum = 0;
    for (let g = 0; g < pattern.length; g++) {
      const size = pattern[g];
      if (slotIndex < cumSum + size) {
        return { groupIndex: g, slotInGroup: slotIndex - cumSum, groupSize: size };
      }
      cumSum += size;
    }
    return { groupIndex: 0, slotInGroup: 0, groupSize: 10 };
  };

  // PANORAMA: hazır temayı {slotCount} slota uygular. panoramaPattern'a göre grupla.
  // Her grup kendi içinde sıkıştırılmış mini panorama, gruplar arası rotation farkı var.
  // Dekoratif şekiller grup içinde slot sınırını aşar, grup sınırını aşmaz.
  const applyPanoramaTheme = (themeId: string) => {
    const theme = PANORAMA_THEMES.find(t => t.id === themeId);
    if (!theme) return;
    setLastAppliedTheme(themeId);  // pattern/slotCount değişince otomatik re-apply için
    setSlots(prev => prev.map((s, i) => {
      const { groupIndex, slotInGroup, groupSize } = getSlotGroupInfo(panoramaPattern, i);
      return {
        ...s,
        background: { type: theme.bgType, value: theme.bg },
        backgroundIsHand: false,
        decorations: computeSlotDecorations(theme, slotInGroup, groupSize, groupIndex, preset.width, preset.height, panoramaPattern.length),
        ...PANORAMA_LAYOUT_PATTERN[i % PANORAMA_LAYOUT_PATTERN.length],
      };
    }));
  };
  // Ref'i her render'da güncelle ki useEffect içinden her zaman güncel closure'a sahip versiyon çağrılsın
  applyPanoramaThemeRef.current = applyPanoramaTheme;

  // Pattern veya slotCount değişince mevcut tema otomatik yeniden uygulanır.
  // Kullanıcı pattern butonuna bastığında tekrar tema seçmek zorunda kalmaz.
  useEffect(() => {
    if (lastAppliedTheme && applyPanoramaThemeRef.current) {
      applyPanoramaThemeRef.current(lastAppliedTheme);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panoramaPattern, slotCount]);

  // SET TASARIMI: AI bg üret → {slotCount} slota uygula → auto-layout dağıt. Tek hamlede tüm slotlar uyumlu hâle gelir.
  const generateSetDesign = async (style: 'gradient' | 'mesh' | 'illustrative' | 'bold' | 'minimalist') => {
    setGeneratingBg(true);
    try {
      const result = await api.request<{ url: string; width: number; height: number }>(
        `/sites/${siteId}/aso/apps/${appId}/screenshots/background`,
        { method: 'POST', body: JSON.stringify({ style, width: preset.width, height: preset.height }) },
      );
      const fullUrl = process.env.NEXT_PUBLIC_API_URL ? `${process.env.NEXT_PUBLIC_API_URL}${result.url}` : result.url;
      const img = new window.Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        // Tek setState ile bg + layout 10 slota birden uygulanır — flicker olmaz
        setSlots(prev => prev.map((s, i) => {
          const presetId = AUTO_LAYOUT_PATTERN[i % AUTO_LAYOUT_PATTERN.length];
          const lp = LAYOUT_PRESETS.find(p => p.id === presetId);
          return {
            ...s,
            background: { type: 'image', value: fullUrl, image: img },
            backgroundIsHand: false,
            decorations: undefined,
            ...(lp ? lp.config : {}),
          };
        }));
      };
      img.onerror = () => toast.error('Background image yüklenemedi');
      img.src = fullUrl;
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setGeneratingBg(false);
      loadLibrary();
    }
  };

  // Aktif slot'un background'unu (image/solid/gradient) {slotCount} slota uygular.
  // backgroundIsHand + phoneScale de senkronlanır.
  const applyCurrentBackgroundToAllSlots = () => {
    const bg = slot.background;
    const isHand = slot.backgroundIsHand;
    const targetPhoneScale = isHand ? 0 : (slot.phoneScale === 0 ? 0.7 : slot.phoneScale);
    setSlots(prev => prev.map(s => ({
      ...s,
      background: bg,
      backgroundIsHand: isHand,
      phoneScale: targetPhoneScale,
    })));
  };

  // Modal açıldığında app audit verisini çeker.
  const loadAudit = async () => {
    setAuditLoading(true);
    try {
      const r = await api.request<any>(`/sites/${siteId}/aso/apps/${appId}/audit`);
      setAudit(r);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setAuditLoading(false);
    }
  };

  // Audit'teki eksikleri AI ile düzeltir (Claude/Gemini → metadata önerisi).
  const aiOptimizeMetadata = async () => {
    setOptimizing(true);
    setAiSuggestion(null);
    try {
      const keywords = (app?.keywords ?? []).map((k: any) => k.keyword).filter(Boolean).slice(0, 5);
      const r = await api.request<any>(
        `/sites/${siteId}/aso/apps/${appId}/optimize-metadata`,
        { method: 'POST', body: JSON.stringify({ targetKeywords: keywords, store: previewStore, locale: app?.country === 'tr' ? 'tr' : 'en' }) },
      );
      setAiSuggestion(r ? { ...r, store: previewStore } : null);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setOptimizing(false);
    }
  };

  useEffect(() => {
    if (showPreview && !audit && !auditLoading) {
      loadAudit();
    }
  }, [showPreview]);

  // Galeri'den bir item'ı doğrudan {slotCount} slota uygular.
  const applyLibraryItemToAllSlots = (item: { url: string; type: 'standard' | 'hand' }) => {
    const fullUrl = process.env.NEXT_PUBLIC_API_URL ? `${process.env.NEXT_PUBLIC_API_URL}${item.url}` : item.url;
    const isHand = item.type === 'hand';
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      setSlots(prev => prev.map(s => ({
        ...s,
        background: { type: 'image', value: fullUrl, image: img },
        backgroundIsHand: isHand,
        phoneScale: isHand ? 0 : (s.phoneScale === 0 ? 0.7 : s.phoneScale),
        decorations: undefined,
      })));
    };
    img.onerror = () => toast.error('Image yüklenemedi');
    img.src = fullUrl;
  };

  const handleScreenshotUpload = (file: File) => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => updateSlot({ screenshot: img, screenshotUrl: url });
    img.src = url;
  };

  const handleScreenshot2Upload = (file: File) => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => updateSlot({ screenshot2: img, screenshot2Url: url });
    img.src = url;
  };

  const handleScreenshot3Upload = (file: File) => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => updateSlot({ screenshot3: img, screenshot3Url: url });
    img.src = url;
  };

  const handleBackgroundUpload = (file: File) => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => updateSlot({
      background: { type: 'image', value: url, image: img },
      backgroundIsHand: false,
      phoneScale: slot.phoneScale === 0 ? 0.7 : slot.phoneScale,
      decorations: undefined,
    });
    img.src = url;
  };

  const generateBackground = async (style: 'gradient' | 'mesh' | 'minimalist' | 'bold' | 'illustrative') => {
    setGeneratingBg(true);
    try {
      const result = await api.request<{ url: string; width: number; height: number }>(
        `/sites/${siteId}/aso/apps/${appId}/screenshots/background`,
        { method: 'POST', body: JSON.stringify({ style, width: preset.width, height: preset.height }) },
      );
      const fullUrl = process.env.NEXT_PUBLIC_API_URL ? `${process.env.NEXT_PUBLIC_API_URL}${result.url}` : result.url;
      const img = new window.Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => updateSlot({
        background: { type: 'image', value: fullUrl, image: img },
        phoneScale: slot.phoneScale === 0 ? 0.7 : slot.phoneScale,
        backgroundIsHand: false,
        decorations: undefined,
      });
      img.onerror = () => toast.error('Background image yüklenemedi');
      img.src = fullUrl;
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setGeneratingBg(false);
      loadLibrary(); // refresh gallery
    }
  };

  const generateCaptions = async () => {
    setGeneratingCaptions(true);
    try {
      const result = await api.request<{ captions: Array<{ slot: number; hook: string; subtitle: string }>; issues?: GuardIssue[] }>(
        `/sites/${siteId}/aso/apps/${appId}/screenshots/captions`,
        { method: 'POST', body: JSON.stringify({ slotCount, locale: app?.country === 'tr' ? 'tr' : 'en' }) },
      );
      setSlots(prev => prev.map((s, i) => {
        const cap = result.captions.find(c => c.slot === i + 1);
        return cap ? { ...s, hook: cap.hook, subtitle: cap.subtitle } : s;
      }));
      // API doğrulanamayan iddiaları ve politika dışı ifadeleri çıkarır; kullanıcı bunu bilmeli
      const removed = (result.issues ?? []).filter((x) => x.action === 'removed').length;
      if (removed > 0) {
        toast.message(`AI metninden ${removed} ifade çıkarıldı`, {
          description: 'Puan, kullanıcı sayısı, ödül, fiyat/indirim ve "hemen indir" gibi ifadeler mağaza kurallarına aykırı olduğu için görsellere konmadı. Boş kalan slotlarda önceki metin korunur.',
        });
      }
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setGeneratingCaptions(false);
    }
  };

  const exportPng = async () => {
    if (!stageRef.current) return;
    setExporting(true);
    try {
      const stage = stageRef.current;
      const scale = preset.width / canvasViewWidth;
      const dataUrl = stage.toDataURL({ pixelRatio: scale, mimeType: 'image/png' });
      const link = document.createElement('a');
      link.download = `${app?.name ?? 'app'}-slot${activeSlot + 1}-${preset.width}x${preset.height}.png`;
      link.href = dataUrl;
      link.click();
    } catch (err: any) {
      toast.error(`Export hatası: ${err.message}`);
    } finally {
      setExporting(false);
    }
  };

  const exportAll = async () => {
    setBulkExporting(true);
    try {
      const originalActive = activeSlot;
      for (let i = 0; i < slots.length; i++) {
        setActiveSlot(i);
        await new Promise(r => setTimeout(r, 500));
        if (stageRef.current) {
          const scale = preset.width / canvasViewWidth;
          const dataUrl = stageRef.current.toDataURL({ pixelRatio: scale, mimeType: 'image/png' });
          const link = document.createElement('a');
          link.download = `${app?.name ?? 'app'}-slot${i + 1}.png`;
          link.href = dataUrl;
          link.click();
        }
        await new Promise(r => setTimeout(r, 200));
      }
      setActiveSlot(originalActive);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBulkExporting(false);
    }
  };

  // Auto-resize per store — tek tasarımı tüm PRESETS boyutlarına batch export.
  // shots.so'da bu "Export all sizes" diye geçer; tek tıkla App Store + Play Store + iPad varyantlarını üretir.
  const exportAllPresets = async () => {
    setBulkExportingAllPresets(true);
    const originalPreset = presetId;
    const originalActive = activeSlot;
    const total = PRESETS.length * slots.length;
    let done = 0;
    try {
      for (const p of PRESETS) {
        setPresetId(p.id);
        // preset değişimi sonrası stage yeniden boyutlanmalı
        await new Promise(r => setTimeout(r, 800));
        for (let i = 0; i < slots.length; i++) {
          setActiveSlot(i);
          await new Promise(r => setTimeout(r, 450));
          setBulkExportProgress({ current: done + 1, total, label: `${p.label} · slot ${i + 1}` });
          if (stageRef.current) {
            const scale = p.width / canvasViewWidth;
            const dataUrl = stageRef.current.toDataURL({ pixelRatio: scale, mimeType: 'image/png' });
            const link = document.createElement('a');
            link.download = `${app?.name ?? 'app'}-${p.id}-${p.width}x${p.height}-slot${i + 1}.png`;
            link.href = dataUrl;
            link.click();
            await new Promise(r => setTimeout(r, 180));
          }
          done++;
        }
      }
      setPresetId(originalPreset);
      setActiveSlot(originalActive);
      toast.success(`${total} görsel indirildi — ${PRESETS.length} store × ${slots.length} slot`);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBulkExportProgress(null);
      setBulkExportingAllPresets(false);
    }
  };

  const canvasViewWidth = 320;
  const canvasViewHeight = (canvasViewWidth * preset.height) / preset.width;

  if (appLoading) return <div className="p-8"><Skeleton className="h-[600px]" /></div>;

  return (
    <div className="flex flex-col bg-muted/20 lg:h-[calc(100vh-72px)]">
      {/* TOP BAR */}
      <div className="bg-background border-b px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <Button asChild size="sm" variant="ghost">
            <Link href={`/sites/${siteId}/aso/${appId}/creatives`}>
              <ArrowLeft className="h-4 w-4" aria-hidden /> Görseller
            </Link>
          </Button>
          {app?.iconUrl && <img src={app.iconUrl} alt="" className="h-8 w-8 rounded-lg" />}
          <div className="min-w-0">
            <h2 className="truncate text-panel-3">{app?.name} · Screenshot Studio</h2>
            <p className="font-mono text-vitrin-rail text-muted-foreground">{slotCount} slot · mağaza boyutları · AI destekli</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="studio-preset" className="sr-only">Boyut</label>
          <select id="studio-preset" value={presetId} onChange={e => setPresetId(e.target.value)} className="h-9 max-w-[220px] px-2 rounded-md border border-input text-sm bg-background">
            {PRESETS.map(p => <option key={p.id} value={p.id}>{p.label} · {p.width}×{p.height}</option>)}
          </select>
          <Button size="sm" variant="outline" onClick={() => setShowPreview(true)}>
            <Eye className="h-4 w-4" aria-hidden />
            Mağazada önizle
          </Button>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button size="sm" disabled={exporting || bulkExporting || bulkExportingAllPresets}>
                {exporting || bulkExporting || bulkExportingAllPresets ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
                {bulkExportingAllPresets && bulkExportProgress
                  ? `${bulkExportProgress.current}/${bulkExportProgress.total}`
                  : exporting || bulkExporting || bulkExportingAllPresets ? 'Hazırlanıyor…' : 'İndir'}
                <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="min-w-[16rem]">
              <DropdownMenuItem onSelect={exportPng}>
                <Download aria-hidden /> Bu slotu indir ({preset.width}×{preset.height})
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={exportAll}>
                <Download aria-hidden /> {slotCount} slotu indir
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={exportAllPresets}>
                <Download aria-hidden /> Tüm mağaza boyutları ({PRESETS.length}×{slotCount} = {PRESETS.length * slotCount} görsel)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <div className="px-4 pt-3 lg:hidden">
        <StatusBanner tone="info" title="Masaüstü önerilir">
          Studio geniş ekranda en rahat çalışır. Dar ekranda slotlar üstte yatay, düzenleme paneli tuvalin altında.
        </StatusBanner>
      </div>
      {bulkExportingAllPresets && bulkExportProgress && (
        <div className="bg-muted/40 border-b px-4 py-1.5 text-xs flex items-center gap-2">
          <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
            <div
              className="h-full rounded-full bg-foreground transition-all"
              style={{ width: `${(bulkExportProgress.current / bulkExportProgress.total) * 100}%` }}
            />
          </div>
          <span className="text-muted-foreground tabular-nums">
            {bulkExportProgress.current}/{bulkExportProgress.total} · {bulkExportProgress.label}
          </span>
        </div>
      )}

      <div className="flex flex-1 flex-col lg:flex-row lg:overflow-hidden">
        {/* SLOT NAVIGATOR — her slot için mini Konva render (decorations + phone + text birebir) */}
        <div className="flex gap-2 overflow-x-auto border-b bg-background p-2 lg:block lg:w-32 lg:shrink-0 lg:space-y-1 lg:overflow-y-auto lg:overflow-x-visible lg:border-b-0 lg:border-r">
          <div className="mb-2 hidden px-1 font-mono text-vitrin-rail text-muted-foreground lg:block">{slotCount} slot</div>
          {slots.map((s, i) => (
            <button
              key={i}
              onClick={() => setActiveSlot(i)}
              className={`w-32 shrink-0 lg:w-full p-2 rounded border text-left transition-colors ${
                activeSlot === i ? 'border-foreground bg-muted' : 'border-border hover:border-foreground/30'
              }`}
            >
              <div className="font-mono text-vitrin-rail text-muted-foreground mb-1">#{i + 1}</div>
              <div className="rounded overflow-hidden bg-muted mb-1 relative" style={{ width: '100%' }}>
                <ScreenshotStage slot={s} width={preset.width} height={preset.height} viewWidth={104} />
                {!s.screenshotUrl && (
                  <div className="absolute inset-0 grid place-items-center pointer-events-none">
                    <ImageIcon className="h-4 w-4 text-white/70" aria-label="Ekran görüntüsü yok" />
                  </div>
                )}
              </div>
              <div className="text-label text-muted-foreground line-clamp-1">{s.hook || 'Boş'}</div>
            </button>
          ))}
        </div>

        {/* CANVAS */}
        <div className="grid flex-1 place-items-center overflow-x-auto p-2 sm:p-4 lg:overflow-auto lg:p-6">
          <Card>
            <CardContent className="p-2">
              <ScreenshotStage
                ref={stageRef}
                slot={slot}
                width={preset.width}
                height={preset.height}
                viewWidth={canvasViewWidth}
              />
              <div className="text-center text-label text-muted-foreground mt-2">
                {preset.width}×{preset.height} · Slot {activeSlot + 1}/{slots.length}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* SIDEBAR */}
        <div className="w-full border-t bg-background lg:w-96 lg:shrink-0 lg:overflow-y-auto lg:border-l lg:border-t-0">
          <div className="border-b grid grid-cols-6 text-xs sticky top-0 bg-background z-10">
            {[
              { id: 'ai', label: 'AI', icon: Sparkles },
              { id: 'templates', label: 'Tema', icon: ImageIcon },
              { id: 'layout', label: 'Düzen', icon: RotateCw },
              { id: 'phone', label: 'Telefon', icon: Smartphone },
              { id: 'background', label: 'Zemin', icon: Palette },
              { id: 'text', label: 'Yazı', icon: Type },
            ].map(t => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => setSidebar(t.id as any)}
                  aria-pressed={sidebar === t.id}
                  className={`p-2 flex flex-col items-center gap-0.5 border-r last:border-r-0 transition-colors ${sidebar === t.id ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'}`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="text-label">{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="p-4 space-y-4">
            {sidebar === 'ai' && (
              <div className="space-y-3">
                <div>
                  <h3 className="text-panel-3 mb-1">AI ile başlık yaz</h3>
                  <p className="text-xs text-muted-foreground mb-2">{slotCount} görsel için dikkat çeken başlık ve alt başlık üretir.</p>
                  <Button size="sm" variant="outline" className="w-full" onClick={generateCaptions} disabled={generatingCaptions}>
                    <Sparkles className={`h-4 w-4 mr-1 ${generatingCaptions ? 'animate-spin' : ''}`} />
                    {generatingCaptions ? 'Yazılıyor…' : `${slotCount} başlık üret`}
                  </Button>
                </div>
                <div className="border-t pt-3">
                  <h3 className="text-panel-3 mb-1">AI ile arka plan</h3>
                  <p className="text-xs text-muted-foreground mb-2">Seçili görsel için bir stil seç; arka plan yaklaşık 10 saniyede hazırlanır.</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['gradient', 'mesh', 'minimalist', 'bold', 'illustrative'] as const).map(s => (
                      <Button key={s} size="sm" variant="outline" onClick={() => generateBackground(s)} disabled={generatingBg} className="text-xs h-8">
                        {generatingBg ? <Loader2 className="h-3 w-3 animate-spin" /> : BG_STYLE_LABEL[s]}
                      </Button>
                    ))}
                  </div>
                  {slot.background.type === 'image' && (
                    <button
                      onClick={applyCurrentBackgroundToAllSlots}
                      className="w-full mt-2 text-label py-1.5 px-2 rounded border border-dashed border-foreground/30 hover:border-foreground/60 hover:bg-muted transition-colors flex items-center justify-center gap-1"
                    >
                      <Copy className="h-3 w-3" /> Bu BG'yi {slotCount} slota uygula
                    </button>
                  )}
                </div>

                {/* Galeri — daha önce üretilmiş AI background'lar */}
                {library.length > 0 && (
                  <div className="border-t pt-3">
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="text-panel-3 flex items-center gap-1.5">
                        <ImageIcon className="h-4 w-4 text-muted-foreground" />
                        Galeri · {library.length}
                      </h3>
                      <button onClick={loadLibrary} className="text-label text-muted-foreground hover:text-foreground">
                        Yenile
                      </button>
                    </div>
                    <p className="text-label text-muted-foreground mb-2">
                      Tıkla = aktif slota uygula · <Copy className="h-2.5 w-2.5 inline" /> ikonu = {slotCount} slota uygula
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {library.map(item => {
                        const fullUrl = (process.env.NEXT_PUBLIC_API_URL ?? '') + item.url;
                        return (
                          <div key={item.filename} className="relative group">
                            <button
                              onClick={() => applyLibraryItem(item)}
                              className="block w-full aspect-[9/19.5] rounded border border-border hover:border-foreground/50 overflow-hidden bg-muted transition-colors"
                              title={`${item.type === 'hand' ? 'El fotoğrafı' : 'Arka plan'} — ${new Date(item.timestamp).toLocaleString(bicimDili())}`}
                            >
                              <img src={fullUrl} alt="" className="w-full h-full object-cover" loading="lazy" />
                              {item.type === 'hand' && (
                                <span className="absolute top-1 left-1 rounded bg-background/85 px-1 text-label text-foreground">
                                  El
                                </span>
                              )}
                            </button>
                            <button
                              onClick={() => applyLibraryItemToAllSlots(item)}
                              className="absolute bottom-1 right-1 h-5 w-5 rounded bg-foreground text-background grid place-items-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-foreground/80"
                              title={`${slotCount} slota uygula`}
                            >
                              <Copy className="h-3 w-3" />
                            </button>
                            <button
                              onClick={() => deleteLibraryItem(item.filename)}
                              className="absolute top-1 right-1 h-5 w-5 rounded bg-danger text-white dark:text-black grid place-items-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity hover:bg-danger/90"
                              title="Sil"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

              </div>
            )}

            {sidebar === 'templates' && (
              <div className="space-y-4">
                {/* Panorama setleri — dekoratif şekiller slot sınırlarını aşar, birleşik tasarım */}
                <div>
                  <div className="flex items-center gap-1.5 mb-1">
                    <Sparkles className="h-3.5 w-3.5 text-muted-foreground" />
                    <h3 className="text-panel-3">Panorama Setleri</h3>
                  </div>
                  <p className="text-label text-muted-foreground mb-2 leading-snug">
                    Dekoratif şekiller slot sınırlarını aşar — Vatan/Akakçe stilinde birleşik tasarım.
                  </p>

                  {/* Slot sayısı + pattern seçici */}
                  <div className="mb-2.5 rounded-md border p-2">
                    {/* Slot sayısı */}
                    <label className="v-rail mb-1.5 block">
                      Slot sayısı
                    </label>
                    <div className="grid grid-cols-3 gap-1 mb-2.5">
                      {([5, 8, 10] as const).map(n => (
                        <button
                          key={n}
                          onClick={() => setSlotCount(n)}
                          className={`py-1.5 rounded text-center transition-colors ${
                            slotCount === n ? 'bg-foreground text-background' : 'bg-background hover:bg-muted border border-border'
                          }`}
                        >
                          <div className="text-label leading-tight">{n} slot</div>
                          <div className={`text-label leading-tight ${slotCount === n ? 'text-background/70' : 'text-muted-foreground'}`}>
                            {n === 5 ? 'App Store typical' : n === 8 ? 'Play Store max' : 'Apple max'}
                          </div>
                        </button>
                      ))}
                    </div>

                    {/* Pattern seçici — slot sayısına göre dinamik preset'ler */}
                    <label className="v-rail mb-1.5 block">
                      Pattern (toplam {slotCount})
                    </label>
                    <div className="grid grid-cols-2 gap-1 mb-2">
                      {(slotCount === 5 ? [
                        { p: [5],                  label: 'Tek panorama (Vatan)' },
                        { p: [1, 1, 1, 1, 1],      label: 'Tümü tekli (Teknosa)' },
                        { p: [2, 1, 1, 1],         label: 'İkili+3 Tekli (Koçtaş)' },
                        { p: [3, 1, 1],            label: '3-lü+2 Tekli (Akakçe)' },
                        { p: [1, 1, 3],            label: '2 Tekli+3-lü (Mudo)' },
                        { p: [1, 1, 2, 1],         label: 'Tekli-Tekli-2-Tekli (M.Coco)' },
                      ] : slotCount === 8 ? [
                        { p: [8],                              label: 'Tek panorama' },
                        { p: [1, 1, 1, 1, 1, 1, 1, 1],         label: 'Tümü tekli' },
                        { p: [2, 1, 1, 1, 1, 1, 1],            label: 'İkili+6 Tekli' },
                        { p: [3, 1, 1, 1, 1, 1],               label: '3-lü+5 Tekli' },
                        { p: [4, 4],                           label: '4+4' },
                        { p: [2, 2, 2, 2],                     label: '4 ikili' },
                      ] : [
                        { p: [10],                            label: 'Tek (10)' },
                        { p: [5, 5],                          label: '5+5' },
                        { p: [2, 2, 2, 2, 2],                 label: 'Beş ikili' },
                        { p: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],  label: 'Tümü tekli' },
                        { p: [2, 1, 1, 1, 2, 1, 1, 1],        label: 'İkili+3-Tekli x2' },
                        { p: [3, 1, 1, 3, 1, 1],              label: '3-lü+Tekli x2' },
                      ] as const).map((opt, idx) => {
                        const isActive = JSON.stringify(panoramaPattern) === JSON.stringify(opt.p);
                        return (
                          <button
                            key={idx}
                            onClick={() => setPanoramaPattern(opt.p as number[])}
                            className={`py-1.5 px-2 rounded text-left transition-colors ${
                              isActive ? 'bg-foreground text-background' : 'bg-background hover:bg-muted border border-border'
                            }`}
                          >
                            <div className="text-label leading-tight">{opt.label}</div>
                            <div className={`text-label leading-tight font-mono ${isActive ? 'text-background/70' : 'text-muted-foreground'}`}>
                              {opt.p.join('-')}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Custom pattern input */}
                    <details className="mb-2">
                      <summary className="text-label cursor-pointer text-muted-foreground hover:text-foreground">
                        Özel pattern yaz (toplam {slotCount} olmalı)
                      </summary>
                      <div className="mt-1.5 flex gap-1">
                        <input
                          type="text"
                          placeholder={slotCount === 5 ? '2,1,1,1' : slotCount === 8 ? '2,1,1,1,1,1,1' : '2,1,2,1,1,3'}
                          value={customPatternInput}
                          onChange={e => setCustomPatternInput(e.target.value)}
                          className="flex-1 px-2 py-1 text-label rounded border border-input bg-background"
                        />
                        <button
                          onClick={() => {
                            const parts = customPatternInput.split(/[,\s]+/).map(s => parseInt(s, 10)).filter(n => Number.isInteger(n) && n >= 1 && n <= slotCount);
                            const sum = parts.reduce((a, b) => a + b, 0);
                            if (sum === slotCount && parts.length > 0) {
                              setPanoramaPattern(parts);
                            } else {
                              toast.error(`Toplam ${slotCount} olmalı (şu an ${sum})`);
                            }
                          }}
                          className="px-2 py-1 text-label rounded border border-input hover:bg-muted"
                        >
                          Uygula
                        </button>
                      </div>
                    </details>

                    {/* Mevcut pattern visual: her grup için bir bar */}
                    <div className="flex gap-0.5 h-2.5 mb-1">
                      {panoramaPattern.map((groupSize, gi) => (
                        <div
                          key={gi}
                          className={`rounded-sm ${groupSize === 1 ? 'bg-muted-foreground/40' : 'bg-foreground'}`}
                          style={{ flex: groupSize }}
                          title={`Grup ${gi + 1}: ${groupSize} slot`}
                        />
                      ))}
                    </div>
                    <p className="text-label text-muted-foreground leading-snug">
                      Pattern: <span className="font-mono">{panoramaPattern.join('-')}</span>
                      {' · '}
                      {panoramaPattern.filter(s => s > 1).length} panorama,{' '}
                      {panoramaPattern.filter(s => s === 1).length} tekli
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {PANORAMA_THEMES.map(t => (
                      <button
                        key={t.id}
                        onClick={() => applyPanoramaTheme(t.id)}
                        className="rounded border border-border hover:border-foreground/50 transition-colors text-left overflow-hidden"
                        title={t.description}
                      >
                        <div className="aspect-[9/16] relative" style={{ background: t.preview }}>
                          <PanoramaPreview theme={t} />
                        </div>
                        <div className="px-2 py-1.5 bg-background">
                          <div className="text-label leading-tight">{t.name}</div>
                          <div className="text-label text-muted-foreground leading-tight mt-0.5 line-clamp-1">{t.description}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="border-t pt-3">
                  <h3 className="text-panel-3 mb-1">Renk + Yazı Şablonları</h3>
                  <p className="text-xs text-muted-foreground mb-2">Sadece bg + yazı stili, layout korunur</p>
                  <div className="grid grid-cols-2 gap-2">
                    {TEMPLATES.map(t => (
                      <button
                        key={t.id}
                        onClick={() => updateAllSlots({
                          background: t.solid
                            ? { type: 'solid', value: t.solid }
                            : { type: 'gradient', value: t.gradient ?? '' },
                          textColor: t.textColor,
                          hookFontSize: t.hookFontSize,
                          textPosition: t.textPosition,
                          backgroundIsHand: false,
                          decorations: undefined,
                        })}
                        className="aspect-[9/16] rounded border border-border hover:border-foreground/50 transition-colors relative overflow-hidden group"
                        style={{ background: t.solid ?? t.gradient }}
                      >
                        <div className="absolute inset-0 flex items-center justify-center p-2">
                          <span className="text-label font-semibold text-center leading-tight" style={{ color: t.textColor }}>
                            {t.name}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {sidebar === 'layout' && (
              <div className="space-y-3">
                {/* Set Tasarımı — AI bg üret + {slotCount} slota uygula + layout dağıt */}
                <div className="rounded-md border p-3">
                  <div className="flex items-center gap-2 mb-1">
                    <Sparkles className="h-4 w-4 text-muted-foreground" />
                    <h3 className="text-panel-3">Set Tasarımı (10 Slot Birlikte)</h3>
                  </div>
                  <p className="text-label text-muted-foreground mb-2 leading-snug">
                    AI bg üret + {slotCount} slota uygula + App Store akışıyla layout dağıt. Tüm slotlar aynı tasarım dünyasında.
                  </p>
                  <div className="grid grid-cols-3 gap-1.5 mb-2">
                    {(['gradient', 'mesh', 'illustrative'] as const).map(s => (
                      <Button
                        key={s}
                        size="sm"
                        variant="outline"
                        onClick={() => generateSetDesign(s)}
                        disabled={generatingBg}
                        className="text-label h-8"
                      >
                        {generatingBg ? <Loader2 className="h-3 w-3 animate-spin" /> : s}
                      </Button>
                    ))}
                  </div>
                  <button
                    onClick={applyAutoLayout}
                    disabled={generatingBg}
                    className="w-full text-label py-1.5 px-2 rounded border border-dashed border-foreground/30 hover:border-foreground/60 hover:bg-muted transition-colors flex items-center justify-center gap-1 disabled:opacity-50"
                  >
                    <Sparkles className="h-3 w-3" /> Sadece layout dağıt (BG'yi koru)
                  </button>
                </div>

                <div>
                  <h3 className="text-panel-3 mb-1">Layout Preset'leri</h3>
                  <p className="text-xs text-muted-foreground mb-2">Aktif slota uygulanır — preview'a tıkla</p>
                  <div className="grid grid-cols-2 gap-2">
                    {LAYOUT_PRESETS.map(p => {
                      const isActive = slot.phoneLayout === p.config.phoneLayout
                        && slot.phoneTilt === (p.config.phoneTilt ?? 0)
                        && slot.textPosition === p.config.textPosition
                        && slot.phoneVerticalAlign === p.config.phoneVerticalAlign;
                      return (
                        <button
                          key={p.id}
                          onClick={() => updateSlot(p.config)}
                          className={`p-2 rounded border text-left transition-colors ${
                            isActive ? 'border-foreground bg-muted' : 'border-border hover:border-foreground/30'
                          }`}
                          title={p.description}
                        >
                          <div className="mb-1.5">
                            <LayoutPreview config={p.config} />
                          </div>
                          <div className="text-label leading-tight">{p.name}</div>
                          <div className="text-label text-muted-foreground leading-tight mt-0.5">{p.description}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t pt-3">
                  <button
                    onClick={() => updateAllSlots(slot.phoneLayout && slot.textPosition ? {
                      phoneLayout: slot.phoneLayout,
                      textPosition: slot.textPosition,
                      phoneVerticalAlign: slot.phoneVerticalAlign,
                      phoneScale: slot.phoneScale,
                      phoneTilt: slot.phoneTilt,
                    } : {})}
                    className="w-full text-xs py-2 px-3 rounded border border-dashed border-foreground/30 hover:border-foreground/60 hover:bg-muted transition-colors"
                  >
                    Bu layout'u {slotCount} slota uygula
                  </button>
                </div>
              </div>
            )}

            {sidebar === 'phone' && (
              <div className="space-y-3">
                {/* Multi-phone composition */}
                <div>
                  <label className="text-label text-muted-foreground mb-1.5 block">Telefon Sayısı</label>
                  <div className="flex border rounded-md overflow-hidden h-9">
                    {(['single', 'duo', 'trio'] as const).map(layout => (
                      <button
                        key={layout}
                        onClick={() => updateSlot({ phoneLayout: layout })}
                        className={`flex-1 text-xs ${(slot.phoneLayout ?? 'single') === layout ? 'bg-foreground text-background' : 'bg-background hover:bg-muted'}`}
                      >
                        {layout === 'single' ? '1 telefon' : layout === 'duo' ? '2 telefon' : '3 telefon'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Phone vertical position */}
                <div>
                  <label className="text-label text-muted-foreground mb-1.5 block">Dikey Pozisyon</label>
                  <div className="flex border rounded-md overflow-hidden h-9">
                    {(['top', 'center', 'bottom'] as const).map(va => (
                      <button
                        key={va}
                        onClick={() => updateSlot({ phoneVerticalAlign: va })}
                        className={`flex-1 text-xs ${(slot.phoneVerticalAlign ?? 'center') === va ? 'bg-foreground text-background' : 'bg-background hover:bg-muted'}`}
                      >
                        {va === 'top' ? 'Üst' : va === 'center' ? (bicimDili() === 'tr-TR' ? 'Orta' : 'Center') : 'Alt'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Phone Frame */}
                <div className="border-t pt-3">
                  <label className="text-label text-muted-foreground mb-1.5 block">Phone Frame</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PHONE_FRAMES.map(f => (
                      <button
                        key={f.id}
                        onClick={() => updateSlot({ phoneFrameId: f.id })}
                        className={`p-2 rounded border text-xs transition-colors text-left ${slot.phoneFrameId === f.id ? 'border-foreground bg-foreground text-background' : 'border-border hover:border-foreground/30'}`}
                      >
                        <div className="text-label font-medium leading-tight">{f.label}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Frame style — Solid / Glass / Outline (shots.so polish) */}
                <div className="border-t pt-3">
                  <label className="text-label text-muted-foreground mb-1.5 block">Frame stili</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {FRAME_STYLE_OPTIONS.map(opt => (
                      <button
                        key={opt.id}
                        onClick={() => updateSlot({ phoneFrameStyle: opt.id })}
                        title={opt.description}
                        className={`p-2 rounded border text-xs transition-colors text-center ${(slot.phoneFrameStyle ?? 'solid') === opt.id ? 'border-foreground bg-foreground text-background' : 'border-border hover:border-foreground/30'}`}
                      >
                        <div className="text-label font-medium">{opt.label}</div>
                      </button>
                    ))}
                  </div>
                  <p className="text-label text-muted-foreground mt-1">Glass = şeffaf gövde + glow · Outline = sadece kontur</p>
                </div>

                {/* Screenshot uploads — duo/trio için 3 ayrı upload */}
                <div className="border-t pt-3">
                  <label className="text-label text-muted-foreground mb-1.5 block">App Screenshot{(slot.phoneLayout ?? 'single') !== 'single' ? ' #1' : ''}</label>
                  <input type="file" accept="image/*" onChange={e => e.target.files?.[0] && handleScreenshotUpload(e.target.files[0])} className="text-xs w-full" />
                  {slot.screenshotUrl && (
                    <div className="mt-2 flex items-center gap-2">
                      <img src={slot.screenshotUrl} alt="" className="h-16 rounded border" />
                      <button onClick={() => updateSlot({ screenshot: undefined, screenshotUrl: undefined })} className="text-xs text-danger hover:underline">
                        Sil
                      </button>
                    </div>
                  )}
                </div>
                {(slot.phoneLayout === 'duo' || slot.phoneLayout === 'trio') && (
                  <div>
                    <label className="text-label text-muted-foreground mb-1.5 block">Screenshot #2</label>
                    <input type="file" accept="image/*" onChange={e => e.target.files?.[0] && handleScreenshot2Upload(e.target.files[0])} className="text-xs w-full" />
                    {slot.screenshot2Url && (
                      <div className="mt-2 flex items-center gap-2">
                        <img src={slot.screenshot2Url} alt="" className="h-16 rounded border" />
                        <button onClick={() => updateSlot({ screenshot2: undefined, screenshot2Url: undefined })} className="text-xs text-danger hover:underline">
                          Sil
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {slot.phoneLayout === 'trio' && (
                  <div>
                    <label className="text-label text-muted-foreground mb-1.5 block">Screenshot #3</label>
                    <input type="file" accept="image/*" onChange={e => e.target.files?.[0] && handleScreenshot3Upload(e.target.files[0])} className="text-xs w-full" />
                    {slot.screenshot3Url && (
                      <div className="mt-2 flex items-center gap-2">
                        <img src={slot.screenshot3Url} alt="" className="h-16 rounded border" />
                        <button onClick={() => updateSlot({ screenshot3: undefined, screenshot3Url: undefined })} className="text-xs text-danger hover:underline">
                          Sil
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="border-t pt-3">
                  <label className="text-label text-muted-foreground mb-1.5 block">Boyut: {Math.round(Math.min(slot.phoneScale, 1.0) * 100)}%</label>
                  <input type="range" min="0.4" max="1.0" step="0.05" value={Math.min(slot.phoneScale, 1.0)} onChange={e => updateSlot({ phoneScale: parseFloat(e.target.value) })} className="w-full" />
                </div>

                {/* Phone drop shadow intensity */}
                <div>
                  <label className="text-label text-muted-foreground mb-1.5 block">Telefon gölgesi: {slot.phoneShadow ?? 70}%</label>
                  <input type="range" min="0" max="100" step="5" value={slot.phoneShadow ?? 70} onChange={e => updateSlot({ phoneShadow: parseInt(e.target.value) })} className="w-full" />
                </div>

                {/* Reflection (shots.so polish) */}
                <div className="border border-input rounded-md p-2 space-y-2">
                  <label className="flex items-center justify-between text-xs font-medium">
                    <span>Yansıma (reflection)</span>
                    <input
                      type="checkbox"
                      checked={!!slot.phoneReflection}
                      onChange={e => updateSlot({ phoneReflection: e.target.checked })}
                    />
                  </label>
                  {slot.phoneReflection && (
                    <div>
                      <label className="text-label text-muted-foreground block">Yansıma yoğunluğu: {slot.phoneReflectionOpacity ?? 40}%</label>
                      <input
                        type="range" min="10" max="80" step="5"
                        value={slot.phoneReflectionOpacity ?? 40}
                        onChange={e => updateSlot({ phoneReflectionOpacity: parseInt(e.target.value) })}
                        className="w-full"
                      />
                    </div>
                  )}
                  <p className="text-label text-muted-foreground">Telefon altında ayna yansıması — premium görünüm için.</p>
                </div>

                <div>
                  <label className="text-label text-muted-foreground mb-1.5 block">Eğim: {slot.phoneTilt}°</label>
                  <input type="range" min="-30" max="30" step="1" value={slot.phoneTilt} onChange={e => updateSlot({ phoneTilt: parseInt(e.target.value) })} className="w-full" />
                </div>
              </div>
            )}

            {sidebar === 'background' && (
              <div className="space-y-3">
                <button
                  onClick={applyCurrentBackgroundToAllSlots}
                  className="w-full text-xs py-2 px-3 rounded border border-dashed border-foreground/30 hover:border-foreground/60 hover:bg-muted transition-colors flex items-center justify-center gap-1.5"
                >
                  <Copy className="h-3.5 w-3.5" /> Aktif slot BG'sini {slotCount} slota uygula
                </button>

                <div>
                  <label className="text-label text-muted-foreground mb-1.5 block">Solid Renkler (Media Markt-style)</label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {SOLID_COLORS.map(c => (
                      <button
                        key={c.value}
                        onClick={() => updateSlot({
                          background: { type: 'solid', value: c.value },
                          backgroundIsHand: false,
                          phoneScale: slot.phoneScale === 0 ? 0.7 : slot.phoneScale,
                        })}
                        title={c.name}
                        className="aspect-square rounded border border-border transition-colors hover:border-foreground/60"
                        style={{ background: c.value }}
                      />
                    ))}
                  </div>
                </div>
                <div className="border-t pt-3">
                  <label className="text-label text-muted-foreground mb-1.5 block">Gradient'ler</label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {GRADIENTS.map(g => (
                      <button
                        key={g}
                        onClick={() => updateSlot({
                          background: { type: 'gradient', value: g },
                          backgroundIsHand: false,
                          phoneScale: slot.phoneScale === 0 ? 0.7 : slot.phoneScale,
                        })}
                        className="aspect-square rounded border border-border transition-colors hover:border-foreground/60"
                        style={{ background: g }}
                      />
                    ))}
                  </div>
                </div>
                <div className="border-t pt-3">
                  <label className="text-label text-muted-foreground mb-1.5 block">Custom solid renk</label>
                  <input
                    type="color"
                    value={slot.background.type === 'solid' ? slot.background.value : '#667eea'}
                    onChange={e => updateSlot({
                      background: { type: 'solid', value: e.target.value },
                      backgroundIsHand: false,
                      phoneScale: slot.phoneScale === 0 ? 0.7 : slot.phoneScale,
                    })}
                    className="w-full h-10 cursor-pointer rounded border border-input"
                  />
                </div>
                <div className="border-t pt-3">
                  <label className="text-label text-muted-foreground mb-1.5 block flex items-center gap-1.5">
                    <Upload className="h-3 w-3" />
                    Background görsel yükle (kendi tasarımın)
                  </label>
                  <input type="file" accept="image/*" onChange={e => e.target.files?.[0] && handleBackgroundUpload(e.target.files[0])} className="text-xs w-full" />
                  {slot.background.type === 'image' && (
                    <div className="mt-2 flex items-center gap-2">
                      <img src={slot.background.value} alt="" className="h-16 rounded border" />
                      <button onClick={() => updateSlot({
                        background: { type: 'gradient', value: GRADIENTS[0] },
                        backgroundIsHand: false,
                        phoneScale: slot.phoneScale === 0 ? 0.7 : slot.phoneScale,
                      })} className="text-xs text-danger hover:underline">
                        Kaldır
                      </button>
                    </div>
                  )}
                </div>

                {/* Background overlay — text legibility için */}
                <div className="border-t pt-3">
                  <label className="text-label text-muted-foreground mb-1.5 block">Background Overlay (yazı okunaklılığı için)</label>
                  <div className="grid grid-cols-3 gap-1">
                    {([
                      { id: 'none', label: 'Yok' },
                      { id: 'dark', label: 'Koyu %35' },
                      { id: 'light', label: 'Açık %35' },
                      { id: 'top-fade', label: 'Üst Fade' },
                      { id: 'bottom-fade', label: 'Alt Fade' },
                    ] as const).map(o => (
                      <button
                        key={o.id}
                        onClick={() => updateSlot({ bgOverlay: o.id })}
                        className={`text-label py-1.5 rounded border transition-colors ${(slot.bgOverlay ?? 'none') === o.id ? 'border-foreground bg-foreground text-background' : 'border-border hover:border-foreground/30'}`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                  <p className="text-label text-muted-foreground mt-1.5">
                    Background image kullandığında yazı netleşmiyor mu? Overlay ekle.
                  </p>
                </div>
              </div>
            )}

            {sidebar === 'text' && (
              <div className="space-y-3">
                <div>
                  <label className="text-label text-muted-foreground mb-1 block">Hook (Üst başlık)</label>
                  <textarea value={slot.hook} onChange={e => updateSlot({ hook: e.target.value })} rows={2} className="w-full text-sm px-3 py-2 rounded border border-input bg-background" placeholder="Saatlerce sürüyordu" />
                </div>
                <div>
                  <label className="text-label text-muted-foreground mb-1 block">Subtitle (Alt açıklama)</label>
                  <textarea value={slot.subtitle} onChange={e => updateSlot({ subtitle: e.target.value })} rows={2} className="w-full text-sm px-3 py-2 rounded border border-input bg-background" placeholder="Şimdi tek tıkla, tek panelden" />
                </div>
                <div>
                  <label className="text-label text-muted-foreground mb-1 block">Yazı pozisyonu</label>
                  <div className="flex gap-1">
                    {(['top', 'bottom'] as const).map(p => (
                      <button key={p} onClick={() => updateSlot({ textPosition: p })} className={`flex-1 text-xs py-1.5 rounded border transition-colors ${slot.textPosition === p ? 'border-foreground bg-foreground text-background' : 'border-border hover:border-foreground/30'}`}>
                        {p === 'top' ? 'Üstte' : 'Altta'}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="text-label text-muted-foreground mb-1 block">Yazı hizalaması</label>
                  <div className="flex gap-1">
                    {(['left', 'center', 'right'] as const).map(a => (
                      <button key={a} onClick={() => updateSlot({ textAlign: a })} className={`flex-1 text-xs py-1.5 rounded border transition-colors ${(slot.textAlign ?? 'center') === a ? 'border-foreground bg-foreground text-background' : 'border-border hover:border-foreground/30'}`}>
                        {a === 'left' ? 'Sol' : a === 'center' ? (bicimDili() === 'tr-TR' ? 'Orta' : 'Center') : 'Sağ'}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="text-label text-muted-foreground mb-1 block">Yazı rengi</label>
                  <input type="color" value={slot.textColor} onChange={e => updateSlot({ textColor: e.target.value })} className="w-full h-10 cursor-pointer rounded border border-input" />
                </div>
                <div>
                  <label className="text-label text-muted-foreground mb-1 block">Font ailesi</label>
                  <select
                    value={slot.fontFamily ?? 'Inter'}
                    onChange={e => updateSlot({ fontFamily: e.target.value })}
                    className="w-full h-9 px-2 rounded-md border border-input text-sm bg-background"
                  >
                    {FONT_FAMILIES.map(f => (
                      <option key={f.id} value={f.id} style={{ fontFamily: `${f.id}, sans-serif` }}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-label text-muted-foreground mt-0.5">Google Fonts &mdash; Konva canvas'a font yüklenir, PNG'de doğru render edilir.</p>
                </div>
                <div className="border border-input rounded-md p-2 space-y-2">
                  <label className="flex items-center justify-between text-xs font-medium">
                    <span>Hook'a gradient yazı</span>
                    <input
                      type="checkbox"
                      checked={!!slot.textGradient}
                      onChange={e =>
                        updateSlot({
                          textGradient: e.target.checked ? { from: '#ffffff', to: '#ffd166' } : undefined,
                        })
                      }
                    />
                  </label>
                  {slot.textGradient && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-label text-muted-foreground block">Üst renk</label>
                        <input
                          type="color"
                          value={slot.textGradient.from}
                          onChange={e => updateSlot({ textGradient: { from: e.target.value, to: slot.textGradient!.to } })}
                          className="w-full h-8 cursor-pointer rounded border border-input"
                        />
                      </div>
                      <div>
                        <label className="text-label text-muted-foreground block">Alt renk</label>
                        <input
                          type="color"
                          value={slot.textGradient.to}
                          onChange={e => updateSlot({ textGradient: { from: slot.textGradient!.from, to: e.target.value } })}
                          className="w-full h-8 cursor-pointer rounded border border-input"
                        />
                      </div>
                    </div>
                  )}
                </div>
                <div>
                  <label className="text-label text-muted-foreground mb-1 block">Hook font: {slot.hookFontSize}px</label>
                  <input type="range" min="40" max="180" step="4" value={slot.hookFontSize} onChange={e => updateSlot({ hookFontSize: parseInt(e.target.value) })} className="w-full" />
                </div>
                <div>
                  <label className="text-label text-muted-foreground mb-1 block">Yazı gölgesi: {slot.textShadow ?? 30}%</label>
                  <input type="range" min="0" max="100" step="5" value={slot.textShadow ?? 30} onChange={e => updateSlot({ textShadow: parseInt(e.target.value) })} className="w-full" />
                  <p className="text-label text-muted-foreground mt-0.5">
                    Açık yazı + parlak background'da %50+ ile okunaklılık artar.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* STORE PREVIEW MODAL */}
      <Dialog open={showPreview} onOpenChange={setShowPreview}>
        <DialogContent size="xl" className="max-w-6xl">
            <DialogHeader className="flex flex-wrap items-center justify-between gap-4 space-y-0">
              <div className="flex items-center gap-3 min-w-0">
                {app?.iconUrl && <img src={app.iconUrl} alt="" className="h-12 w-12 rounded-lg shrink-0" />}
                <div className="min-w-0">
                  <DialogTitle className="truncate">{app?.name ?? 'Uygulama'} · mağaza önizlemesi</DialogTitle>
                  <DialogDescription>Yayınlamadan önce nasıl göründüğünü gör.</DialogDescription>
                </div>
              </div>
              <div className="flex items-center gap-1.5" role="group" aria-label="Mağaza">
                <FilterChip selected={previewStore === 'IOS'} onClick={() => setPreviewStore('IOS')}>App Store</FilterChip>
                <FilterChip selected={previewStore === 'ANDROID'} onClick={() => setPreviewStore('ANDROID')}>Google Play</FilterChip>
              </div>
            </DialogHeader>

            <div className="px-5 py-5 space-y-6">
              {/* Store-style app header card */}
              {(() => {
                const meta: any = app?.metadata ?? {};
                const storeMeta = previewStore === 'IOS' ? meta.ios : meta.android;
                const suggestion = aiSuggestion?.store === previewStore ? aiSuggestion : null;
                const displayTitle = suggestion?.title ?? storeMeta?.title ?? app?.name ?? '—';
                // Android'de alt başlık yok: kısa açıklama (summary) gösterilir
                const displaySubtitle = suggestion?.subtitle ?? (previewStore === 'IOS' ? storeMeta?.subtitle : storeMeta?.summary) ?? '';
                const rating = storeMeta?.rating ?? app?.rating ?? null;
                const ratingCount = storeMeta?.ratingCount ?? app?.ratingCount ?? null;
                const category = app?.category ?? '—';

                if (previewStore === 'IOS') {
                  return (
                    <div className="rounded-lg bg-muted/40 p-5 border">
                      <div className="flex gap-4">
                        {app?.iconUrl
                          ? <img src={app.iconUrl} alt="" className="h-24 w-24 rounded-lg shrink-0" />
                          : <div className="h-24 w-24 rounded-lg bg-muted shrink-0" />
                        }
                        <div className="flex-1 min-w-0">
                          <div className="text-lg font-medium tracking-[-0.02em] leading-tight truncate">{displayTitle}</div>
                          {displaySubtitle && (
                            <div className="text-sm text-muted-foreground truncate">{displaySubtitle}</div>
                          )}
                          <div className="text-xs text-muted-foreground mt-1">{category}</div>
                          <div className="flex items-center justify-between mt-3">
                            <div className="text-xs text-muted-foreground">
                              {rating ? (
                                <span className="flex items-center gap-1">
                                  <Star className="h-3 w-3 fill-warning text-warning" />
                                  <span className="font-semibold text-foreground">{Number(rating).toFixed(1)}</span>
                                  {ratingCount && <span>· {Number(ratingCount).toLocaleString(bicimDili())}</span>}
                                </span>
                              ) : 'Yeni'}
                            </div>
                            {/* Mağaza taklidi — App Store "Edin" düğmesinin kendi rengi bilinçli; tıklanmaz */}
                            <span aria-hidden className="px-4 py-1 rounded-full bg-blue-600 text-white text-xs font-semibold">
                              EDİN
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                }
                return (
                  <div className="rounded-lg border bg-success/5 p-5">
                    <div className="flex gap-4">
                      {app?.iconUrl
                        ? <img src={app.iconUrl} alt="" className="h-20 w-20 rounded-lg shrink-0" />
                        : <div className="h-20 w-20 rounded-lg bg-muted shrink-0" />
                      }
                      <div className="flex-1 min-w-0">
                        <div className="text-lg font-medium tracking-[-0.02em] leading-tight">{displayTitle}</div>
                        {displaySubtitle && (
                          <div className="text-xs text-muted-foreground line-clamp-2">{displaySubtitle}</div>
                        )}
                        <div className="flex items-center gap-3 mt-2 text-xs">
                          {rating && (
                            <span className="flex items-center gap-1">
                              <span className="font-semibold">{Number(rating).toFixed(1)}</span>
                              <Star className="h-3 w-3 fill-foreground" />
                            </span>
                          )}
                          {ratingCount && <span className="text-muted-foreground">{Number(ratingCount).toLocaleString(bicimDili())} yorum</span>}
                          <span className="text-muted-foreground">{category}</span>
                        </div>
                      </div>
                    </div>
                    <div className="mt-4 flex gap-2">
                      <span aria-hidden className="flex-1 py-2 rounded-md bg-emerald-600 text-center text-white text-sm font-semibold">Yükle</span>
                      <span aria-hidden className="px-4 py-2 rounded-md border text-sm">Liste</span>
                    </div>
                  </div>
                );
              })()}

              {/* Screenshots strip */}
              <div>
                <h3 className="text-panel-3 mb-2 flex items-center gap-2">
                  <ImageIcon className="h-4 w-4" /> Ekran Görüntüleri ({slots.length})
                </h3>
                <div className="overflow-x-auto pb-2 -mx-2 px-2">
                  <div className="flex gap-3">
                    {slots.map((s, i) => {
                      const thumbW = previewStore === 'IOS' ? 130 : 120;
                      const thumbH = (thumbW * preset.height) / preset.width;
                      return (
                        <div
                          key={i}
                          className={`shrink-0 ${previewStore === 'IOS' ? 'rounded-[18px]' : 'rounded-lg'} overflow-hidden bg-muted ring-1 ring-black/5`}
                          style={{ width: thumbW, height: thumbH }}
                        >
                          <ScreenshotStage slot={s} width={preset.width} height={preset.height} viewWidth={thumbW} />
                        </div>
                      );
                    })}
                  </div>
                </div>
                <p className="text-label text-muted-foreground mt-1">Soldan sağa kaydır — {slots.length} slot kullanıcının uygulama sayfasında bu sırayla görünür.</p>
              </div>

              {/* Description preview */}
              {(() => {
                const meta: any = app?.metadata ?? {};
                const storeMeta = previewStore === 'IOS' ? meta.ios : meta.android;
                const displayDesc = (aiSuggestion?.store === previewStore ? aiSuggestion.description : undefined) ?? storeMeta?.description ?? '';
                if (!displayDesc) return null;
                return (
                  <div>
                    <h3 className="text-panel-3 mb-2 flex items-center gap-2">
                      <Type className="h-4 w-4" /> Açıklama (ilk paragraf)
                    </h3>
                    <div className="rounded-md border p-4 text-sm leading-relaxed whitespace-pre-wrap">
                      {displayDesc.slice(0, 350)}{displayDesc.length > 350 ? '…' : ''}
                    </div>
                  </div>
                );
              })()}

              {/* Analiz + AI Fix */}
              <div className="border-t pt-6">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-panel-3 flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 text-warning" /> Analiz · eksikler ve sorunlar
                  </h3>
                  <Button size="sm" onClick={aiOptimizeMetadata} disabled={optimizing}>
                    <Wand2 className={`h-3.5 w-3.5 mr-1 ${optimizing ? 'animate-spin' : ''}`} />
                    {optimizing ? 'AI çalışıyor…' : 'AI ile düzelt'}
                  </Button>
                </div>

                {auditLoading && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
                    <Loader2 className="h-4 w-4 animate-spin" /> Denetim yükleniyor…
                  </div>
                )}

                {!auditLoading && audit && (
                  <div className="space-y-2">
                    {audit.findings
                      .filter(f => f.store === previewStore || f.store === 'BOTH')
                      .filter(f => f.severity !== 'ok')
                      .map((f, i) => {
                        const color = f.severity === 'error' ? 'border-danger/30 bg-danger/5'
                                    : f.severity === 'warning' ? 'border-warning/30 bg-warning/5'
                                    : 'border-info/25 bg-info/5';
                        return (
                          <div key={i} className={`rounded-md border ${color} p-3`}>
                            <div className="flex items-start gap-2">
                              {f.severity === 'error'
                                ? <AlertCircle className="h-4 w-4 text-danger shrink-0 mt-0.5" />
                                : <AlertCircle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
                              }
                              <div className="flex-1 min-w-0">
                                <div className="text-xs font-medium">{f.label} <span className="text-muted-foreground font-normal">({String(f.current)})</span></div>
                                {f.message && <div className="text-xs text-muted-foreground mt-0.5">{f.message}</div>}
                                {f.recommendation && <div className="text-label mt-1 opacity-80">{f.recommendation}</div>}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    {audit.findings.filter(f => (f.store === previewStore || f.store === 'BOTH') && f.severity !== 'ok').length === 0 && (
                      <div className="rounded-md border border-success/30 bg-success/5 p-3 text-sm flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-success" />
                        Tüm metadata alanları temiz görünüyor.
                      </div>
                    )}
                  </div>
                )}

                {/* AI suggestion preview — alanlar ve sınırlar önerinin mağazasına göre */}
                {aiSuggestion && aiSuggestion.store === previewStore && (() => {
                  const isIos = aiSuggestion.store === 'IOS';
                  const fields: Array<{ label: string; value?: string; limit: number; multiline?: boolean }> = isIos
                    ? [
                        { label: 'Ad', value: aiSuggestion.title, limit: APP_STORE_LIMITS.name },
                        { label: 'Alt başlık', value: aiSuggestion.subtitle, limit: APP_STORE_LIMITS.subtitle },
                        { label: 'Anahtar kelimeler', value: aiSuggestion.keywordField, limit: APP_STORE_LIMITS.keywords },
                        { label: 'Açıklama', value: aiSuggestion.description, limit: APP_STORE_LIMITS.description, multiline: true },
                      ]
                    : [
                        { label: 'Ad', value: aiSuggestion.title, limit: GOOGLE_PLAY_LIMITS.title },
                        { label: 'Kısa açıklama', value: aiSuggestion.subtitle, limit: GOOGLE_PLAY_LIMITS.shortDescription },
                        { label: 'Açıklama', value: aiSuggestion.description, limit: GOOGLE_PLAY_LIMITS.fullDescription, multiline: true },
                      ];
                  const filled = fields.filter((f) => !!f.value);
                  return (
                  <div className="mt-4 rounded-md border border-foreground/30 p-4">
                    <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                      <div className="text-xs font-medium flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5 text-muted-foreground" /> AI önerisi (önizleme yukarıda güncellendi)
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-label"
                          onClick={() => {
                            const text = filled
                              .map((f) => `${f.label} (${[...(f.value ?? '')].length}/${f.limit}):\n${f.value}`)
                              .join('\n\n');
                            navigator.clipboard.writeText(text).then(() => toast.success('Tüm öneriler panoya kopyalandı'));
                          }}
                        >
                          <Copy className="h-3 w-3" /> Tümünü kopyala
                        </Button>
                        <button onClick={() => setAiSuggestion(null)} className="text-label text-muted-foreground hover:text-foreground">
                          Öneriyi kaldır
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2 text-xs">
                      {filled.map((f) => (
                        <SuggestionField key={f.label} label={f.label} value={f.value ?? ''} limit={f.limit} multiline={f.multiline} />
                      ))}
                    </div>

                    <div className="mt-3">
                      <GuardIssues issues={aiSuggestion.issues} store={aiSuggestion.store} />
                    </div>

                    <p className="text-label text-muted-foreground mt-3">
                      Kaydetmek için kopyala → App Store Connect / Play Console ya da uygulamanın Metadata sekmesindeki editöre yapıştır.
                    </p>
                  </div>
                  );
                })()}
              </div>
            </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
