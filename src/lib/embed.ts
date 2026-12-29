/** Converte URL do YouTube/Vimeo em URL de embed. Outras origens: null. */
export function toEmbedUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return null;
    const host = u.hostname.replace(/^(www|m)\./, '');
    const partes = u.pathname.split('/').filter(Boolean);
    const idYoutube = (id: string | null | undefined) =>
      id && /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;

    if (host === 'youtube.com') {
      return idYoutube(partes[0] === 'embed' ? partes[1] : u.searchParams.get('v'));
    }
    if (host === 'youtu.be') return idYoutube(partes[0]);
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const id = partes[0] === 'video' ? partes[1] : partes[0];
      return id && /^\d+$/.test(id) ? `https://player.vimeo.com/video/${id}` : null;
    }
    return null;
  } catch {
    return null;
  }
}
