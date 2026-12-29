import { Octokit } from '@octokit/rest';
import { PublishAdapter } from './base.js';
import type { PublishPayload, PublishResult } from './base.js';
import { pickString } from './credential-keys.js';

/**
 * GitHub repo adapter — markdown veya HTML dosyası commit eder.
 * credentials: { token, owner, repo, branch? }
 * config: { contentPath: 'content/blog', format: 'markdown' | 'html', commitMessage? }
 *   (eski kayitlar klasoru `path` adiyla tasir — o da okunur)
 *
 * Static site generator (Hugo, Jekyll, Astro, Next.js MDX) kullanan
 * kullanıcılar için ideal.
 */

/**
 * Depo icindeki klasor: bas/son "/" ve "./" atilir, bos → depo koku.
 *
 * NEDEN: panel katalogu klasoru config.contentPath diye kaydeder
 * (publish-targets.service.ts katalog); adaptor yalniz config.path okudugu icin
 * girilen klasor yok sayiliyor, yazilar hep content/blog'a gidiyordu. Formdan
 * "/content/posts/" gibi yazilan yol da "contents//content/posts//slug.md"
 * uretmesin.
 */
function githubContentDir(config: Record<string, unknown>): string {
  const raw = pickString(config, 'contentPath', 'path') ?? 'content/blog';
  return raw
    .replace(/\\/g, '/')
    .split('/')
    .filter((seg) => seg && seg !== '.')
    .join('/');
}

/**
 * Commit mesaji: katalogdaki sablon (varsayilan 'feat(blog): {title}') icindeki
 * her {title} yazinin basligiyla degistirilir. Eskiden sablon aynen
 * yaziliyordu — her commit "feat(blog): {title}" diye gidiyordu.
 */
function githubCommitMessage(template: unknown, title: string): string {
  const t = typeof template === 'string' ? template.trim() : '';
  return t ? t.split('{title}').join(title) : `Add: ${title}`;
}

/**
 * Yayin bicimi: 'commit' (varsayilan, eski davranis) dosyayi dogrudan dala yazar;
 * 'pull_request' dosyayi ayri bir dala yazip o dal icin PR acar — ekip inceleyip
 * birlestirmeden yazi depoya (ve siteye) girmez.
 */
export type GithubPublishMode = 'commit' | 'pull_request';

export function githubPublishMode(config: Record<string, unknown>): GithubPublishMode {
  return pickString(config, 'publishMode') === 'pull_request' ? 'pull_request' : 'commit';
}

/**
 * PR modunda yazinin dali: her yazi icin SABIT ad ("ranksup/<slug>"). Ayni yazi
 * yeniden yayinlaninca acik PR'i guncellenir, ikinci bir PR acilmaz. Git ref adinda
 * gecersiz karakterler (bosluk, ~^:?*[\ ve ardisik nokta) tireye cevrilir.
 */
export function githubReviewBranch(slug: string): string {
  const safe = slug
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/\.{2,}/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
  return `ranksup/${safe || 'yazi'}`;
}

/**
 * PR modunun yayin kaydina yazdigi adres mi (https://github.com/<sahip>/<depo>/pull/<no>)?
 * Son parca PR numarasidir, yazinin adi DEGIL; yazi da PR birlestirilene kadar depoda
 * (ve sitede) degildir. Kaydi okuyanlar (api republish-policy.ts liveEntrySlug, panel
 * manual-update.ts / publish-result.ts) bu ayrimi bununla yapar.
 */
