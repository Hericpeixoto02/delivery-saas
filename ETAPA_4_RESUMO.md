# ETAPA 4 - MULTI-TENANCY & CRIAR LOJA ✅

## 📦 Arquivo Criado

**storesRoutes.ts** - Endpoints completos para gerenciar lojas (17 KB)

---

## 🔗 Endpoints Implementados

### CRIAR LOJA
```
POST /stores
Header: Authorization: Bearer <token>

Body:
{
  "name": "Pizzaria do João",
  "fantasyName": "Pizzaria JJ",
  "description": "As melhores pizzas da região",
  "email": "contato@pizzaria.com",
  "phone": "11 3333-3333",
  "whatsapp": "11 99999-9999",
  "address": "Rua das Flores",
  "addressNumber": "123",
  "addressCity": "São Paulo",
  "addressState": "SP",
  "addressZipCode": "01234-567",
  "template": "PIZZERIA"
}

Response:
{
  "message": "Loja criada com sucesso",
  "store": {
    "id": "store-uuid",
    "tenantId": "tenant-uuid",
    "name": "Pizzaria do João",
    "slug": "pizzaria-do-joao",
    "template": "PIZZERIA",
    "status": "ACTIVE",
    "createdAt": "2024-01-15T10:30:00Z"
  },
  "storeUrl": "https://plataforma.com/loja/pizzaria-do-joao"
}
```

### LISTAR LOJAS
```
GET /stores
Header: Authorization: Bearer <token>

Response:
{
  "message": "Lojas listadas com sucesso",
  "stores": [
    {
      "id": "store-uuid",
      "tenantId": "tenant-uuid",
      "name": "Pizzaria do João",
      "slug": "pizzaria-do-joao",
      "status": "ACTIVE",
      "admin": {
        "name": "João Silva",
        "email": "joao@example.com"
      }
    }
  ]
}
```

### OBTER LOJA
```
GET /stores/:storeId
Header: Authorization: Bearer <token>

Response:
{
  "message": "Loja obtida com sucesso",
  "store": {
    "id": "store-uuid",
    "tenantId": "tenant-uuid",
    "name": "Pizzaria do João",
    "slug": "pizzaria-do-joao",
    "logoUrl": "https://...",
    "bannerUrl": "https://...",
    "primaryColor": "#FF6B6B",
    "secondaryColor": "#FFFFFF",
    "businessHours": { ... },
    "subscription": { ... },
    "settings": { ... }
  }
}
```

### ATUALIZAR LOJA
```
PUT /stores/:storeId
Header: Authorization: Bearer <token>

Body:
{
  "name": "Pizzaria do João (Novo Nome)",
  "logoUrl": "https://...",
  "primaryColor": "#FF0000",
  "description": "Nova descrição"
}
```

### DELETAR LOJA (Super Admin)
```
DELETE /stores/:storeId
Header: Authorization: Bearer <token>
(Role deve ser SUPER_ADMIN)
```

### HORÁRIO DE FUNCIONAMENTO
```
PUT /stores/:storeId/business-hours
Header: Authorization: Bearer <token>

Body:
{
  "monday": "09:00-22:00",
  "tuesday": "09:00-22:00",
  "wednesday": "09:00-22:00",
  "thursday": "09:00-22:00",
  "friday": "09:00-23:00",
  "saturday": "10:00-23:00",
  "sunday": "10:00-22:00",
  "isOpen": true
}
```

### CONFIGURAÇÕES DA LOJA
```
GET /stores/:storeId/settings

PUT /stores/:storeId/settings
Body:
{
  "metaTitle": "Pizzaria do João - Delivery",
  "metaDescription": "Peça suas pizzas online",
  "acceptPickup": true,
  "acceptDelivery": true,
  "minOrderValue": 30.00,
  "notifyNewOrder": true
}
```

### DASHBOARD
```
GET /stores/:storeId/dashboard
Header: Authorization: Bearer <token>

Response:
{
  "message": "Dashboard obtido com sucesso",
  "stats": {
    "ordersToday": 12,
    "ordersThisMonth": 345,
    "revenueToday": 1250.50,
    "revenueThisMonth": 45300.00,
    "productsCount": 78,
    "customersCount": 234,
    "activeDrivers": 5
  }
}
```

---

## 🔑 Funcionalidades Implementadas

✅ **Criar loja** - Com geração automática de slug único
✅ **Listar lojas** - Super admin vê todas, store admin vê sua
✅ **Obter loja** - Com dados completos
✅ **Atualizar loja** - Editar dados, logo, cores, etc
✅ **Deletar loja** - Soft delete (apenas super admin)
✅ **Horário de funcionamento** - Criar/atualizar horários
✅ **Configurações** - Meta tags SEO, aceitar pickup/delivery
✅ **Dashboard** - Estatísticas em tempo real

