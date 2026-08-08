import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authMiddleware, optionalAuthMiddleware } from './authMiddleware';
import { tenantMiddleware, validateTenantIdMiddleware, filterByTenant } from './tenantMiddleware';
import { z } from 'zod';

const router = Router({ mergeParams: true });
const prisma = new PrismaClient();

// ============================================================================
// SCHEMAS
// ============================================================================

const OrderItemSchema = z.object({
  productId: z.string().min(1),
  quantity: z.number().int().positive(),
  addonIds: z.array(z.string()).optional(),
  notes: z.string().optional(),
});

const AddressSchema = z.object({
  street: z.string().min(1),
  number: z.string().min(1),
  complement: z.string().optional(),
  neighborhood: z.string().min(1),
  city: z.string().min(1),
  state: z.string().min(2).max(2),
  zipCode: z.string().min(8),
  reference: z.string().optional(),
});

const CreateOrderSchema = z.object({
  items: z.array(OrderItemSchema).min(1, 'Pedido deve ter no mínimo 1 item'),
  customerName: z.string().min(3),
  customerPhone: z.string().min(10),
  customerEmail: z.string().email().optional(),
  deliveryType: z.enum(['DELIVERY', 'PICKUP']),
  paymentMethod: z.enum(['CASH', 'PIX', 'CARD', 'MERCADO_PAGO']),
  deliveryAddressId: z.string().optional(),
  deliveryAddress: AddressSchema.optional(),
  needsChange: z.boolean().optional(),
  changeFor: z.number().optional(),
  notes: z.string().optional(),
});

// ============================================================================
// HELPERS
// ============================================================================

/**
 * Calcular taxa de entrega baseada em configurações
 */
async function calculateDeliveryFee(
  storeId: string,
  neighborhood?: string,
  distance?: number
): Promise<number> {
  const store = await prisma.store.findUnique({
    where: { id: storeId },
    select: {
      deliveryMethod: true,
      deliveryFeeType: true,
      deliveryFeeFixed: true,
    },
  });

  if (!store || store.deliveryMethod !== 'OWN_DRIVER') {
    return 0;
  }

  switch (store.deliveryFeeType) {
    case 'fixed':
      return store.deliveryFeeFixed || 0;

    case 'by_neighborhood':
      if (!neighborhood) return store.deliveryFeeFixed || 0;

      const neighborhoodData = await prisma.neighborhood.findUnique({
        where: { storeId_name: { storeId, name: neighborhood } },
        select: { deliveryFee: true },
      });

      return neighborhoodData?.deliveryFee || store.deliveryFeeFixed || 0;

    case 'by_distance':
      // Por enquanto: R$ 5 + R$ 1.50 por km (valores padrão)
      if (!distance) return store.deliveryFeeFixed || 5;
      return (store.deliveryFeeFixed || 5) + (distance * 1.5);

    default:
      return 0;
  }
}

/**
 * Validar stock (opcional - implementar se necessário)
 */
async function validateProductAvailability(productId: string): Promise<boolean> {
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { isAvailable: true, deletedAt: true },
  });

  return product?.isAvailable && !product?.deletedAt;
}

// ============================================================================
// CRIAR PEDIDO
// ============================================================================

/**
 * POST /stores/:storeId/orders
 * Criar novo pedido (público ou autenticado)
 */
