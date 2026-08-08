# ARQUITETURA SaaS DE DELIVERY + SITES

## 📋 ANÁLISE DOS REQUISITOS

### Resumo Executivo
Sistema SaaS multi-tenant que permite criar lojas de delivery automaticamente. Cada loja tem site próprio, painel administrativo, sistema de pedidos e entregadores.

**Modelo de Negócio:** Assinatura R$ 129,99/mês via Stripe  
**Integração de Pagamentos:** Mercado Pago (próprio de cada loja)  
**Usuários:** Super Admin, Loja Admin, Funcionário, Entregador, Cliente

---

## 🏗️ ARQUITETURA GERAL

### Visão de Alto Nível

```
┌─────────────────────────────────────────────────────────────┐
│                      CAMADA DE FRONTEND                      │
├─────────────────────────────────────────────────────────────┤
│  Next.js + React + TypeScript                               │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐        │
│  │ Site Público │ │ Painel Loja  │ │ Super Admin  │        │
│  │ (Customers)  │ │ (Owners)     │ │ (Management) │        │
│  └──────────────┘ └──────────────┘ └──────────────┘        │
│  ┌──────────────┐                                            │
│  │ Painel       │                                            │
│  │ Entregador   │                                            │
│  └──────────────┘                                            │
├─────────────────────────────────────────────────────────────┤
│                  CAMADA DE API / BACKEND                     │
├─────────────────────────────────────────────────────────────┤
│  Node.js + Express + TypeScript (ou Fastify)               │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  REST API                                            │   │
│  │  - Auth (JWT)                                       │   │
│  │  - Multi-tenant middleware                          │   │
│  │  - CRUD (Stores, Products, Orders, Drivers)        │   │
│  │  - Payments (Stripe, Mercado Pago)                 │   │
│  │  - Webhooks                                         │   │
│  │  - Real-time (WebSocket para pedidos)              │   │
│  └─────────────────────────────────────────────────────┘   │
├─────────────────────────────────────────────────────────────┤
│                   CAMADA DE DADOS                            │
├─────────────────────────────────────────────────────────────┤
│  PostgreSQL                                                  │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  Tabelas Multi-tenant (isoladas por tenant_id)      │   │
│  │  - users, stores, products, orders, drivers         │   │
│  │  - subscriptions, payments, deliveries              │   │
│  └─────────────────────────────────────────────────────┘   │
├─────────────────────────────────────────────────────────────┤
│              INTEGRAÇÕES EXTERNAS                            │
├─────────────────────────────────────────────────────────────┤
│  ┌────────────┐  ┌───────────────┐  ┌────────────┐         │
│  │  Stripe    │  │ Mercado Pago  │  │  Google    │         │
│  │  (Subs)    │  │  (Orders)     │  │  Maps      │         │
│  └────────────┘  └───────────────┘  └────────────┘         │
│  ┌────────────┐  ┌───────────────┐  ┌────────────┐         │
│  │  Storage   │  │ Email/SMS     │  │  WhatsApp  │         │
│  │  (Supabase)│  │  (SendGrid)    │  │  (Phase 2) │         │
│  └────────────┘  └───────────────┘  └────────────┘         │
└─────────────────────────────────────────────────────────────┘
```

---

## 🔧 STACK TÉCNICO RECOMENDADO

### Frontend
- **Framework:** Next.js 14+ (React 18+)
- **Linguagem:** TypeScript
- **Styling:** Tailwind CSS + ShadCN/UI (componentes prontos)
- **State Management:** Zustand + React Query
- **Forms:** React Hook Form + Zod (validação)
- **Real-time:** Socket.IO (pedidos em tempo real)

### Backend
- **Runtime:** Node.js 20+
- **Framework:** Express.js ou Fastify
- **Linguagem:** TypeScript
- **ORM:** Prisma (migrations automáticas, type-safe)
- **Autenticação:** JWT + bcrypt
- **Validação:** Zod ou Yup
- **Logging:** Winston ou Pino

### Banco de Dados
- **Principal:** PostgreSQL 15+
- **Cache:** Redis (opcional, para sessões e rate limiting)
- **Migrations:** Prisma Migrate

### Integrações
- **Pagamentos:** stripe, mercado-pago (SDK oficial)
- **Storage:** Supabase Storage ou AWS S3
- **Autenticação:** Supabase Auth (opcional) ou JWT próprio
- **Email:** SendGrid ou Nodemailer
- **Mapas:** Google Maps API ou OpenStreetMap

