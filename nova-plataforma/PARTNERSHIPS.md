# Parcerias institucionais — Redações S.A.

## Operação
1. Administração → Ensino → Parcerias → Nova parceria. Cadastre o nome, identidade, vigência, cobrança, limite de alunos e ative o contrato.
2. Inclua planos personalizados (há modelos opcionais Essential, Standard, Silver e Gold); o número de correções inclui todas as correções por vídeo.
3. Crie turmas; em Pessoas, vincule uma conta nova ou gere convites por e-mail, individuais ou em lote. Links devem ser enviados pelo administrador e expiram em 14 dias; só o e-mail confirmado correspondente pode aceitá-los.
4. Vincule professores às turmas. Gestores veem o conjunto da sua instituição; professores exclusivamente turmas atribuídas; alunos só o seu ambiente de redação.
5. Em Financeiro, libere créditos individuais do mês, ou configure banco coletivo e distribua aos alunos. A liberação automática individual utiliza o cron existente se habilitada; repetir uma liberação não duplica a carteira.
6. Em Temas, publique propostas ou simulados de redação para todas as turmas ou uma turma. Os envios realizados a partir da proposta são vinculados a ela, permitindo acompanhar entregas. O gestor pode editar temas se autorizado.
7. O painel exibe dados de redações/monitorias reais da fila comum, notas publicadas, competência, frequência e evolução. A exportação CSV é permitida somente ao gestor/professor autorizado. Nenhum resultado fictício é criado.
8. O gestor pode consultar planos e cobranças da instituição, mas não recebe custos internos ou observações administrativas.

## Segurança
- As tabelas de parceria são privadas e negam acessos de cliente, exceto a leitura do próprio vínculo.
- O servidor verifica a sessão e o papel institucional antes de consultar dados. Professores são delimitados por instituição e turma.
- Usuários de parceria precisam de contas novas sem histórico comercial/profissional, para não compartilhar dados anteriores. Um vínculo é permanente e pode ser suspenso; não é transferido para outro CNPJ/instituição.
- A rota de entrada é /parceria; o middleware redireciona o usuário institucional e bloqueia mutações em rotas comuns. As restrições de banco evitam matrícula convencional, compra pública e acesso ao banco de questões.
- A fila de redações, os atendimentos e as carteiras existentes são reutilizados. Crédito de monitoria debita também correção.
- A migration é transacional. O teste SQL em supabase/tests/partner_isolation.sql utiliza somente dados sintéticos e reverte todas as alterações.

## Limites desta entrega
- Cobranças institucionais são registradas/confirmadas manualmente; não há nova integração de pagamento automático ou emissão de nota fiscal.
- Os saldos não usados acumulam. Compra extra é administrada pela instituição, sem abrir a loja normal ao aluno.
- Convites são links para compartilhar, não e-mails enviados automaticamente. Exportação em CSV (não há geração automática de PDF ou envio mensal de relatórios).
- Simulados institucionais são propostas de redação com acompanhamento de entrega, sem criar um segundo fluxo de prova objetiva.
- A fila e a equipe de correção são as existentes, não equipes exclusivas por instituição. Não há edição arbitrária de layout drag-and-drop dentro do portal; identidade visual e conteúdo de boas-vindas são editáveis.

## Acompanhamento ampliado
- Gestores e professores têm **Desempenho e relatórios**, com filtro de turma/mês, PDF e CSV de resumo e CSV de notas. A autorização é recalculada no servidor a cada exportação. O administrador exporta a instituição selecionada.
- O resumo usa as carteiras compartilhadas reais: débitos brutos do período, saldo **atual** (incluindo estornos), pendências **atuais**, envios e devolutivas no período. Não soma vídeo e escrita como se fossem créditos independentes quando ambos são debitados. Uma devolutiva sem nota aparece no histórico, mas não distorce médias.
- O aluno vê seu extrato institucional e acompanha o status da fila geral. A instituição vê devolutivas publicadas; o compartilhamento de parecer textual segue a configuração, sem exposição de arquivos originais, áudio ou rascunhos.
- Teste transacional `supabase/tests/partner_shared_queue.sql`: prova envio de aluno avulso e institucional pelo RPC normal, dois itens no mesmo listador, aceite pelo mesmo corretor, débito único; tudo revertido.

## Temas semanais gerais
Os alunos institucionais veem automaticamente o tema semanal geral e até três propostas semanais recentes publicadas na plataforma, com PDFs do banco quando disponíveis. Eles também podem escolher temas próprios da instituição ou um tema avulso. A seleção é vinculada ao mesmo prompt do banco, sem matrícula em curso convencional, e usa a fila geral de correção. Publicações vinculadas exclusivamente a cursos não são exibidas neste portal.

## Link público e página de entrada
Na aba **Página de entrada** da instituição, edite título, apresentação e botão e marque Publicar. O endereço é `/parceria/acesso/<slug>`, compartilhável e copiável. Nome, logo, banner e cor vêm das configurações da instituição; a marca Redações S.A. usa a identidade global. Sem logo ou banner, há um visual padrão. Somente instituições ativas, vigentes e explicitamente publicadas têm página disponível. O link não cadastra nem vincula pessoas: os primeiros acessos continuam usando o convite individual. Login verifica o vínculo ativo e a instituição antes de abrir o portal; as permissões do portal permanecem verificadas no servidor. Alterar o slug muda o link. Despublicar retira apenas a página pública, não o acesso direto ao portal dos membros.
