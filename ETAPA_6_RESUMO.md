# ETAPA 6 - PEDIDOS & CHECKOUT ✅

## 📦 Arquivo Criado

**ordersRoutes.ts** (19.5 KB) - Sistema completo de pedidos

---

## 🔗 ENDPOINTS - PEDIDOS

### Criar Pedido (Checkout)
```
POST /stores/:storeId/orders
Authorization: Bearer <token> (opcional - pode ser anônimo)

Body:
{
  "items": [
    {
      "productId": "prod-uuid",
      "quantity": 2,
      "addonIds": ["addon-uuid-1", "addon-uuid-2"],
      "notes": "Sem cebola"
    }
  ],
  "customerName": "João Silva",
  "customerPhone": "11999999999",
  "customerEmail": "joao@example.com",
  "deliveryType": "DELIVERY",
  "paymentMethod": "CASH",
  "deliveryAddress": {
    "street": "Rua das Flores",
    "number": "123",
    "complement": "Apt 456",
    "neighborhood": "Centro",
    "city": "São Paulo",
    "state": "SP",
    "zipCode": "01234-567",
    "reference": "Perto da praça"
  },
  "needsChange": true,
  "changeFor": 100.00,
  "notes": "Entrega rápida, por favor!"
}

Response:
{
  "message": "Pedido criado com sucesso",
  "order": {
    "id": "order-uuid",
    "storeId": "store-uuid",
    "orderNumber": "ORD-1705334400000",
    "status": "NEW",
    "subtotal": 78.50,
    "deliveryFee": 5.00,
    "total": 83.50,
    "paymentMethod": "CASH",
    "paymentStatus": "PENDING",
    "deliveryType": "DELIVERY",
    "items": [
      {
        "id": "item-uuid",
        "productId": "prod-uuid",
        "quantity": 2,
        "unitPrice": 35.90,
        "subtotal": 71.80,
        "addons": [
          {
            "id": "addon-item-uuid",
            "addonId": "addon-uuid-1",
            "price": 5.00
          }
        ]
      }
    ],
    "customer": {
      "id": "cust-uuid",
      "name": "João Silva",
      "phone": "11999999999"
    },
    "createdAt": "2024-01-15T10:30:00Z"
  },
  "nextStep": "awaiting_confirmation"
}
```

### Listar Pedidos (com Filtros)
```
GET /stores/:storeId/orders?status=PREPARING&paymentStatus=APPROVED&startDate=2024-01-01&endDate=2024-01-31&page=1&pageSize=20

Response:
{
  "message": "Pedidos listados com sucesso",
  "orders": [
    {
      "id": "order-uuid",
      "orderNumber": "ORD-1705334400000",
      "status": "PREPARING",
      "subtotal": 78.50,
      "deliveryFee": 5.00,
      "total": 83.50,
      "paymentMethod": "CASH",
      "paymentStatus": "APPROVED",
      "deliveryType": "DELIVERY",
      "customer": {
        "name": "João Silva",
        "phone": "11999999999"
      },
      "items": [ ... ],
      "delivery": { ... },
      "createdAt": "2024-01-15T10:30:00Z",
      "acceptedAt": "2024-01-15T10:35:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "pageSize": 20,
    "total": 145,
    "totalPages": 8
  }
}
```

### Obter Pedido
```
GET /stores/:storeId/orders/:orderId

Response completo com:
- Detalhes do pedido
- Itens com adicionais
- Cliente
- Endereço de entrega
- Informações de entrega (se houver driver)
- Dados de pagamento
```

### Atualizar Status
```
PATCH /stores/:storeId/orders/:orderId/status

Body:
{
  "status": "PREPARING"
}

Fluxo válido:
NEW → ACCEPTED → PREPARING → READY → AWAITING_DRIVER → OUT_FOR_DELIVERY → DELIVERED

Response:
{
  "message": "Pedido atualizado para PREPARING",
  "order": { ... }
}
```

### Cancelar Pedido
```
POST /stores/:storeId/orders/:orderId/cancel

Body:
{
  "reason": "Produto indisponível"
}

Response:
{
  "message": "Pedido cancelado com sucesso",
  "order": { ... }
}
```

### Dashboard de Pedidos
```
GET /stores/:storeId/orders/dashboard/stats

Response:
{
  "message": "Dashboard de pedidos obtido com sucesso",
  "stats": {
    "byStatus": {
      "NEW": 3,
      "ACCEPTED": 5,
      "PREPARING": 8,
      "READY": 2,
      "OUT_FOR_DELIVERY": 1,
      "DELIVERED": 145,
      "CANCELED": 12
    },
    "revenueToday": 1250.50,
    "averageOrderValue": 85.30
  }
}
```

---

## 💾 Cálculo de Preços

### Fórmula
```
Para cada item:
  itemPrice = productPrice * quantity
  addonsPrice = SUM(addon.price) * quantity
  itemTotal = itemPrice + addonsPrice

Subtotal = SUM(itemTotal)
DeliveryFee = calculateDeliveryFee(deliveryType, neighborhood)
Total = Subtotal + DeliveryFee
```

