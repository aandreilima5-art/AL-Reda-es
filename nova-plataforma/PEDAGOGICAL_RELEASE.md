# Atualização de 22/12/2026 — perfil pedagógico e agendamentos

## Preparação e ordem da publicação
Aplique no SQL Editor do mesmo projeto Supabase utilizado em produção, na ordem:
1. `supabase/migrations/202612220001_pedagogical_profile.sql`
2. `supabase/migrations/202612220002_student_booking_changes.sql`
3. `supabase/migrations/202612220003_professional_rooms.sql`

A segunda migration encerra o antigo RPC de agendamento de redação sem PDF. Publique a aplicação imediatamente depois de aplicar as migrations para não deixar a versão antiga tentando reservar pelo RPC desativado. As reservas anteriores continuam nos dados; se uma reserva anterior ainda não tiver PDF, o aluno pode cancelar e reservar com o arquivo novo. Não crie deploys preview.

## Fluxos
- Mentor: Meu perfil público → selecionar foto JPG/PNG/WEBP (até 2 MB).
- Administração → Alunos → Perfil pedagógico. Profissionais autorizados também entram a partir de seus vínculos e agendamentos. Anotações internas, avaliação qualitativa dos simulados e saldos têm acesso por vínculo. O original do PDF permanece restrito ao monitor da redação e administração.
- Aluno: monitoria de redação exige PDF (até 4 MB). Cancelamento gratuito até o início, com estorno; reagendamentos mantêm o crédito utilizado. Simulados reagendam com o mesmo monitor, preservando o diagnóstico/arquivo.
- Mentoria: pedidos pendentes podem ser cancelados ou alterados; encontros confirmados são alterados apenas para horários livres da disponibilidade semanal. O crédito segue o encontro; cancelamento usa o mecanismo de devolução existente.
- Aulas particulares ainda são solicitadas ao professor (não há carteira debitada nesse fluxo preexistente). O aluno pode solicitar nova data ou cancelar; a nova data exige aprovação. A monitoria coletiva interativa não é uma reserva individual e continua usando a agenda coletiva e os links já existentes.
- Profissional → Configurar sala do Google Meet: cole um link criado na conta Google por serviço; atualização/removal manual. Para salas reutilizáveis, aluno consulta o endereço apenas entre dez minutos antes e o término do atendimento; o professor tem acesso desde a preparação. Links avulsos de mentoria/simulado existentes continuam com a precedência anterior. Abertura de atendimento leva ao prontuário e abre o Meet separadamente. A validade e o controle de admissão dependem do Google Meet. Use salas distintas quando houver atendimentos concomitantes.
- Simulados: percentual de acertos em questões válidas, avaliação qualitativa interna e classificação opcional de erros; nenhum decréscimo numérico é automaticamente classificado como regressão de aprendizagem.

## Validação antes do deploy
- TypeScript e build Next.js locais.
- Teste SQL em PostgreSQL local simulado, com tabelas de suporte representando o schema: migrations, acessos, estornos, reagendamentos, PDF, registros e salas. Teste o Storage real, autenticação e RLS com contas de aluno/profissional no Supabase de produção após a implantação.
