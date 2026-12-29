import { describe, it, expect, vi, afterEach } from 'vitest';
import { GithubAdapter } from '@luviai/adapters';

/**
 * GitHub yayin hedefi — katalog ayarlari adaptore ulasiyor mu.
 *
 * NEDEN VAR: panel katalogu klasoru config.contentPath diye kaydeder, adaptor
 * config.path okuyordu: girilen klasor yok sayilip yazilar hep content/blog'a
 * gidiyordu. Commit mesaji sablonundaki {title} de hic doldurulmuyordu.
 *
 * Gercek ag yok: Octokit (@octokit/request) global fetch'i her istekte okur;
 * sahte fetch GitHub Contents API yanitlarini verir.
 */

type Call = { url: string; method: string; body: any };

function stubGithub(): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const method = String(init?.method ?? 'GET').toUpperCase();
    calls.push({ url: String(url), method, body: init?.body ? JSON.parse(String(init.body)) : null });
    const json = (status: number, data: unknown) =>
      new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });
    // Dosya henuz yok → 404; olusturma → 201
    if (method === 'GET') return json(404, { message: 'Not Found' });
    return json(201, { content: { html_url: 'https://github.com/o/r/blob/main/x.md' }, commit: { sha: 'abc123' } });
  }));
  return calls;
}

/** Contents API yolundaki dosya yolu (Octokit {path}'i yuzde kodlar) */
const filePathOf = (c: Call) => decodeURIComponent(new URL(c.url).pathname.replace(/^\/repos\/o\/r\/contents\//, ''));

const creds = { token: 'ghp_test', owner: 'o', repo: 'r' };
const payload = { slug: 'yazi', title: 'Yeni Yazı: {title} değil', bodyHtml: '<p>x</p>', bodyMd: '# Yazı' };

afterEach(() => vi.unstubAllGlobals());

describe('GithubAdapter — katalog alanlari', () => {
  it('config.contentPath kullanilir; bas/son "/" atilir; {title} her yerde baslikla degisir', async () => {
    const calls = stubGithub();
    const r = await new GithubAdapter(creds, { contentPath: '/content/posts/', commitMessage: 'feat(blog): {title} ({title})' }).publish(payload);
    expect(r).toEqual({ ok: true, externalId: 'abc123', externalUrl: 'https://github.com/o/r/blob/main/x.md' });
    const put = calls.find((c) => c.method === 'PUT')!;
    expect(filePathOf(put)).toBe('content/posts/yazi.md');
    expect(put.body.message).toBe('feat(blog): Yeni Yazı: {title} değil (Yeni Yazı: {title} değil)');
    expect(put.body.branch).toBe('main');
    expect(Buffer.from(put.body.content, 'base64').toString()).toBe('# Yazı');
  });

  it('eski kayit config.path ile calismaya devam eder; ikisi yoksa content/blog', async () => {
    let calls = stubGithub();
    await new GithubAdapter(creds, { path: 'icerik' }).publish(payload);
    expect(filePathOf(calls.find((c) => c.method === 'PUT')!)).toBe('icerik/yazi.md');

    calls = stubGithub();
    await new GithubAdapter(creds, { contentPath: 'yeni', path: 'eski' }).publish(payload);
    expect(filePathOf(calls.find((c) => c.method === 'PUT')!)).toBe('yeni/yazi.md');

    calls = stubGithub();
    await new GithubAdapter(creds, {}).publish(payload);
    expect(filePathOf(calls.find((c) => c.method === 'PUT')!)).toBe('content/blog/yazi.md');
  });

  it('"/" depo kokudur; bos sablon ve bos branch varsayilana duser', async () => {
    const calls = stubGithub();
    await new GithubAdapter({ ...creds, branch: '' }, { contentPath: '/', commitMessage: '  ' }).publish(payload);
    const put = calls.find((c) => c.method === 'PUT')!;
    expect(filePathOf(put)).toBe('yazi.md');
    expect(put.body.message).toBe('Add: Yeni Yazı: {title} değil');
    expect(put.body.branch).toBe('main');
  });
});

/**
 * PR modu (publishMode: 'pull_request') — sahte GitHub: dal/PR durumu parametreyle verilir.
 * Yollar (GitHub REST): GET git/ref/heads/<dal>, POST git/refs, PATCH git/refs/heads/<dal>,
 * GET pulls?head=..., POST pulls, GET/PUT contents/<yol>.
 */
function stubGithubPr(opts: { branchExists: boolean; openPr: boolean; fileOnBranch?: boolean }): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const method = String(init?.method ?? 'GET').toUpperCase();
    calls.push({ url: String(url), method, body: init?.body ? JSON.parse(String(init.body)) : null });
    const json = (status: number, data: unknown) =>
      new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });
    const path = decodeURIComponent(new URL(String(url)).pathname);
    if (method === 'GET' && path === '/repos/o/r/git/ref/heads/main') return json(200, { object: { sha: 'base-sha' } });
    if (method === 'GET' && path.startsWith('/repos/o/r/git/ref/heads/ranksup/')) {
      return opts.branchExists ? json(200, { object: { sha: 'eski-sha' } }) : json(404, { message: 'Not Found' });
    }
    if (method === 'POST' && path === '/repos/o/r/git/refs') return json(201, {});
    if (method === 'PATCH' && path.startsWith('/repos/o/r/git/refs/heads/ranksup/')) return json(200, {});
    if (method === 'GET' && path === '/repos/o/r/pulls') {
      return json(200, opts.openPr ? [{ number: 7, html_url: 'https://github.com/o/r/pull/7' }] : []);
    }
    if (method === 'POST' && path === '/repos/o/r/pulls') return json(201, { number: 8, html_url: 'https://github.com/o/r/pull/8' });
    if (method === 'GET' && path.startsWith('/repos/o/r/contents/')) {
      return opts.fileOnBranch ? json(200, { sha: 'dosya-sha' }) : json(404, { message: 'Not Found' });
    }
    if (method === 'PUT' && path.startsWith('/repos/o/r/contents/')) return json(201, { content: { html_url: 'x' }, commit: { sha: 'yeni-commit' } });
    return json(500, { message: `beklenmeyen istek ${method} ${path}` });
  }));
  return calls;
}

