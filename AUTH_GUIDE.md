# AUTENTICAÇÃO - GUIA DE IMPLEMENTAÇÃO

## 📋 Resumo

O sistema de autenticação implementa:
- ✅ JWT com access token (24h) e refresh token (7d)
- ✅ Hash seguro de senhas com bcrypt (12 rounds)
- ✅ Validação de força de senha
- ✅ Multi-role (SUPER_ADMIN, STORE_ADMIN, EMPLOYEE, DRIVER, CUSTOMER)
- ✅ Middleware de autenticação e autorização
- ✅ Middleware de multi-tenancy
- ✅ Isolamento completo de dados por tenant

---

## 🔑 Arquivos Criados

### 1. **jwt.ts** - Gerenciar tokens JWT
```typescript
generateAccessToken(payload) → token válido por 24h
generateRefreshToken(userId) → token válido por 7 dias
verifyAccessToken(token) → valida e retorna payload
verifyRefreshToken(token) → valida refresh token
```

### 2. **password.ts** - Segurança de senhas
```typescript
hashPassword(password) → hash bcrypt com 12 rounds
comparePassword(password, hash) → valida senha
validatePasswordStrength(password) → verifica requisitos
generateRandomPassword() → gera senha aleatória
```

**Requisitos de senha:**
- Mínimo 8 caracteres
- 1 letra maiúscula
- 1 letra minúscula
- 1 número
- 1 caractere especial (!@#$%^&*)

### 3. **authMiddleware.ts** - Middleware de autenticação
```typescript
authMiddleware              // Obrigatório - valida JWT
optionalAuthMiddleware      // Opcional - processa se houver token
requireRoles(...)           // Valida roles específicas
requireSuperAdmin           // Apenas SUPER_ADMIN
requireStoreOwner           // Store admin ou super admin
```

### 4. **tenantMiddleware.ts** - Isolamento multi-tenant
```typescript
tenantMiddleware            // Valida acesso ao tenant
validateTenantIdMiddleware  // Verifica se store existe
filterByTenant(tenantId)    // Helper para queries
validateTenantMatch()       // Valida correspondência
```

### 5. **authRoutes.ts** - Endpoints de autenticação
```
POST   /auth/register      - Registrar novo usuário
POST   /auth/login         - Login
POST   /auth/refresh       - Renovar access token
GET    /auth/me            - Dados do usuário
PUT    /auth/me            - Atualizar perfil
POST   /auth/logout        - Logout
```

---

## 🚀 FLUXO DE AUTENTICAÇÃO

### 1. Registro

```json
POST /auth/register
{
  "email": "user@example.com",
  "password": "SecurePass123!",
  "name": "João Silva",
  "phone": "11999999999",
  "role": "STORE_ADMIN"
}

RESPOSTA:
{
  "message": "Usuário registrado com sucesso",
  "user": {
    "id": "user-uuid",
    "email": "user@example.com",
    "name": "João Silva",
    "role": "STORE_ADMIN"
  },
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

### 2. Login

```json
POST /auth/login
{
  "email": "user@example.com",
  "password": "SecurePass123!"
}

RESPOSTA:
{
  "message": "Login realizado com sucesso",
  "user": {
    "id": "user-uuid",
    "email": "user@example.com",
    "name": "João Silva",
    "role": "STORE_ADMIN",
    "storeId": "store-uuid"
  },
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

### 3. Usar Access Token

```
HEADER:
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...

Validade: 24 horas
Se expirar: usar refresh token
```

### 4. Renovar Token (Refresh)

```json
POST /auth/refresh
{
  "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}

RESPOSTA:
{
  "message": "Token renovado com sucesso",
  "accessToken": "novo-token-valido-por-24h"
}
```

---

## 📦 JWT Payload

```json
{
  "sub": "user-id",                    // User ID
  "email": "user@example.com",
  "name": "João Silva",
  "role": "STORE_ADMIN",               // SUPER_ADMIN, STORE_ADMIN, EMPLOYEE, DRIVER, CUSTOMER
  "storeId": "store-uuid",             // Presente se usuário associado a loja
  "tenantId": "store-uuid",            // Mesmo que storeId
  "iat": 1691234567,                   // Issued At
  "exp": 1691321567                    // Expiration (iat + 24h)
}
```

---

## 🔐 Segurança

### Storage no Frontend

```typescript
// ❌ NÃO FAZER - LocalStorage é vulnerável a XSS
localStorage.setItem('accessToken', token);

// ✅ FAZER - HttpOnly cookie (seguro contra XSS)
// Backend seta:
res.cookie('accessToken', token, {
  httpOnly: true,
  secure: true, // HTTPS only
  sameSite: 'strict',
  maxAge: 24 * 60 * 60 * 1000 // 24h
});

// Frontend:
// Cookies são automaticamente enviados em requisições
// Não há acesso via JavaScript (protegido)
```

### Proteção contra Ataques

| Ataque | Proteção |
|--------|----------|
| Brute Force | Rate limiting (implementar com express-rate-limit) |
| JWT Tampering | Assinatura com HS256 |
| Token Expiration | Access token 24h + refresh token 7d |
| Senha Fraca | Validação de força (8 char, maiúsc, minúsc, número, especial) |
| SQL Injection | ORM Prisma com queries parametrizadas |
| XSS | HttpOnly cookies, sanitização de input |
| CSRF | SameSite cookies, CSRF tokens (fase 2) |

---

## 🔄 Middleware Stack

### Exemplo de Uso em Route

```typescript
import authRoutes from './authRoutes';
import { authMiddleware, requireSuperAdmin } from './authMiddleware';
import { tenantMiddleware, validateTenantIdMiddleware } from './tenantMiddleware';

// Rotas públicas
app.use('/auth', authRoutes);

// Rotas protegidas por autenticação
app.get('/orders', 
  authMiddleware,                    // ✅ Valida JWT
  tenantMiddleware,                  // ✅ Valida acesso ao tenant
  validateTenantIdMiddleware,        // ✅ Store deve existir e estar ativa
  ordersController.list
);

// Rotas apenas super admin
app.delete('/stores/:storeId',
  authMiddleware,
  requireSuperAdmin,                 // ✅ Apenas SUPER_ADMIN
  storesController.delete
);

// Rotas store admin ou super admin
app.put('/stores/:storeId/settings',
  authMiddleware,
  tenantMiddleware,
  validateTenantIdMiddleware,
  requireStoreOwner,                 // ✅ Store admin ou super admin
  storesController.updateSettings
);
```

---

## ⚙️ Variáveis de Ambiente

```env
# JWT
JWT_SECRET="sua-chave-muito-secreta-minimo-32-caracteres"
JWT_REFRESH_SECRET="outra-chave-muito-secreta-minimo-32-caracteres"
JWT_EXPIRATION="24h"                 # ou 1d, 23h, etc
JWT_REFRESH_EXPIRATION="7d"          # ou 604800, etc

# Segurança
BCRYPT_ROUNDS=12                     # Não mudar sem motivo

# CORS (se frontend e backend em hosts diferentes)
FRONTEND_URL="http://localhost:3000"
```

---

## 🧪 Testes de Autenticação

### 1. Teste Registro
```bash
curl -X POST http://localhost:3001/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "TestPass123!",
    "name": "Test User"
  }'
```

### 2. Teste Login
```bash
curl -X POST http://localhost:3001/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "TestPass123!"
  }'
```

### 3. Teste Acesso Protegido
```bash
curl -X GET http://localhost:3001/auth/me \
  -H "Authorization: Bearer SEU_TOKEN_AQUI"
```

### 4. Teste Refresh Token
```bash
curl -X POST http://localhost:3001/auth/refresh \
  -H "Content-Type: application/json" \
  -d '{"refreshToken": "SEU_REFRESH_TOKEN"}'
```

---

## 📊 Roles & Permissões

### SUPER_ADMIN
- Acesso a todos os tenants
- Gerenciar lojas, usuários, planos
- Ver analytics global
- Suspender lojas

### STORE_ADMIN
- Acesso apenas a sua loja
- Gerenciar produtos, pedidos, entregadores
- Configurar Mercado Pago
- Ver relatórios da loja

### EMPLOYEE
- Acesso à loja
- Gerenciar pedidos
- Visualizar produtos
- NÃO pode deletar/desativar coisas

### DRIVER
- Acesso à loja
- Visualizar entregas
- Aceitar/completar entregas
- Não acessa dados sensíveis

### CUSTOMER
- Acesso apenas seus pedidos
- Visualizar site público
- Fazer pedidos
- Acompanhar status

---

## 🚀 Próximos Passos

1. ✅ Autenticação com JWT
2. ✅ Middleware de autorização
3. ✅ Isolamento multi-tenant
4. 🔄 Rate Limiting
5. 🔄 2FA (Two-Factor Authentication) - Fase 2
6. 🔄 OAuth com Mercado Pago - Fase 1
7. 🔄 Audit Logs - Fase 1

---

## 📚 Referências

- JWT: https://jwt.io/
- Bcrypt: https://github.com/dcodeIO/bcrypt.js
- OWASP: https://owasp.org/www-project-top-ten/
