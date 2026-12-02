/**
 * Surum notu bildirimi — aktif sitesi olan her kullaniciya TEK in-app bildirim.
 *
 * Kullanim (apps/api icinde):
 *   npx tsx scripts/notify-release.ts --ref 2026-08-r1            # kuru kosum: kim alacak
 *   npx tsx scripts/notify-release.ts --ref 2026-08-r1 --apply    # yaz
 *
 * Idempotent: ayni --ref ile ikinci kosum, zaten bildirim alanlari atlar
 * (refKind='release-note', refId=ref). Geri almak icin:
 *   DELETE FROM notifications WHERE refKind='release-note' AND refId='<ref>';
 *
 * Metin bu dosyada versiyonlanir (RELEASE_NOTES) — musteriye ne soylendigi
 * commit gecmisinden okunabilsin.
 */
import { PrismaClient } from '@prisma/client';

const RELEASE_NOTES: Record<string, { title: string; body: string; link: string }> = {
  '2026-08-r1': {
    title: 'Ölçümü daha dürüst hale getirdik — bazı sayılar düşebilir',
    body: [
      'Markanızın adının geçtiği sorular (örn. "X güvenilir mi?") artık manşet AI görünürlük skoruna girmiyor: o sorularda anılmak görünürlük değil, tanınırlıktı.',
      'Geçmiş ölçümler de aynı kuralla yeniden hesaplandı; bu yüzden skorlarınız düşmüş görünebilir — siteniz kötüleşmedi, ölçüm netleşti.',
      'Yakında ikinci aşama: manşet skor 7 günlük ortalamaya geçecek, Agent Readiness metodolojisi v2 olacak ve bazı puanlar yeniden oynayabilir. Ayrıntılar panelde sayıların yanındaki açıklamalarda.',
    ].join('\n\n'),
    link: '/sites',
  },
  // 02.12.2026 — PR #202. Her cumlenin dayanagi: Google gen-ai-controls + gen-ai-attribution-factuality
  // (24.11.2026), blog 2026/12/the-ai-search-conversation ve 2026/10/ai-training-control, Favorites
  // belgesi, Anthropic bot sayfasi. Hepsi 02.12.2026'da birinci kaynaktan okundu.
  '2026-12-google-ai': {
    title: 'Google’ın Aralık 2026 yapay zekâ değişiklikleri panele işlendi',
    body: [
      'Favoriler: Google, “Preferred Sources” özelliğinin adını “Favoriler” yaptı. Analitik → Google AI sekmesindeki kart yeni düğme koduyla güncellendi. Okuyucu sitenizi favorilerine eklerse içeriğiniz ona AI Modu ve AI Bakışı’nda daha sık, Favori rozetiyle çıkabiliyor.',
      'Search Console’da yeni bir ayar var: Ayarlar’daki “Search generative AI” ayarı sitenizi bu özelliklerden çıkarıyorsa bağlantılarınız AI Bakışı ve AI Modu’nda gösterilmez. Bir kez kontrol etmenizi öneririz.',
      'Google-Extended: Google’a göre robots.txt’te bu botu engellemek yalnız eğitimi değil, Gemini gibi ürünlerde kaynak gösterilmeyi de sınırlıyor; AI Bakışı ve AI Modu’nu etkilemiyor. Site Skoru’ndaki açıklama buna göre güncellendi.',
      'Bot Takibi: Sitenize eklediğiniz izleme kodu artık Claude-User, Claude-SearchBot ve Meta-ExternalFetcher ziyaretlerini de ayrı adla sayıyor.',
    ].join('\n\n'),
    link: '/sites',
  },
  // 02.12.2026 — PR #204. Dayanak: Search Analytics API belgesi (brandedClassification, webMultimodal),
  // Search Central blogu 2026/12/search-generative-ai-insights, Google using-gen-ai-content, IPTC Photo
  // Metadata standardi. Hepsi 02.12.2026'da birinci kaynaktan okundu.
  '2026-12-google-ai-2': {
    title: 'Analitik’e Google’dan iki yeni veri eklendi',
    body: [
      'Markasız tıklama payı: Search Console bağlı sitelerde Analitik → Genel’deki karta Google’ın kendi markalı / markasız sınıflandırması da eklendi. Google bu veriyi yalnız yeterli trafiği olan mülklere veriyor; sitenizde yoksa bu satır görünmez.',
      'Görselle arama: Google Lens, Circle to Search ve Google’a görsel yükleyerek yapılan aramalardan gelen tıklama ve gösterim ayrı bir kartta (bu aramalardan gösterim aldıysanız).',
      'Google AI sekmesinde, Search Console Insights’a kademeli eklenen “Generative AI features” kartının ne gösterdiği anlatılıyor: AI Bakışı ve AI Modu’nda göründüğünüz soru grupları ve gösterim payı.',
      'RanksUp’ın ürettiği makale görselleri artık yapay zekâ ile üretildiklerini bildiren standart IPTC bilgisini taşıyor. Google bunu e-ticaret siteleri için zorunlu tutuyor.',
    ].join('\n\n'),
    link: '/sites',
  },
  // 02.12.2026 — PR #205. Dayanak: Search Central blogu 2026/12/the-ai-search-conversation
  // ("unique, non-commodity content that demonstrates your expertise ... or shows experience").
  '2026-12-ozgun-bilgi': {
    title: 'Makale üretirken kendi deneyiminizi ekleyebilirsiniz',
    body: [
      'Makale üretimi olan paketlerde, İçerikler’de “Üret”e bastığınızda artık isteğe bağlı bir “Bu konuda size özgü bilgi” alanı açılıyor. Kendi deneyiminizi, test sonucunuzu, fiyatınızı ya da süreç ayrıntınızı yazabilirsiniz; boş bırakırsanız makale eskisi gibi üretilir.',
      'Yazar yalnız sizin yazdığınız bilgiyi sitenize ait gösterir; burada olmayan bir deneyim ya da rakam sitenize aitmiş gibi yazılmaz. Verdiğiniz bilgilere dayanan ifadeler kalite kontrolünde kaynaklı sayılır.',
      'Neden: Google 1 Aralık 2026’da, herkesin yazdığı genel içerik yerine uzmanlığınızı ve deneyiminizi gösteren özgün içeriği önerdi.',
    ].join('\n\n'),
    link: '/sites',
  },
};

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const refIdx = args.indexOf('--ref');
const REF = refIdx >= 0 ? args[refIdx + 1] : '';

