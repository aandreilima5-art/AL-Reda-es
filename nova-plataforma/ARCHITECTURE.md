# Arquitetura técnica — Nova plataforma AM

## 1. Objetivo e princípios

A nova aplicação será construída em `nova-plataforma/`, separada da aplicação legada que permanece na raiz do repositório. A migração será gradual. Esta etapa documenta a arquitetura; não altera o sistema antigo, não migra dados e não configura deploy.

Princípios:
- Uma conta por usuário para acessar todos os cursos e serviços.
- Cursos são unidades independentes de conteúdo, matrícula, plano e acompanhamento.
- Redações podem pertencer a um curso ou ser avulsas.
- Permissões são verificadas no servidor e reforçadas por Row Level Security (RLS) no Supabase.
- Pagamentos ficam desacoplados do domínio, por meio de uma camada de provedores.

## 2. Stack proposta

- Next.js (App Router) + TypeScript.
- Tailwind CSS para interface.
- Supabase Auth, PostgreSQL e Storage privado.
- Vercel para hospedagem da nova aplicação, em projeto separado ou configuração isolada com Root Directory `nova-plataforma`.
- Integração de pagamento por adaptador; provedor ainda não escolhido.

## 3. Papéis e permissões

Papéis globais:
- `student`: acessa o próprio perfil, cursos em que está matriculado, materiais liberados e suas redações.
- `instructor`: publica e gerencia conteúdo somente nos cursos aos quais foi associado pelo administrador; pode acompanhar atividades e redações conforme as permissões do curso.
- `admin`: gerencia cursos, instrutores, alunos, matrículas, planos, preços, corretores, remuneração e configurações globais.

Regras obrigatórias:
1. O cadastro público sempre cria usuário como `student`. O cliente nunca pode escolher ou alterar o próprio papel.
2. Apenas administradores podem criar/ativar instrutores e associá-los a cursos.
3. Instrutores não podem matricular alunos, alterar matrículas, conceder acesso comercial ou atribuir papéis.
4. **Matrículas são exclusivamente administrativas nesta versão.** Compra, pagamento ou assinatura não criam matrícula automaticamente. O administrador confirma a condição comercial e registra a matrícula.
5. Instrutores podem criar/editar/publicar módulos, aulas, materiais e encontros ao vivo apenas nos cursos em que têm vínculo ativo. Exclusões de cursos, módulos, aulas, materiais, encontros ao vivo, vínculos de instrutores e matrículas são exclusivas do administrador.
6. Alunos só acessam cursos com matrícula válida e conteúdo publicado/liberado.
7. A autorização deve ser validada no servidor e nas políticas RLS; esconder botões na interface não é controle de segurança.

## 4. Domínio de cursos

Entidades principais:

| Tabela | Responsabilidade |
|---|---|
| `profiles` | Dados do usuário e papel global |
| `courses` | Curso, slug, descrição, status, visibilidade e período |
| `course_instructors` | Vínculo de instrutores autorizados por curso |
| `course_enrollments` | Matrícula do aluno, criada pelo admin, status e validade |
| `course_plans` | Planos e condições comerciais de cada curso |
| `course_bundles` | Pacotes que agrupam cursos |
| `course_modules` | Organização das aulas em módulos |
| `course_lessons` | Aulas, ordem, tipo, publicação e liberação |
| `course_materials` | PDFs, arquivos e links associados a curso/aula |
| `live_classes` | Aulas ao vivo, link externo, data e instruções |
| `lesson_progress` | Progresso individual do aluno por aula |

### Regras de modelagem

- `course_enrollments` deve guardar `student_id`, `course_id`, `status`, `starts_at`, `ends_at`, `plan_id`, origem da matrícula e usuário administrador responsável.
- Impedir matrículas duplicadas ativas para a mesma combinação aluno/curso.
- Status sugeridos: `pending`, `active`, `suspended`, `completed`, `expired`, `cancelled`.
- `course_instructors` permite vários instrutores por curso e um instrutor em vários cursos.
- A publicação deve ter estados explícitos (`draft`, `published`, `archived`) e datas opcionais de liberação.
- Materiais privados ficam no bucket `course-materials` do Supabase Storage. O caminho começa pelo UUID do curso (`{course_id}/{arquivo}`); alunos matriculados leem apenas materiais publicados registrados no banco, instrutores vinculados podem inserir/atualizar arquivos e somente admins podem excluir objetos. Os buckets `essay-submissions` e `essay-corrections` também serão privados; suas políticas serão criadas junto ao schema de redações/correções para validar autoria e atribuição.
- Links de aulas ao vivo são visíveis apenas a alunos com matrícula ativa e aos instrutores/admins autorizados.
- Progresso é individual por aluno e aula; não deve ser usado como substituto da matrícula.

