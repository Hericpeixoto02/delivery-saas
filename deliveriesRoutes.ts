import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authMiddleware } from './authMiddleware';
import { tenantMiddleware, validateTenantIdMiddleware, filterByTenant } from './tenantMiddleware';
import { z } from 'zod';

const router = Router({ mergeParams: true });
const prisma = new PrismaClient();

// ============================================================================
// SCHEMAS
// ============================================================================

const AssignDeliverySchema = z.object({
  driverId: z.string().uuid('ID do entregador inválido'),
});

const UpdateDeliveryStatusSchema = z.object({
  status: z.enum([
    'PENDING',
    'ACCEPTED',
    'HEADING',
    'ARRIVED_AT_RESTAURANT',
    'HEADING_TO_CUSTOMER',
    'ARRIVED_AT_CUSTOMER',
    'COMPLETED',
    'CANCELLED',
  ]),
  notes: z.string().optional(),
});

const UpdateDeliveryLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

// ============================================================================
// LISTAR ENTREGAS DISPONÍVEIS (Para entregadores)
// ============================================================================

/**
 * GET /deliveries/available
 * Listar entregas disponíveis para aceitar (apenas para drivers)
 */
router.get('/available', authMiddleware, async (req: Request, res: Response) => {
  try {
    // Validar que o usuário é um driver
    if (req.user?.role !== 'DRIVER') {
      res.status(403).json({
        error: 'Forbidden',
        message: 'Apenas entregadores podem listar entregas disponíveis',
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

    // Listar entregas pendentes (sem driver) da mesma loja
    const deliveries = await prisma.delivery.findMany({
      where: {
        status: 'PENDING',
        driverId: null,
        order: {
          storeId: driver.storeId,
        },
      },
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
            deliveryFee: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
      take: 50,
    });

    res.json({
      message: 'Entregas disponíveis listadas com sucesso',
      deliveries,
      count: deliveries.length,
    });
  } catch (error) {
    console.error('List available deliveries error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao listar entregas disponíveis',
    });
  }
});

// ============================================================================
// ACEITAR ENTREGA (Driver)
// ============================================================================

/**
 * POST /deliveries/:deliveryId/accept
 * Driver aceita uma entrega
 */
router.post('/:deliveryId/accept', authMiddleware, async (req: Request, res: Response) => {
  try {
    if (req.user?.role !== 'DRIVER') {
      res.status(403).json({
        error: 'Forbidden',
        message: 'Apenas entregadores podem aceitar entregas',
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

    const delivery = await prisma.delivery.findUnique({
      where: { id: req.params.deliveryId },
    });

    if (!delivery) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Entrega não encontrada',
      });
      return;
    }

    if (delivery.driverId) {
      res.status(409).json({
        error: 'Conflict',
        message: 'Esta entrega já foi aceita por outro entregador',
      });
      return;
    }

    // Atualizar entrega e pedido
    const updated = await prisma.delivery.update({
      where: { id: req.params.deliveryId },
      data: {
        driverId: driver.id,
        status: 'ACCEPTED',
        acceptedAt: new Date(),
      },
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
          },
        },
        driver: {
          select: {
            name: true,
            phone: true,
          },
        },
      },
    });

    // Atualizar status do pedido
    await prisma.order.update({
      where: { id: delivery.orderId },
      data: {
        status: 'AWAITING_DRIVER',
      },
    });

    // Atualizar status do driver
    await prisma.driver.update({
      where: { id: driver.id },
      data: {
        status: 'ON_DELIVERY',
      },
    });

    res.json({
      message: 'Entrega aceita com sucesso',
      delivery: updated,
    });
  } catch (error) {
    console.error('Accept delivery error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao aceitar entrega',
    });
  }
});

// ============================================================================
// ATUALIZAR STATUS DA ENTREGA
// ============================================================================

/**
 * PATCH /deliveries/:deliveryId/status
 * Atualizar status da entrega
 */