### Taxa de Entrega

**Estratégia 1: Fixa**
- Mesma taxa para todos: R$ 5,00

**Estratégia 2: Por Bairro**
```
Centro → R$ 5,00
Ponta Verde → R$ 7,00
Jatiúca → R$ 8,00
```

**Estratégia 3: Por Distância** (preparado para Google Maps)
```
Taxa = BaseRate (R$ 5) + (distância em km × R$ 1.50)
```

---

## 🔐 Fluxo de Status

```
┌─────────────────────────────────────────────┐
│                    NOVO                      │
│            (Cliente fez pedido)              │
└────────────────┬────────────────────────────┘
                 │
                 ▼
         ┌───────────────┐
         │   ACEITO      │
         │ (Loja aceita) │
         └───────┬───────┘
                 │
                 ▼
        ┌────────────────┐
        │   PREPARANDO   │
        │ (Na cozinha)   │
        └────────┬───────┘
                 │
                 ▼
        ┌────────────────┐
        │     PRONTO     │
        │ (Aguardando)   │
        └────────┬───────┘
                 │
          ┌──────┴──────┐
          │             │
      RETIRADA     ENTREGA
          │             │
          │      ┌──────▼──────────┐
          │      │ AGUARDANDO      │
          │      │ ENTREGADOR      │
          │      └────────┬────────┘
          │               │
          │               ▼
          │      ┌────────────────┐
          │      │  EM ENTREGA    │
          │      │  (No caminho)  │
          │      └────────┬───────┘
          │               │
          └───────┬───────┘
                  │
                  ▼
          ┌───────────────┐
          │  ENTREGUE     │
          │  (Finalizado) │
          └───────────────┘
```

---

## ✅ Funcionalidades Implementadas

✅ Criar pedido (checkout completo)
✅ Calcular subtotal com adicionais
✅ Calcular taxa de entrega (fixa, bairro, distância)
✅ Validar produtos disponíveis
✅ Validar adicionais
✅ Criar/usar cliente existente
✅ Criar/usar endereço de entrega
✅ Listar pedidos com filtros (status, data, etc)
✅ Paginação
✅ Obter pedido completo
✅ Atualizar status (com validação de transição)
✅ Cancelar pedido
✅ Dashboard com estatísticas
✅ Preparo para Mercado Pago (fase 1)
✅ Rastreamento de timestamps (acceptedAt, completedAt)

---

## 🧪 Exemplos de Teste

### Criar Pedido
```bash
curl -X POST http://localhost:3001/stores/store-uuid/orders \
  -H "Content-Type: application/json" \
  -d '{
    "items": [
      {
        "productId": "prod-uuid",
        "quantity": 2,
        "addonIds": ["addon-uuid"]
      }
    ],
    "customerName": "João Silva",
    "customerPhone": "11999999999",
    "deliveryType": "DELIVERY",
    "paymentMethod": "CASH",
    "deliveryAddress": {
      "street": "Rua das Flores",
      "number": "123",
      "neighborhood": "Centro",
      "city": "São Paulo",
      "state": "SP",
      "zipCode": "01234-567"
    }
  }'
```

### Listar Pedidos
```bash
curl "http://localhost:3001/stores/store-uuid/orders?status=PREPARING" \
  -H "Authorization: Bearer <token>"
```

### Atualizar Status
```bash
curl -X PATCH http://localhost:3001/stores/store-uuid/orders/order-uuid/status \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"status": "READY"}'
```

### Cancelar Pedido
```bash
curl -X POST http://localhost:3001/stores/store-uuid/orders/order-uuid/cancel \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"reason": "Produto indisponível"}'
```

---

## 📋 Validações

✅ Items obrigatórios (mín 1)
✅ Produtos existem e estão disponíveis
✅ Adicionais existem
✅ Preços positivos
✅ Endereço válido para DELIVERY
✅ Status válido
✅ Transição de status válida
✅ Cancelamento apenas se status permite

---

## 🔄 Integração com Outras Etapas

### Com Produtos
- Buscar produto
- Validar disponibilidade
- Usar preço normal ou promocional
- Incluir adicionais

### Com Entregadores (ETAPA 7)
- Criar delivery quando status = READY
- Atribuir driver
- Rastrear entrega

### Com Pagamentos (ETAPA 8)
- Criar Payment quando pedido criado
- Integrar Stripe (assinatura)
- Integrar Mercado Pago (pedidos)

### Com Notificações (ETAPA 9)
- Notificar cliente quando pedido criado
- Notificar quando status muda
- Notificar driver quando pedido pronto

---

## 🚀 Como Integrar no app.ts

```typescript
import ordersRoutes from './ordersRoutes';

// Rotas de pedidos (autenticação opcional)
app.use('/stores/:storeId/orders', ordersRoutes);
```

---

**Status:** ✅ Pedidos e Checkout completos

**Próximo:** ETAPA 7 - Entregadores & Painel do Entregador

Continuar? 🚀
