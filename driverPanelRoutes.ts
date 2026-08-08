import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authMiddleware } from './authMiddleware';
import { z } from 'zod';

const router = Router();
const prisma = new PrismaClient();

// ============================================================================
// PAINEL DO ENTREGADOR - Dashboard
// ============================================================================

/**
 * GET /driver/dashboard
 * Dashboard pessoal do entregador
 */
router.get('/dashboard', authMiddleware, async (req: Request, res: Response) => {
  try {
    // Validar que é driver
    if (req.user?.role !== 'DRIVER') {
      res.status(403).json({
        error: 'Forbidden',
        message: 'Apenas entregadores podem acessar este endpoint',
      });
      return;
    }

    const driver = await prisma.driver.findFirst({
      where: {
        userId: req.user?.sub,
      },
    });

    if (!driver) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Perfil de entregador não encontrado',
      });
      return;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [
      totalDeliveriesToday,
      completedDeliveriesToday,
      pendingDeliveries,
      totalEarningsToday,
      averageRating,
      recentDeliveries,
    ] = await Promise.all([
      // Total de entregas hoje
      prisma.delivery.count({
        where: {
          driverId: driver.id,
          createdAt: { gte: today },
        },
      }),

      // Entregas completadas hoje
      prisma.delivery.count({
        where: {
          driverId: driver.id,
          status: 'COMPLETED',
          completedAt: { gte: today },
        },
      }),

      // Entregas pendentes/aceitas
      prisma.delivery.count({
        where: {
          driverId: driver.id,
          status: {
            in: ['ACCEPTED', 'HEADING', 'ARRIVED_AT_RESTAURANT', 'HEADING_TO_CUSTOMER', 'ARRIVED_AT_CUSTOMER'],
          },
        },
      }),

      // Ganho hoje
      prisma.delivery.aggregate({
        where: {
          driverId: driver.id,
          completedAt: { gte: today },
        },
        _sum: {
          deliveryFeeEarned: true,
        },
      }),

      // Rating (TODO: Implementar sistema de ratings)
      Promise.resolve(0),

      // Últimas 10 entregas
      prisma.delivery.findMany({
        where: {
          driverId: driver.id,
        },
        include: {
          order: {
            select: {
              orderNumber: true,
              customerName: true,
              total: true,
              deliveryAddress: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);

    res.json({
      message: 'Dashboard do entregador obtido com sucesso',
      driver: {
        id: driver.id,
        name: driver.name,
        phone: driver.phone,
        status: driver.status,
        photoUrl: driver.photoUrl,
        vehicle: driver.vehicle,
        licensePlate: driver.licensePlate,
      },
      statistics: {
        totalDeliveriesToday,
        completedDeliveriesToday,
        pendingDeliveries,
        totalEarningsToday: totalEarningsToday._sum.deliveryFeeEarned || 0,
        averageRating,
      },
      recentDeliveries,
    });
  } catch (error) {
    console.error('Driver dashboard error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao obter dashboard',
    });
  }
});

// ============================================================================
// MINHAS ENTREGAS (Entregas do driver)
// ============================================================================

/**
 * GET /driver/deliveries
 * Listar todas as entregas do driver
 */
router.get('/deliveries', authMiddleware, async (req: Request, res: Response) => {
  try {
    if (req.user?.role !== 'DRIVER') {
      res.status(403).json({
        error: 'Forbidden',
        message: 'Apenas entregadores podem acessar este endpoint',
      });
      return;
    }

    const driver = await prisma.driver.findFirst({
      where: {
        userId: req.user?.sub,
      },
    });

    if (!driver) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Perfil de entregador não encontrado',
      });
      return;
    }

    const { status, page = '1', pageSize = '20' } = req.query;

    const where: any = {
      driverId: driver.id,
    };

    if (status) where.status = status;

    const skip = (parseInt(page as string) - 1) * parseInt(pageSize as string);
    const take = parseInt(pageSize as string);

    const [deliveries, total] = await Promise.all([
      prisma.delivery.findMany({
        where,
        include: {
          order: {
            select: {
              id: true,
              orderNumber: true,
              customerName: true,
              customerPhone: true,
              deliveryAddress: true,
              deliveryNeighborhood: true,
              total: true,
              status: true,
              createdAt: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      prisma.delivery.count({ where }),
    ]);

    res.json({
      message: 'Entregas listadas com sucesso',
      deliveries,
      pagination: {
        page: parseInt(page as string),
        pageSize: parseInt(pageSize as string),
        total,
        totalPages: Math.ceil(total / parseInt(pageSize as string)),
      },
    });
  } catch (error) {
    console.error('Driver deliveries error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao listar entregas',
    });
  }
});

// ============================================================================
// DETALHES DA ENTREGA
// ============================================================================

/**
 * GET /driver/deliveries/:deliveryId
 * Obter detalhes de uma entrega específica
 */
router.get('/deliveries/:deliveryId', authMiddleware, async (req: Request, res: Response) => {
  try {
    if (req.user?.role !== 'DRIVER') {
      res.status(403).json({
        error: 'Forbidden',
        message: 'Apenas entregadores podem acessar este endpoint',
      });
      return;
    }

    const driver = await prisma.driver.findFirst({
      where: {
        userId: req.user?.sub,
      },
    });

    if (!driver) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Perfil de entregador não encontrado',
      });
      return;
    }

    const delivery = await prisma.delivery.findFirst({
      where: {
        id: req.params.deliveryId,
        driverId: driver.id,
      },
      include: {
        order: {
          include: {
            items: {
              include: {
                product: true,
                addons: true,
              },
            },
          },
        },
      },
    });

    if (!delivery) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Entrega não encontrada',
      });
      return;
    }

    res.json({
      message: 'Entrega obtida com sucesso',
      delivery,
    });
  } catch (error) {
    console.error('Driver get delivery error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao obter entrega',
    });
  }
});

