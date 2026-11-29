import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SlackOAuthService, isSlackWebhookUrl, slackConnectionLabel } from './slack-oauth.service.js';
import { OAuthFlowError } from './oauth-state.js';

const HOOK = 'https://hooks.slack.com/services/T000/B000/XXXX';

function make() {
  const update = vi.fn(async () => ({ id: 's1' }));
  const svc = new SlackOAuthService({ site: { update } } as never);
  return { svc, update };
}

describe('isSlackWebhookUrl', () => {
  it('yalniz https://hooks.slack.com/services/...', () => {
    expect(isSlackWebhookUrl(HOOK)).toBe(true);
    expect(isSlackWebhookUrl('http://hooks.slack.com/services/a')).toBe(false);
    expect(isSlackWebhookUrl('https://evil.example/services/a')).toBe(false);
    expect(isSlackWebhookUrl('https://hooks.slack.com.evil.example/services/a')).toBe(false);
    expect(isSlackWebhookUrl(null)).toBe(false);
  });
});

describe('slackConnectionLabel', () => {
  it('"#kanal (Alan)"; eksik parcayla da calisir', () => {
    expect(slackConnectionLabel('#pazarlama', 'Acme')).toBe('#pazarlama (Acme)');
    expect(slackConnectionLabel('pazarlama', 'Acme')).toBe('#pazarlama (Acme)');
    expect(slackConnectionLabel('#genel', undefined)).toBe('#genel');
    expect(slackConnectionLabel(undefined, undefined)).toBeNull();
  });
});

describe('SlackOAuthService', () => {
  const env = { ...process.env };
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.SLACK_CLIENT_ID = 'cid';
    process.env.SLACK_CLIENT_SECRET = 'sec';
    process.env.API_BASE_URL = 'https://ranksup.ai';
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    process.env = { ...env };
    vi.unstubAllGlobals();
  });

  it('anahtar yoksa kapali', () => {
    delete process.env.SLACK_CLIENT_SECRET;
    expect(make().svc.isConfigured()).toBe(false);
  });

  it('izin adresi: incoming-webhook, https geri donus, state', () => {
    const url = new URL(make().svc.buildAuthorizationUrl('NONCE'));
    expect(url.origin + url.pathname).toBe('https://slack.com/oauth/v2/authorize');
    expect(url.searchParams.get('scope')).toBe('incoming-webhook');
    expect(url.searchParams.get('redirect_uri')).toBe('https://ranksup.ai/api/auth/slack/callback');
    expect(url.searchParams.get('state')).toBe('NONCE');
    expect(url.searchParams.get('client_id')).toBe('cid');
  });

  it('basarili takas: adres + tur + kanal adi kaydedilir, kanala karsilama gider', async () => {
    fetchMock
      .mockResolvedValueOnce({ json: async () => ({ ok: true, access_token: 'xoxb-gizli', team: { name: 'Acme' }, incoming_webhook: { url: HOOK, channel: '#pazarlama' } }) })
      .mockResolvedValueOnce({ ok: true });
    const { svc, update } = make();
    const r = await svc.completeConnection('s1', 'KOD');
    expect(r.label).toBe('#pazarlama (Acme)');
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 's1' },
      data: { notifyWebhookUrl: HOOK, notifyWebhookKind: 'slack', notifyWebhookLabel: '#pazarlama (Acme)' },
    }));
    // erisim anahtari saklanmaz
    expect(JSON.stringify((update.mock.calls as any[])[0][0])).not.toContain('xoxb');
    const [tokenUrl, tokenInit] = fetchMock.mock.calls[0];
    expect(tokenUrl).toBe('https://slack.com/api/oauth.v2.access');
    const form = new URLSearchParams(tokenInit.body);
    expect(form.get('code')).toBe('KOD');
    expect(form.get('redirect_uri')).toBe('https://ranksup.ai/api/auth/slack/callback');
    expect(fetchMock.mock.calls[1][0]).toBe(HOOK);
  });

  it('Slack reddederse token_exchange_failed, kayit yok', async () => {
    fetchMock.mockResolvedValueOnce({ json: async () => ({ ok: false, error: 'invalid_code' }) });
    const { svc, update } = make();
    await expect(svc.completeConnection('s1', 'KOD')).rejects.toMatchObject({ code: 'token_exchange_failed' });
    expect(update).not.toHaveBeenCalled();
  });

  it('kanal secilmediyse (incoming_webhook yok ya da baska adres) scope_not_granted', async () => {
    fetchMock.mockResolvedValueOnce({ json: async () => ({ ok: true, team: { name: 'Acme' } }) });
    const { svc, update } = make();
    const e1 = await svc.completeConnection('s1', 'KOD').catch((e) => e);
    expect(e1).toBeInstanceOf(OAuthFlowError);
    expect(e1.code).toBe('scope_not_granted');
    fetchMock.mockResolvedValueOnce({ json: async () => ({ ok: true, incoming_webhook: { url: 'https://evil.example/x' } }) });
    expect((await svc.completeConnection('s1', 'KOD').catch((e) => e)).code).toBe('scope_not_granted');
    expect(update).not.toHaveBeenCalled();
  });

  it('karsilama mesaji dusse de baglanti kurulur', async () => {
    fetchMock
      .mockResolvedValueOnce({ json: async () => ({ ok: true, incoming_webhook: { url: HOOK, channel: '#genel' } }) })
      .mockRejectedValueOnce(new Error('ag'));
    const { svc, update } = make();
    await expect(svc.completeConnection('s1', 'KOD')).resolves.toEqual({ label: '#genel' });
    expect(update).toHaveBeenCalled();
  });
});
