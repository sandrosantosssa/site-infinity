// Testes de segurança das funções de api/. Rodar: npm test (Node 22.18+).
// Nenhuma chamada real: fetch é simulado e nenhum e-mail sai.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

process.env.RESEND_API_KEY = 're_teste';
process.env.CONTACT_TO = 'destino@example.com';
delete process.env.SUPABASE_URL;

const { default: contact } = await import('../api/contact.ts');
const { default: news } = await import('../api/news.ts');
const { toEmbedUrl } = await import('../src/lib/embed.ts');

type Resposta = { codigo: number; corpo: any; cab: Record<string, string> };
let emails: any[] = [];
let ipSeq = 0;

function simularFetch(fn: (url: string) => Response) {
  globalThis.fetch = (async (u: any) => fn(String(u?.url ?? u))) as typeof fetch;
}
beforeEach(() => {
  emails = [];
  globalThis.fetch = (async (_u: any, init: any) => {
    emails.push(JSON.parse(init.body));
    return Response.json({ id: 'x' });
  }) as typeof fetch;
});

async function chamar(fn: any, req: object): Promise<Resposta> {
  const r: Resposta = { codigo: 0, corpo: null, cab: {} };
  const res = {
    setHeader: (k: string, v: string) => { r.cab[k.toLowerCase()] = v; },
    status(c: number) { r.codigo = c; return res; },
    json(b: unknown) { r.corpo = b; return res; },
  };
  await fn(req, res);
  return r;
}
const valido = { nome: 'Ana', email: 'ana@example.com', telefone: '71 9999', mensagem: 'Olá\nmundo' };
const post = (body: unknown, headers: object = {}) => ({
  method: 'POST',
  body,
  headers: {
    host: 'site.test',
    origin: 'https://site.test',
    'content-type': 'application/json',
    'x-real-ip': `10.0.0.${++ipSeq}`,
    ...headers,
  },
});

test('contato válido envia um e-mail', async () => {
  const r = await chamar(contact, post(valido));
  assert.equal(r.codigo, 200);
  assert.equal(emails.length, 1);
  assert.equal(r.cab['cache-control'], 'no-store');
});

test('recusa método, origem e formato indevidos', async () => {
  assert.equal((await chamar(contact, { ...post(valido), method: 'GET' })).codigo, 405);
  for (const origin of ['https://mau.test', 'null', undefined, 'https://site.test.mau.test'])
    assert.equal((await chamar(contact, post(valido, { origin }))).codigo, 403);
  for (const ct of ['text/plain', undefined, 'application/x-www-form-urlencoded'])
    assert.equal((await chamar(contact, post(valido, { 'content-type': ct }))).codigo, 415);
  assert.equal(emails.length, 0);
});

test('tipos errados e JSON inválido dão 400, sem derrubar a função', async () => {
  for (const b of [null, undefined, 'x', [], 1, { ...valido, nome: {} }, { ...valido, email: ['a@b.co'] }, { ...valido, telefone: 7 }])
    assert.equal((await chamar(contact, post(b))).codigo, 400);
  const req = post(null);
  Object.defineProperty(req, 'body', { get() { throw new Error('Invalid JSON'); } });
  assert.equal((await chamar(contact, req)).codigo, 400);
  assert.equal(emails.length, 0);
});

test('limites de tamanho, e-mail malformado e campo-armadilha', async () => {
  for (const extra of [
    { nome: 'a'.repeat(121) }, { mensagem: 'a'.repeat(5001) }, { telefone: '1'.repeat(41) },
    { email: `${'a'.repeat(250)}@b.co` }, { email: 'a@b.co,c@d.co' }, { email: 'X <a@b.co>' }, { email: 'a@b..com' }, { nome: '\u200B' },
    { confirmacao_extra: 'robô' },
  ]) assert.equal((await chamar(contact, post({ ...valido, ...extra }))).codigo, 400);
  assert.equal(emails.length, 0);
});

test('sem injeção de cabeçalho nem de HTML no e-mail', async () => {
  const r = await chamar(contact, post({ ...valido, nome: 'Ana\r\nBcc: x@y.z', mensagem: '<img src=x onerror=alert(1)>' }));
  assert.equal(r.codigo, 200);
  assert.doesNotMatch(emails[0].subject, /[\r\n]/);
  assert.doesNotMatch(emails[0].html, /<img/);
  assert.match(emails[0].html, /&lt;img/);
});

test('limita envios repetidos do mesmo IP', async () => {
  const codigos = [];
  for (let i = 0; i < 7; i++) codigos.push((await chamar(contact, post(valido, { 'x-real-ip': '1.1.1.1' }))).codigo);
  assert.deepEqual(codigos, [200, 200, 200, 200, 200, 429, 429]);
});

