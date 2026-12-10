# Nova plataforma AM

Aplicação nova isolada em relação ao sistema legado, construída com Next.js App Router, TypeScript, Tailwind CSS e Supabase.

## Requisitos

- Node.js 20.9 ou superior
- npm

## Desenvolvimento local

1. Entre nesta pasta: `cd nova-plataforma`
2. Instale as dependências: `npm install`
3. Copie `.env.example` para `.env.local` e preencha as credenciais do projeto Supabase.
4. Inicie: `npm run dev`

Acesse http://localhost:3000.

## Scripts

- `npm run dev`: servidor local
- `npm run build`: build de produção
- `npm run lint`: análise estática
- `npm run typecheck`: verificação TypeScript

## Segurança

- Nunca commitar `.env.local` ou chaves secretas.
- O papel do usuário deve ser validado no servidor e reforçado por RLS.
- A chave service role do Supabase não deve ser usada no navegador.

## Estado

Fundação inicial criada. Ainda não há autenticação, schema aplicado, políticas RLS, pagamentos ou migração de dados.
