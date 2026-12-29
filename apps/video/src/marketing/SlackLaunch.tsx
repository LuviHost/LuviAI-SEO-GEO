import React from 'react';
import { AbsoluteFill, Easing, useCurrentFrame } from 'remotion';
import { Check, Hash, MousePointer2, Plug, Users } from 'lucide-react';
import { alpha } from '../tokens';
import { LogoMark } from '../ui';
import { BigLine, Soundtrack, clamp01, fontDisplay, fontMono, fontUI, ramp, snap, soft, useBrandFonts, WordmarkMono } from './kit';
import type { MarketingProps } from './ProductIntro';
import { timeline } from './timeline';

/**
 * SlackLaunch — "RanksUp artık Slack'te" (29.11.2026), 1080×1920 dikey, 31 sn, 120 BPM.
 *
 * Koyu vitrin dili (ranksup.ai): zemin #090909, tek vurgu turuncu #FF5800, Sora basliklar.
 * Kurallar (ranksup-video): ucuncu taraf logosu YOK — "Slack" yalniz metin; kanal penceresi
 * Slack arayuzunun kopyasi degil, RanksUp'in kendi koyu karti. Kanaldaki ozet urunun gercek
 * mesaj bicimi (api audit/weekly-ai-summary.ts weeklySummaryLines); sayilar temsili ve ekran
 * "Örnek ekran, temsili değerler" etiketli. Iddialar koddan: her Pazartesi 09:00, son olcum,
 * Baglantilar → "Slack'e ekle" → kanal sec.
 *
 * Guvenli alan (Reels / TikTok / Shorts): x 90–950, y 250–1500.
 */

const TL = timeline('SlackLaunch');
export const SLACK_LAUNCH_DURATION = TL.durationInFrames;

const C = {
  bg: '#090909',
  card: '#121212',
  card2: '#181818',
  hair: 'rgba(255,255,255,0.09)',
  hairStrong: 'rgba(255,255,255,0.16)',
  ink: '#F8F8F8',
  soft: '#B5B5B5',
  dim: '#707070',
  orange: '#FF5800',
  green: '#3FB37F',
} as const;

const SAFE = { left: 90, right: 950, top: 250, bottom: 1500 } as const;
const W = SAFE.right - SAFE.left; // 860

export const SlackLaunch: React.FC<MarketingProps> = ({ muted = false }) => {
  useBrandFonts();
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: C.bg, color: C.ink, fontFamily: fontUI, overflow: 'hidden' }}>
      <Glow frame={frame} />
      <Soundtrack tl={TL} muted={muted} />
      <Hook frame={frame} />
      <Ask frame={frame} />
      <Channel frame={frame} />
      <Steps frame={frame} />
      <End frame={frame} />
    </AbsoluteFill>
  );
};

/* ───────────── zemin: hafif turuncu isik + ince izgara ───────────── */

function Glow({ frame }: { frame: number }) {
  const drift = Math.sin(frame / 90) * 40;
  return (
    <>
      <AbsoluteFill style={{ background: `radial-gradient(900px 700px at ${80 + drift / 10}% -6%, ${alpha(C.orange, 0.16)}, transparent 70%)` }} />
      <AbsoluteFill
        style={{
          backgroundImage: `linear-gradient(${alpha('#ffffff', 0.03)} 1px, transparent 1px), linear-gradient(90deg, ${alpha('#ffffff', 0.03)} 1px, transparent 1px)`,
          backgroundSize: '54px 54px',
          maskImage: 'radial-gradient(ellipse 80% 60% at 50% 40%, black 20%, transparent 100%)',
        }}
      />
    </>
  );
}

/** Sahne cikisi: son 6 karede yukari kayip soner */
function useExit(frame: number, end: number) {
  return ramp(frame, end - 6, end, Easing.in(Easing.cubic));
}

/* ───────────── 0–3 sn: Pazartesi 09:00 ───────────── */