async function main() {
  const note = RELEASE_NOTES[REF];
  if (!note) {
    console.error(`Bilinmeyen --ref: "${REF}". Tanimli: ${Object.keys(RELEASE_NOTES).join(', ')}`);
    process.exit(1);
  }
  const prisma = new PrismaClient();
  try {
    const sites = await prisma.site.findMany({
      where: { status: { in: ['ACTIVE', 'AUDIT_COMPLETE'] as any } },
      select: { userId: true },
    });
    const userIds = [...new Set(sites.map((s) => s.userId))];
    const already = await prisma.notification.findMany({
      where: { refKind: 'release-note', refId: REF, userId: { in: userIds } },
      select: { userId: true },
    });
    const done = new Set(already.map((n) => n.userId));
    const targets = userIds.filter((u) => !done.has(u));

    console.log(`Aktif siteli kullanici: ${userIds.length} · zaten bildirim alan: ${done.size} · gonderilecek: ${targets.length}`);
    console.log(`Baslik: ${note.title}`);
    if (!APPLY) {
      console.log('(kuru kosum — yazilmadi) Yazmak icin: --apply');
      return;
    }
    let sent = 0;
    for (const userId of targets) {
      await prisma.notification.create({
        data: {
          userId,
          type: 'SYSTEM' as any,
          title: note.title,
          body: note.body,
          link: note.link,
          refKind: 'release-note',
          refId: REF,
          channels: ['inapp'] as any,
        },
      });
      sent++;
    }
    console.log(`Gonderildi: ${sent}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
