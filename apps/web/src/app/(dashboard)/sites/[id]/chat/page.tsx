'use client';

import { useEffect, useRef, useState } from 'react';
import { bicimDili } from '@/lib/ceviri/durum';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { useSiteContext } from '../site-context';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { api, ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  MessageSquare, Send, Loader2, Sparkles, History, Plus, Trash2,
  Wrench, ChevronDown, Database,
} from 'lucide-react';
import { SectionHeader } from '@/components/ui/section-header';
import { UpgradeButton } from '@/components/upgrade-gate';
import { upgradeOfferOfError, type UpgradeOffer } from '@/lib/plan-limit';

/**
 * RanksUp Chat — verinin üstünde konuşan asistan + skill kataloğu.
 * "Bu hafta görünürlüğüm neden düştü?" → asistan tool'larla gerçek
 * sayıları çekip cevaplar; tool çağrıları şeffaf gösterilir.
 */

type Msg = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: Array<{ name: string; input: any; resultSummary: string }>;
  skill?: string | null;
  /** Sunucunun "bu mesaj cevaplanmadi" notu (mesaj hakki / AI butcesi); model cevabi degil */
  notice?: boolean;
  /**
   * Notun yukseltme yolu (sunucunun `upgrade` alani). Yalniz paket almak siniri kaldiriyorsa
   * dolu: Baslangic'ta "Profesyonel'e geç"; Profesyonel'de bos (hak yeni ayda yenilenir).
   */
  offer?: UpgradeOffer | null;
};

/**
 * Sunucunun mesaji CEVAPLAMADIGI ama bir hata da olmayan durumlar (api quota.service):
 *  - CHAT_MESSAGE_LIMIT: hesabin Asistan mesaji hakki doldu (plans.ts chatMessagesPerMonth)
 *  - AI_BUDGET_EXHAUSTED: site sahibinin aylik AI butcesi doldu
 * Sunucunun Turkce metni (sinir, ne zaman yenilendigi, varsa yukseltme yolu) sohbetin icinde
 * asistan tarafinda bir not olarak gosterilir. Eskiden her hata ham bildirim (toast) olarak
 * cikiyor, soru balonu silinip metin girdiye geri konuyordu; sinir bir ariza gibi gorunurdu.
 */
const NOTICE_CODES = new Set(['CHAT_MESSAGE_LIMIT', 'AI_BUDGET_EXHAUSTED']);

/** Gorev turu → Turkce ad (API etiketleri Ingilizce gelir) */
const TAG_LABEL: Record<string, string> = {
  AGENT: 'Plan',
  PROMPTS: 'Soru seti',
  REPORT: 'Rapor',
  BRIEFING: 'Özet',
  TREND: 'Trend',
  DIAGNOSTIC: 'Teşhis',
  CONTENT: 'İçerik',
  YOUTUBE: 'YouTube',
  LINKEDIN: 'LinkedIn',
  ASO: 'ASO',
};

/** Gorevin kullandigi veri adlari — kullanicinin panelde gordugu adlarla */
const ACCESS_LABEL: Record<string, string> = {
  Citations: 'Atıflar',
  KPI: 'Göstergeler',
  Fanout: 'Alt sorular',
  Promptlar: 'Takip edilen sorular',
  'Agent Readiness': 'Ajan hazırlığı',
  Keywords: 'Anahtar kelimeler',
  Reviews: 'Yorumlar',
};

/**
 * 18.11.2026 sahip: "asistan sayfasini gizleyelim". Menude ve komut paletinde yok (lib/site-nav);
 * sayfa yalniz yoneticiye acilir, musteri Genel Bakis'a yonlenir. Mesaj ucu da musteriye kapali
 * (api chat/chat-access.ts) — adres elle yazilsa bile model cagrisi olusmaz.
 */
export default function ChatPage() {
  const { site } = useSiteContext();
  const router = useRouter();
  const { data: session, status } = useSession();
  const yonetici = session?.user?.role === 'ADMIN';
  useEffect(() => {
    if (status !== 'loading' && !yonetici) router.replace(`/sites/${site.id}`);
  }, [status, yonetici, router, site.id]);
  if (!yonetici) return null;
  return <ChatScreen />;
}