router.post('/', optionalAuthMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const body = CreateOrderSchema.parse(req.body);

    // Validar produtos existem e estão disponíveis
    for (const item of body.items) {
      const isAvailable = await validateProductAvailability(item.productId);
      if (!isAvailable) {
        res.status(400).json({
          error: 'Validation error',
          message: `Produto não está disponível`,
        });
        return;
      }

      // Validar adicionais
      if (item.addonIds && item.addonIds.length > 0) {
        const addonCount = await prisma.productAddon.count({
          where: {
            id: { in: item.addonIds },
            storeId: req.storeId!,
          },
        });

        if (addonCount !== item.addonIds.length) {
          res.status(400).json({
            error: 'Validation error',
            message: 'Um ou mais adicionais não foram encontrados',
          });
          return;
        }
      }
    }

    // Buscar produtos e calcular preços
    const products = await prisma.product.findMany({
      where: {
        id: { in: body.items.map(i => i.productId) },
        storeId: req.storeId!,
      },
    });

    const productMap = new Map(products.map(p => [p.id, p]));

    let subtotal = 0;
    const orderItems: any[] = [];

    for (const item of body.items) {
      const product = productMap.get(item.productId);
      if (!product) {
        res.status(400).json({
          error: 'Validation error',
          message: 'Produto não encontrado',
        });
        return;
      }

      const unitPrice = product.promoPrice || product.price;
      const itemSubtotal = unitPrice * item.quantity;

      let addonsPrice = 0;

      if (item.addonIds && item.addonIds.length > 0) {
        const addons = await prisma.productAddon.findMany({
          where: { id: { in: item.addonIds } },
        });

        addonsPrice = addons.reduce((sum, addon) => sum + addon.price, 0) * item.quantity;
      }

      subtotal += itemSubtotal + addonsPrice;

      orderItems.push({
        productId: item.productId,
        quantity: item.quantity,
        unitPrice,
        subtotal: itemSubtotal + addonsPrice,
        notes: item.notes,
        addons: item.addonIds,
      });
    }

    // Calcular taxa de entrega
    let deliveryFee = 0;
    let deliveryAddressId: string | null = null;

    if (body.deliveryType === 'DELIVERY') {
      deliveryFee = await calculateDeliveryFee(
        req.storeId!,
        body.deliveryAddress?.neighborhood
      );

      // Criar ou usar endereço existente
      if (body.deliveryAddressId) {
        deliveryAddressId = body.deliveryAddressId;
      } else if (body.deliveryAddress) {
        const address = await prisma.address.create({
          data: {
            ...body.deliveryAddress,
          },
        });
        deliveryAddressId = address.id;
      }
    }

    const total = subtotal + deliveryFee;

    // Obter ou criar cliente
    let customerId: string | null = null;

    if (req.user?.role === 'CUSTOMER') {
      // Usuário autenticado
      customerId = req.user.sub;
    } else {
      // Cliente anônimo
      let customer = await prisma.customer.findFirst({
        where: {
          storeId: req.storeId!,
          phone: body.customerPhone,
        },
      });

      if (!customer) {
        customer = await prisma.customer.create({
          data: {
            storeId: req.storeId!,
            name: body.customerName,
            phone: body.customerPhone,
            email: body.customerEmail,
          },
        });
      }

      customerId = customer.id;
    }

    // Criar pedido
    const order = await prisma.order.create({
      data: {
        storeId: req.storeId!,
        customerId,
        userId: req.user?.sub,
        deliveryAddressId,
        orderNumber: `ORD-${Date.now()}`,
        status: 'NEW',
        deliveryType: body.deliveryType,
        subtotal,
        deliveryFee,
        discount: 0,
        total,
        paymentMethod: body.paymentMethod,
        paymentStatus: 'PENDING',
        needsChange: body.needsChange,
        changeFor: body.changeFor,
        customerNotes: body.notes,
        items: {
          create: await Promise.all(
            orderItems.map(async item => {
              return {
                productId: item.productId,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                subtotal: item.subtotal,
                notes: item.notes,
                addons: item.addons ? {
                  create: (await Promise.all(
                    item.addons.map(async addonId => {
                      const addon = await prisma.productAddon.findUnique({
                        where: { id: addonId },
                      });
                      return {
                        addonId,
                        price: addon?.price || 0,
                      };
                    })
                  )) as any
                } : undefined,
              };
            })
          ),
        },
      },
      include: {
        items: {
          include: { addons: true },
        },
        customer: true,
        deliveryAddress: true,
        delivery: true,
      },
    });

    // Se for mercado pago, iniciar checkout (fase 1 - preparado para integração)
    if (body.paymentMethod === 'MERCADO_PAGO') {
      // TODO: Integrar com Mercado Pago
      // Será implementado na ETAPA 8
    }

    res.status(201).json({
      message: 'Pedido criado com sucesso',
      order,
      nextStep: body.paymentMethod === 'MERCADO_PAGO' ? 'redirect_to_payment' : 'awaiting_confirmation',
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: error.errors,
      });
      return;
    }

    console.error('Create order error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao criar pedido',
    });
  }
});

// ============================================================================
// LISTAR PEDIDOS
// ============================================================================

/**
 * GET /stores/:storeId/orders
 * Listar pedidos da loja (com filtros)
 */
router.get('/', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const { status, paymentStatus, startDate, endDate, page = '1', pageSize = '20' } = req.query;

    const where: any = filterByTenant(req.storeId!);

    if (status) where.status = status;
    if (paymentStatus) where.paymentStatus = paymentStatus;

    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate as string);
      if (endDate) {
        const endDateObj = new Date(endDate as string);
        endDateObj.setHours(23, 59, 59, 999);
        where.createdAt.lte = endDateObj;
      }
    }

    const skip = (parseInt(page as string) - 1) * parseInt(pageSize as string);
    const take = parseInt(pageSize as string);

    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where,
        include: {
          customer: {
            select: { name: true, phone: true },
          },
          items: {
            include: { addons: true },
          },
          delivery: {
            include: {
              driver: {
                select: { name: true, phone: true },
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      prisma.order.count({ where }),
    ]);

    res.json({
      message: 'Pedidos listados com sucesso',
      orders,
      pagination: {
        page: parseInt(page as string),
        pageSize: parseInt(pageSize as string),
        total,
        totalPages: Math.ceil(total / parseInt(pageSize as string)),
      },
    });
  } catch (error) {
    console.error('List orders error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao listar pedidos',
    });
  }
});

// ============================================================================
// OBTER PEDIDO
// ============================================================================

/**
 * GET /stores/:storeId/orders/:orderId
 * Obter dados completos do pedido
 */
