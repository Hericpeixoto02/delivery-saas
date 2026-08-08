# ETAPA 5 - PRODUTOS & CATEGORIAS ✅

## 📦 Arquivos Criados

### 1. **categoriesRoutes.ts** (8.7 KB)
Gerenciamento completo de categorias

### 2. **productsRoutes.ts** (17.6 KB)
Gerenciamento completo de produtos e adicionais

---

## 🔗 ENDPOINTS - CATEGORIAS

### Criar Categoria
```
POST /stores/:storeId/categories
Authorization: Bearer <token>

Body:
{
  "name": "Hambúrgueres",
  "description": "Hambúrgueres artesanais",
  "imageUrl": "https://...",
  "order": 1
}

Response:
{
  "message": "Categoria criada com sucesso",
  "category": {
    "id": "cat-uuid",
    "storeId": "store-uuid",
    "name": "Hambúrgueres",
    "description": "Hambúrgueres artesanais",
    "imageUrl": "https://...",
    "order": 1,
    "createdAt": "2024-01-15T10:30:00Z",
    "updatedAt": "2024-01-15T10:30:00Z"
  }
}
```

### Listar Categorias
```
GET /stores/:storeId/categories

Response:
{
  "message": "Categorias listadas com sucesso",
  "categories": [
    {
      "id": "cat-uuid",
      "name": "Hambúrgueres",
      "order": 1,
      "_count": {
        "products": 12
      }
    },
    {
      "id": "cat-uuid2",
      "name": "Pizzas",
      "order": 2,
      "_count": {
        "products": 8
      }
    }
  ]
}
```

### Obter Categoria com Produtos
```
GET /stores/:storeId/categories/:categoryId

Response:
{
  "message": "Categoria obtida com sucesso",
  "category": {
    "id": "cat-uuid",
    "name": "Hambúrgueres",
    "products": [
      {
        "id": "prod-uuid",
        "name": "Hambúrguer X",
        "price": 25.90,
        "isAvailable": true
      }
    ]
  }
}
```

### Atualizar Categoria
```
PUT /stores/:storeId/categories/:categoryId

Body:
{
  "name": "Hambúrgueres Premium",
  "order": 2
}
```

### Reordenar Categorias
```
PUT /stores/:storeId/categories/reorder

Body:
{
  "categories": [
    { "id": "cat-1", "order": 1 },
    { "id": "cat-2", "order": 2 },
    { "id": "cat-3", "order": 3 }
  ]
}
```

### Deletar Categoria
```
DELETE /stores/:storeId/categories/:categoryId
(Apenas se não tem produtos)
```

---

## 🔗 ENDPOINTS - PRODUTOS

### Criar Produto
```
POST /stores/:storeId/products

Body:
{
  "categoryId": "cat-uuid",
  "name": "Hambúrguer Duplo",
  "description": "Dois discos de carne com queijo e alface",
  "imageUrl": "https://...",
  "price": 35.90,
  "promoPrice": 29.90,
  "isAvailable": true
}

Response:
{
  "message": "Produto criado com sucesso",
  "product": {
    "id": "prod-uuid",
    "storeId": "store-uuid",
    "categoryId": "cat-uuid",
    "name": "Hambúrguer Duplo",
    "description": "Dois discos de carne com queijo e alface",
    "imageUrl": "https://...",
    "price": 35.90,
    "promoPrice": 29.90,
    "isAvailable": true,
    "order": 0,
    "createdAt": "2024-01-15T10:30:00Z",
    "updatedAt": "2024-01-15T10:30:00Z",
    "addons": []
  }
}
```

### Listar Produtos
```
GET /stores/:storeId/products?categoryId=cat-uuid&isAvailable=true&search=hamburguer&page=1&pageSize=20

Response:
{
  "message": "Produtos listados com sucesso",
  "products": [
    {
      "id": "prod-uuid",
      "name": "Hambúrguer Duplo",
      "price": 35.90,
      "promoPrice": 29.90,
      "isAvailable": true,
      "category": { "name": "Hambúrgueres" },
      "addons": [
        {
          "id": "addon-uuid",
          "name": "Bacon extra",
          "price": 5.00,
          "isRequired": false
        }
      ],
      "_count": { "orderItems": 142 }
    }
  ],
  "pagination": {
    "page": 1,
    "pageSize": 20,
    "total": 45,
    "totalPages": 3
  }
}
```

### Obter Produto
```
GET /stores/:storeId/products/:productId

Response completo com categoria e adicionais
```

### Atualizar Produto
```
PUT /stores/:storeId/products/:productId

Body:
{
  "name": "Hambúrguer Super Duplo",
  "price": 39.90,
  "promoPrice": 32.90,
  "isAvailable": false
}
```

### Ativar/Desativar Produto
```
PATCH /stores/:storeId/products/:productId/toggle

Response:
{
  "message": "Produto desativado com sucesso",
  "product": {
    "id": "prod-uuid",
    "isAvailable": false
  }
}
```

### Reordenar Produtos
```
PUT /stores/:storeId/products/reorder

Body:
{
  "products": [
    { "id": "prod-1", "order": 1 },
    { "id": "prod-2", "order": 2 },
    { "id": "prod-3", "order": 3 }
  ]
}
```

