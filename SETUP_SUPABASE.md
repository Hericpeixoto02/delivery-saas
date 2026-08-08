# SETUP SUPABASE + PRISMA

## 📋 Pré-requisitos

- Node.js 18+
- npm ou yarn
- Conta no Supabase (supabase.com)
- Git

---

## 🚀 PASSO 1: Criar Projeto no Supabase

1. Acesse [supabase.com](https://supabase.com)
2. Clique em "New Project"
3. Escolha uma organização ou crie uma nova
4. **Nome do Projeto:** `saas-delivery` (ou outro nome)
5. **Database Password:** Crie uma senha forte e salve em local seguro
6. **Region:** Escolha a mais próxima do seu público (ex: South America - São Paulo)
7. Clique "Create New Project"
8. Aguarde a criação (2-3 minutos)

---

## 🔑 PASSO 2: Obter Credenciais

Após criação, no dashboard do Supabase:

1. Vá até **Settings → Database**
2. Copie a **Connection String** (PostgreSQL URI)
3. Ela deve ter o formato:
   ```
   postgresql://postgres:[PASSWORD]@db.[REGION].supabase.co:5432/postgres
   ```
4. Também copie de **Settings → API**:
   - **Project URL** (ex: https://xxxxx.supabase.co)
   - **Project API Key (anon)** 
   - **Project API Key (service role)** - KEEP SECURE!

---

## 📁 PASSO 3: Estrutura do Projeto Backend

```bash
mkdir saas-delivery
cd saas-delivery

mkdir backend
cd backend

npm init -y

npm install express cors dotenv bcryptjs jsonwebtoken prisma @prisma/client
npm install -D typescript ts-node @types/node @types/express @types/jsonwebtoken

npx prisma init
```

---

## 🔧 PASSO 4: Configurar .env

Crie arquivo `.env` na raiz do backend:

```env
# DATABASE
DATABASE_URL="postgresql://postgres:[PASSWORD]@db.[REGION].supabase.co:5432/postgres"

# JWT
JWT_SECRET="sua-chave-super-secreta-aleatorias-32-caracteres-minimo"
JWT_REFRESH_SECRET="outra-chave-super-secreta-aleatorias-32-caracteres-minimo"
JWT_EXPIRATION="24h"
JWT_REFRESH_EXPIRATION="7d"

# STRIPE (Fase 1)
STRIPE_SECRET_KEY="sk_test_..."
STRIPE_PUBLISHABLE_KEY="pk_test_..."
STRIPE_WEBHOOK_SECRET="whsec_..."

# MERCADO PAGO (Fase 1)
MERCADO_PAGO_CLIENT_ID="seu-client-id"
MERCADO_PAGO_CLIENT_SECRET="seu-client-secret"
MERCADO_PAGO_REDIRECT_URI="http://localhost:3000/api/auth/mercadopago/callback"

# SUPABASE (Storage)
SUPABASE_URL="https://xxxxx.supabase.co"
SUPABASE_ANON_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
SUPABASE_SERVICE_ROLE_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."

# EMAIL (Fase 1)
SENDGRID_API_KEY="SG...."
SENDGRID_FROM_EMAIL="noreply@seudominio.com"

# APP
NODE_ENV="development"
API_PORT="3001"
API_URL="http://localhost:3001"
FRONTEND_URL="http://localhost:3000"

# LOGGING
LOG_LEVEL="debug"
```

---

## 📝 PASSO 5: Configurar Prisma

1. Abra `prisma/.env` e verifique a `DATABASE_URL` (deve estar igual ao `.env`)

2. Substitua o conteúdo de `prisma/schema.prisma` pelo arquivo `prisma_schema.prisma` fornecido

3. Execute:
```bash
npx prisma migrate dev --name init
```

Isso vai:
- ✅ Conectar ao Supabase
- ✅ Criar todas as tabelas
- ✅ Gerar tipos TypeScript
- ✅ Criar arquivo `prisma/migrations`

4. Se tudo der certo, você verá:
```
✔ Generated Prisma Client (x.x.x) to ./node_modules/@prisma/client in XXms

✔ Created migration
```

---

## ✅ PASSO 6: Verificar Banco no Supabase

1. No dashboard Supabase, vá até **SQL Editor**
2. Execute:
```sql
SELECT table_name 
FROM information_schema.tables 
WHERE table_schema='public';
```

Você deve ver todas as tabelas criadas (users, stores, products, orders, etc)

---

## 🗄️ PASSO 7: Seed Initial Data (Opcional)

Crie `prisma/seed.ts`:

```typescript
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // Criar planos iniciais
  const basicPlan = await prisma.plan.create({
    data: {
      name: 'BÁSICO',
      description: 'Plano básico para pequenas lojas',
      price: 12999, // R$ 129.99
      billingCycle: 30,
      maxProducts: 100,
      maxOrders: null, // Unlimited
      maxDrivers: 5,
      customDomain: false,
    },
  });

  const proPlan = await prisma.plan.create({
    data: {
      name: 'PRO',
      description: 'Plano profissional',
      price: 19999, // R$ 199.99
      billingCycle: 30,
      maxProducts: 500,
      maxOrders: null,
      maxDrivers: 20,
      customDomain: true,
    },
  });

  console.log('✅ Planos criados:', { basicPlan, proPlan });
}

main()
  .catch(e => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
```

Configure em `package.json`:
```json
{
  "prisma": {
    "seed": "ts-node prisma/seed.ts"
  }
}
```

Execute:
```bash
npx prisma db seed
```

---

## 🔄 PASSO 8: Troubleshooting

### Erro: "P1000: Can't reach database server"
- Verifique se a senha está correta
- Verifique se a URL do banco está correta
- Verifique se você está conectado à internet
- Tente resetar a password no Supabase Dashboard

### Erro: "relation does not exist"
- Execute: `npx prisma migrate dev` novamente
- Verifique se as migrations foram aplicadas: `npx prisma migrate status`

### Erro: "PostgreSQL error: permission denied"
- Você pode estar usando a chave errada
- Use a connection string do usuário `postgres`
- Verifique em Settings → Database

### Limpar tudo (CUIDADO - apaga dados):
```bash
npx prisma migrate reset
```

---

## 📚 Comandos Úteis Prisma

```bash
# Criar migration após mudança no schema
npx prisma migrate dev --name nome_da_migration

# Visualizar banco em interface gráfica
npx prisma studio

# Resetar banco (APAGA TUDO)
npx prisma migrate reset

# Checkar status das migrations
npx prisma migrate status

# Gerar tipos TypeScript apenas
npx prisma generate

# Ver schema em formato visual
npx prisma db pull

# Atualizar schema.prisma baseado no banco
npx prisma db push
```

---

## 🔐 Segurança

### Dados Sensíveis Criptografados

Para campos sensíveis (como tokens Mercado Pago), você deve criptografar em produção:

```typescript
import crypto from 'crypto';

const encryptData = (data: string, secret: string) => {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', Buffer.from(secret.slice(0, 32)), iv);
  let encrypted = cipher.update(data);
  encrypted = Buffer.concat([encrypted, cipher.final()]);
  return iv.toString('hex') + ':' + encrypted.toString('hex');
};

const decryptData = (data: string, secret: string) => {
  const parts = data.split(':');
  const iv = Buffer.from(parts[0], 'hex');
  const decipher = crypto.createDecipheriv('aes-256-cbc', Buffer.from(secret.slice(0, 32)), iv);
  let decrypted = decipher.update(Buffer.from(parts[1], 'hex'));
  decrypted = Buffer.concat([decrypted, decipher.final()]);
  return decrypted.toString();
};
```

---

## 🚀 Próximos Passos

1. ✅ Banco criado e conectado
2. 🔄 Implementar autenticação (JWT)
3. 🔒 Middleware de multi-tenancy
4. 📋 Criar API endpoints básicos
5. 🧪 Testes
6. ✨ Deploy staging

---

## 📖 Documentação Referência

- Supabase Docs: https://supabase.com/docs
- Prisma Docs: https://www.prisma.io/docs/
- PostgreSQL Docs: https://www.postgresql.org/docs/
