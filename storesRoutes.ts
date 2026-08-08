import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authMiddleware, requireRoles } from './authMiddleware';
import { tenantMiddleware, validateTenantIdMiddleware, filterByTenant } from './tenantMiddleware';
import { generateAccessToken } from './jwt';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';

const router = Router();
const prisma = new PrismaClient();

// ============================================================================
// SCHEMAS
// ============================================================================

const CreateStoreSchema = z.object({
  name: z.string().min(3, 'Nome deve ter no mínimo 3 caracteres'),
  fantasyName: z.string().optional(),
  description: z.string().optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  whatsapp: z.string().optional(),
  address: z.string().optional(),
  addressNumber: z.string().optional(),
  addressCity: z.string().optional(),
  addressState: z.string().optional(),
  addressZipCode: z.string().optional(),
  template: z.enum([
    'MODERN_RESTAURANT',
    'PIZZERIA',
    'SNACK_BAR',
    'BAKERY',
    'BURGER_SHOP',
    'CANDY_STORE',
    'MODERN_DELIVERY',
  ]).default('MODERN_RESTAURANT'),
});

const UpdateStoreSchema = z.object({
  name: z.string().optional(),
  fantasyName: z.string().optional(),
  description: z.string().optional(),
  email: z.string().optional(),
  phone: z.string().optional(),
  whatsapp: z.string().optional(),
  instagram: z.string().optional(),
  logoUrl: z.string().optional(),
  bannerUrl: z.string().optional(),
  primaryColor: z.string().optional(),
  secondaryColor: z.string().optional(),
  template: z.string().optional(),
});

// ============================================================================
// HELPER: Gerar slug único
// ============================================================================

async function generateUniqueSlug(baseName: string): Promise<string> {
  let slug = baseName
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');

  let count = 1;
  let finalSlug = slug;

  while (true) {
    const exists = await prisma.store.findUnique({
      where: { slug: finalSlug },
    });

    if (!exists) break;
    finalSlug = `${slug}-${count}`;
    count++;
  }

  return finalSlug;
}

// ============================================================================
// CRIAR LOJA
// ============================================================================

/**
 * POST /stores
 * Criar nova loja (Store Admin ou Super Admin)
 */
router.post('/', authMiddleware, requireRoles('STORE_ADMIN', 'SUPER_ADMIN'), async (req: Request, res: Response) => {
  try {
    const body = CreateStoreSchema.parse(req.body);

    // Se usuário é SUPER_ADMIN, pode criar loja para qualquer um
    // Se é STORE_ADMIN, pode criar apenas para si mesmo
    let adminId = req.user?.sub;

    if (req.user?.role === 'SUPER_ADMIN' && req.body.adminId) {
      // Super admin pode designar admin
      adminId = req.body.adminId;
    }

    // Gerar slug único
    const slug = await generateUniqueSlug(body.name);

    // Gerar tenant ID
    const tenantId = uuidv4();

    // Criar store
    const store = await prisma.store.create({
      data: {
        tenantId,
        slug,
        name: body.name,
        fantasyName: body.fantasyName,
        description: body.description,
        email: body.email,
        phone: body.phone,
        whatsapp: body.whatsapp,
        address: body.address,
        addressNumber: body.addressNumber,
        addressCity: body.addressCity,
        addressState: body.addressState,
        addressZipCode: body.addressZipCode,
        template: body.template,
        adminId: adminId!,
        status: 'ACTIVE',
      },
      select: {
        id: true,
        tenantId: true,
        name: true,
        slug: true,
        fantasyName: true,
        template: true,
        status: true,
        createdAt: true,
      },
    });

    // Atualizar usuário com storeId
    await prisma.user.update({
      where: { id: adminId! },
      data: { storeId: store.id },
    });

    res.status(201).json({
      message: 'Loja criada com sucesso',
      store,
      storeUrl: `https://plataforma.com/loja/${store.slug}`,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: error.errors,
      });
      return;
    }

    console.error('Create store error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao criar loja',
    });
  }
});

// ============================================================================
// LISTAR LOJAS
// ============================================================================

/**
 * GET /stores
 * Listar lojas (super admin vê todas, store admin vê apenas sua)
 */