router.get('/:orderId', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const order = await prisma.order.findFirst({
      where: {
        id: req.params.orderId,
        storeId: req.storeId!,
      },
      include: {
        customer: true,
        items: {
          include: {
            product: true,
            addons: true,
          },
        },
        delivery: {
          include: { driver: true },
        },
        deliveryAddress: true,
        payment: true,
      },
    });

    if (!order) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Pedido não encontrado',
      });
      return;
    }

    res.json({
      message: 'Pedido obtido com sucesso',
      order,
    });
  } catch (error) {
    console.error('Get order error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao obter pedido',
    });
  }
});

// ============================================================================
// ATUALIZAR STATUS DO PEDIDO
// ============================================================================

/**
 * PATCH /stores/:storeId/orders/:orderId/status
 * Atualizar status do pedido (NEW → ACCEPTED → PREPARING → READY → DELIVERING → DELIVERED)
 */
router.patch('/:orderId/status', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const schema = z.object({
      status: z.enum(['ACCEPTED', 'PREPARING', 'READY', 'AWAITING_DRIVER', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELED']),
    });

    const body = schema.parse(req.body);

    const order = await prisma.order.findFirst({
      where: {
        id: req.params.orderId,
        storeId: req.storeId!,
      },
    });

    if (!order) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Pedido não encontrado',
      });
      return;
    }

    // Validar transição de status
    const validTransitions: Record<string, string[]> = {
      NEW: ['ACCEPTED', 'CANCELED'],
      ACCEPTED: ['PREPARING', 'CANCELED'],
      PREPARING: ['READY', 'CANCELED'],
      READY: ['AWAITING_DRIVER', 'CANCELED'],
      AWAITING_DRIVER: ['OUT_FOR_DELIVERY', 'CANCELED'],
      OUT_FOR_DELIVERY: ['DELIVERED', 'CANCELED'],
      DELIVERED: [],
      CANCELED: [],
    };

    if (!validTransitions[order.status]?.includes(body.status)) {
      res.status(400).json({
        error: 'Invalid status transition',
        message: `Não é possível mudar de ${order.status} para ${body.status}`,
        validTransitions: validTransitions[order.status],
      });
      return;
    }

    const updated = await prisma.order.update({
      where: { id: req.params.orderId },
      data: {
        status: body.status,
        ...(body.status === 'DELIVERED' && { completedAt: new Date() }),
        ...(body.status === 'ACCEPTED' && { acceptedAt: new Date() }),
      },
      include: {
        customer: true,
        items: { include: { addons: true } },
        delivery: true,
      },
    });

    res.json({
      message: `Pedido atualizado para ${body.status}`,
      order: updated,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: error.errors,
      });
      return;
    }

    console.error('Update order status error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao atualizar status do pedido',
    });
  }
});

// ============================================================================
// CANCELAR PEDIDO
// ============================================================================

/**
 * POST /stores/:storeId/orders/:orderId/cancel
 * Cancelar pedido
 */
router.post('/:orderId/cancel', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const schema = z.object({
      reason: z.string().optional(),
    });

    const body = schema.parse(req.body);

    const order = await prisma.order.findFirst({
      where: {
        id: req.params.orderId,
        storeId: req.storeId!,
      },
    });

    if (!order) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Pedido não encontrado',
      });
      return;
    }

    if (order.status === 'DELIVERED' || order.status === 'CANCELED') {
      res.status(400).json({
        error: 'Invalid operation',
        message: `Não é possível cancelar pedido com status ${order.status}`,
      });
      return;
    }

    const updated = await prisma.order.update({
      where: { id: req.params.orderId },
      data: {
        status: 'CANCELED',
        internalNotes: body.reason ? `Cancelado: ${body.reason}` : 'Cancelado',
      },
    });

    res.json({
      message: 'Pedido cancelado com sucesso',
      order: updated,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: error.errors,
      });
      return;
    }

    console.error('Cancel order error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao cancelar pedido',
    });
  }
});

// ============================================================================
// DASHBOARD DE PEDIDOS
// ============================================================================

/**
 * GET /stores/:storeId/orders/dashboard
 * Dashboard com estatísticas de pedidos
 */
router.get('/dashboard/stats', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const ordersByStatus = await prisma.order.groupBy({
      by: ['status'],
      where: filterByTenant(req.storeId!),
      _count: { id: true },
    });

    const revenueToday = await prisma.order.aggregate({
      where: {
        ...filterByTenant(req.storeId!),
        status: 'DELIVERED',
        createdAt: { gte: today },
      },
      _sum: { total: true },
    });

    const averageOrderValue = await prisma.order.aggregate({
      where: filterByTenant(req.storeId!),
      _avg: { total: true },
    });

    res.json({
      message: 'Dashboard de pedidos obtido com sucesso',
      stats: {
        byStatus: Object.fromEntries(ordersByStatus.map(s => [s.status, s._count.id])),
        revenueToday: revenueToday._sum.total || 0,
        averageOrderValue: averageOrderValue._avg.total || 0,
      },
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao obter dashboard',
    });
  }
});

export default router;
