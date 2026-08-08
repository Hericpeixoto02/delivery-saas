# DESIGN DO BANCO DE DADOS - DETALHES TÉCNICOS

## 📊 Relacionamentos Principais

### 1. Multi-Tenancy (Isolamento de Dados)

**Estratégia: Column-based Tenancy**

```
stores (tenantId UNIQUE)
  ├── users (storeId FK)
  ├── products (storeId FK)
  ├── orders (storeId FK)
  ├── drivers (storeId FK)
  ├── payments (storeId FK)
  └── customers (storeId FK)
```

**Garantia de Isolamento:**
- Toda query filtra por `storeId` ou `tenantId`
- Middleware valida se usuário tem acesso ao tenant
- Índice em `storeId` para performance
- Policy no Supabase RLS (Row Level Security) - **RECOMENDADO PARA FASE 2**

---

### 2. Autenticação & Autorização

```
User (role: SUPER_ADMIN | STORE_ADMIN | EMPLOYEE | DRIVER | CUSTOMER)
  ├── SUPER_ADMIN: sem storeId, acesso a tudo
  ├── STORE_ADMIN: storeId definido, gerencia loja
  ├── EMPLOYEE: storeId definido via StoreEmployee
  ├── DRIVER: storeId definido via Driver
  └── CUSTOMER: nenhum storeId, apenas seus dados
```

**JWT Token será:**
```json
{
  "sub": "user-id",
  "email": "user@example.com",
  "role": "STORE_ADMIN",
  "storeId": "store-uuid",
  "iat": 1234567890,
  "exp": 1234571490
}
```

---

### 3. Pedidos & Itens

```
Order
├── customer_id → Customer
├── user_id → User (para login direto)
├── delivery_address_id → Address
├── payment_id → Payment
├── items → OrderItem[]
│   ├── product_id → Product
│   ├── addons → OrderItemAddon[]
│   │   └── addon_id → ProductAddon
│   └── quantity, unitPrice
├── delivery → Delivery
│   ├── driver_id → Driver
│   └── status (PENDING, ACCEPTED, IN_TRANSIT, COMPLETED)
└── status (NEW, ACCEPTED, PREPARING, READY, AWAITING_DRIVER, OUT_FOR_DELIVERY, DELIVERED, CANCELED)
```

**Fluxo de Pedido:**
1. Cliente cria Order (status: NEW)
2. Loja aceita → status: ACCEPTED
3. Loja prepara → status: PREPARING
4. Prato pronto → status: READY
5. Delivery criada → status: AWAITING_DRIVER
6. Driver aceita → status: OUT_FOR_DELIVERY
7. Entrega → status: DELIVERED

**Cálculo de Preços:**
```
subtotal = SUM(orderItem.quantity * orderItem.unitPrice) + SUM(addon.price)
deliveryFee = calculado baseado em tipo (fixo/bairro/distância)
discount = se houver cupom (fase 2)
total = subtotal + deliveryFee - discount
```

---

### 4. Entregadores & Entregas

```
Driver (belongs to Store)
  ├── user_id → User (login próprio)
  ├── status (AVAILABLE, ON_DELIVERY, UNAVAILABLE, OFFLINE)
  ├── cpf (UNIQUE por Store - evita duplicação)
  └── deliveries → Delivery[]

Delivery
  ├── order_id → Order
  ├── driver_id → Driver
  ├── status (PENDING, ACCEPTED, IN_TRANSIT, COMPLETED, CANCELED)
  └── tracking
```

**Fluxo de Entrega:**
1. Novo pedido → Delivery criada (PENDING)
2. Driver vê pedido disponível
3. Driver aceita → Delivery (ACCEPTED)
4. Driver inicia rota → (IN_TRANSIT)
5. Completa → (COMPLETED)

---

### 5. Pagamentos (Stripe vs Mercado Pago)

```
STRIPE (Assinatura da Plataforma)
├── Subscription
│   ├── store_id → Store
│   ├── plan_id → Plan
│   ├── stripe_customer_id
│   ├── stripe_subscription_id
│   ├── status (ACTIVE, CANCELED, PAST_DUE)
│   └── currentPeriodEnd

Webhook: customer.subscription.updated
Ação: Atualizar subscription.status no banco

---

MERCADO PAGO (Pagamento dos Pedidos)
├── Payment
│   ├── order_id → Order
│   ├── store_id → Store
│   ├── mercado_pago_id
│   ├── amount
│   ├── status (PENDING, APPROVED, REJECTED, REFUNDED)
│   └── responseData (JSON da resposta MP)

Webhook: payment.updated, payment.approved, payment.rejected
Ação: Atualizar payment.status e order.paymentStatus
```