## 5. Redações: dentro dos cursos e avulsas

A entidade `essays` terá `course_id` anulável:
- `course_id` preenchido: redação vinculada a um curso, podendo usar proposta, critérios, rubrica e prazo daquele curso.
- `course_id` nulo: redação avulsa, enviada pela área geral da plataforma.

Tabelas relacionadas recomendadas:
- `essay_prompts`: propostas e temas, com vínculo opcional ao curso.
- `essay_rubrics` e `rubric_criteria`: critérios de correção reutilizáveis ou específicos de um curso.
- `essays`: aluno, curso opcional, proposta, arquivo/texto, status e datas.
- `essay_corrections`: corretor, avaliação, feedback, nota e conclusão.
- `corrector_assignments`: distribuição e histórico de atribuição.
- `corrector_rates` ou configuração equivalente: valor definido manualmente pelo admin.
- `corrector_earnings`: valor devido registrado quando a correção é concluída; alterações futuras de tarifa não modificam lançamentos anteriores.

A seleção/distribuição de corretor deve respeitar especialidade e disponibilidade. A taxa de remuneração é definida pelo administrador. A redação avulsa segue o mesmo fluxo de correção, sem exigir matrícula em curso.

## 6. Comercial, planos e créditos

O modelo deve suportar:
- planos próprios por curso;
- assinaturas com cota de redações por período;
- pacotes avulsos de créditos;
- bundles de cursos;
- matrículas manuais pelo administrador nesta primeira versão.

Tabelas implementadas na migração `202612100008_billing_subscriptions_credits.sql`:
- `billing_products`: catálogo de assinaturas de redação, pacotes avulsos de créditos, assinaturas de curso e bundles.
- `course_bundles` e `course_bundle_items`: agrupamento comercial de cursos, sem matrícula automática.
- `billing_subscriptions`: assinatura do aluno, provedor externo e ciclo vigente.
- `billing_payments`: cobrança com preço, moeda, produto e quantidade de créditos congelados no momento da compra.
- `billing_payment_events`: eventos do provedor com chave única por provedor/evento para processamento idempotente.
- `essay_credit_transactions`: extrato imutável de créditos ganhos, consumidos, estornados, expirados ou ajustados.

A migração `202612100009_atomic_payment_and_essay_credits.sql` acrescenta duas operações atômicas: confirmação de pagamento restrita ao administrador/servidor, com liberação idempotente de créditos, e consumo automático de um crédito em cada envio de redação. Reenvios após devolução consomem novo crédito; criação de redação começa obrigatoriamente como rascunho. A confirmação do pagamento não cria matrícula de curso.

O saldo de créditos é derivado da soma de `amount_delta` no extrato; valores positivos adicionam créditos e negativos consomem. Não existe contador editável como fonte de verdade. Ajustes manuais passam pela função administrativa `admin_adjust_essay_credits`, que valida o papel, impede saldo negativo e usa chave de idempotência. Escritas de pagamentos, assinaturas e eventos devem ocorrer no servidor/webhook com credencial secreta, nunca no navegador. O provedor permanece em aberto.

**Separação importante:** pagamento/compra e matrícula são registros diferentes. Um pagamento pode ser confirmado sem liberar o curso até que o administrador crie a matrícula. A migração não cria matrículas automaticamente; qualquer automação futura dependerá de decisão explícita.


### Matrículas administrativas — migração 10

A migração `202612100010_admin_course_enrollment.sql` conecta o campo `course_enrollments.plan_id` ao catálogo `billing_products`, preservando o plano comercial associado à matrícula. O vínculo aceita somente um plano de assinatura do próprio curso ou um bundle que contenha o curso.