const prConfig = { contentPath: 'content/posts', publishMode: 'pull_request' };
/** Mevcut dosyanin sha'si hangi dal / commit'ten okundu */
const readRefOf = (calls: Call[]) => new URL(calls.find((c) => c.method === 'GET' && c.url.includes('/contents/'))!.url).searchParams.get('ref');

describe('GithubAdapter — pull request modu', () => {
  it('dal yoksa base\'ten acilir, dosya o dala yazilir, PR acilir; kayda PR adresi yazilir', async () => {
    const calls = stubGithubPr({ branchExists: false, openPr: false });
    const r = await new GithubAdapter(creds, prConfig).publish(payload);
    expect(r).toEqual({ ok: true, externalUrl: 'https://github.com/o/r/pull/8', externalId: 'yeni-commit' });

    const createRef = calls.find((c) => c.method === 'POST' && c.url.includes('/git/refs'))!;
    expect(createRef.body).toEqual({ ref: 'refs/heads/ranksup/yazi', sha: 'base-sha' });

    const put = calls.find((c) => c.method === 'PUT')!;
    expect(filePathOf(put)).toBe('content/posts/yazi.md');
    expect(put.body.branch).toBe('ranksup/yazi');
    expect(put.body.sha).toBeUndefined();
    // Yeni kurulan daldan degil, kuruldugu commit'ten okunur (GitHub dali gec gosterebilir)
    expect(readRefOf(calls)).toBe('base-sha');

    const pr = calls.find((c) => c.method === 'POST' && new URL(c.url).pathname === '/repos/o/r/pulls')!;
    expect(pr.body.head).toBe('ranksup/yazi');
    expect(pr.body.base).toBe('main');
    // Dogrudan dala yazilmaz
    expect(calls.some((c) => c.method === 'PUT' && c.body?.branch === 'main')).toBe(false);
  });

  it('acik PR varsa ayni dala yazilir, yeni PR acilmaz, dal sifirlanmaz', async () => {
    const calls = stubGithubPr({ branchExists: true, openPr: true, fileOnBranch: true });
    const r = await new GithubAdapter(creds, prConfig).publish(payload);
    expect(r).toEqual({ ok: true, externalUrl: 'https://github.com/o/r/pull/7', externalId: 'yeni-commit' });
    expect(calls.find((c) => c.method === 'PUT')!.body.sha).toBe('dosya-sha');
    // Acik PR'in dosyasi kendi dalindan okunur (base'deki surum eski ya da yok)
    expect(readRefOf(calls)).toBe('ranksup/yazi');
    expect(calls.some((c) => c.method === 'POST' && new URL(c.url).pathname === '/repos/o/r/pulls')).toBe(false);
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('dal var ama acik PR yoksa (onceki birlestirildi) dal base\'in son haline cekilir ve yeni PR acilir', async () => {
    const calls = stubGithubPr({ branchExists: true, openPr: false, fileOnBranch: true });
    const r = await new GithubAdapter(creds, prConfig).publish(payload);
    expect(r.externalUrl).toBe('https://github.com/o/r/pull/8');
    const patch = calls.find((c) => c.method === 'PATCH')!;
    expect(patch.body).toEqual({ sha: 'base-sha', force: true });
    // Birlestirilen yazi base'de duruyor: dosya onun sha'siyla guncellenir
    expect(readRefOf(calls)).toBe('base-sha');
    expect(calls.find((c) => c.method === 'PUT')!.body.sha).toBe('dosya-sha');
  });

  it('publishMode yoksa ya da bilinmiyorsa eski davranis: dogrudan dala commit', async () => {
    const calls = stubGithub();
    await new GithubAdapter(creds, { contentPath: 'x', publishMode: 'bilinmeyen' }).publish(payload);
    expect(calls.find((c) => c.method === 'PUT')!.body.branch).toBe('main');
    expect(calls.some((c) => c.url.includes('/pulls'))).toBe(false);
  });
});

describe('isGithubPullRequestUrl', () => {
  it('yalniz pull request adresi; depodaki dosya, baska site ve bos deger degil', async () => {
    const { isGithubPullRequestUrl } = await import('@luviai/adapters');
    for (const url of ['https://github.com/o/r/pull/8', 'https://github.com/o/r/pull/8/files', 'https://github.com/o/r/pull/8#issuecomment-1']) {
      expect(isGithubPullRequestUrl(url), url).toBe(true);
    }
    for (const url of ['https://github.com/o/r/blob/main/pull/8.md', 'https://github.com/o/r/pulls', 'https://site.example/o/r/pull/8', '', undefined, 8]) {
      expect(isGithubPullRequestUrl(url), String(url)).toBe(false);
    }
  });
});

describe('githubReviewBranch', () => {
  it('slug git ref adina uygun hale getirilir', async () => {
    const { githubReviewBranch } = await import('@luviai/adapters');
    expect(githubReviewBranch('yapay-zeka-rehberi')).toBe('ranksup/yapay-zeka-rehberi');
    expect(githubReviewBranch('Kötü Ad..~^:?')).toBe('ranksup/k-t-ad');
    expect(githubReviewBranch('')).toBe('ranksup/yazi');
  });
});