test('erro do provedor não vaza detalhes', async () => {
  simularFetch(() => Response.json({ name: 'x', message: 'segredo interno' }, { status: 500 }));
  const r = await chamar(contact, post(valido));
  assert.equal(r.codigo, 502);
  assert.doesNotMatch(JSON.stringify(r.corpo), /segredo/);
});

const item = (link: string, img = '') =>
  `<item><title>T &amp; U</title><link>${link}</link><enclosure url="${img}"/></item>`;
const rss = (itens: string) => `<rss><channel>${itens}</channel></rss>`;
const get = { method: 'GET', headers: {} };

test('notícias: só links https do portal e imagens https', async () => {
  simularFetch((u) => new Response(u.includes('olhar') ? rss(
    item('https://olhardigital.com.br/ok', 'javascript:alert(1)') +
    item('https://www.olhardigital.com.br/ok2', 'https://img.test/a.jpg') +
    item('javascript:alert(1)') + item('data:text/html,x') + item('http://olhardigital.com.br/x') +
    item('https://mau.test/') + item('https://mauolhardigital.com.br/')) : rss('')));
  const r = await chamar(news, get);
  assert.deepEqual(r.corpo.items.map((i: any) => [i.link, i.image, i.title]), [
    ['https://olhardigital.com.br/ok', null, 'T & U'],
    ['https://www.olhardigital.com.br/ok2', 'https://img.test/a.jpg', 'T & U'],
    ['https://olhardigital.com.br/x', null, 'T & U'], // http vira https
  ]);
});

test('notícias: não segue redirecionamento para fora do portal', async () => {
  const vistos: string[] = [];
  simularFetch((u) => {
    vistos.push(u);
    return new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/' } });
  });
  assert.deepEqual((await chamar(news, get)).corpo.items, []);
  assert.equal(vistos.length, 2);
});

test('notícias: feed gigante, DOCTYPE e método indevido', async () => {
  const ok = item('https://olhardigital.com.br/ok');
  simularFetch(() => new Response(rss(ok) + ' '.repeat(3 * 1024 * 1024)));
  let r = await chamar(news, get);
  assert.deepEqual(r.corpo.items, []);
  assert.equal(r.cab['cache-control'], 's-maxage=60');
  simularFetch(() => new Response(`<!DOCTYPE a [<!ENTITY x "y">]>${rss(ok)}`));
  assert.deepEqual((await chamar(news, get)).corpo.items, []);
  r = await chamar(news, { method: 'POST', headers: {} });
  assert.equal(r.codigo, 405);
});

test('notícias: entidades em títulos e DOCTYPE citado no texto', async () => {
  simularFetch(() => new Response(`<?xml version="1.0"?>\n${rss(
    `<item><title>A &#8211; B</title><link>https://olhardigital.com.br/a</link><description>${'&#8217;'.repeat(5000)}` +
    `</description><x><![CDATA[<!DOCTYPE html>]]></x></item>`)}`));
  assert.equal((await chamar(news, get)).corpo.items[0].title, 'A – B');
});

test('entradas hostis não travam as expressões regulares', async () => {
  const inicio = performance.now();
  await chamar(contact, post({ ...valido, email: `a@${'.'.repeat(200_000)}@` }));
  await chamar(contact, post({ ...valido, email: `a@${'.'.repeat(250)}@` }));
  simularFetch(() => new Response(rss(
    `<item><title>${'t'.repeat(9999)}</title><link>https://olhardigital.com.br/a</link>` +
    `<description><![CDATA[${'<img '.repeat(100_000)}]]></description></item>`)));
  const r = await chamar(news, get);
  assert.equal(r.corpo.items[0].title.length, 300);
  assert.ok(performance.now() - inicio < 1000);
});

test('vídeos incorporados: apenas YouTube e Vimeo', () => {
  assert.equal(toEmbedUrl('https://youtu.be/dQw4w9WgXcQ'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  assert.equal(toEmbedUrl('https://vimeo.com/12345'), 'https://player.vimeo.com/video/12345');
  for (const u of ['javascript:alert(1)//youtube.com', 'https://youtube.com.mau.test/watch?v=dQw4w9WgXcQ',
    'https://mau.test/?youtube.com', 'http://youtu.be/dQw4w9WgXcQ', 'https://youtu.be/../x'])
    assert.equal(toEmbedUrl(u), null, u);
});

test('vercel.json mantém os cabeçalhos de segurança', () => {
  const cfg = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const cab = Object.fromEntries(cfg.headers[0].headers.map((h: any) => [h.key, h.value]));
  assert.doesNotMatch(cab['Content-Security-Policy'], /unsafe-(inline|eval)/);
  assert.match(cab['Content-Security-Policy'], /frame-ancestors 'none'/);
  assert.equal(cab['X-Content-Type-Options'], 'nosniff');
  const rota = new RegExp(`^${cfg.rewrites[0].source}$`);
  assert.ok(rota.test('/') && !rota.test('/.env') && !rota.test('/.git/config') && !rota.test('/api/x'));
});