A função `admin_activate_course_enrollment` é uma operação administrativa autenticada: valida o papel de aluno, a existência do curso, a compatibilidade do plano e o período informado; ativa a matrícula e atualiza a matrícula ativa existente em vez de duplicá-la. A função não é chamada automaticamente por pagamento. A gestão de suspensões, cancelamentos e demais estados permanece sob as políticas administrativas da tabela.

## 7. Segurança e RLS

- Tabelas com dados pessoais devem ter políticas por usuário e papel.
- Aluno: leitura apenas de seu perfil, matrículas, progresso, redações e correções próprias; leitura de conteúdo de cursos com matrícula ativa.
- Instrutor: leitura e escrita de conteúdo apenas nos cursos em que possui vínculo ativo; acesso às redações/atividades apenas conforme a atribuição e escopo autorizado.
- Admin: acesso administrativo global.
- Nenhum papel privilegiado pode ser concedido pelo frontend ou por metadados editáveis pelo usuário.
- Operações administrativas sensíveis devem passar por Server Actions/Route Handlers autenticados e validar papel no servidor.
- Chaves secretas do Supabase e credenciais de pagamento nunca vão para o bundle do navegador.
- Arquivos de redação e materiais devem ficar em buckets privados; usar URLs assinadas temporárias.
- Registrar auditoria para alterações de papel, matrículas, publicação, pagamentos e remuneração.

## 8. Organização de pastas prevista

```text
nova-plataforma/
  src/
    app/
      (public)/
      (auth)/
      (student)/
      (instructor)/
      (admin)/
      api/
    components/
    features/
      courses/
      enrollments/
      essays/
      corrections/
      billing/
      users/
    lib/
      supabase/
      auth/
      permissions/
      payments/
    hooks/
    types/
  public/
  supabase/
    migrations/
    seed/
  .env.example
  package.json
  tsconfig.json
  next.config.ts
  README.md
  ARCHITECTURE.md
```

A organização por grupos de rotas é ilustrativa; a autorização real fica em funções de servidor e RLS, não na estrutura de URLs.

## 9. Sequência de implementação

1. Fundação Next.js/TypeScript, variáveis de ambiente e clientes Supabase.
2. Schema inicial, migrations, papéis, RLS e autenticação.
3. Painel admin: cursos, instrutores e matrículas manuais.
4. Painel instrutor: módulos, aulas, materiais e encontros ao vivo.
5. Área do aluno: meus cursos, conteúdo publicado, materiais privados via URLs assinadas, aulas ao vivo e progresso por aula (primeira implementação criada).
6. Redações avulsas e vinculadas a cursos, rubricas e correção.
7. Catálogo comercial, assinaturas, créditos e pagamentos (schema inicial criado; integração do provedor e relatórios ficam para etapas seguintes).
8. Testes de autorização, auditoria e preparação de deploy isolado.

## 10. Decisões ainda em aberto

- Provedor de pagamento.
- Hospedagem de vídeo (links externos inicialmente ou serviço dedicado).
- Se instrutores poderão visualizar e corrigir redações ou se essa função ficará restrita aos corretores; até definir, tratar instrutor e corretor como permissões distintas.
- Regras específicas de validade, renovação e reposição de cotas por plano.


## Migration 11 — Admin instructor management

- `202612100011_admin_instructor_management.sql` adds the admin-only `admin_set_instructor_role` RPC. It promotes existing student profiles to instructor and can demote instructors back to student; demotion deactivates their course assignments.
- `/admin/instrutores` lists existing student/instructor profiles, promotes a student, assigns an instructor to a course, and deactivates an assignment. Account creation remains an Auth Dashboard/admin operation.
- Instructor-course assignment uses the existing `course_instructors` table and RLS policies. Instructor and corrector roles remain separate.
- The admin dashboard links to the instructor management page.

## Instructor content area (initial implementation)

- `/instructor` lists only courses with an active instructor association.
- `/instructor/cursos/[courseId]` allows an assigned instructor to create, edit and publish modules and lessons in that course.
- Server actions verify the authenticated profile role and active course assignment before every write; RLS remains an independent authorization layer.
- Instructors cannot delete modules or lessons. Deletion remains admin-only.
- The same page also lists and manages course materials: instructors can upload private files (PDF, images, TXT, DOC/DOCX; up to 25 MB) or register HTTPS links, associate materials with lessons, and change publication status. Instructors can edit metadata but cannot delete materials.
- The page supports scheduling and editing live classes, with HTTPS meeting links, optional lesson association, publication status, and Recife (UTC−3) date/time handling. Instructors cannot delete live classes.
- Material uploads use the private `course-materials` bucket and the `{course_id}/{unique-filename}` path convention. Database and Storage RLS remain active in addition to server-side role and assignment checks.
- The admin content-management workflow remains available. This UI has not been built or runtime-tested locally.


