import { Request, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Middleware de Multi-Tenancy
 * Garante isolamento de dados por tenant (store_id)
 * 
 * Regras:
 * - SUPER_ADMIN: acesso a todos os tenants
 * - STORE_ADMIN: acesso apenas a seu tenant
 * - EMPLOYEE/DRIVER: acesso ao tenant da loja
 * - CUSTOMER: acesso apenas seus dados
 */
export const tenantMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    // SUPER_ADMIN não tem restrição
    if (req.user?.role === 'SUPER_ADMIN') {
      // Se storeId foi passado como query param, permitir acesso
      if (req.query.storeId || req.params.storeId) {
        req.tenantId = (req.query.storeId || req.params.storeId) as string;
      }
      next();
      return;
    }

    // Usuário autenticado deve ter storeId
    if (!req.user?.storeId) {
      res.status(403).json({
        error: 'Forbidden',
        message: 'Usuário não associado a nenhuma loja',
      });
      return;
    }

    // Se há storeId na requisição, validar se pertence ao usuário
    const requestedStoreId = req.query.storeId || req.params.storeId;

    if (requestedStoreId && requestedStoreId !== req.user.storeId) {
      // Validar acesso (pode ser employee de várias lojas - FASE 2)
      const hasAccess = await validateStoreAccess(req.user.sub, requestedStoreId as string);

      if (!hasAccess) {
        res.status(403).json({
          error: 'Forbidden',
          message: 'Você não tem permissão para acessar esta loja',
        });
        return;
      }

      req.tenantId = requestedStoreId as string;
    } else {
      req.tenantId = req.user.storeId;
    }

    next();
  } catch (error) {
    console.error('Tenant middleware error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao validar acesso ao tenant',
    });
  }
};

/**
 * Validar se usuário tem acesso a uma store específica
 */
async function validateStoreAccess(userId: string, storeId: string): Promise<boolean> {
  try {
    // Check if user is store admin
    const store = await prisma.store.findUnique({
      where: { id: storeId },
      select: { adminId: true },
    });

    if (store?.adminId === userId) {
      return true;
    }

    // Check if user is employee
    const employee = await prisma.storeEmployee.findUnique({
      where: { storeId_userId: { storeId, userId } },
      select: { id: true },
    });

    if (employee) {
      return true;
    }

    return false;
  } catch (error) {
    console.error('Error validating store access:', error);
    return false;
  }
}

/**
 * Middleware que garante que storeId/tenantId é válido
 * Deve ser usado DEPOIS de authMiddleware
 */
export const validateTenantIdMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.tenantId) {
      res.status(400).json({
        error: 'Bad Request',
        message: 'storeId é obrigatório',
      });
      return;
    }

    // Verificar se store existe
    const store = await prisma.store.findUnique({
      where: { id: req.tenantId },
      select: { id: true, status: true },
    });

    if (!store) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Loja não encontrada',
      });
      return;
    }

    if (store.status !== 'ACTIVE') {
      res.status(403).json({
        error: 'Forbidden',
        message: 'Esta loja está inativa ou suspensa',
      });
      return;
    }

    next();
  } catch (error) {
    console.error('Tenant validation error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao validar loja',
    });
  }
};

/**
 * Middleware que injeta tenantId em todas as queries Prisma
 * Exemplo de uso em service:
 * 
 * const orders = await prisma.order.findMany({
 *   where: {
 *     ...filterByTenant(req.tenantId),
 *     status: 'DELIVERED'
 *   }
 * });
 */
export const filterByTenant = (tenantId: string) => ({
  storeId: tenantId,
});

/**
 * Helper para validar que o tenantId da requisição é o mesmo do payload
 * Previne data leaks
 */
export const validateTenantMatch = (requestTenantId: string, payloadTenantId: string): boolean => {
  return requestTenantId === payloadTenantId;
};

/**
 * Middleware para operações que precisam de validação dupla
 * Exemplo: Usuário editando seu próprio perfil
 */
export const validateOwnershipMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    // SUPER_ADMIN pode fazer qualquer coisa
    if (req.user?.role === 'SUPER_ADMIN') {
      next();
      return;
    }

    // Validar que é o dono/tem permissão
    const { resourceId } = req.params;

    if (!resourceId) {
      res.status(400).json({
        error: 'Bad Request',
        message: 'resourceId é obrigatório',
      });
      return;
    }

    // Aqui você implementaria lógica específica para cada tipo de recurso
    // Por exemplo, verificar se pedido pertence à loja do usuário

    next();
  } catch (error) {
    console.error('Ownership validation error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao validar propriedade do recurso',
    });
  }
};