export function isGithubPullRequestUrl(url: unknown): boolean {
  return typeof url === 'string' && /^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+(?:[/?#]|$)/i.test(url.trim());
}

export class GithubAdapter extends PublishAdapter {
  /**
   * format=html iken repoya dogrudan servis edilebilir bir .html dosyasi yazar
   * (GitHub Pages vb.) — tam sayfa gerekir. format=markdown iken bodyMd
   * kullanildigi icin bu bayrak zararsizdir.
   */
  get needsFullPage(): boolean { return true; }

  async publish(payload: PublishPayload): Promise<PublishResult> {
    const { token, owner, repo } = this.credentials;
    // Bos dize de varsayilana duser (?? yalniz undefined'i yakalardi)
    const branch = pickString(this.credentials, 'branch') ?? 'main';
    const { format = 'markdown', commitMessage } = this.config;

    const octokit = new Octokit({ auth: token });
    const ext = format === 'markdown' ? 'md' : 'html';
    const dir = githubContentDir(this.config);
    const filePath = dir ? `${dir}/${payload.slug}.${ext}` : `${payload.slug}.${ext}`;
    const content = format === 'markdown' ? payload.bodyMd : payload.bodyHtml;

    if (githubPublishMode(this.config) === 'pull_request') {
      return this.publishAsPullRequest(octokit, { owner, repo, base: branch, filePath, content, payload, commitMessage });
    }

    try {
      // Mevcut dosya var mı (sha gerekli update için)?
      let sha: string | undefined;
      try {
        const existing = await octokit.repos.getContent({ owner, repo, path: filePath, ref: branch });
        if ('sha' in existing.data) sha = existing.data.sha;
      } catch {
        // dosya yok — yeni create
      }

      const res = await octokit.repos.createOrUpdateFileContents({
        owner,
        repo,
        path: filePath,
        message: githubCommitMessage(commitMessage, payload.title),
        content: Buffer.from(content).toString('base64'),
        branch,
        sha,
        committer: { name: 'RanksUp', email: 'noreply@ranksup.ai' },
      });

      return {
        ok: true,
        externalUrl: res.data.content?.html_url ?? `https://github.com/${owner}/${repo}/blob/${branch}/${filePath}`,
        externalId: res.data.commit.sha,
      };
    } catch (err: any) {
      return { ok: false, error: err.message };
    }
  }

  /**
   * PR akisi (GitHub REST API):
   *  1. Hedef dalin (base) son commit'i okunur.
   *  2. Yazinin dali yoksa o commit'ten acilir. Dal var ama acik PR'i yoksa (onceki PR
   *     birlestirildi ya da kapatildi) dal base'in son haline cekilir — eski degisiklikler
   *     tekrar onerilmez.
   *  3. Dosya o dala yazilir (dalda varsa sha ile guncellenir).
   *  4. Acik PR varsa o kullanilir (yeni commit ona eklenir), yoksa yeni PR acilir.
   * Kayda PR adresi yazilir: yazi birlestirilene kadar sitede degildir. github.com adresi
   * sitenin alaninda olmadigi icin site haritasina girmez ve canlilik denetimi ona bakmaz.
   */
  private async publishAsPullRequest(
    octokit: Octokit,
    o: { owner: string; repo: string; base: string; filePath: string; content: string; payload: PublishPayload; commitMessage: unknown },
  ): Promise<PublishResult> {
    const { owner, repo, base, filePath, content, payload } = o;
    const head = githubReviewBranch(payload.slug);
    try {
      const baseRef = await octokit.git.getRef({ owner, repo, ref: `heads/${base}` });
      const baseSha = baseRef.data.object.sha;

      const open = await octokit.pulls.list({ owner, repo, state: 'open', head: `${owner}:${head}`, base, per_page: 1 });
      const existingPr = open.data[0];

      let branchExists = true;
      try {
        await octokit.git.getRef({ owner, repo, ref: `heads/${head}` });
      } catch (err: any) {
        if (err?.status !== 404) throw err;
        branchExists = false;
      }
      if (!branchExists) {
        await octokit.git.createRef({ owner, repo, ref: `refs/heads/${head}`, sha: baseSha });
      } else if (!existingPr) {
        await octokit.git.updateRef({ owner, repo, ref: `heads/${head}`, sha: baseSha, force: true });
      }

      // Acik PR yoksa dal az once base'in son commit'ine kuruldu: dosya o commit'ten okunur
      // (yeni tasinan daldan okumak GitHub'in eski kopyasina denk gelebilir, yanlis sha 409 verir)
      let sha: string | undefined;
      try {
        const existing = await octokit.repos.getContent({ owner, repo, path: filePath, ref: existingPr ? head : baseSha });
        if ('sha' in existing.data) sha = existing.data.sha;
      } catch {
        // dalda dosya yok — yeni create
      }

      const message = githubCommitMessage(o.commitMessage, payload.title);
      const res = await octokit.repos.createOrUpdateFileContents({
        owner,
        repo,
        path: filePath,
        message,
        content: Buffer.from(content).toString('base64'),
        branch: head,
        sha,
        committer: { name: 'RanksUp', email: 'noreply@ranksup.ai' },
      });

      const pr = existingPr ?? (await octokit.pulls.create({
        owner,
        repo,
        title: message,
        head,
        base,
        body: `RanksUp'ın hazırladığı yazı: **${payload.title}**\n\nDosya: \`${filePath}\`\n\nBu pull request'i birleştirdiğinizde yazı \`${base}\` dalına girer.`,
      })).data;

      return { ok: true, externalUrl: pr.html_url, externalId: res.data.commit.sha };
    } catch (err: any) {
      return { ok: false, error: err.message };
    }
  }

  async test(): Promise<boolean> {
    const { token, owner, repo } = this.credentials;
    try {
      const octokit = new Octokit({ auth: token });
      await octokit.repos.get({ owner, repo });
      return true;
    } catch {
      return false;
    }
  }
}
