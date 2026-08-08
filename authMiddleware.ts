import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, JWTPayload } from './jwt';

/**
 * Extensão do Express Request
 */
declare global {
  namespace Express {
    interface Request {
      user?: JWTPayload;
      storeId?: string;
      tenantId?: string;
    }
  }
}

/**
 * Middleware de Autenticação
 * Valida JWT e extrai dados do usuário
 */
export const authMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    // Extrair token do header Authorization
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Unauthorized',
        message: 'Token não fornecido',
      });
      return;
    }

    const token = authHeader.slice(7); // Remove "Bearer "

    // Verificar token
    const payload = verifyAccessToken(token);

    if (!payload) {
      res.status(401).json({
        error: 'Unauthorized',
        message: 'Token inválido ou expirado',
      });
      return;
    }

    // Anexar dados do usuário ao request
    req.user = payload;
    req.storeId = payload.storeId;
    req.tenantId = payload.storeId; // tenantId = storeId

    next();
  } catch (error) {
    console.error('Auth middleware error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao processar autenticação',
    });
  }
};

/**
 * Middleware Opcional de Autenticação
 * Não rejeita se token não houver, mas o processa se existir
 */
export const optionalAuthMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7);
      const payload = verifyAccessToken(token);

      if (payload) {
        req.user = payload;
        req.storeId = payload.storeId;
        req.tenantId = payload.storeId;
      }
    }

    next();
  } catch (error) {
    console.error('Optional auth middleware error:', error);
    // Continua mesmo com erro
    next();
  }
};

/**
 * Middleware de Verificação de Roles
 * Garante que usuário tem uma das roles permitidas
 */
export const requireRoles = (...allowedRoles: string[]) => {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({
          error: 'Unauthorized',
          message: 'Usuário não autenticado',
        });
        return;
      }

      if (!allowedRoles.includes(req.user.role)) {
        res.status(403).json({
          error: 'Forbidden',
          message: `Você precisa ser: ${allowedRoles.join(' ou ')}`,
        });
        return;
      }

      next();
    } catch (error) {
      console.error('Role validation error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Erro ao validar permissões',
      });
    }
  };
};

/**
 * Middleware de Verificação de Super Admin
 */
export const requireSuperAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({
      error: 'Unauthorized',
      message: 'Usuário não autenticado',
    });
    return;
  }

  if (req.user.role !== 'SUPER_ADMIN') {
    res.status(403).json({
      error: 'Forbidden',
      message: 'Apenas super admin pode acessar',
    });
    return;
  }

  next();
};

/**
 * Middleware de Verificação de Store Owner/Admin
 */
export const requireStoreOwner = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({
      error: 'Unauthorized',
      message: 'Usuário não autenticado',
    });
    return;
  }

  // Super admin pode acessar qualquer loja
  if (req.user.role === 'SUPER_ADMIN') {
    next();
    return;
  }

  // Store admin só acessa sua loja
  if (req.user.role === 'STORE_ADMIN' && req.user.storeId) {
    next();
    return;
  }

  res.status(403).json({
    error: 'Forbidden',
    message: 'Você não tem permissão para acessar esta loja',
  });
};
