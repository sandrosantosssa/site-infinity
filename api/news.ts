// ============================================================
// Site Infinity — Notícias de tecnologia (agregador via RSS)
// GET /api/news
// Busca feeds RSS de portais de tecnologia, normaliza e retorna JSON.
// Linka sempre para o artigo original (crédito à fonte).
// Cache de 30 min na borda da Vercel para não sobrecarregar os feeds.
// ============================================================

import { XMLParser } from 'fast-xml-parser';
import type { ApiRequest, ApiResponse } from './_http.js';

interface NewsItem {
  title: string;
  link: string;
  source: string;
  date: string | null;
  image: string | null;
}

interface Feed {
  source: string;
  url: string;
  /** Domínio do portal: leitura, redirecionamentos e links ficam só nele. */
  dominio: string;
}

const FEEDS: Feed[] = [
  { source: 'TecMundo', url: 'https://www.tecmundo.com.br/rss', dominio: 'tecmundo.com.br' },
  { source: 'Olhar Digital', url: 'https://olhardigital.com.br/feed/', dominio: 'olhardigital.com.br' },
];

const TIMEOUT_MS = 6000;
const MAX_BYTES = 3 * 1024 * 1024;
const MAX_REDIRECTS = 3;

/** URL normalizada em https (e, se informado, dentro do domínio) ou null. */
function urlSegura(valor: string, dominio?: string): string | null {
  try {
    const u = new URL(valor.trim().replace(/^http:/i, 'https:'));
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
    if (dominio && u.hostname !== dominio && !u.hostname.endsWith(`.${dominio}`)) return null;
    return u.href;
  } catch {
    return null;
  }
}

/** Baixa o feed com limite de tempo e tamanho, sem sair do domínio do portal. */
async function baixar(feed: Feed): Promise<string | null> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let url = feed.url;
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const resp = await fetch(url, {
      redirect: 'manual',
      signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; InfinityBot/1.0)' },
    });
    if (resp.status >= 300 && resp.status < 400) {
      await resp.body?.cancel();
      const destino = resp.headers.get('location');
      const proxima = destino && urlSegura(new URL(destino, url).href, feed.dominio);
      if (!proxima) return null;
      url = proxima;
      continue;
    }
    if (!resp.ok || !resp.body) {
      await resp.body?.cancel();
      return null;
    }
    const partes: Uint8Array[] = [];
    let total = 0;
    // Sair do laço cancela o restante do download.
    for await (const parte of resp.body as unknown as AsyncIterable<Uint8Array>) {
      total += parte.byteLength;
      if (total > MAX_BYTES) return null;
      partes.push(parte);
    }
    return new TextDecoder().decode(Buffer.concat(partes));
  }
  return null;
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  htmlEntities: true, // títulos com &#8211; e similares
});

function pickImage(item: Record<string, unknown>): string | null {
  // media:content / media:thumbnail / enclosure
  const media = (item['media:content'] ?? item['media:thumbnail']) as
    | Record<string, unknown>
    | Record<string, unknown>[]
    | undefined;
  const m = Array.isArray(media) ? media[0] : media;
  if (m && typeof m['@_url'] === 'string') return m['@_url'] as string;

  const enc = item['enclosure'] as Record<string, unknown> | undefined;
  if (enc && typeof enc['@_url'] === 'string') return enc['@_url'] as string;

  // primeira <img> no conteúdo/descrição
  const html = String(item['content:encoded'] ?? item['description'] ?? '').slice(0, 20_000);
  // Trechos limitados: sem isso, um feed malicioso travaria a expressão regular.
  const match = html.match(/<img\s[^<>]{0,500}?src=["']([^"']{1,2000})["']/i);
  return match ? match[1] : null;
}

function textOf(v: unknown): string {
  if (typeof v === 'string') return v;
  if (v && typeof v === 'object' && '#text' in (v as Record<string, unknown>)) {
    return String((v as Record<string, unknown>)['#text']);
  }
  return '';
}

async function fetchFeed(feed: Feed): Promise<NewsItem[]> {
  try {
    const xml = await baixar(feed);
    // A raiz deve vir logo após a declaração XML: recusa DOCTYPE (ataques com
    // entidades) sem confundir com a palavra dentro do texto de uma notícia.
    if (!xml || !/^\uFEFF?\s*(?:<\?[^>]*\?>\s*)*<(?:rss|feed)[\s>]/.test(xml)) return [];
    const data = parser.parse(xml);
    const items = data?.rss?.channel?.item ?? data?.feed?.entry ?? [];
    const arr = Array.isArray(items) ? items : [items];
    return arr.slice(0, 8).map((it: Record<string, unknown>): NewsItem => {
      const link =
        textOf(it.link) ||
        (typeof it.link === 'object' ? String((it.link as Record<string, unknown>)['@_href'] ?? '') : '');
      return {
        title: textOf(it.title).trim().slice(0, 300),
        link: urlSegura(link, feed.dominio) ?? '',
        source: feed.source,
        date: (textOf(it.pubDate) || textOf(it.published) || null) as string | null,
        image: urlSegura(pickImage(it) ?? ''),
      };
    });
  } catch {
    return [];
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const results = await Promise.all(FEEDS.map((f) => fetchFeed(f)));
  const all = results.flat().filter((n) => n.title && n.link);

  // Ordena por data (mais recentes primeiro)
  all.sort((a, b) => {
    const ta = a.date ? Date.parse(a.date) : 0;
    const tb = b.date ? Date.parse(b.date) : 0;
    return tb - ta;
  });

  // Falha dos portais fica pouco tempo em cache, para o site se recuperar logo.
  res.setHeader(
    'Cache-Control',
    all.length ? 's-maxage=1800, stale-while-revalidate=3600' : 's-maxage=60',
  );
  return res.status(200).json({ items: all.slice(0, 9) });
}