## Student learning area (initial implementation)

- `/student` lists only active, currently valid enrollments belonging to the authenticated student.
- `/student/cursos/[courseId]` requires a valid active enrollment and displays published modules, lessons, published course materials, and upcoming published live classes.
- Private course files are exposed through short-lived signed Storage URLs (one hour), not public bucket URLs.
- Students can mark lessons as completed. Progress writes are checked in the server action and constrained by the `lesson_progress` RLS policies to the authenticated student and an active enrollment.
- Progress percentage is calculated from published lessons visible in the course; this is a first iteration and has not been locally built or runtime-tested.


## Authentication and role-based entry (initial implementation)

- Public student registration is available at `/cadastro`. The existing Auth trigger creates every public signup as `student`; signup metadata can supply the display name but cannot select or elevate a role.
- Login at `/login` resolves the authenticated profile role and routes users to `/admin`, `/instructor`, `/student`, or `/corrector`.
- Password recovery is available at `/recuperar-senha`; the recovery callback exchanges the Supabase authorization code and routes to `/redefinir-senha`.
- Auth callback destinations are restricted to local relative paths to prevent open redirects.
- A protected corrector landing page now reports active assignments and completed corrections; the actual correction queue and editor remain future work.
- A shared sign-out server action is available at `src/app/actions.ts`.
- Configure the Supabase Auth Site URL and allowed redirect URLs for the eventual production domain, including `/auth/callback`. Email confirmation and password recovery depend on the Supabase email provider and SMTP configuration.
- Authentication screens and routing have not yet been locally built or end-to-end tested.


## Corrector workspace (initial implementation)

- `/corrector` lists active assignments belonging to the authenticated corrector and shows completed-correction totals.
- `/corrector/redacoes/[assignmentId]` displays the assigned essay text or a one-hour signed URL for its private submission file.
- Correctors can save a draft, mark a correction in progress, or complete it with a general feedback and optional numeric score.
- Server actions verify the authenticated corrector and active assignment; RLS remains the database enforcement layer.
- Completing a correction invokes the existing earnings snapshot trigger. Completion will fail if the administrator has not configured an effective corrector rate; this preserves the agreed compensation audit trail.
- The first correction editor does not yet provide rubric criterion scoring, correction-file upload, post-completion amendment, student return/notification, or a full admin assignment workflow.
- This implementation has not been locally built or runtime-tested.


## Student essay submission and corrector choice — migration 12

- The student essay center is available at `/student/redacoes`, linked from the student dashboard.
- Students can submit standalone essays or associate them with an active course enrollment; a published prompt can optionally be selected.
- Submission accepts typed text and/or a PDF, JPG, or PNG file up to 25 MB. Essay files remain in the private `essay-submissions` bucket and use the path `{student_id}/{essay_id}/{filename}`.
- The student sees available correctors, their public names, specialties, and optional biography, then chooses one for each submission.
- The server action validates student role, active enrollment, prompt/course compatibility, file type/size, and current corrector availability.
- Migration `202612100012_atomic_essay_submission_assignment.sql` creates `submit_essay_with_corrector`. In one database transaction it validates ownership and corrector availability, changes the essay to submitted (triggering the existing one-credit debit), creates the active assignment, and marks the essay assigned. If any step fails, the transaction rolls back, including the credit debit.
- Re-submission of a returned essay follows the same RPC and consumes another credit. Draft creation itself does not consume credits.
- Next.js Server Actions body limit is set to 26 MB to accommodate the 25 MB file limit.
- The student page shows the recent essay history and a balance derived from the immutable credit ledger.
- The current version does not yet implement a student correction-result page, criterion-level rubric selection, payment checkout, or a student-initiated correction request without a chosen corrector.
- End-to-end tests and a production build are still pending.


## Student correction results and corrected-file delivery — migration 13