---

## 🔐 Segurança & Controle de Acesso

```typescript
// CRIAR LOJA
- Requires: authMiddleware
- Requires: STORE_ADMIN ou SUPER_ADMIN
- Super admin pode designar admin para outro usuário
- Store admin cria para si mesmo

// ATUALIZAR LOJA
- Requires: authMiddleware
- Requires: tenantMiddleware (valida acesso ao tenant)
- Requires: validateTenantIdMiddleware (store deve existir)
- Super admin acessa qualquer loja
- Store admin acessa apenas sua loja

// DELETAR LOJA
- Requires: SUPER_ADMIN apenas
- Soft delete (não remove físicamente do banco)
- Define deletedAt e status = INACTIVE
```

---

## 🔗 Integração no app.ts

Adicione ao seu `app.ts`:

```typescript
import storesRoutes from './storesRoutes';
import { authMiddleware } from './authMiddleware';

// Rotas de lojas (protegidas)
app.use('/stores', authMiddleware, storesRoutes);
```

---

## 💾 Database - Como Funciona

### Multi-tenancy

Cada loja tem:
- **tenantId** (UUID único, imutável)
- **slug** (URL-friendly, único)
- **adminId** (FK para users)

```sql
-- Criar loja
INSERT INTO stores (id, tenantId, slug, name, adminId, status)
VALUES ('store-uuid', 'tenant-uuid', 'pizzaria-do-joao', 'Pizzaria do João', 'admin-uuid', 'ACTIVE');

-- Associar admin
UPDATE users SET storeId = 'store-uuid' WHERE id = 'admin-uuid';

-- Todas as tabelas descendentes filtram por storeId
SELECT * FROM products WHERE storeId = 'store-uuid';
SELECT * FROM orders WHERE storeId = 'store-uuid';
```

### Isolamento de Dados

Middleware `tenantMiddleware` garante:
```typescript
// Super admin pode acessar qualquer store
// Store admin só acessa sua própria store
// Validação acontece em TODA requisição

// Exemplo de query segura:
const orders = await prisma.order.findMany({
  where: {
    storeId: req.storeId,  // SEMPRE filtrado
    status: 'DELIVERED'
  }
});
```

---

## 🚀 Fluxo Completo de Onboarding

```
1. Usuário faz REGISTRO
   - POST /auth/register
   - Recebe tokens JWT
   - Role: CUSTOMER

2. Usuário ATIVA como Store Owner
   - Atualiza role para STORE_ADMIN
   - Cria LOJA
   - POST /stores
   - Recebe storeId, slug, tenantId

3. Sistema cria:
   - Store no banco
   - Associa admin à store
   - Cria Business Hours (vazio)
   - Cria Store Settings (defaults)

4. Loja está PRONTA para:
   - Adicionar produtos
   - Configurar entregadores
   - Conectar Mercado Pago
   - Assinar Stripe

5. Website PÚBLICO ativa
   - URL: https://plataforma.com/loja/pizzaria-do-joao
   - Clientes podem ver produtos e fazer pedidos
```

---

## 🧪 Testes

### Criar Loja
```bash
curl -X POST http://localhost:3001/stores \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Pizzaria do João",
    "template": "PIZZERIA",
    "whatsapp": "11 99999-9999"
  }'
```

### Listar Lojas
```bash
curl -X GET http://localhost:3001/stores \
  -H "Authorization: Bearer <token>"
```

### Dashboard
```bash
curl -X GET http://localhost:3001/stores/store-uuid/dashboard \
  -H "Authorization: Bearer <token>"
```

---

## 📋 Checklist

- [x] Criar loja
- [x] Listar lojas (com isolamento)
- [x] Obter loja
- [x] Atualizar loja
- [x] Deletar loja (super admin)
- [x] Horário de funcionamento
- [x] Configurações (settings)
- [x] Dashboard com estatísticas
- [ ] Logo upload (Fase 1)
- [ ] Banner upload (Fase 1)
- [ ] Email verification (Fase 2)
- [ ] Domínio personalizado (Fase 2)

---

## 🔄 Próximas Etapas

### ETAPA 5: Produtos & Categorias
- CRUD de categorias
- CRUD de produtos
- CRUD de adicionais
- Upload de imagens

### ETAPA 6: Pedidos & Carrinho
- Criar pedido
- Carrinho
- Checkout
- Status tracking

### ETAPA 7: Entregadores
- CRUD drivers
- Aceitar/completar entregas
- Painel do entregador

### ETAPA 8: Integrações
- Stripe (assinatura)
- Mercado Pago (pagamentos)
- Webhooks

---

**Status:** ✅ Multi-tenancy e criação de lojas completos

**Próximo:** ETAPA 5 - Produtos & Categorias

Continuar? 🚀
