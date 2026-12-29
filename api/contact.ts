// ============================================================
// Site Infinity — Formulário de contato
// POST /api/contact  body: { nome, email, telefone?, mensagem }
// Salva em "contatos" (service role) e envia e-mail (Resend).
//
// Env vars (Vercel): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
//   RESEND_API_KEY, EMAIL_FROM, CONTACT_TO
// ============================================================

import { createClient } from '@supabase/supabase-js';
import { Resend } from 'resend';
import type { ApiRequest, ApiResponse } from './_http.js';

const SUPABASE_URL = process.env.SUPABASE_URL ?? '';
const SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const RESEND_API_KEY = process.env.RESEND_API_KEY ?? '';
const EMAIL_FROM = process.env.EMAIL_FROM ?? 'Infinity Sistemas <onboarding@resend.dev>';
const CONTACT_TO = process.env.CONTACT_TO ?? '';

// Supabase é opcional: se não estiver configurado, o contato só envia e-mail.
const admin =
  SUPABASE_URL && SERVICE_ROLE
    ? createClient(SUPABASE_URL, SERVICE_ROLE, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const LIMITES = { nome: 120, email: 254, telefone: 40, mensagem: 5000 } as const;

// Limite por IP. A memória é de cada instância da função, então isto segura
// rajadas simples; o limite global deve ser feito no Firewall da Vercel.
const JANELA_MS = 10 * 60 * 1000;
const MAX_POR_JANELA = 5;
const MAX_IPS = 5000;
const envios = new Map<string, { total: number; expira: number }>();

function excedeuLimite(ip: string): boolean {
  const agora = Date.now();
  const atual = envios.get(ip);
  if (atual && atual.expira > agora) {
    atual.total += 1;
    return atual.total > MAX_POR_JANELA;
  }
  if (envios.size >= MAX_IPS) {
    for (const [k, v] of envios) if (v.expira <= agora) envios.delete(k);
    // Ainda cheio: descarta o registro mais antigo.
    if (envios.size >= MAX_IPS) envios.delete(envios.keys().next().value!);
  }
  envios.delete(ip);
  envios.set(ip, { total: 1, expira: agora + JANELA_MS });
  return false;
}

function cabecalho(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v) ?? '';
}

/** Só aceita envios feitos pelas páginas do próprio site. */
function mesmaOrigem(req: ApiRequest): boolean {
  try {
    const host = cabecalho(req.headers['x-forwarded-host']) || cabecalho(req.headers.host);
    return Boolean(host) && new URL(cabecalho(req.headers.origin)).host === host;
  } catch {
    return false;
  }
}

/** Texto limpo, ou null se o tipo não for string. Ausente vira ''. */
function texto(v: unknown, multilinha = false): string | null {
  if (v === undefined || v === null) return '';
  if (typeof v !== 'string') return null;
  // Caracteres invisíveis e de inversão de texto servem para disfarçar conteúdo.
  const visivel = v.replace(/[\u200B\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g, '');
  // Remove caracteres de controle; em campos de uma linha, também as quebras.
  const limpo = multilinha
    ? visivel.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n\t]/gu, '')
    : visivel.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ');
  return limpo.trim();
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!mesmaOrigem(req)) return res.status(403).json({ error: 'Origem não permitida' });
  if (!/^application\/json\s*(;|$)/i.test(cabecalho(req.headers['content-type']))) {
    return res.status(415).json({ error: 'Formato não suportado' });
  }

  let body: unknown;
  try {
    body = req.body; // na Vercel, o acesso lança erro se o JSON for inválido
  } catch {
    return res.status(400).json({ error: 'Requisição inválida' });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ error: 'Requisição inválida' });
  }

  const dados = body as Record<string, unknown>;
  const n = texto(dados.nome);
  const e = texto(dados.email);
  const tel = texto(dados.telefone);
  const msg = texto(dados.mensagem, true);

  if (n === null || e === null || tel === null || msg === null) {
    return res.status(400).json({ error: 'Requisição inválida' });
  }
  // Campo-armadilha invisível: pessoas não preenchem, robôs sim. Responde erro
  // (e não um falso sucesso) para nunca descartar um contato real em silêncio.
  if (dados.confirmacao_extra) return res.status(400).json({ error: 'Requisição inválida' });

  if (!n || !e || !msg) {
    return res.status(400).json({ error: 'Nome, e-mail e mensagem são obrigatórios' });
  }
  if (
    n.length > LIMITES.nome ||
    e.length > LIMITES.email ||
    tel.length > LIMITES.telefone ||
    msg.length > LIMITES.mensagem
  ) {
    return res.status(400).json({ error: 'Algum campo passou do tamanho permitido' });
  }
  if (e.includes('..') || !/^[^\s@<>"(),;:\\[\]]+@[^\s@<>"(),;:\\[\]]+\.[^\s@<>"(),;:\\[\].]+$/.test(e)) {
    return res.status(400).json({ error: 'E-mail inválido' });
  }

  const ip = cabecalho(req.headers['x-real-ip']) || req.socket?.remoteAddress || 'desconhecido';
  if (excedeuLimite(ip)) {
    res.setHeader('Retry-After', String(JANELA_MS / 1000));
    return res.status(429).json({ error: 'Muitos envios. Tente novamente mais tarde.' });
  }

  // O contato só é confirmado ao visitante se ficou salvo OU se o e-mail saiu.
  let salvo = false;
  let enviado = false;

  // 1) Salva no banco (se o Supabase estiver configurado)
  if (admin) {
    try {
      const { error } = await admin
        .from('contatos')
        .insert({ nome: n, email: e, telefone: tel || null, mensagem: msg });
      if (error) console.error('[contact] falha ao salvar:', error.message);
      else salvo = true;
    } catch (err) {
      console.error('[contact] falha ao salvar:', err instanceof Error ? err.message : err);
    }
  }

  // 2) Envia e-mail (o SDK do Resend devolve { error } em vez de lançar exceção)
  if (CONTACT_TO && RESEND_API_KEY) {
    try {
      const resend = new Resend(RESEND_API_KEY);
      const { error } = await resend.emails.send({
        from: EMAIL_FROM,
        to: CONTACT_TO,
        replyTo: e,
        subject: `Novo contato pelo site — ${n}`,
        html: `
          <div style="font-family:Arial,sans-serif;color:#14191a;">
            <h2 style="margin:0 0 12px;">Novo contato pelo site</h2>
            <p><strong>Nome:</strong> ${escapeHtml(n)}</p>
            <p><strong>E-mail:</strong> ${escapeHtml(e)}</p>
            ${tel ? `<p><strong>Telefone:</strong> ${escapeHtml(tel)}</p>` : ''}
            <p><strong>Mensagem:</strong></p>
            <p style="white-space:pre-line;background:#f4f7f7;padding:12px;border-radius:8px;">${escapeHtml(msg)}</p>
          </div>`,
      });
      if (error) console.error('[contact] falha no e-mail:', error.message);
      else enviado = true;
    } catch (err) {
      console.error('[contact] falha no e-mail:', err instanceof Error ? err.message : err);
    }
  } else {
    console.error('[contact] CONTACT_TO ou RESEND_API_KEY ausente: e-mail não enviado');
  }

  if (!salvo && !enviado) {
    return res.status(502).json({ error: 'Não foi possível enviar a mensagem.' });
  }
  return res.status(200).json({ ok: true });
}