**Importante:** 
- Stripe e Mercado Pago são COMPLETAMENTE separados
- Stripe = Meu pagamento (platform)
- Mercado Pago = Pagamento de cada loja
- Cada loja tem suas credenciais MP criptografadas

---

### 6. Customização & Templates

```
Template (público)
├── name (MODERN_RESTAURANT, PIZZERIA, etc)
├── description
├── type
└── imageUrl

Store
├── template → TemplateType
├── logoUrl
├── bannerUrl
├── primaryColor
├── secondaryColor
└── StoreSettings
    ├── metaTitle, metaDescription (SEO)
    ├── headerColor, footerColor
    └── features (acceptPickup, acceptDelivery, minOrderValue)
```

**Renderização Frontend:**
- Mesmo template recebe dados dinamicamente
- CSS variables para cores
- SEO meta tags gerados dynamicamente

---

## 🔍 Índices Críticos

```sql
-- Performance
CREATE INDEX idx_store_id ON orders(store_id);
CREATE INDEX idx_order_status ON orders(status);
CREATE INDEX idx_created_at ON orders(created_at DESC);
CREATE INDEX idx_store_id_status ON orders(store_id, status);

-- Multi-tenancy
CREATE INDEX idx_store_tenant_id ON stores(tenant_id);

-- Search
CREATE INDEX idx_customer_phone ON customers(phone);
CREATE INDEX idx_user_email ON users(email);
CREATE INDEX idx_product_category ON products(category_id);

-- Payment tracking
CREATE INDEX idx_payment_status ON payments(status);
CREATE INDEX idx_mercado_pago_id ON payments(mercado_pago_id);

-- Driver availability
CREATE INDEX idx_driver_status ON drivers(status);
CREATE INDEX idx_delivery_status ON deliveries(status);
```

---

## 📏 Considerações de Escala

### Volume Esperado por Loja (Primeira Fase)

```
Stores: ~1.000 lojas
Users: ~10.000 usuários
Products: ~10 milhões (1.000 lojas × 10.000 produtos média)
Orders: ~1 milhão (crescimento contínuo)
Drivers: ~50.000 (5-10 por loja)
Customers: ~1 milhão
```

### Estratégias de Otimização

1. **Particionamento de Tabelas (Futuro)**
   ```sql
   -- Particionar orders por store_id ou data
   ALTER TABLE orders PARTITION BY RANGE (EXTRACT(YEAR FROM created_at));
   ```

2. **Archiving (Futuro)**
   - Mover orders completadas há 1 ano para tabela archive
   - Queries normais ficam mais rápidas

3. **Caching (Redis)**
   - Cache de produtos por loja
   - Cache de configurações
   - Cache de carrinhos

4. **Read Replicas (Futuro)**
   - Analytics queries em replica
   - Reduce load no banco principal

---

## 🔐 Segurança no Banco

### 1. Sensitive Data Encryption

**Campos sensíveis:**
```prisma
model Store {
  mercadoPagoAccessToken String? // ENCRYPTED
}

model User {
  password String // HASHED com bcrypt
}

model Payment {
  responseData String? // Nunca expor para frontend
}
```

**Implementação:**
```typescript
// Ao salvar
const encrypted = encryptField(token, process.env.ENCRYPTION_KEY);
store.mercadoPagoAccessToken = encrypted;

// Ao ler
const decrypted = decryptField(store.mercadoPagoAccessToken, process.env.ENCRYPTION_KEY);
```

### 2. Row Level Security (RLS) - FASE 2

```sql
-- Apenas super_admin vê tudo
CREATE POLICY "super_admin_all" ON stores
  FOR ALL USING (auth.jwt() ->> 'role' = 'SUPER_ADMIN');

-- Store admin vê apenas sua loja
CREATE POLICY "store_admin_own" ON stores
  FOR SELECT USING (auth.uid() = admin_id);
```

### 3. Auditoria

```
AuditLog
├── action (created, updated, deleted, login)
├── entity (order, product, driver)
├── entityId
├── changes (JSON)
├── userId
├── ipAddress
└── timestamp
```