- Students can open each essay from the history at `/student/redacoes/[essayId]`.
- The private result page displays the essay status, score, general feedback, and a one-hour signed link to the corrected file when one has been attached.
- Correctors can attach PDF, JPG, PNG, TXT, DOC, or DOCX files up to 25 MB. The correction bucket remains private; the student receives only a temporary signed URL after completion.
- Migration `202612100013_correction_lifecycle_sync.sql` synchronizes essay and assignment lifecycle: a correction marked in progress changes the essay to `in_review`; a completed correction changes the essay to `returned` and closes the active assignment.
- The existing earnings snapshot trigger still requires a valid effective rate when a correction is completed.
- The result view is available to the essay owner through the existing RLS participant policy. No public file URL is generated.
- This is the first result-delivery iteration; detailed rubric criteria, student resubmission UI, and notification delivery remain future work. Build and end-to-end testing are pending.


## Student resubmission after correction

- On `/student/redacoes/[essayId]`, a student can edit the text and resubmit an essay whose status is `returned`.
- The student chooses an available corrector again. The server validates ownership, returned status, course enrollment (when course-linked), and corrector availability.
- The existing atomic RPC `submit_essay_with_corrector` performs the status transition, credit debit, and new assignment. A failed RPC rolls back the debit and assignment; the text edit remains saved on the returned essay for retry.
- Each correction is linked to its own assignment, preserving the prior correction record. The student result page displays the latest correction for that essay.
- Each resubmission consumes one additional credit. The current resubmission form accepts edited text; replacing an original uploaded image/PDF is not yet supported.


## Admin corrector management

- `/admin/corretores` is linked from the admin dashboard and is restricted to the admin role.
- Admin can promote an existing student profile to `corrector` through `admin_set_profile_role`; the corresponding corrector profile is created by the database function. Account creation remains in Supabase Auth Dashboard.
- Admin can edit the corrector biography and availability, create specialties, link/unlink specialties, and register effective-dated BRL rates.
- Rates are append-only from the admin UI: changing a rate creates a new row, preserving the rate snapshot used by completed corrections and earnings.
- Demoting a corrector returns the global role to student and the existing database function disables the corrector profile. Historical assignments and earnings remain in the database.
- The UI has not yet been locally built or end-to-end tested; the first real completion still requires a valid effective rate.


## Admin essay operations dashboard

- `/admin/redacoes` is restricted to the admin role and lists the 150 most recent essays, with status filters, student/course context, active corrector assignment, latest correction state and score, and the student's current credit balance.
- The page shows the historical total of immutable corrector earnings snapshots; it does not edit or recalculate completed earnings.
- Assignment details are currently read-only in this dashboard. Cancellation/reassignment is intentionally deferred until the database can atomically handle the assignment transition and any applicable credit refund; no essay or assignment is deleted from this screen.
- Admin can make positive or negative manual credit adjustments through `admin_adjust_essay_credits`; each request receives a unique idempotency key and requires a reason. The database prevents a negative balance and keeps the ledger immutable.
- The dashboard is a first operational view; dedicated payment reconciliation, assignment reassignment with an atomic RPC, export/reporting and advanced search are still pending. Build and end-to-end testing have not been performed.


## Admin student overview

- `/admin/alunos` is a read-only, admin-restricted overview of the 250 most recently created student profiles.
- It summarizes active course enrollments, current essay-credit balances derived from the immutable ledger, and essay counts. It does not mutate accounts, enrollments, or balances.
- Detailed credit adjustments remain in `/admin/redacoes`, where the admin RPC records a reason and immutable ledger entry.
- Build and end-to-end testing remain pending.


## Admin course enrollment management

- `/admin/matriculas` lets administrators create or renew a student's enrollment through the database RPC `admin_activate_course_enrollment`.
- The form requires a student, course, and Recife-local start date/time; an end date/time, directly linked active course plan, and admin note are optional.
- The RPC validates the student role, course, plan/course compatibility and date range, and upserts the active student/course enrollment under an advisory lock to avoid duplicates.
- Payments remain separate: a confirmed payment does not automatically create an enrollment. Enrollment activation remains an explicit admin action.
- The page lists up to 150 recent enrollment records. It currently does not provide an enrollment cancellation or expiry-management action.
- Build and end-to-end testing remain pending.