function Hook({ frame }: { frame: number }) {
  const [, e] = TL.scene('hook');
  if (frame >= e + 2) return null;
  const out = useExit(frame, e);
  const t = snap(frame, TL.at('hook.time'));
  const sub = soft(frame, TL.at('hook.sub'));
  // saniye cubugu: 09:00'a "oturur"
  const sweep = ramp(frame, 0, TL.at('hook.time'), Easing.out(Easing.cubic));
  return (
    <div style={{ position: 'absolute', left: SAFE.left, top: 470, opacity: 1 - out, transform: `translateY(${-out * 120}px)` }}>
      <BigLine frame={frame} at={TL.at('hook.day')} size={132} style={{ color: C.ink }}>
        Pazartesi,
      </BigLine>
      <div
        style={{
          fontFamily: fontDisplay,
          fontWeight: 800,
          fontSize: 330,
          lineHeight: 1,
          letterSpacing: '-0.06em',
          color: C.orange,
          opacity: clamp01(t * 1.5),
          transform: `scale(${1.25 - 0.25 * t})`,
          transformOrigin: 'left center',
          fontVariantNumeric: 'tabular-nums',
          marginTop: 10,
        }}
      >
        09:00
      </div>
      <div style={{ width: W, height: 8, borderRadius: 4, background: C.hair, marginTop: 34, overflow: 'hidden' }}>
        <div style={{ width: `${sweep * 100}%`, height: '100%', background: C.orange }} />
      </div>
      <div style={{ marginTop: 46, fontFamily: fontDisplay, fontWeight: 600, fontSize: 54, letterSpacing: '-0.02em', color: C.soft, opacity: sub, transform: `translateY(${(1 - sub) * 24}px)` }}>
        Haftanın ilk mesajı RanksUp&apos;tan.
      </div>
    </div>
  );
}

/* ───────────── 3–6 sn: soru ───────────── */

function Ask({ frame }: { frame: number }) {
  const [s, e] = TL.scene('ask');
  if (frame < s - 4 || frame >= e + 2) return null;
  const out = useExit(frame, e);
  const ans = snap(frame, TL.at('ask.ans'));
  return (
    <div style={{ position: 'absolute', left: SAFE.left, top: 520, opacity: 1 - out, transform: `translateY(${-out * 120}px)` }}>
      <BigLine frame={frame} at={TL.at('ask.l1')} size={104} style={{ color: C.ink }}>
        Markan AI
      </BigLine>
      <BigLine frame={frame} at={TL.at('ask.l1') + 2} size={104} style={{ color: C.ink }}>
        cevaplarında
      </BigLine>
      <BigLine frame={frame} at={TL.at('ask.l2')} size={104} style={{ color: C.orange }}>
        görünüyor mu?
      </BigLine>
      <div
        style={{
          marginTop: 70,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 22,
          padding: '26px 34px',
          borderRadius: 18,
          background: C.card,
          border: `1.5px solid ${C.hairStrong}`,
          fontFamily: fontDisplay,
          fontWeight: 700,
          fontSize: 50,
          letterSpacing: '-0.02em',
          opacity: clamp01(ans * 1.5),
          transform: `translateY(${(1 - ans) * 40}px)`,
        }}
      >
        <Hash size={46} color={C.orange} strokeWidth={2.6} />
        Cevap artık Slack kanalında.
      </div>
    </div>
  );
}

/* ───────────── 6–19 sn: kanal + ozet mesaji ───────────── */

const SITE = 'ornekklinik.com';
const LOST = ['İmplant için hangi klinik?', 'Diş beyazlatma ne kadar?', 'Kadıköy’de ortodontist öner'];