### Atualizar Múltiplos Produtos (Lote)
```
PUT /stores/:storeId/products/bulk-update

Body:
{
  "products": [
    { "id": "prod-1", "isAvailable": false, "price": 40.00 },
    { "id": "prod-2", "isAvailable": true },
    { "id": "prod-3", "price": 35.00 }
  ]
}
```

### Deletar Produto
```
DELETE /stores/:storeId/products/:productId
(Soft delete - marca deletedAt)
```

---

## 🔗 ENDPOINTS - ADICIONAIS (Complementos)

### Adicionar Complemento a um Produto
```
POST /stores/:storeId/products/:productId/addons

Body:
{
  "name": "Bacon extra",
  "price": 5.00,
  "isRequired": false
}

Response:
{
  "message": "Complemento adicionado com sucesso",
  "addon": {
    "id": "addon-uuid",
    "storeId": "store-uuid",
    "productId": "prod-uuid",
    "name": "Bacon extra",
    "price": 5.00,
    "isRequired": false,
    "order": 0,
    "createdAt": "2024-01-15T10:30:00Z"
  }
}
```

### Atualizar Complemento
```
PUT /stores/:storeId/products/:productId/addons/:addonId

Body:
{
  "name": "Bacon extra (duplo)",
  "price": 8.00
}
```

### Deletar Complemento
```
DELETE /stores/:storeId/products/:productId/addons/:addonId
```

---

## 📊 Modelo de Dados - Hierarquia

```
Store
├── Category 1
│   ├── Product 1
│   │   ├── Addon 1
│   │   ├── Addon 2
│   │   └── Addon 3
│   └── Product 2
│       └── Addon 1
└── Category 2
    └── Product 3
        └── Addon 1
```

---

## ✅ Funcionalidades

### Categorias
- ✅ CRUD completo
- ✅ Contagem de produtos por categoria
- ✅ Reordenação
- ✅ Validação de duplicatas
- ✅ Proteção contra deletar categoria com produtos

### Produtos
- ✅ CRUD completo
- ✅ Filtros por categoria, disponibilidade, busca
- ✅ Paginação
- ✅ Preço normal e preço promocional
- ✅ Ativar/desativar
- ✅ Reordenação via drag & drop
- ✅ Atualização em lote
- ✅ Soft delete
- ✅ Contagem de vendas (orderItems)
- ✅ Validação de preço promocional

### Adicionais
- ✅ CRUD completo
- ✅ Pode ser obrigatório (isRequired)
- ✅ Preços variáveis
- ✅ Reordenação
- ✅ Associação com produtos

---

## 🧪 Exemplos de Teste

### Criar Categoria
```bash
curl -X POST http://localhost:3001/stores/store-uuid/categories \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Hambúrgueres",
    "description": "Hambúrgueres artesanais"
  }'
```

### Criar Produto
```bash
curl -X POST http://localhost:3001/stores/store-uuid/products \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "categoryId": "cat-uuid",
    "name": "Hambúrguer Duplo",
    "price": 35.90,
    "promoPrice": 29.90
  }'
```

### Listar Produtos com Filtros
```bash
curl "http://localhost:3001/stores/store-uuid/products?categoryId=cat-uuid&isAvailable=true&search=hamburguer" \
  -H "Authorization: Bearer <token>"
```

### Adicionar Complemento
```bash
curl -X POST http://localhost:3001/stores/store-uuid/products/prod-uuid/addons \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Bacon extra",
    "price": 5.00
  }'
```

---

## 📋 Validações Implementadas

✅ Nome da categoria/produto (min 3 caracteres)
✅ Preço positivo
✅ Preço promocional menor que preço normal
✅ Categoria única por nome dentro da loja
✅ Produto pertence à loja (storeId)
✅ Validação de Zod para todos os inputs
✅ Proteção contra deletar categoria com produtos

---

## 🔐 Segurança

✅ Todas as rotas requerem autenticação (authMiddleware)
✅ Validação de tenancy (tenantMiddleware)
✅ Produtos/categorias isolados por store
✅ Super admin e store admin podem gerenciar
✅ Soft delete preserva dados

---

## 🚀 Como Integrar no app.ts

```typescript
import categoriesRoutes from './categoriesRoutes';
import productsRoutes from './productsRoutes';

// Rotas de categorias
app.use('/stores/:storeId/categories', authMiddleware, categoriesRoutes);

// Rotas de produtos
app.use('/stores/:storeId/products', authMiddleware, productsRoutes);
```

---

## 🔄 Próximas Etapas

### ETAPA 6: Pedidos & Carrinho
- Criar pedido
- Adicionar itens ao carrinho
- Checkout
- Calcular total
- Status tracking

### ETAPA 7: Entregadores
- CRUD de drivers
- Painel de entregador
- Aceitar/completar entregas

### ETAPA 8: Integrações
- Stripe (assinatura)
- Mercado Pago (pagamentos)

---

**Status:** ✅ Produtos e Categorias completos

**Próximo:** ETAPA 6 - Pedidos & Checkout

Continuar? 🚀