router.get('/', authMiddleware, async (req: Request, res: Response) => {
  try {
    const where: any = {};

    // Super admin vê todas
    if (req.user?.role !== 'SUPER_ADMIN') {
      // Store admin vê apenas sua loja
      where.adminId = req.user?.sub;
    }

    const stores = await prisma.store.findMany({
      where,
      select: {
        id: true,
        tenantId: true,
        name: true,
        slug: true,
        logoUrl: true,
        status: true,
        createdAt: true,
        admin: {
          select: {
            name: true,
            email: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    res.json({
      message: 'Lojas listadas com sucesso',
      stores,
    });
  } catch (error) {
    console.error('List stores error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao listar lojas',
    });
  }
});

// ============================================================================
// OBTER LOJA
// ============================================================================

/**
 * GET /stores/:storeId
 * Obter dados completos da loja
 */
router.get(
  '/:storeId',
  authMiddleware,
  tenantMiddleware,
  validateTenantIdMiddleware,
  async (req: Request, res: Response) => {
    try {
      const store = await prisma.store.findUnique({
        where: { id: req.storeId! },
        include: {
          admin: {
            select: { id: true, name: true, email: true },
          },
          businessHours: true,
          subscription: {
            include: { plan: true },
          },
          settings: true,
        },
      });

      if (!store) {
        res.status(404).json({
          error: 'Not Found',
          message: 'Loja não encontrada',
        });
        return;
      }

      res.json({
        message: 'Loja obtida com sucesso',
        store,
      });
    } catch (error) {
      console.error('Get store error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Erro ao obter loja',
      });
    }
  }
);

// ============================================================================
// ATUALIZAR LOJA
// ============================================================================

/**
 * PUT /stores/:storeId
 * Atualizar dados da loja (Admin ou Super Admin)
 */
router.put(
  '/:storeId',
  authMiddleware,
  tenantMiddleware,
  validateTenantIdMiddleware,
  async (req: Request, res: Response) => {
    try {
      // Validar permissão
      const store = await prisma.store.findUnique({
        where: { id: req.storeId! },
        select: { adminId: true },
      });

      if (req.user?.role !== 'SUPER_ADMIN' && store?.adminId !== req.user?.sub) {
        res.status(403).json({
          error: 'Forbidden',
          message: 'Você não tem permissão para editar esta loja',
        });
        return;
      }

      const body = UpdateStoreSchema.parse(req.body);

      const updatedStore = await prisma.store.update({
        where: { id: req.storeId! },
        data: {
          ...body,
        },
        include: {
          businessHours: true,
          settings: true,
        },
      });

      res.json({
        message: 'Loja atualizada com sucesso',
        store: updatedStore,
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({
          error: 'Validation error',
          details: error.errors,
        });
        return;
      }

      console.error('Update store error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Erro ao atualizar loja',
      });
    }
  }
);

// ============================================================================
// DELETAR LOJA (Super Admin apenas)
// ============================================================================

/**
 * DELETE /stores/:storeId
 * Deletar loja (Super Admin apenas)
 */
router.delete(
  '/:storeId',
  authMiddleware,
  async (req: Request, res: Response) => {
    try {
      if (req.user?.role !== 'SUPER_ADMIN') {
        res.status(403).json({
          error: 'Forbidden',
          message: 'Apenas super admin pode deletar lojas',
        });
        return;
      }

      // Soft delete
      await prisma.store.update({
        where: { id: req.params.storeId },
        data: { deletedAt: new Date(), status: 'INACTIVE' },
      });

      res.json({
        message: 'Loja deletada com sucesso',
      });
    } catch (error) {
      console.error('Delete store error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Erro ao deletar loja',
      });
    }
  }
);

// ============================================================================
// HORÁRIO DE FUNCIONAMENTO
// ============================================================================

/**
 * PUT /stores/:storeId/business-hours
 * Atualizar horário de funcionamento
 */
router.put(
  '/:storeId/business-hours',
  authMiddleware,
  tenantMiddleware,
  validateTenantIdMiddleware,
  async (req: Request, res: Response) => {
    try {
      const schema = z.object({
        monday: z.string().optional(),
        tuesday: z.string().optional(),
        wednesday: z.string().optional(),
        thursday: z.string().optional(),
        friday: z.string().optional(),
        saturday: z.string().optional(),
        sunday: z.string().optional(),
        isOpen: z.boolean().optional(),
      });

      const body = schema.parse(req.body);

      let businessHours = await prisma.businessHours.findUnique({
        where: { storeId: req.storeId! },
      });

      if (!businessHours) {
        businessHours = await prisma.businessHours.create({
          data: {
            storeId: req.storeId!,
            ...body,
          },
        });
      } else {
        businessHours = await prisma.businessHours.update({
          where: { storeId: req.storeId! },
          data: body,
        });
      }

      res.json({
        message: 'Horário atualizado com sucesso',
        businessHours,
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({
          error: 'Validation error',
          details: error.errors,
        });
        return;
      }

      console.error('Update business hours error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Erro ao atualizar horário',
      });
    }
  }
);

// ============================================================================
// SETTINGS DA LOJA
// ============================================================================

/**
 * GET /stores/:storeId/settings
 * Obter configurações da loja
 */
router.get(
  '/:storeId/settings',
  authMiddleware,
  tenantMiddleware,
  validateTenantIdMiddleware,
  async (req: Request, res: Response) => {
    try {
      let settings = await prisma.storeSettings.findUnique({
        where: { storeId: req.storeId! },
      });

      if (!settings) {
        settings = await prisma.storeSettings.create({
          data: { storeId: req.storeId! },
        });
      }

      res.json({
        message: 'Configurações obtidas com sucesso',
        settings,
      });
    } catch (error) {
      console.error('Get settings error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Erro ao obter configurações',
      });
    }
  }
);

/**
 * PUT /stores/:storeId/settings
 * Atualizar configurações da loja
 */
router.put(
  '/:storeId/settings',
  authMiddleware,
  tenantMiddleware,
  validateTenantIdMiddleware,
  async (req: Request, res: Response) => {
    try {
      const schema = z.object({
        metaTitle: z.string().optional(),
        metaDescription: z.string().optional(),
        acceptPickup: z.boolean().optional(),
        acceptDelivery: z.boolean().optional(),
        minOrderValue: z.number().optional(),
        notifyNewOrder: z.boolean().optional(),
      });

      const body = schema.parse(req.body);

      let settings = await prisma.storeSettings.findUnique({
        where: { storeId: req.storeId! },
      });

      if (!settings) {
        settings = await prisma.storeSettings.create({
          data: {
            storeId: req.storeId!,
            ...body,
          },
        });
      } else {
        settings = await prisma.storeSettings.update({
          where: { storeId: req.storeId! },
          data: body,
        });
      }

      res.json({
        message: 'Configurações atualizadas com sucesso',
        settings,
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({
          error: 'Validation error',
          details: error.errors,
        });
        return;
      }

      console.error('Update settings error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Erro ao atualizar configurações',
      });
    }
  }
);

// ============================================================================
// DASHBOARD DA LOJA
// ============================================================================

/**
 * GET /stores/:storeId/dashboard
 * Dashboard com estatísticas da loja
 */
router.get(
  '/:storeId/dashboard',
  authMiddleware,
  tenantMiddleware,
  validateTenantIdMiddleware,
  async (req: Request, res: Response) => {
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

      // Estatísticas
      const [ordersToday, ordersThisMonth, productsCount, customersCount, activeDrivers] = await Promise.all([
        // Pedidos hoje
        prisma.order.count({
          where: {
            storeId: req.storeId!,
            createdAt: { gte: today },
          },
        }),
        // Pedidos este mês
        prisma.order.count({
          where: {
            storeId: req.storeId!,
            createdAt: { gte: startOfMonth },
          },
        }),
        // Produtos
        prisma.product.count({
          where: { storeId: req.storeId!, deletedAt: null },
        }),
        // Clientes
        prisma.customer.count({
          where: { storeId: req.storeId! },
        }),
        // Entregadores ativos
        prisma.driver.count({
          where: {
            storeId: req.storeId!,
            isActive: true,
          },
        }),
      ]);

      // Faturamento
      const revenueToday = await prisma.order.aggregate({
        where: {
          storeId: req.storeId!,
          status: 'DELIVERED',
          createdAt: { gte: today },
        },
        _sum: { total: true },
      });

      const revenueThisMonth = await prisma.order.aggregate({
        where: {
          storeId: req.storeId!,
          status: 'DELIVERED',
          createdAt: { gte: startOfMonth },
        },
        _sum: { total: true },
      });

      res.json({
        message: 'Dashboard obtido com sucesso',
        stats: {
          ordersToday,
          ordersThisMonth,
          revenueToday: revenueToday._sum.total || 0,
          revenueThisMonth: revenueThisMonth._sum.total || 0,
          productsCount,
          customersCount,
          activeDrivers,
        },
      });
    } catch (error) {
      console.error('Dashboard error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Erro ao obter dashboard',
      });
    }
  }
);

export default router;