function Channel({ frame }: { frame: number }) {
  const [s] = TL.scene('channel');
  const [, lostEnd] = TL.scene('lost');
  if (frame < s - 6 || frame >= lostEnd + 2) return null;
  const inP = snap(frame, s, 30, 5);
  const out = useExit(frame, lostEnd);
  const [ls] = TL.scene('lost');
  const toLost = ramp(frame, ls - 2, ls + 10, Easing.inOut(Easing.cubic));
  return (
    <div style={{ position: 'absolute', inset: 0, opacity: 1 - out, transform: `translateY(${-out * 140}px)` }}>
      {/* baslik: once "her Pazartesi", sonra "gorunmedigin sorular" */}
      <div style={{ position: 'absolute', left: SAFE.left, top: 262, opacity: 1 - toLost, transform: `translateY(${-toLost * 30}px)` }}>
        <BigLine frame={frame} at={s} size={84} style={{ color: C.ink }}>
          Her Pazartesi,
        </BigLine>
        <BigLine frame={frame} at={s + 3} size={84} style={{ color: C.orange }}>
          kanalına gelir.
        </BigLine>
      </div>
      {frame >= ls - 4 ? (
        <div style={{ position: 'absolute', left: SAFE.left, top: 262 }}>
          <BigLine frame={frame} at={TL.at('lost.in')} size={84} style={{ color: C.ink }}>
            Görünmediğin
          </BigLine>
          <BigLine frame={frame} at={TL.at('lost.in') + 3} size={84} style={{ color: C.orange }}>
            soruları gösterir.
          </BigLine>
        </div>
      ) : null}

      <div
        style={{
          position: 'absolute',
          left: SAFE.left,
          top: 500,
          width: W,
          borderRadius: 28,
          background: C.card,
          border: `1.5px solid ${C.hair}`,
          boxShadow: `0 40px 120px ${alpha('#000000', 0.6)}`,
          overflow: 'hidden',
          opacity: clamp01(inP * 1.5),
          transform: `translateY(${(1 - inP) * 160}px) scale(${1 - toLost * 0.02})`,
        }}
      >
        <ChannelHeader />
        <Message frame={frame} lostFocus={toLost} />
      </div>

      <div style={{ position: 'absolute', left: SAFE.left, top: 1476, fontFamily: fontMono, fontSize: 24, color: C.dim, opacity: clamp01(inP) }}>
        Örnek ekran, temsili değerler
      </div>

      {frame >= ls ? <LostLine frame={frame} /> : null}
    </div>
  );
}

function ChannelHeader() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '26px 34px', borderBottom: `1.5px solid ${C.hair}`, background: C.card2 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontFamily: fontDisplay, fontWeight: 700, fontSize: 38, letterSpacing: '-0.02em' }}>
        <Hash size={36} color={C.soft} strokeWidth={2.4} />
        pazarlama
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 28, color: C.dim }}>
        <Users size={28} color={C.dim} />
        Slack
      </div>
    </div>
  );
}

function Row({ frame, at, children, dimmed = 0, style }: { frame: number; at: number; children: React.ReactNode; dimmed?: number; style?: React.CSSProperties }) {
  const p = snap(frame, at, 30, 3);
  return (
    <div style={{ opacity: clamp01(p * 1.6) * (1 - dimmed * 0.65), transform: `translateX(${(1 - p) * 30}px)`, ...style }}>
      {children}
    </div>
  );
}