// ============================================================================
// HISTÓRICO DE GANHOS
// ============================================================================

/**
 * GET /driver/earnings
 * Obter histórico de ganhos do driver
 */
router.get('/earnings', authMiddleware, async (req: Request, res: Response) => {
  try {
    if (req.user?.role !== 'DRIVER') {
      res.status(403).json({
        error: 'Forbidden',
        message: 'Apenas entregadores podem acessar este endpoint',
      });
      return;
    }

    const driver = await prisma.driver.findFirst({
      where: {
        userId: req.user?.sub,
      },
    });

    if (!driver) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Perfil de entregador não encontrado',
      });
      return;
    }

    const { period = '7days' } = req.query;

    let startDate = new Date();
    switch (period) {
      case 'today':
        startDate.setHours(0, 0, 0, 0);
        break;
      case '7days':
        startDate.setDate(startDate.getDate() - 7);
        break;
      case '30days':
        startDate.setDate(startDate.getDate() - 30);
        break;
      case 'all':
        startDate = new Date(0);
        break;
    }

    const [totalEarnings, completedDeliveries, earnings] = await Promise.all([
      prisma.delivery.aggregate({
        where: {
          driverId: driver.id,
          completedAt: { gte: startDate },
          status: 'COMPLETED',
        },
        _sum: {
          deliveryFeeEarned: true,
        },
      }),

      prisma.delivery.count({
        where: {
          driverId: driver.id,
          completedAt: { gte: startDate },
          status: 'COMPLETED',
        },
      }),

      prisma.delivery.findMany({
        where: {
          driverId: driver.id,
          completedAt: { gte: startDate },
          status: 'COMPLETED',
        },
        select: {
          id: true,
          deliveryFeeEarned: true,
          completedAt: true,
          order: {
            select: {
              orderNumber: true,
              customerName: true,
            },
          },
        },
        orderBy: { completedAt: 'desc' },
      }),
    ]);

    res.json({
      message: 'Histórico de ganhos obtido com sucesso',
      summary: {
        period,
        totalEarnings: totalEarnings._sum.deliveryFeeEarned || 0,
        completedDeliveries,
        averageEarningPerDelivery:
          completedDeliveries > 0
            ? (totalEarnings._sum.deliveryFeeEarned || 0) / completedDeliveries
            : 0,
      },
      earnings,
    });
  } catch (error) {
    console.error('Driver earnings error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao obter histórico de ganhos',
    });
  }
});

// ============================================================================
// PERFIL DO DRIVER
// ============================================================================

/**
 * GET /driver/profile
 * Obter perfil do driver
 */
router.get('/profile', authMiddleware, async (req: Request, res: Response) => {
  try {
    if (req.user?.role !== 'DRIVER') {
      res.status(403).json({
        error: 'Forbidden',
        message: 'Apenas entregadores podem acessar este endpoint',
      });
      return;
    }

    const driver = await prisma.driver.findFirst({
      where: {
        userId: req.user?.sub,
      },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            name: true,
            phone: true,
          },
        },
        store: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    if (!driver) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Perfil de entregador não encontrado',
      });
      return;
    }

    res.json({
      message: 'Perfil obtido com sucesso',
      driver,
    });
  } catch (error) {
    console.error('Driver profile error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao obter perfil',
    });
  }
});

// ============================================================================
// ATUALIZAR PERFIL DO DRIVER
// ============================================================================

/**
 * PUT /driver/profile
 * Atualizar perfil do driver
 */
router.put('/profile', authMiddleware, async (req: Request, res: Response) => {
  try {
    if (req.user?.role !== 'DRIVER') {
      res.status(403).json({
        error: 'Forbidden',
        message: 'Apenas entregadores podem acessar este endpoint',
      });
      return;
    }

    const schema = z.object({
      phone: z.string().min(10).optional(),
      photoUrl: z.string().url().optional(),
      vehicle: z.string().optional(),
      licensePlate: z.string().optional(),
    });

    const body = schema.parse(req.body);

    const driver = await prisma.driver.findFirst({
      where: {
        userId: req.user?.sub,
      },
    });

    if (!driver) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Perfil de entregador não encontrado',
      });
      return;
    }

    const updated = await prisma.driver.update({
      where: { id: driver.id },
      data: body,
      include: {
        user: {
          select: {
            email: true,
            name: true,
          },
        },
      },
    });

    res.json({
      message: 'Perfil atualizado com sucesso',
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

    console.error('Update driver profile error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao atualizar perfil',
    });
  }
});

export default router;
