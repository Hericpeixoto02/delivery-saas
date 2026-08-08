import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authMiddleware, requireRoles } from './authMiddleware';
import { tenantMiddleware, validateTenantIdMiddleware, filterByTenant } from './tenantMiddleware';
import { z } from 'zod';

const router = Router({ mergeParams: true });
const prisma = new PrismaClient();

// ============================================================================
// SCHEMAS
// ============================================================================

const CreateDriverSchema = z.object({
  name: z.string().min(3, 'Nome deve ter no mínimo 3 caracteres'),
  phone: z.string().min(10, 'Telefone inválido'),
  cpf: z.string().length(11, 'CPF deve ter 11 dígitos'),
  photoUrl: z.string().url().optional(),
  vehicle: z.string().optional(),
  licensePlate: z.string().optional(),
  email: z.string().email().optional(),
});

const UpdateDriverSchema = z.object({
  name: z.string().min(3).optional(),
  phone: z.string().min(10).optional(),
  cpf: z.string().length(11).optional(),
  photoUrl: z.string().url().optional(),
  vehicle: z.string().optional(),
  licensePlate: z.string().optional(),
  isActive: z.boolean().optional(),
});

// ============================================================================
// CRIAR DRIVER
// ============================================================================

/**
 * POST /stores/:storeId/drivers
 * Criar novo entregador
 */
router.post('/', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const body = CreateDriverSchema.parse(req.body);

    // Validar que CPF é único por loja
    const existing = await prisma.driver.findUnique({
      where: {
        storeId_cpf: {
          storeId: req.storeId!,
          cpf: body.cpf,
        },
      },
    });

    if (existing) {
      res.status(409).json({
        error: 'Conflict',
        message: 'Já existe um entregador com este CPF nesta loja',
      });
      return;
    }

    // Criar ou buscar usuário para o driver
    let user = await prisma.user.findFirst({
      where: {
        email: body.email || `driver-${body.cpf}@internal.local`,
      },
    });

    if (!user && body.email) {
      user = await prisma.user.create({
        data: {
          email: body.email,
          password: '', // Será setado depois
          name: body.name,
          phone: body.phone,
          role: 'DRIVER',
        },
      });
    } else if (!user) {
      // Criar usuário interno para driver sem email
      user = await prisma.user.create({
        data: {
          email: `driver-${body.cpf}@internal.local`,
          password: '', // Será gerado depois
          name: body.name,
          phone: body.phone,
          role: 'DRIVER',
          storeId: req.storeId!,
        },
      });
    }

    const driver = await prisma.driver.create({
      data: {
        storeId: req.storeId!,
        userId: user.id,
        ...body,
        status: 'OFFLINE',
        isActive: true,
      },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            name: true,
          },
        },
      },
    });

    res.status(201).json({
      message: 'Entregador criado com sucesso',
      driver,
      nextStep: body.email ? 'send_login_email' : 'generate_temporary_password',
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: error.errors,
      });
      return;
    }

    console.error('Create driver error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao criar entregador',
    });
  }
});

// ============================================================================
// LISTAR DRIVERS
// ============================================================================

/**
 * GET /stores/:storeId/drivers
 * Listar entregadores da loja
 */
router.get('/', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const { status, isActive = 'true', page = '1', pageSize = '20' } = req.query;

    const where: any = filterByTenant(req.storeId!);

    if (status) where.status = status;
    if (isActive !== undefined) where.isActive = isActive === 'true';

    const skip = (parseInt(page as string) - 1) * parseInt(pageSize as string);
    const take = parseInt(pageSize as string);

    const [drivers, total] = await Promise.all([
      prisma.driver.findMany({
        where,
        include: {
          user: {
            select: {
              name: true,
              email: true,
            },
          },
          _count: {
            select: { deliveries: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      prisma.driver.count({ where }),
    ]);

    res.json({
      message: 'Entregadores listados com sucesso',
      drivers,
      pagination: {
        page: parseInt(page as string),
        pageSize: parseInt(pageSize as string),
        total,
        totalPages: Math.ceil(total / parseInt(pageSize as string)),
      },
    });
  } catch (error) {
    console.error('List drivers error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao listar entregadores',
    });
  }
});

// ============================================================================
// OBTER DRIVER
// ============================================================================

/**
 * GET /stores/:storeId/drivers/:driverId
 * Obter dados de um entregador
 */
router.get('/:driverId', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const driver = await prisma.driver.findFirst({
      where: {
        id: req.params.driverId,
        storeId: req.storeId!,
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        deliveries: {
          orderBy: { createdAt: 'desc' },
          take: 10,
          include: {
            order: {
              select: {
                orderNumber: true,
                total: true,
              },
            },
          },
        },
      },
    });

    if (!driver) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Entregador não encontrado',
      });
      return;
    }

    res.json({
      message: 'Entregador obtido com sucesso',
      driver,
    });
  } catch (error) {
    console.error('Get driver error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao obter entregador',
    });
  }
});

// ============================================================================
// ATUALIZAR DRIVER
// ============================================================================