function Message({ frame, lostFocus }: { frame: number; lostFocus: number }) {
  const msg = snap(frame, TL.at('ch.msg'));
  const mark = ramp(frame, TL.at('lost.mark') - 2, TL.at('lost.mark') + 8, Easing.out(Easing.cubic));
  const line = { fontSize: 31, lineHeight: 1.42, color: C.soft } as const;
  const b = { color: C.ink, fontWeight: 700 } as const;
  return (
    <div style={{ display: 'flex', gap: 20, padding: '28px 28px 30px', opacity: clamp01(msg * 1.5), transform: `translateY(${(1 - msg) * 30}px)` }}>
      <div style={{ flexShrink: 0 }}>
        <LogoMark size={68} />
      </div>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 14, marginBottom: 12 }}>
          <span style={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 35 }}>RanksUp</span>
          <span style={{ fontSize: 20, fontWeight: 700, color: C.soft, border: `1.5px solid ${C.hairStrong}`, borderRadius: 6, padding: '2px 8px' }}>uygulama</span>
          <span style={{ fontSize: 26, color: C.dim }}>09:00</span>
        </div>
        <div style={{ ...line, ...b, color: C.ink, marginBottom: 10 }}>{SITE}: haftalık AI görünürlük özeti</div>
        <Row frame={frame} at={TL.at('ch.r1')} dimmed={lostFocus}>
          <div style={line}>
            • Görünürlük skoru: <span style={b}>34</span>/100 <span style={{ color: C.green }}>(önceki ölçüme göre +5)</span>
          </div>
        </Row>
        <Row frame={frame} at={TL.at('ch.r2')} dimmed={lostFocus}>
          <div style={line}>
            • Göründüğü cevap: <span style={b}>12 / 40</span> (%30)
          </div>
        </Row>
        <Row frame={frame} at={TL.at('ch.r3')} dimmed={lostFocus}>
          <div style={line}>
            • Ses payı: <span style={b}>%18,5</span>
          </div>
        </Row>
        <Row frame={frame} at={TL.at('ch.r4')} dimmed={lostFocus}>
          <div style={line}>• Ton: 5 olumlu, 3 nötr, 0 olumsuz</div>
        </Row>
        <Row frame={frame} at={TL.at('ch.q')} style={{ marginTop: 12 }} dimmed={lostFocus * 0.4}>
          <div style={line}>
            <span style={b}>Sorular:</span> 6 soruda görünüyor, 4 soruda görünmüyor
          </div>
        </Row>
        {LOST.map((q, i) => (
          <Row key={q} frame={frame} at={TL.at(`ch.l${i + 1}`)}>
            <div
              style={{
                ...line,
                position: 'relative',
                color: mark > 0 ? `rgba(248,248,248,${0.72 + 0.28 * mark})` : C.soft,
              }}
            >
              <span
                style={{
                  position: 'absolute',
                  left: -10,
                  right: -10,
                  top: 4,
                  bottom: 4,
                  borderRadius: 8,
                  background: alpha(C.orange, 0.22),
                  transform: `scaleX(${clamp01(mark * 1.4 - i * 0.2)})`,
                  transformOrigin: 'left center',
                }}
              />
              <span style={{ position: 'relative' }}>• Görünmüyor: {q}</span>
            </div>
          </Row>
        ))}
        <Row frame={frame} at={TL.at('ch.link')} dimmed={lostFocus}>
          <div style={{ ...line, marginTop: 14, color: C.orange, fontWeight: 700, textDecoration: 'underline', textUnderlineOffset: 6 }}>Panelde aç</div>
        </Row>
      </div>
    </div>
  );
}

function LostLine({ frame }: { frame: number }) {
  const p = snap(frame, TL.at('lost.line'));
  return (
    <div
      style={{
        position: 'absolute',
        left: SAFE.left,
        top: 1392,
        fontFamily: fontDisplay,
        fontWeight: 700,
        fontSize: 52,
        letterSpacing: '-0.02em',
        color: C.ink,
        opacity: clamp01(p * 1.5),
        transform: `translateY(${(1 - p) * 30}px)`,
      }}
    >
      Neyi yazacağını bilirsin.
    </div>
  );
}

/* ───────────── 19–25 sn: 3 adimda kur ───────────── */

