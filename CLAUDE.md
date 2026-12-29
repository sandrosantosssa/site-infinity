# Site Infinity Sistemas

Site institucional bilíngue (PT/EN) em https://www.infinitysistemas.com.br. Responder ao Sandro em português.

## Autonomia

Fazer sem perguntar:
- ler, editar, instalar dependências do `package-lock.json`, rodar build e testes locais;
- criar branch, fazer commit e enviar a branch ao GitHub;
- escolher detalhes técnicos reversíveis e dizer no final o que foi escolhido.

Confirmar antes, uma única vez e com o resumo do que muda:
- merge ou push na `main` (é a produção);
- apagar arquivos fora do que foi pedido, reescrever histórico do Git ou forçar push;
- alterar Vercel, Supabase, Resend, DNS ou variáveis de ambiente;
- enviar mensagens reais pelo formulário.

Nunca gravar chaves ou senhas no repositório. Não inventar dados da empresa: se faltar, perguntar.

Fluxo: branch → alteração → `npm run build` → commit → push → pedir o merge.

## Comandos (Windows PowerShell)

- `.\scripts\preparar.ps1`: atualiza a branch, instala e compila
- `.\scripts\enviar.ps1 -Mensagem "fix: ..."`: compila, faz commit e envia; recusa a `main`
- `npm.cmd run dev`: servidor local, sem as funções de `api/`

No Linux/nuvem: `npm ci`, `npm run build` e git normalmente. Encadear comandos com `;` no PowerShell 5.1, que não aceita `&&`.

## Stack

Vite, React 19, TypeScript, Tailwind v4. Funções da Vercel em `api/`. Resend para e-mail, Supabase opcional.

## Onde mexer

- Textos: `src/i18n/dictionary.ts` (sempre PT e EN, mesma estrutura)
- Contatos, redes e vídeo: objeto `SITE` em `src/lib/utils.ts`
- Seções: `src/sections/`; ordem em `src/App.tsx`
- Cores e fontes: `src/index.css`
- Formulário: `api/contact.ts`; só confirma se salvou no Supabase ou enviou o e-mail
- Notícias (RSS): `api/news.ts`

## Segurança

- `npm test` roda os testes de `tests/seguranca.test.ts` e o `npm audit`; deve ficar todo verde antes do commit.
- Cabeçalhos e CSP ficam em `vercel.json`. Novo script, fonte, vídeo incorporado ou API externa precisa entrar na CSP, senão o navegador bloqueia.
- Limites do formulário: iguais em `api/contact.ts`, `src/sections/Contact.tsx` e `supabase/schema.sql`.

## Eventos

Cada pasta em `src/assets/eventos/<Nome>/` vira um evento; prefixo `01 - ` ordena. A pasta `a Infinity` é institucional.
Com `VITE_SUPABASE_*` definidas, o site passa a ler apenas o bucket `site-midia/eventos/`. Não existe tabela `eventos`.

## Variáveis de ambiente

Ver `.env.example`. Os valores ficam só na Vercel.