function ChatScreen() {
  const { site } = useSiteContext();
  const [skills, setSkills] = useState<any[]>([]);
  const [conversations, setConversations] = useState<any[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [openTools, setOpenTools] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.listChatSkills(site.id).then(setSkills).catch(() => {});
    api.listChatConversations(site.id).then(setConversations).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [site.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const openConversation = async (id: string) => {
    try {
      const conv = await api.getChatConversation(site.id, id);
      setConversationId(conv.id);
      setMessages(conv.messages.map((m: any) => ({
        id: m.id, role: m.role, content: m.content, toolCalls: m.toolCalls ?? undefined, skill: m.skill,
      })));
      setShowHistory(false);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const newConversation = () => {
    setConversationId(null);
    setMessages([]);
    setShowHistory(false);
  };

  const removeConversation = async (id: string) => {
    try {
      await api.deleteChatConversation(site.id, id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (conversationId === id) newConversation();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const send = async (opts: { message?: string; skill?: string }) => {
    const text = opts.message?.trim() ?? '';
    if (!opts.skill && !text) return;
    setSending(true);
    setInput('');
    const skillName = opts.skill ? skills.find((s) => s.key === opts.skill)?.name : null;
    setMessages((prev) => [...prev, {
      id: `tmp-${Date.now()}`,
      role: 'user',
      content: text || `▶ ${skillName ?? opts.skill}`,
      skill: opts.skill ?? null,
    }]);
    try {
      const res = await api.sendChatMessage(site.id, {
        conversationId: conversationId ?? undefined,
        message: text || undefined,
        skill: opts.skill,
      });
      setConversationId(res.conversationId);
      setMessages((prev) => [...prev, {
        id: res.message.id,
        role: 'assistant',
        content: res.message.content,
        toolCalls: res.message.toolCalls,
      }]);
      api.listChatConversations(site.id).then(setConversations).catch(() => {});
    } catch (err: any) {
      if (err instanceof ApiError && err.code && NOTICE_CODES.has(err.code)) {
        // Soru balonu yerinde kalir; altina sunucunun aciklamasi asistan notu olarak eklenir
        const offer = upgradeOfferOfError(err.rawBody);
        setMessages((prev) => [...prev, {
          id: `notice-${Date.now()}`, role: 'assistant', content: err.message, notice: true,
          offer: offer && offer.kind !== 'wait' ? offer : null,
        }]);
      } else {
        toast.error(err.message);
        setMessages((prev) => prev.slice(0, -1));
        setInput(text);
      }
    } finally {
      setSending(false);
    }
  };

  const emptyState = messages.length === 0;

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <SectionHeader icon={MessageSquare} title="Asistan" description="Verilerin üzerinden soru sor: atıflar, takip ettiğin soruların sonuçları, skorlar ve ASO verisi sohbetin içinde." />
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setShowHistory((v) => !v)}>
            <History className="h-4 w-4 mr-1.5" /> Geçmiş
            {conversations.length > 0 && <Badge variant="outline" className="ml-1.5 px-1.5 font-mono font-normal tabular-nums">{conversations.length}</Badge>}
          </Button>
          <Button variant="outline" size="sm" onClick={newConversation}>
            <Plus className="h-4 w-4 mr-1.5" /> Yeni
          </Button>
        </div>
      </div>

      {showHistory && (
        <Card>
          <CardContent className="p-3 space-y-1 max-h-64 overflow-y-auto">
            {conversations.length === 0 && (
              <div className="text-xs text-muted-foreground p-2">Henüz konuşma yok</div>
            )}
            {conversations.map((c) => (
              <div key={c.id} className="flex items-center gap-2 rounded-md hover:bg-muted/60 px-2 py-1.5">
                <button type="button" onClick={() => openConversation(c.id)} className="flex-1 text-left min-w-0">
                  <div className="text-sm truncate">{c.title ?? 'Adsız konuşma'}</div>
                  <div className="font-mono text-vitrin-rail text-muted-foreground">
                    {c._count?.messages ?? 0} mesaj · {new Date(c.updatedAt).toLocaleString(bicimDili())}
                  </div>
                </button>
                <Button size="sm" variant="ghost" onClick={() => removeConversation(c.id)}>
                  <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Mesajlar */}
      {!emptyState && (
        <Card>
          <CardContent className="p-4 space-y-4 max-h-[55vh] overflow-y-auto">
            {messages.map((m) => (
              <div key={m.id} className={cn('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
                <div className={cn(
                  'max-w-[85%] rounded-lg px-4 py-2.5 text-sm',
                  m.role === 'user'
                    ? 'bg-foreground text-background'
                    : 'bg-muted/60',
                  m.notice && 'border border-warning/50',
                )}>
                  {m.role === 'assistant' ? (
                    <>
                      {Array.isArray(m.toolCalls) && m.toolCalls.length > 0 && (
                        <div className="mb-2">
                          <button
                            type="button"
                            onClick={() => setOpenTools(openTools === m.id ? null : m.id)}
                            className="flex items-center gap-1.5 text-label font-normal text-muted-foreground transition-colors hover:text-foreground"
                          >
                            <Database className="h-3 w-3" />
                            {m.toolCalls.length} veri sorgusu
                            <ChevronDown className={cn('h-3 w-3 transition-transform', openTools === m.id && 'rotate-180')} />
                          </button>
                          {openTools === m.id && (
                            <div className="mt-1.5 space-y-1">
                              {m.toolCalls.map((t, i) => (
                                <div key={i} className="rounded border bg-background px-2 py-1 font-mono text-vitrin-rail">
                                  <span className="text-foreground">{t.name}</span>
                                  <span className="text-muted-foreground"> {JSON.stringify(t.input).slice(0, 120)}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                      <div
                        className="prose prose-sm prose-neutral dark:prose-invert max-w-none prose-headings:font-medium prose-headings:tracking-tight prose-strong:font-medium prose-th:font-medium prose-a:font-normal prose-a:text-foreground prose-code:font-normal prose-code:before:content-none prose-code:after:content-none prose-thead:border-border prose-tr:border-border prose-hr:border-border [&>*:first-child]:mt-0 [&>*:last-child]:mb-0"
                        // Asistan cikti akisina tool sonuclari uzerinden DIS metin
                        // (Reddit snippet, magaza yorumu) girer — marked raw HTML'i
                        // aynen gecirir, o yuzden sink'te DOMPurify sart (stored XSS).
                        // eslint-disable-next-line react/no-danger
                        dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(marked.parse(m.content, { async: false }) as string) }}
                      />
                      {/* Sinir notu: paket almak siniri kaldiriyorsa yolu gosteren dugme */}
                      {m.notice && m.offer && <UpgradeButton offer={m.offer} reason={m.content} className="mt-2.5" />}
                    </>
                  ) : (
                    <span className="whitespace-pre-wrap">{m.content}</span>
                  )}
                </div>
              </div>
            ))}
            {sending && (
              <div className="flex justify-start">
                <div className="rounded-lg bg-muted/60 px-4 py-2.5 text-sm flex items-center gap-2 text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Veriler inceleniyor…
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </CardContent>
        </Card>
      )}

      {/* Girdi */}
      <Card>
        <CardContent className="p-3">
          <form
            onSubmit={(e) => { e.preventDefault(); send({ message: input }); }}
            className="flex items-center gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={emptyState ? 'Ne istersen sor… (ör. "Bu hafta görünürlüğüm neden düştü?")' : 'Devam et…'}
              className="flex-1 bg-transparent outline-none text-sm px-2 py-2"
              disabled={sending}
            />
            <Button type="submit" size="sm" disabled={sending || !input.trim()}>
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Skill kataloğu */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-panel-3">Hazır görevler</h3>
        </div>
        <div className="grid md:grid-cols-2 gap-2.5">
          {skills.map((s) => (
            <button
              key={s.key}
              type="button"
              disabled={sending}
              onClick={() => {
                if (s.needsInput && !input.trim()) {
                  toast.info(s.inputPlaceholder ?? 'Önce yukarıya girdini yaz, sonra tekrar tıkla');
                  return;
                }
                send({ skill: s.key, message: input });
              }}
              className="text-left rounded-lg border bg-card hover:border-foreground/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors p-4 space-y-1 disabled:opacity-50"
            >
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium">{s.name}</span>
                <Badge variant="secondary">{TAG_LABEL[s.tag] ?? s.tag}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">{s.description}</p>
              <div className="flex items-center gap-1 text-label font-normal text-muted-foreground/80">
                <Wrench className="h-3 w-3" aria-hidden /> Kullandığı veri: {s.accesses.map((a: string) => ACCESS_LABEL[a] ?? a).join(', ')}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