function Steps({ frame }: { frame: number }) {
  const [s, e] = TL.scene('steps');
  if (frame < s - 4 || frame >= e + 2) return null;
  const out = useExit(frame, e);
  const press = ramp(frame, TL.at('steps.s2') - 3, TL.at('steps.s2') + 3) - ramp(frame, TL.at('steps.s2') + 3, TL.at('steps.s2') + 9);
  const done = snap(frame, TL.at('steps.done'));
  const items: Array<{ at: string; n: string; title: string; body: React.ReactNode }> = [
    { at: 'steps.s1', n: '1', title: 'Bağlantılar sayfasını aç', body: <span style={{ display: 'inline-flex', alignItems: 'center', gap: 12 }}><Plug size={30} color={C.soft} /> RanksUp panelinde</span> },
    {
      at: 'steps.s2',
      n: '2',
      title: '“Slack’e ekle”ye bas',
      body: (
        <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
          <span
            style={{
              display: 'inline-block',
              padding: '14px 28px',
              borderRadius: 10,
              background: C.orange,
              color: '#000',
              fontFamily: fontDisplay,
              fontWeight: 700,
              fontSize: 32,
              transform: `scale(${1 - press * 0.06})`,
            }}
          >
            Slack&apos;e ekle
          </span>
          <MousePointer2 size={46} color={C.ink} fill={C.ink} style={{ position: 'absolute', left: 170, top: 40, transform: `translate(${(1 - press) * 10}px, ${(1 - press) * 10}px)` }} />
        </span>
      ),
    },
    { at: 'steps.s3', n: '3', title: 'Kanalını seç', body: <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><Hash size={30} color={C.soft} /> pazarlama</span> },
  ];
  return (
    <div style={{ position: 'absolute', inset: 0, opacity: 1 - out, transform: `translateY(${-out * 120}px)` }}>
      <div style={{ position: 'absolute', left: SAFE.left, top: 290 }}>
        <BigLine frame={frame} at={s} size={110} style={{ color: C.ink }}>
          3 adımda
        </BigLine>
        <BigLine frame={frame} at={s + 3} size={110} style={{ color: C.orange }}>
          kur.
        </BigLine>
      </div>
      <div style={{ position: 'absolute', left: SAFE.left, top: 620, width: W, display: 'flex', flexDirection: 'column', gap: 26 }}>
        {items.map((it) => {
          const p = snap(frame, TL.at(it.at), 30, 4);
          return (
            <div
              key={it.n}
              style={{
                display: 'flex',
                gap: 30,
                alignItems: 'flex-start',
                padding: '34px 36px',
                borderRadius: 24,
                background: C.card,
                border: `1.5px solid ${C.hair}`,
                opacity: clamp01(p * 1.6),
                transform: `translateY(${(1 - p) * 50}px)`,
              }}
            >
              <div style={{ width: 64, height: 64, flexShrink: 0, borderRadius: 32, border: `2px solid ${C.orange}`, color: C.orange, display: 'grid', placeItems: 'center', fontFamily: fontDisplay, fontWeight: 800, fontSize: 34 }}>{it.n}</div>
              <div>
                <div style={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 46, letterSpacing: '-0.02em', marginBottom: 16 }}>{it.title}</div>
                <div style={{ fontSize: 32, color: C.soft }}>{it.body}</div>
              </div>
            </div>
          );
        })}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 10, fontFamily: fontDisplay, fontWeight: 700, fontSize: 44, color: C.green, opacity: clamp01(done * 1.5), transform: `scale(${0.9 + 0.1 * done})`, transformOrigin: 'left center' }}>
          <Check size={48} color={C.green} strokeWidth={3} />
          Bağlandı. Gerisi otomatik.
        </div>
      </div>
    </div>
  );
}

/* ───────────── 25–31 sn: kapanis ───────────── */

function End({ frame }: { frame: number }) {
  const [s] = TL.scene('end');
  if (frame < s - 2) return null;
  const hit = snap(frame, TL.at('end.hit'));
  const tag = snap(frame, TL.at('end.tag'));
  const cta = snap(frame, TL.at('end.cta'));
  const url = soft(frame, TL.at('end.url'));
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
      <AbsoluteFill style={{ background: `radial-gradient(800px 700px at 50% 45%, ${alpha(C.orange, 0.22 * hit)}, transparent 70%)` }} />
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 54, marginTop: -60 }}>
        <div style={{ transform: `scale(${0.6 + 0.4 * hit})`, opacity: clamp01(hit * 1.5) }}>
          <LogoMark size={190} />
        </div>
        <div style={{ opacity: clamp01(hit * 1.4), transform: `translateY(${(1 - hit) * 30}px)` }}>
          <WordmarkMono size={120} color={C.ink} />
        </div>
        <div style={{ textAlign: 'center', fontFamily: fontDisplay, fontWeight: 800, fontSize: 92, lineHeight: 1.08, letterSpacing: '-0.04em', opacity: clamp01(tag * 1.5), transform: `translateY(${(1 - tag) * 40}px)` }}>
          artık <span style={{ color: C.orange }}>Slack&apos;te.</span>
        </div>
        <div
          style={{
            marginTop: 20,
            padding: '30px 56px',
            borderRadius: 18,
            background: C.orange,
            color: '#000',
            fontFamily: fontDisplay,
            fontWeight: 700,
            fontSize: 50,
            letterSpacing: '-0.02em',
            opacity: clamp01(cta * 1.5),
            transform: `scale(${0.85 + 0.15 * cta})`,
          }}
        >
          14 gün ücretsiz dene
        </div>
        <div style={{ fontFamily: fontMono, fontSize: 44, color: C.soft, opacity: url }}>ranksup.ai</div>
      </div>
    </AbsoluteFill>
  );
}
