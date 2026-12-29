-- =============================================================
-- Site Infinity Sistemas — schema Supabase
-- Cole no SQL Editor → New query → Run
-- =============================================================
-- Eventos = subpastas no Storage (bucket público "site-midia/eventos/").
-- Mensagens de contato gravadas pela função serverless (service role).
-- =============================================================

-- ---------- Mensagens de contato ----------
create table if not exists contatos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  email text not null,
  telefone text,
  mensagem text not null,
  created_at timestamptz default now()
);

alter table contatos enable row level security;
-- Sem policies públicas: leitura/escrita só via service role (função api/contact).
revoke all on table public.contatos from anon, authenticated;
grant select, insert on table public.contatos to service_role;

-- Mesmos limites de api/contact.ts. "not valid" preserva registros antigos.
alter table public.contatos drop constraint if exists contatos_tamanhos;
alter table public.contatos add constraint contatos_tamanhos check (
  char_length(nome) between 1 and 120
  and char_length(email) between 3 and 254
  and (telefone is null or char_length(telefone) <= 40)
  and char_length(mensagem) between 1 and 5000
) not valid;

-- =====================================================
-- STORAGE — bucket público "site-midia"
-- =====================================================
-- 1) Crie o bucket no painel: Storage → New bucket → nome "site-midia" → PUBLIC.
-- 2) As fotos dos eventos ficam em:  eventos/<Nome do Evento>/foto1.jpg ...
--    (uma subpasta por evento; o nome da pasta vira o título no site)
-- 3) Rode a policy abaixo para permitir LISTAR somente a pasta eventos/.
--    Atenção: em bucket público, qualquer arquivo abre pela URL direta.
--    Não guarde nada privado nele.

drop policy if exists "site_midia_public_read" on storage.objects;
create policy "site_midia_public_read" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'site-midia' and name like 'eventos/%');

-- Pronto: o site lê os eventos automaticamente do Storage, sem redeploy.
-- Para adicionar um evento: crie a pasta eventos/<Nome>/ e suba as fotos.
-- Para ordenar: prefixe a pasta com número, ex: "01 - Treinamento de Power BI".