router.patch('/:deliveryId/status', authMiddleware, async (req: Request, res: Response) => {
  try {
    const body = UpdateDeliveryStatusSchema.parse(req.body);

    const delivery = await prisma.delivery.findUnique({
      where: { id: req.params.deliveryId },
      include: {
        driver: true,
      },
    });

    if (!delivery) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Entrega não encontrada',
      });
      return;
    }

    // Validar permissão (driver ou admin da loja)
    if (
      req.user?.role === 'DRIVER' &&
      delivery.driver?.userId !== req.user?.sub
    ) {
      res.status(403).json({
        error: 'Forbidden',
        message: 'Você só pode atualizar suas próprias entregas',
      });
      return;
    }

    // Validação de transição de status
    const validTransitions: { [key: string]: string[] } = {
      PENDING: ['ACCEPTED', 'CANCELLED'],
      ACCEPTED: ['HEADING', 'CANCELLED'],
      HEADING: ['ARRIVED_AT_RESTAURANT', 'CANCELLED'],
      ARRIVED_AT_RESTAURANT: ['HEADING_TO_CUSTOMER', 'CANCELLED'],
      HEADING_TO_CUSTOMER: ['ARRIVED_AT_CUSTOMER', 'CANCELLED'],
      ARRIVED_AT_CUSTOMER: ['COMPLETED', 'CANCELLED'],
      COMPLETED: [],
      CANCELLED: [],
    };

    if (!validTransitions[delivery.status]?.includes(body.status)) {
      res.status(409).json({
        error: 'Invalid Status Transition',
        message: `Não é possível mudar de ${delivery.status} para ${body.status}`,
      });
      return;
    }

    // Preparar dados de atualização
    const updateData: any = {
      status: body.status,
      notes: body.notes || delivery.notes,
    };

    // Registrar timestamps
    if (body.status === 'HEADING') {
      updateData.headingAt = new Date();
    } else if (body.status === 'ARRIVED_AT_RESTAURANT') {
      updateData.arrivedAtRestaurantAt = new Date();
    } else if (body.status === 'HEADING_TO_CUSTOMER') {
      updateData.headingToCustomerAt = new Date();
    } else if (body.status === 'ARRIVED_AT_CUSTOMER') {
      updateData.arrivedAtCustomerAt = new Date();
    } else if (body.status === 'COMPLETED') {
      updateData.completedAt = new Date();
    } else if (body.status === 'CANCELLED') {
      updateData.cancelledAt = new Date();
    }

    const updated = await prisma.delivery.update({
      where: { id: req.params.deliveryId },
      data: updateData,
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            status: true,
          },
        },
        driver: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    // Atualizar status do pedido se necessário
    if (body.status === 'HEADING_TO_CUSTOMER') {
      await prisma.order.update({
        where: { id: delivery.orderId },
        data: {
          status: 'OUT_FOR_DELIVERY',
        },
      });
    } else if (body.status === 'COMPLETED') {
      await prisma.order.update({
        where: { id: delivery.orderId },
        data: {
          status: 'DELIVERED',
          completedAt: new Date(),
        },
      });

      // Driver volta para AVAILABLE
      if (delivery.driver) {
        await prisma.driver.update({
          where: { id: delivery.driver.id },
          data: {
            status: 'AVAILABLE',
          },
        });
      }
    } else if (body.status === 'CANCELLED') {
      await prisma.order.update({
        where: { id: delivery.orderId },
        data: {
          status: 'CANCELLED',
        },
      });

      if (delivery.driver) {
        await prisma.driver.update({
          where: { id: delivery.driver.id },
          data: {
            status: 'AVAILABLE',
          },
        });
      }
    }

    res.json({
      message: 'Status da entrega atualizado com sucesso',
      delivery: updated,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: error.errors,
      });
      return;
    }

    console.error('Update delivery status error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao atualizar status da entrega',
    });
  }
});

// ============================================================================
// ATUALIZAR LOCALIZAÇÃO DO DRIVER
// ============================================================================

/**
 * PATCH /deliveries/:deliveryId/location
 * Atualizar localização GPS do driver
 */