### DevOps
- **Versionamento:** Git + GitHub
- **CI/CD:** GitHub Actions
- **Hospedagem:** Vercel (frontend) + Railway/Render (backend) ou VPS único
- **Banco:** Railway, Supabase ou AWS RDS
- **Monitoramento:** Sentry (errors), LogRocket (frontend)

---

## 📊 MODELO DE DADOS (Resumido)

### Tabelas Principais

```
users
├── id (UUID)
├── email (unique)
├── password_hash
├── role (super_admin, store_admin, employee, driver, customer)
├── store_id (FK para stores) [nullable]
└── created_at

stores
├── id (UUID)
├── user_id (FK)
├── name
├── slug (unique) - para URLs
├── logo_url
├── banner_url
├── theme_template (template_1, template_2, etc)
├── subscription_id (FK)
├── status (active, inactive, suspended)
└── tenant_id (identificador de multi-tenancy)

subscriptions (Stripe)
├── id (UUID)
├── store_id (FK)
├── stripe_customer_id
├── stripe_subscription_id
├── status (active, canceled, past_due)
├── current_period_end
└── plan_id (FK)

products
├── id (UUID)
├── store_id (FK) [multi-tenant]
├── name
├── description
├── price
├── promo_price
├── image_url
├── category_id (FK)
├── is_available
└── created_at

orders
├── id (UUID)
├── store_id (FK) [multi-tenant]
├── customer_id (FK)
├── status (new, accepted, preparing, ready, out_for_delivery, delivered, canceled)
├── total_amount
├── delivery_fee
├── payment_method (cash, pix, card, mercado_pago)
├── delivery_type (delivery, pickup)
├── mercado_pago_payment_id
└── created_at

drivers
├── id (UUID)
├── store_id (FK) [multi-tenant]
├── name
├── phone
├── cpf
├── photo_url
├── vehicle
├── status (available, on_delivery, unavailable)
└── created_at

deliveries
├── id (UUID)
├── store_id (FK) [multi-tenant]
├── order_id (FK)
├── driver_id (FK)
├── status (pending, accepted, in_transit, completed)
├── delivery_fee_earned
└── created_at

payments (Mercado Pago)
├── id (UUID)
├── order_id (FK)
├── store_id (FK)
├── mercado_pago_id
├── amount
├── status (pending, approved, rejected, refunded)
└── created_at
```

---

## 🔐 SEGURANÇA E MULTI-TENANCY

### Estratégia Multi-tenant

1. **Column-based Tenancy** (Recomendado)
   - Cada tabela tem `store_id` ou `tenant_id`
   - Middleware valida se usuário tem acesso ao tenant
   - Queries sempre filtram por tenant

2. **Middleware de Isolamento**
   ```typescript
   // Extrair tenant_id do token JWT
   // Validar acesso do usuário ao tenant
   // Adicionar tenant_id a todas as queries automaticamente
   // Rejeitar acesso se tenant_id não corresponder
   ```

3. **Políticas de Acesso**
   - Super Admin: acesso a todos os tenants
   - Store Admin: acesso apenas à sua loja
   - Employee: acesso limitado (pedidos, produtos)
   - Driver: acesso apenas às entregas
   - Customer: acesso apenas aos próprios pedidos

### Proteções de Segurança

- ✅ Autenticação JWT com refresh tokens
- ✅ Hash de senhas com bcrypt (12+ rounds)
- ✅ Rate limiting (express-rate-limit)
- ✅ Validação e sanitização de inputs (Zod)
- ✅ Proteção contra SQL Injection (ORM Prisma)
- ✅ CORS configurado corretamente
- ✅ Tokens nunca expostos no frontend (HttpOnly cookies)
- ✅ Webhooks com verificação de assinatura
- ✅ HTTPS obrigatório
- ✅ CSRF tokens para formulários

---

## 📁 ESTRUTURA DO PROJETO

