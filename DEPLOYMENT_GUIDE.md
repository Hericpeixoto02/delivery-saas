# Guia de Deploy Rápido (preview)

Este guia gera um link provisório de preview usando serviços externos. Como o ambiente atual não tem acesso direto para criar repositórios ou conexões com provedores, a forma mais rápida e confiável é seguir os passos abaixo para publicar o projeto.

Resumo recomendado (Frontend + Backend):
- Frontend (Next.js): Vercel (preview automático a cada push)
- Backend (API Express + Prisma): Render ou Railway (processo persistente para worker)

Opção "tudo em Render" (mais simples): também funciona e pode hospedar backend + worker num único serviço.

---

Passos (gerar link provisório):

1) Preparar repositório Git
- No diretório do projeto:
  git init
  git add .
  git commit -m "Initial commit: SaaS delivery backend + infra"

2) Criar repositório no GitHub (web UI) e push
- Crie um repo privado ou público
- No seu local:
  git remote add origin https://github.com/<seu-usuario>/<seu-repo>.git
  git branch -M main
  git push -u origin main

3) Deploy do Frontend (Vercel) — Preview link
- No Vercel: New Project → Import from GitHub → selecione seu repo → Deploy
- Configure variáveis de ambiente (FRONTEND_URL, NEXT_PUBLIC_...)
- Após deploy, Vercel fornece: https://<projeto>.vercel.app (link provisório)
- Cada push cria uma Preview URL (pull/branch)

4) Deploy do Backend (Render recommended)
- Render → New → Web Service → Conecte ao GitHub repo → Branch: main
- Build Command: `npm run build` (ou `tsc`)  Start Command: `node dist/app.js` (ou `npm start`)
- Configure Environment: DATABASE_URL, STRIPE_*, MERCADO_PAGO_*, SENDGRID_API_KEY, TWILIO_*, FRONTEND_URL, etc.
- Render fornece URL pública: https://<nome>.onrender.com
- Configure webhooks (Stripe and Mercado Pago) apontando para /api/webhooks/stripe e /api/webhooks/mercadopago

5) Alternativa: Deploy do Backend no Railway
- Railway tem processo similar e suporta workers (background)

6) Iniciar worker de notificações
- Se backend for hospedado em processo persistente (Render/Railway), o worker já roda junto (startWorker foi adicionado em app.ts)
- Se usar serverless (Vercel), mover worker para outro serviço (Render) ou usar job agendado

7) Testar end-to-end
- Criar uma loja de teste, configurar STRIPE/MP em modo sandbox, criar pedido e fazer checkout no preview

---

Configurações essenciais de variáveis de ambiente
- DATABASE_URL
- API_PORT
- FRONTEND_URL
- STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PUBLISHABLE_KEY
- MERCADO_PAGO_CLIENT_ID, MERCADO_PAGO_CLIENT_SECRET, MERCADO_PAGO_ACCESS_TOKEN
- SENDGRID_API_KEY, SENDGRID_FROM_EMAIL
- TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER, TWILIO_WHATSAPP_NUMBER
- NOTIFICATION_POLL_INTERVAL_MS (opcional)

---

Exemplo de link provisório (após deploy):
- Frontend (Vercel): https://meu-saas-preview.vercel.app
- Backend (Render): https://meu-saas-api.onrender.com

---

Posso agora gerar um ZIP com todo o código e um script de deploy (opcional) para você subir ao GitHub. Deseja que eu gere o ZIP aqui e forneça para download?