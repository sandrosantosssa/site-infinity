export interface NewsItem {
  title: string;
  link: string;
  source: string;
  date: string | null;
  image: string | null;
}

// Notícias de exemplo (preview local sem a função serverless).
const demoNews = (): NewsItem[] => [
  {
    title: 'Inteligência artificial transforma o desenvolvimento de software',
    link: 'https://www.tecmundo.com.br/',
    source: 'TecMundo',
    date: new Date().toISOString(),
    image: 'https://picsum.photos/seed/news1/600/400',
  },
  {
    title: 'Empresas aceleram migração para a nuvem em 2026',
    link: 'https://olhardigital.com.br/',
    source: 'Olhar Digital',
    date: new Date().toISOString(),
    image: 'https://picsum.photos/seed/news2/600/400',
  },
  {
    title: 'Cibersegurança: o que esperar para os próximos anos',
    link: 'https://www.tecmundo.com.br/',
    source: 'TecMundo',
    date: new Date().toISOString(),
    image: 'https://picsum.photos/seed/news3/600/400',
  },
];

/** Exemplos só no servidor local; em produção, a seção some se não houver notícias. */
const SEM_NOTICIAS: NewsItem[] = import.meta.env.DEV ? demoNews() : [];

const ehHttps = (u: unknown): u is string => typeof u === 'string' && /^https:\/\//i.test(u);

/** Busca as notícias via função serverless. */
export async function listNoticias(): Promise<NewsItem[]> {
  try {
    const resp = await fetch('/api/news');
    const ct = resp.headers.get('content-type') ?? '';
    if (!ct.includes('application/json')) return SEM_NOTICIAS; // dev sem função
    const body = (await resp.json()) as { items?: NewsItem[] };
    const items = (body.items ?? [])
      .filter((n) => ehHttps(n.link))
      .map((n) => ({ ...n, image: ehHttps(n.image) ? n.image : null }));
    return items.length ? items : SEM_NOTICIAS;
  } catch {
    return SEM_NOTICIAS;
  }
}