```
saas-delivery/
│
├── frontend/
│   ├── app/
│   │   ├── (auth)/               # Rotas autenticadas
│   │   │   ├── dashboard/
│   │   │   ├── store/
│   │   │   ├── admin/
│   │   │   └── driver/
│   │   ├── (public)/             # Site público
│   │   │   ├── store/[slug]/
│   │   │   ├── cart/
│   │   │   └── checkout/
│   │   ├── api/                  # API routes
│   │   └── layout.tsx
│   ├── components/
│   │   ├── shared/
│   │   ├── store/
│   │   ├── admin/
│   │   └── driver/
│   ├── hooks/
│   ├── context/
│   ├── types/
│   └── utils/
│
├── backend/
│   ├── src/
│   │   ├── routes/
│   │   │   ├── auth.ts
│   │   │   ├── stores.ts
│   │   │   ├── products.ts
│   │   │   ├── orders.ts
│   │   │   ├── drivers.ts
│   │   │   ├── payments.ts
│   │   │   └── webhooks.ts
│   │   ├── middleware/
│   │   │   ├── auth.ts
│   │   │   ├── tenant.ts
│   │   │   └── errorHandler.ts
│   │   ├── services/
│   │   │   ├── stripe.ts
│   │   │   ├── mercadopago.ts
│   │   │   ├── email.ts
│   │   │   └── storage.ts
│   │   ├── controllers/
│   │   ├── models/
│   │   ├── utils/
│   │   └── app.ts
│   ├── prisma/
│   │   ├── schema.prisma
│   │   └── migrations/
│   └── .env.example
│
└── docs/
    ├── ARCHITECTURE.md
    ├── API.md
    ├── DATABASE.md
    └── DEPLOYMENT.md
```

---

## 🚀 PHASES E MILESTONES

### FASE 1: MVP (8-12 semanas)
- [x] Análise de requisitos
- [ ] Setup inicial do projeto
- [ ] Autenticação (login, registro)
- [ ] Multi-tenancy
- [ ] CRUD básico (lojas, produtos)
- [ ] Carrinho e checkout
- [ ] Painel de loja (básico)
- [ ] Painel super admin (básico)
- [ ] Stripe (assinatura)
- [ ] Mercado Pago (pagamentos)
- [ ] Painel de entregador (básico)

### FASE 2: Melhorias (4-8 semanas)
- Domínio personalizado
- Google Maps integrado
- WhatsApp integration
- Push notifications
- Cupons e promoções
- Relatórios avançados
- Mais templates

### FASE 3: Escala (Contínuo)
- Performance optimization
- Analytics avançado
- Integrações adicionais
- Marketing automático

---

## ✅ PRÓXIMOS PASSOS

1. **Setup inicial** → Criar repositório Git
2. **Banco de dados** → Definir schema Prisma completo
3. **Autenticação** → Implementar JWT + roles
4. **Multi-tenancy** → Middleware de isolamento
5. **Frontend inicial** → Layout responsivo
6. **Backend initial** → Endpoints básicos
7. **Integração Stripe** → Assinatura
8. **Integração Mercado Pago** → Pagamentos
9. **Testes** → Unitários e E2E
10. **Deploy** → Staging e produção

---

## 💡 DECISÕES DE DESIGN

### Por que PostgreSQL?
- ✅ Escalável
- ✅ Transações ACID
- ✅ JSON nativo
- ✅ Suporte a arrays e tipos customizados
- ✅ Excelente para multi-tenancy

### Por que Next.js?
- ✅ API routes integradas
- ✅ SSR/SSG para SEO
- ✅ Desenvolvimento rápido
- ✅ Vercel deployment fácil
- ✅ TypeScript suporte nativo

### Por que Prisma?
- ✅ Migrations automáticas
- ✅ Type-safe (não precisa escrever types SQL)
- ✅ Excelente DX
- ✅ Suporta bem multi-tenancy
- ✅ Query builder intuitivo

### Por que JWT + Multi-tenant middleware?
- ✅ Escalável
- ✅ Sem dependência de sessão server
- ✅ Fácil de validar permissões
- ✅ Funciona bem com microserviços

---

## 📝 RISCOS E MITIGAÇÕES

| Risco | Mitigação |
|-------|-----------|
| Data leak entre lojas | Column-based tenancy + validação middleware |
| Performance em escala | Índices no PG, cache Redis, query optimization |
| Integração Stripe/MP complexa | Documentação clara, webhooks auditados |
| Downtime da plataforma | HA setup, backups automáticos, monitoramento |
| Segurança de tokens | HttpOnly cookies, rate limiting, HTTPS obrigatório |
| Bugs em produção | Testes automatizados, staging environment, rollback |

---

**RESULTADO:** Arquitetura moderna, escalável e segura para um SaaS real. Pronta para crescimento.

