import express, { Express, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import authRoutes from './authRoutes';
import { authMiddleware, optionalAuthMiddleware } from './authMiddleware';
import { tenantMiddleware, validateTenantIdMiddleware } from './tenantMiddleware';
import { startWorker } from './notificationWorker';

// Carregar variáveis de ambiente
dotenv.config();

const app: Express = express();
const PORT = process.env.API_PORT || 3001;

// ============================================================================
// MIDDLEWARE GLOBAL
// ============================================================================

// Body Parser
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));

// CORS
const corsOptions = {
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true, // Permitir cookies
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  optionsSuccessStatus: 200,
};

app.use(cors(corsOptions));

// Request Logging
app.use((req: Request, res: Response, next: NextFunction) => {
  const startTime = Date.now();

  res.on('finish', () => {
    const duration = Date.now() - startTime;
    console.log(
      `${req.method} ${req.path} - ${res.statusCode} - ${duration}ms`
    );
  });

  next();
});

// ============================================================================
// HEALTH CHECK
// ============================================================================

app.get('/health', (req: Request, res: Response) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

// ============================================================================
// ROTAS PÚBLICAS
// ============================================================================

// Autenticação (público)
app.use('/auth', authRoutes);

// ============================================================================
// ROTAS PROTEGIDAS
// ============================================================================

// Exemplo: Rotas de Lojas
app.get('/stores/:storeId/products',
  optionalAuthMiddleware,      // Opcional - pode ser público também
  validateTenantIdMiddleware,  // Valida que store existe
  // storesController.getProducts
  (req: Request, res: Response) => {
    res.json({
      message: 'Produtos da loja',
      storeId: req.storeId,
      user: req.user,
    });
  }
);

// Exemplo: Rotas de Pedidos (protegido)
app.get('/stores/:storeId/orders',
  authMiddleware,              // Obrigatório
  tenantMiddleware,            // Valida acesso ao tenant
  validateTenantIdMiddleware,  // Valida que store existe
  // ordersController.list
  (req: Request, res: Response) => {
    res.json({
      message: 'Pedidos da loja',
      storeId: req.storeId,
      userId: req.user?.sub,
    });
  }
);

// Exemplo: Rota Super Admin (apenas admin)
app.get('/admin/stores',
  authMiddleware,
  // requireSuperAdmin,  // Importar se usar
  (req: Request, res: Response) => {
    if (req.user?.role !== 'SUPER_ADMIN') {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    res.json({
      message: 'Lista de todas as lojas',
    });
  }
);

// ============================================================================
// ERROR HANDLING
// ============================================================================

/**
 * 404 Handler
 */
app.use((req: Request, res: Response) => {
  res.status(404).json({
    error: 'Not Found',
    message: `Rota ${req.method} ${req.path} não existe`,
    timestamp: new Date().toISOString(),
  });
});

/**
 * Global Error Handler
 */
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error('Global error handler:', err);

  // Prisma errors
  if (err.code === 'P2002') {
    res.status(409).json({
      error: 'Conflict',
      message: 'Campo único duplicado',
    });
    return;
  }

  if (err.code === 'P2025') {
    res.status(404).json({
      error: 'Not Found',
      message: 'Recurso não encontrado',
    });
    return;
  }

  // JSON parsing errors
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({
      error: 'Bad Request',
      message: 'JSON inválido',
    });
    return;
  }

  // Default error
  res.status(err.status || 500).json({
    error: err.error || 'Internal Server Error',
    message: err.message || 'Erro interno do servidor',
    timestamp: new Date().toISOString(),
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
});

// ============================================================================
// START SERVER
// ============================================================================

app.listen(PORT, () => {
  console.log(`
╔════════════════════════════════════════╗
║   🚀 API SaaS Delivery iniciada        ║
║                                        ║
║   Porta: ${PORT}                          ║
║   Env: ${process.env.NODE_ENV || 'development'}              ║
║   URL: http://localhost:${PORT}        ║
║                                        ║
║   📚 Documentação: /docs               ║
║   💊 Health: /health                   ║
╚════════════════════════════════════════╝
  `);

  // Iniciar worker de notificações em background
  try {
    startWorker();
  } catch (err) {
    console.error('Erro ao iniciar notification worker:', err);
  }
});

// Handle graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully');
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log('SIGINT received, shutting down gracefully');
  process.exit(0);
});

export default app;