router.patch('/:deliveryId/location', authMiddleware, async (req: Request, res: Response) => {
  try {
    const body = UpdateDeliveryLocationSchema.parse(req.body);

    const delivery = await prisma.delivery.findUnique({
      where: { id: req.params.deliveryId },
      include: {
        driver: true,
      },
    });

    if (!delivery) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Entrega não encontrada',
      });
      return;
    }

    // Validar que é o driver da entrega
    if (
      req.user?.role === 'DRIVER' &&
      delivery.driver?.userId !== req.user?.sub
    ) {
      res.status(403).json({
        error: 'Forbidden',
        message: 'Você só pode atualizar sua própria localização',
      });
      return;
    }

    const updated = await prisma.delivery.update({
      where: { id: req.params.deliveryId },
      data: {
        currentLatitude: body.latitude,
        currentLongitude: body.longitude,
        lastLocationUpdate: new Date(),
      },
    });

    res.json({
      message: 'Localização atualizada com sucesso',
      delivery: {
        id: updated.id,
        latitude: updated.currentLatitude,
        longitude: updated.currentLongitude,
        lastUpdate: updated.lastLocationUpdate,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: error.errors,
      });
      return;
    }

    console.error('Update delivery location error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao atualizar localização',
    });
  }
});

// ============================================================================
// ATRIBUIR ENTREGA A DRIVER (Admin)
// ============================================================================

/**
 * POST /stores/:storeId/deliveries/:deliveryId/assign
 * Admin atribui uma entrega a um driver específico
 */
router.post(
  '/:deliveryId/assign',
  authMiddleware,
  tenantMiddleware,
  validateTenantIdMiddleware,
  async (req: Request, res: Response) => {
    try {
      const body = AssignDeliverySchema.parse(req.body);

      const delivery = await prisma.delivery.findFirst({
        where: {
          id: req.params.deliveryId,
          order: {
            storeId: req.storeId!,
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

      const driver = await prisma.driver.findFirst({
        where: {
          id: body.driverId,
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

      const updated = await prisma.delivery.update({
        where: { id: req.params.deliveryId },
        data: {
          driverId: body.driverId,
          status: 'ACCEPTED',
          acceptedAt: new Date(),
        },
        include: {
          order: {
            select: {
              id: true,
              orderNumber: true,
            },
          },
          driver: {
            select: {
              name: true,
              phone: true,
            },
          },
        },
      });

      // Atualizar status do pedido
      await prisma.order.update({
        where: { id: delivery.orderId },
        data: {
          status: 'AWAITING_DRIVER',
        },
      });

      res.json({
        message: 'Entrega atribuída com sucesso',
        delivery: updated,
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({
          error: 'Validation error',
          details: error.errors,
        });
        return;
      }

      console.error('Assign delivery error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Erro ao atribuir entrega',
      });
    }
  }
);

// ============================================================================
// LISTAR ENTREGAS (Admin)
// ============================================================================

/**
 * GET /stores/:storeId/deliveries
 * Listar entregas da loja (admin)
 */
router.get(
  '/',
  authMiddleware,
  tenantMiddleware,
  validateTenantIdMiddleware,
  async (req: Request, res: Response) => {
    try {
      const { status, driverId, page = '1', pageSize = '20' } = req.query;

      const where: any = {
        order: {
          storeId: req.storeId!,
        },
      };

      if (status) where.status = status;
      if (driverId) where.driverId = driverId;

      const skip = (parseInt(page as string) - 1) * parseInt(pageSize as string);
      const take = parseInt(pageSize as string);

      const [deliveries, total] = await Promise.all([
        prisma.delivery.findMany({
          where,
          include: {
            order: {
              select: {
                orderNumber: true,
                customerName: true,
                total: true,
              },
            },
            driver: {
              select: {
                id: true,
                name: true,
                phone: true,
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
      console.error('List deliveries error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Erro ao listar entregas',
      });
    }
  }
);

// ============================================================================
// OBTER ENTREGA
// ============================================================================

/**
 * GET /stores/:storeId/deliveries/:deliveryId
 * Obter detalhes de uma entrega
 */
router.get(
  '/:deliveryId',
  authMiddleware,
  tenantMiddleware,
  validateTenantIdMiddleware,
  async (req: Request, res: Response) => {
    try {
      const delivery = await prisma.delivery.findFirst({
        where: {
          id: req.params.deliveryId,
          order: {
            storeId: req.storeId!,
          },
        },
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
          driver: {
            select: {
              id: true,
              name: true,
              phone: true,
              photoUrl: true,
              vehicle: true,
              licensePlate: true,
              status: true,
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
      console.error('Get delivery error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Erro ao obter entrega',
      });
    }
  }
);

export default router;