**Registrar:**
- Criação/edição de produtos
- Modificação de pedidos
- Mudança de status
- Logins
- Acessos a dados sensíveis

---

## 🗑️ Soft Deletes

Algumas tabelas têm `deletedAt` para histórico:

```prisma
model User {
  deletedAt DateTime?
}

// Query
const activeUsers = await prisma.user.findMany({
  where: { deletedAt: null }
});

// Middleware automático
middleware.softDeleteFilter() // Sempre filtra deletedAt
```

---

## 🔄 Relacionamentos Críticos

### Cascade Delete

```
Store ← (1:N) → Product
    └─ Ao deletar Store, delete todos Products

Order ← (1:N) → OrderItem
    └─ Ao deletar Order, delete OrderItems
```

### Set Null

```
Order
  ├── customerId (SetNull) - Cliente pode ser deletado, pedido continua
  ├── driverId (SetNull) - Motorista pode ser deletado, entrega continua
  └── userId (SetNull) - Usuário pode ser deletado, pode ter feito pedido anônimo
```

### Restrict

```
OrderItem
  └── productId (Restrict) - Não pode deletar produto enquanto tem pedidos
```

---

## 📈 Modelagem de Dados Especiais

### 1. Horário de Funcionamento

```prisma
model BusinessHours {
  monday: "09:00-22:00" // String por simplicidade
  sunday: "09:00-18:00"
  isOpen: boolean // Fechado temporariamente?
}

// Frontend calcula se está aberto
isStoreOpen = () => {
  const today = new Date().getDay();
  const hours = businessHours[DAYS[today]];
  const [open, close] = hours.split('-');
  return isNow(open, close);
}
```

### 2. Taxa de Entrega Dinâmica

```
Delivery Fee Calculation:

Tipo 1: Fixa
  deliveryFeeType: "fixed"
  deliveryFeeFixed: 5.00 (R$ 5,00)

Tipo 2: Por Bairro
  deliveryFeeType: "by_neighborhood"
  neighborhoods: [
    { name: "Centro", fee: 5.00 },
    { name: "Ponta Verde", fee: 7.00 }
  ]

Tipo 3: Por Distância (Futuro)
  deliveryFeeType: "by_distance"
  baseDistance: 2 km
  baseFee: 5.00 (R$ 5,00)
  costPerKm: 1.50 (R$ 1,50 por km)
```

### 3. Status do Pedido

```
Fluxo Normal:
NEW → ACCEPTED → PREPARING → READY → AWAITING_DRIVER → OUT_FOR_DELIVERY → DELIVERED

Fluxo de Retirada:
NEW → ACCEPTED → PREPARING → READY → DELIVERED (sem driver)

Cancelamento:
(qualquer status) → CANCELED
```

---

## 🧪 Queries Comuns (Exemplos)

```prisma
// Dashboard Loja - Hoje
const todayStats = await prisma.order.groupBy({
  by: ['status'],
  where: {
    storeId: store.id,
    createdAt: {
      gte: startOfDay(),
      lte: endOfDay()
    }
  },
  _count: { id: true },
  _sum: { total: true }
});

// Pedidos Em Andamento
const activeOrders = await prisma.order.findMany({
  where: {
    storeId: store.id,
    status: { in: ['ACCEPTED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY'] }
  },
  include: {
    customer: true,
    items: { include: { addons: true } },
    delivery: { include: { driver: true } }
  }
});

// Entregadores Disponíveis
const availableDrivers = await prisma.driver.findMany({
  where: {
    storeId: store.id,
    status: 'AVAILABLE',
    isActive: true
  }
});

// Faturamento Mensal
const monthlyRevenue = await prisma.order.aggregate({
  where: {
    storeId: store.id,
    status: 'DELIVERED',
    createdAt: {
      gte: startOfMonth(),
      lte: endOfMonth()
    }
  },
  _sum: { total: true },
  _count: { id: true }
});
```

---

## ✅ Checklist de Implementação

- [x] Schema Prisma completo
- [x] Enums definidos
- [x] Índices críticos
- [x] Relacionamentos
- [ ] Migrations criadas
- [ ] Seed data (planos)
- [ ] RLS policies (Fase 2)
- [ ] Teste de isolamento multi-tenant
- [ ] Teste de performance
- [ ] Documentação de backup/restore

---

**Próxima etapa:** Implementar Autenticação e Middleware Multi-tenant