/**
 * PUT /stores/:storeId/drivers/:driverId
 * Atualizar dados do entregador
 */
router.put('/:driverId', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const body = UpdateDriverSchema.parse(req.body);

    const driver = await prisma.driver.findFirst({
      where: {
        id: req.params.driverId,
        storeId: req.storeId!,
      },
    });

    if (!driver) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Entregador não encontrado',
      });
      return;
    }

    const updated = await prisma.driver.update({
      where: { id: req.params.driverId },
      data: body,
      include: {
        user: {
          select: {
            name: true,
            email: true,
          },
        },
      },
    });

    res.json({
      message: 'Entregador atualizado com sucesso',
      driver: updated,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: error.errors,
      });
      return;
    }

    console.error('Update driver error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao atualizar entregador',
    });
  }
});

// ============================================================================
// ATIVAR/DESATIVAR DRIVER
// ============================================================================

/**
 * PATCH /stores/:storeId/drivers/:driverId/toggle
 * Ativar ou desativar entregador
 */
router.patch('/:driverId/toggle', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const driver = await prisma.driver.findFirst({
      where: {
        id: req.params.driverId,
        storeId: req.storeId!,
      },
    });

    if (!driver) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Entregador não encontrado',
      });
      return;
    }

    const updated = await prisma.driver.update({
      where: { id: req.params.driverId },
      data: {
        isActive: !driver.isActive,
      },
    });

    res.json({
      message: `Entregador ${updated.isActive ? 'ativado' : 'desativado'} com sucesso`,
      driver: updated,
    });
  } catch (error) {
    console.error('Toggle driver error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao alterar status do entregador',
    });
  }
});

// ============================================================================
// DELETAR DRIVER (Soft Delete)
// ============================================================================

/**
 * DELETE /stores/:storeId/drivers/:driverId
 * Deletar entregador
 */
router.delete('/:driverId', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const driver = await prisma.driver.findFirst({
      where: {
        id: req.params.driverId,
        storeId: req.storeId!,
      },
    });

    if (!driver) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Entregador não encontrado',
      });
      return;
    }

    // Desativar em vez de deletar
    await prisma.driver.update({
      where: { id: req.params.driverId },
      data: {
        isActive: false,
      },
    });

    res.json({
      message: 'Entregador deletado com sucesso',
    });
  } catch (error) {
    console.error('Delete driver error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao deletar entregador',
    });
  }
});

// ============================================================================
// ATUALIZAR STATUS DO DRIVER
// ============================================================================

/**
 * PATCH /stores/:storeId/drivers/:driverId/status
 * Atualizar status do entregador (AVAILABLE, ON_DELIVERY, UNAVAILABLE, OFFLINE)
 */
router.patch('/:driverId/status', authMiddleware, async (req: Request, res: Response) => {
  try {
    const schema = z.object({
      status: z.enum(['AVAILABLE', 'ON_DELIVERY', 'UNAVAILABLE', 'OFFLINE']),
    });

    const body = schema.parse(req.body);

    // Validar que driver pertence ao usuário
    const driver = await prisma.driver.findFirst({
      where: {
        id: req.params.driverId,
        userId: req.user?.sub, // O driver só pode mudar seu próprio status
      },
    });

    if (!driver) {
      res.status(403).json({
        error: 'Forbidden',
        message: 'Você não tem permissão para atualizar este entregador',
      });
      return;
    }

    const updated = await prisma.driver.update({
      where: { id: req.params.driverId },
      data: {
        status: body.status,
      },
    });

    res.json({
      message: 'Status do entregador atualizado com sucesso',
      driver: updated,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: error.errors,
      });
      return;
    }

    console.error('Update driver status error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao atualizar status',
    });
  }
});

// ============================================================================
// ESTATÍSTICAS DO DRIVER
// ============================================================================

/**
 * GET /stores/:storeId/drivers/:driverId/stats
 * Obter estatísticas de um entregador
 */
router.get('/:driverId/stats', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const driver = await prisma.driver.findFirst({
      where: {
        id: req.params.driverId,
        storeId: req.storeId!,
      },
    });

    if (!driver) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Entregador não encontrado',
      });
      return;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [totalDeliveries, completedToday, totalEarnings] = await Promise.all([
      prisma.delivery.count({
        where: {
          driverId: req.params.driverId,
          status: 'COMPLETED',
        },
      }),
      prisma.delivery.count({
        where: {
          driverId: req.params.driverId,
          status: 'COMPLETED',
          completedAt: { gte: today },
        },
      }),
      prisma.delivery.aggregate({
        where: {
          driverId: req.params.driverId,
        },
        _sum: {
          deliveryFeeEarned: true,
        },
      }),
    ]);

    res.json({
      message: 'Estatísticas do entregador obtidas com sucesso',
      stats: {
        totalDeliveries,
        completedToday,
        totalEarnings: totalEarnings._sum.deliveryFeeEarned || 0,
        averageRating: 0, // TODO: Implementar sistema de ratings
      },
    });
  } catch (error) {
    console.error('Driver stats error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao obter estatísticas',
    });
  }
});

export default router;
