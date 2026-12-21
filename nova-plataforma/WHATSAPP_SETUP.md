# WhatsApp oficial — Redações S.A.

## O que já está na plataforma

Administração → Atendimento → Configurações e equipe. A fila combina chamados internos e WhatsApp. Só responsáveis habilitados podem responder às conversas; a administração pode transferir e consultar todos os setores. O acesso à mídia respeita as permissões de cada atendimento.

Mensagens recebidas entram no histórico automaticamente. O botão do site inclui o setor escolhido e o menu de saudação aceita respostas 1 a 5 (Comercial, Suporte ao aluno, Financeiro, Coordenação pedagógica, Administrativo); mensagens sem escolha entram em triagem administrativa. Uma conversa já assumida não muda de setor automaticamente. A API permite respostas individuais de texto e JPG/PNG/PDF até 3 MB. Anexos recebidos podem ser baixados enquanto disponíveis na Meta; não há cópia permanente de mídias. Estados de envio/entrega/leitura/falha são atualizados pelos webhooks. Se a Meta disponibilizar coexistência e o campo smb_message_echoes, novas mensagens enviadas pelo app também são registradas. Não há importação automática do histórico anterior, disparos em massa nem envio de campanhas.

## 1. Banco de dados

No SQL Editor do projeto correto, execute a migration `supabase/migrations/202612210011_whatsapp_cloud_api.sql`. A migration pressupõe que a Central de Atendimento (202612210008) já exista. Ela é reaplicável, não remove atendimentos e não envia mensagens.

## 2. Meta for Developers

Abra https://developers.facebook.com/apps/ e use/crie um portfólio empresarial da Redações S.A. Crie um aplicativo com o caso de uso de gerenciamento de mensagens WhatsApp e configure o produto WhatsApp Cloud API. A interface da Meta pode mudar.

Comece com o número de teste fornecido pela Meta. NÃO remova o número comercial do WhatsApp Business, não desregistre o número, não exclua a conta/histórico e não desvincule o aplicativo. Se quiser usar o mesmo número no celular e na API, confirme elegibilidade e o fluxo de coexistência (quando oferecido, inclusive via provedor habilitado). Caso não exista essa opção, combine previamente a estratégia de migração ou número exclusivo de API.

Na configuração da API, localize o **Phone Number ID** (não é o número de telefone) e **WhatsApp Business Account ID (WABA ID)**. Para teste, um token temporário pode ser utilizado; para produção, configure um usuário do sistema no portfólio empresarial, atribua acesso aos ativos corretos e gere um token de longa duração com `whatsapp_business_messaging` e `whatsapp_business_management`. O **App Secret** está em Configurações do aplicativo → Básico. Não enviar tokens nem App Secret pelo chat, e não colocá-los em código público.

## 3. Vercel — Environment Variables (Production)

Adicione diretamente em https://vercel.com/am-02d7/al-reda-es/settings/environment-variables:

- `WHATSAPP_ACCESS_TOKEN`: token do aplicativo.
- `WHATSAPP_PHONE_NUMBER_ID`: ID do número.
- `WHATSAPP_WABA_ID`: ID da conta WhatsApp Business.
- `WHATSAPP_APP_SECRET`: segredo do aplicativo Meta.
- `WHATSAPP_VERIFY_TOKEN`: uma senha aleatória de pelo menos 16 caracteres criada para este webhook; o mesmo valor será informado à Meta.
- `WHATSAPP_API_VERSION`: versão Graph API suportada pelo aplicativo (padrão v27.0).
- `SUPABASE_SERVICE_ROLE_KEY`: chave exclusivamente do servidor, já utilizada pela plataforma; não a exponha.
- Opcional: `WHATSAPP_REOPEN_TEMPLATE_NAME` e `WHATSAPP_REOPEN_TEMPLATE_LANGUAGE` (por exemplo, pt_BR). Nome e idioma de modelo utilitário aprovado pela Meta, sem parâmetros variáveis, destinado ao retorno de atendimento. Nunca use modelo não aprovado ou sem consentimento.

Nunca use prefixo NEXT_PUBLIC_ nestas variáveis. Depois de salvá-las, publique uma atualização em Production para aplicar as variáveis (sem preview).

## 4. Webhook da Meta

Na configuração do WhatsApp/Webhooks, informe:
- Callback URL: https://www.redacaosa.com.br/api/webhooks/whatsapp
- Verify token: exatamente o mesmo `WHATSAPP_VERIFY_TOKEN`.
- Verifique e salve, assine o campo `messages`. Se aplicável e disponibilizado, assine `smb_message_echoes` para registrar mensagens novas enviadas pelo app.

Na Central → Configurações e equipe, clique em **Testar conexão (sem enviar mensagem)**, confira o número retornado e, depois de validar o callback e o campo messages na Meta, clique em **Ativar recebimento na conta WhatsApp** (inscrição do aplicativo na WABA). Envie uma mensagem a partir de um contato autorizado. Confira o horário do último webhook, o responsável/setor, responda e verifique o estado de entrega na conversa. Para teste em modo de desenvolvimento, use apenas os destinatários liberados pela Meta.

## 5. Operação e custos

Dentro da janela de 24 horas após a última mensagem do cliente, a equipe pode responder com texto livre e mídia. Fora dela, o formulário exige o modelo previamente aprovado e confirmação de consentimento. Com a Meta, verifique requisitos de consentimento, políticas, categoria e preços vigentes antes de habilitar modelos. A integração não envia automaticamente campanhas, cobranças nem lembretes. O custo da API e eventual provedor é independente do site.

## Referências

- https://developers.facebook.com/docs/whatsapp/cloud-api/
- https://www.postman.com/meta/whatsapp-business-platform/documentation/wlk6lh4/whatsapp-cloud-api
- https://developers.facebook.com/docs/graph-api/webhooks/getting-started
- https://whatsappbusiness.com/policy/
