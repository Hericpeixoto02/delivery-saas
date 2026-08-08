# ETAPA 9: SISTEMA DE NOTIFICAÇÕES (Emails, SMS, Push)

## Resumo

Implementação inicial de um sistema de notificações centralizado. Objetivo: enviar notificações por email (SendGrid), SMS/WhatsApp (estrutura para Twilio/WhatsApp Business API), e push notifications (FCM/APNs). O sistema grava todas notificações no banco para histórico e permite leitura/pesquisa por usuário e por loja.

---

## Arquivos Criados

- notificationsRoutes.ts — Rotas para criar, listar e marcar notificações
- sendgridClient.ts — Cliente SendGrid simples (env: SENDGRID_API_KEY, SENDGRID_FROM_EMAIL)

---

## Endpoints Principais

### Criação e envio
- POST /api/notifications — Cria notificação (EMAIL/SMS/PUSH) e dispara envio assíncrono
- POST /api/notifications/email/send — Teste rápido de envio de email via SendGrid

### Listagem
- GET /api/users/:userId/notifications — Notificações de um usuário
- GET /api/stores/:storeId/notifications — Notificações da loja (admin)

### Marcar lida
- PATCH /api/notifications/:id/read — Marcar notificação como lida

---

## Modelo de Dados (Resumo)

Assume-se model Notification no schema Prisma com campos principais:

- id: String
- toUserId: String?
- toStoreId: String?
- type: Enum (EMAIL, SMS, PUSH)
- title: String
- body: String
- metadata: Json?
- isRead: Boolean
- createdAt, updatedAt: DateTime

> Se o model não existir, adicionar no prisma_schema.prisma e rodar `npx prisma migrate dev`.

---

## Fluxos de Exemplo

### Novo pedido — notificar loja por email
1. Pedido criado
2. Backend chama POST /api/notifications com type: EMAIL, toStoreId
3. Rotas gravam notificação e o sendgridClient envia o email para o endereço da loja

### Entrega aceita — notificar cliente por SMS (estrutura)
1. Driver aceita entrega
2. Backend cria notificação type: SMS com toUserId
3. Sistema grava notificação; em background, integraria com Twilio para envio

---

## Variáveis de ambiente necessárias

- SENDGRID_API_KEY
- SENDGRID_FROM_EMAIL (opcional)

---

## Próximos Passos

- [x] Implementar cliente Twilio para SMS/WhatsApp (esqueleto)
- [ ] Implementar Push Notifications (FCM + APNs)
- [x] Background worker simples (polling) para envio assíncrono e retries
- [ ] Templates de email dinâmicos (SendGrid templates)
- [ ] Webhook de entrega de SMS e bounces de email
- [ ] UI no painel da loja para visualizar notificações

---

## Arquivos Adicionais Criados

- twilioClient.ts — Cliente Twilio (SMS e WhatsApp)
- notificationWorker.ts — Worker simples que processa notificações pendentes (polling)

    Iniciar worker: `node notificationWorker.js` ou importar startWorker() no startup do app


---

## Segurança & Permissões

- Apenas admins podem listar notificações de loja
- Usuário só vê suas próprias notificações
- Logs e retry para envios falhos

---

**Status:** Em progresso (in_progress) — criação de rotas e cliente SendGrid implementados.
