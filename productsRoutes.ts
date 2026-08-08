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

const CreateProductSchema = z.object({
  categoryId: z.string().min(1, 'Categoria é obrigatória'),
  name: z.string().min(3, 'Nome deve ter no mínimo 3 caracteres').max(100),
  description: z.string().optional(),
  imageUrl: z.string().url().optional(),
  price: z.number().positive('Preço deve ser positivo'),
  promoPrice: z.number().positive().optional(),
  isAvailable: z.boolean().optional().default(true),
});

const UpdateProductSchema = z.object({
  categoryId: z.string().optional(),
  name: z.string().min(3).optional(),
  description: z.string().optional(),
  imageUrl: z.string().url().optional(),
  price: z.number().positive().optional(),
  promoPrice: z.number().positive().optional().nullable(),
  isAvailable: z.boolean().optional(),
});

const BulkUpdateProductSchema = z.object({
  products: z.array(
    z.object({
      id: z.string(),
      isAvailable: z.boolean().optional(),
      price: z.number().optional(),
    })
  ),
});

// ============================================================================
// CRIAR PRODUTO
// ============================================================================

/**
 * POST /stores/:storeId/products
 * Criar novo produto
 */
router.post('/', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const body = CreateProductSchema.parse(req.body);

    // Validar que categoria pertence à loja
    const category = await prisma.category.findFirst({
      where: {
        id: body.categoryId,
        storeId: req.storeId!,
      },
    });

    if (!category) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Categoria não encontrada',
      });
      return;
    }

    // Validar promoPrice
    if (body.promoPrice && body.promoPrice >= body.price) {
      res.status(400).json({
        error: 'Validation error',
        message: 'Preço promocional deve ser menor que preço normal',
      });
      return;
    }

    const product = await prisma.product.create({
      data: {
        storeId: req.storeId!,
        ...body,
      },
      include: {
        addons: true,
      },
    });

    res.status(201).json({
      message: 'Produto criado com sucesso',
      product,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: error.errors,
      });
      return;
    }

    console.error('Create product error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao criar produto',
    });
  }
});

// ============================================================================
// LISTAR PRODUTOS
// ============================================================================

/**
 * GET /stores/:storeId/products
 * Listar todos os produtos da loja (com filtros)
 */
router.get('/', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const { categoryId, isAvailable, search, page = '1', pageSize = '20' } = req.query;

    const where: any = filterByTenant(req.storeId!);

    if (categoryId) where.categoryId = categoryId as string;
    if (isAvailable !== undefined) where.isAvailable = isAvailable === 'true';
    if (search) {
      where.OR = [
        { name: { contains: search as string, mode: 'insensitive' } },
        { description: { contains: search as string, mode: 'insensitive' } },
      ];
    }

    const skip = (parseInt(page as string) - 1) * parseInt(pageSize as string);
    const take = parseInt(pageSize as string);

    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        include: {
          category: {
            select: { name: true },
          },
          addons: true,
          _count: {
            select: { orderItems: true },
          },
        },
        orderBy: { order: 'asc' },
        skip,
        take,
      }),
      prisma.product.count({ where }),
    ]);

    res.json({
      message: 'Produtos listados com sucesso',
      products,
      pagination: {
        page: parseInt(page as string),
        pageSize: parseInt(pageSize as string),
        total,
        totalPages: Math.ceil(total / parseInt(pageSize as string)),
      },
    });
  } catch (error) {
    console.error('List products error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao listar produtos',
    });
  }
});

// ============================================================================
// OBTER PRODUTO
// ============================================================================

/**
 * GET /stores/:storeId/products/:productId
 * Obter dados completos de um produto
 */
router.get('/:productId', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const product = await prisma.product.findFirst({
      where: {
        id: req.params.productId,
        storeId: req.storeId!,
      },
      include: {
        category: true,
        addons: {
          orderBy: { order: 'asc' },
        },
      },
    });

    if (!product) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Produto não encontrado',
      });
      return;
    }

    res.json({
      message: 'Produto obtido com sucesso',
      product,
    });
  } catch (error) {
    console.error('Get product error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao obter produto',
    });
  }
});

// ============================================================================
// ATUALIZAR PRODUTO
// ============================================================================

/**
 * PUT /stores/:storeId/products/:productId
 * Atualizar produto
 */
router.put('/:productId', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const body = UpdateProductSchema.parse(req.body);

    // Validar que produto pertence à loja
    const product = await prisma.product.findFirst({
      where: {
        id: req.params.productId,
        storeId: req.storeId!,
      },
    });

    if (!product) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Produto não encontrado',
      });
      return;
    }

    // Se mudar categoria, validar que existe
    if (body.categoryId) {
      const category = await prisma.category.findFirst({
        where: {
          id: body.categoryId,
          storeId: req.storeId!,
        },
      });

      if (!category) {
        res.status(404).json({
          error: 'Not Found',
          message: 'Categoria não encontrada',
        });
        return;
      }
    }

    // Validar promoPrice
    const finalPrice = body.price || product.price;
    const finalPromoPrice = body.promoPrice !== undefined ? body.promoPrice : product.promoPrice;

    if (finalPromoPrice && finalPromoPrice >= finalPrice) {
      res.status(400).json({
        error: 'Validation error',
        message: 'Preço promocional deve ser menor que preço normal',
      });
      return;
    }

    const updated = await prisma.product.update({
      where: { id: req.params.productId },
      data: body,
      include: {
        category: true,
        addons: true,
      },
    });

    res.json({
      message: 'Produto atualizado com sucesso',
      product: updated,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: error.errors,
      });
      return;
    }

    console.error('Update product error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao atualizar produto',
    });
  }
});

// ============================================================================
// ATIVAR/DESATIVAR PRODUTO
// ============================================================================

/**
 * PATCH /stores/:storeId/products/:productId/toggle
 * Ativar ou desativar produto
 */
router.patch('/:productId/toggle', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const product = await prisma.product.findFirst({
      where: {
        id: req.params.productId,
        storeId: req.storeId!,
      },
    });

    if (!product) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Produto não encontrado',
      });
      return;
    }

    const updated = await prisma.product.update({
      where: { id: req.params.productId },
      data: {
        isAvailable: !product.isAvailable,
      },
    });

    res.json({
      message: `Produto ${updated.isAvailable ? 'ativado' : 'desativado'} com sucesso`,
      product: updated,
    });
  } catch (error) {
    console.error('Toggle product error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao alternar status do produto',
    });
  }
});

// ============================================================================
// DELETAR PRODUTO
// ============================================================================

/**
 * DELETE /stores/:storeId/products/:productId
 * Deletar produto (soft delete)
 */
router.delete('/:productId', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const product = await prisma.product.findFirst({
      where: {
        id: req.params.productId,
        storeId: req.storeId!,
      },
    });

    if (!product) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Produto não encontrado',
      });
      return;
    }

    await prisma.product.update({
      where: { id: req.params.productId },
      data: {
        deletedAt: new Date(),
        isAvailable: false,
      },
    });

    res.json({
      message: 'Produto deletado com sucesso',
    });
  } catch (error) {
    console.error('Delete product error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao deletar produto',
    });
  }
});

// ============================================================================
// REORDENAR PRODUTOS
// ============================================================================

/**
 * PUT /stores/:storeId/products/reorder
 * Reordenar produtos via drag & drop
 */
router.put('/reorder', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const schema = z.object({
      products: z.array(
        z.object({
          id: z.string(),
          order: z.number().int(),
        })
      ),
    });

    const body = schema.parse(req.body);

    await Promise.all(
      body.products.map(prod =>
        prisma.product.update({
          where: { id: prod.id },
          data: { order: prod.order },
        })
      )
    );

    res.json({
      message: 'Produtos reordenados com sucesso',
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: error.errors,
      });
      return;
    }

    console.error('Reorder products error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao reordenar produtos',
    });
  }
});

// ============================================================================
// ATUALIZAR MÚLTIPLOS PRODUTOS EM LOTE
// ============================================================================

/**
 * PUT /stores/:storeId/products/bulk-update
 * Atualizar vários produtos de uma vez (ex: ativar/desativar todos)
 */
router.put('/bulk-update', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const body = BulkUpdateProductSchema.parse(req.body);

    await Promise.all(
      body.products.map(prod =>
        prisma.product.update({
          where: { id: prod.id },
          data: {
            ...(prod.isAvailable !== undefined && { isAvailable: prod.isAvailable }),
            ...(prod.price !== undefined && { price: prod.price }),
          },
        })
      )
    );

    res.json({
      message: 'Produtos atualizados em lote com sucesso',
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: error.errors,
      });
      return;
    }

    console.error('Bulk update products error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao atualizar produtos em lote',
    });
  }
});

// ============================================================================
// ADICIONAIS (Complementos)
// ============================================================================

/**
 * POST /stores/:storeId/products/:productId/addons
 * Adicionar complemento a um produto
 */
router.post('/:productId/addons', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const schema = z.object({
      name: z.string().min(1),
      price: z.number().positive(),
      isRequired: z.boolean().optional().default(false),
    });

    const body = schema.parse(req.body);

    // Validar que produto existe e pertence à loja
    const product = await prisma.product.findFirst({
      where: {
        id: req.params.productId,
        storeId: req.storeId!,
      },
    });

    if (!product) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Produto não encontrado',
      });
      return;
    }

    const addon = await prisma.productAddon.create({
      data: {
        storeId: req.storeId!,
        productId: req.params.productId,
        ...body,
      },
    });

    res.status(201).json({
      message: 'Complemento adicionado com sucesso',
      addon,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: error.errors,
      });
      return;
    }

    console.error('Create addon error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao adicionar complemento',
    });
  }
});

/**
 * PUT /stores/:storeId/products/addons/:addonId
 * Atualizar complemento
 */
router.put('/:productId/addons/:addonId', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const schema = z.object({
      name: z.string().min(1).optional(),
      price: z.number().positive().optional(),
      isRequired: z.boolean().optional(),
    });

    const body = schema.parse(req.body);

    const addon = await prisma.productAddon.update({
      where: { id: req.params.addonId },
      data: body,
    });

    res.json({
      message: 'Complemento atualizado com sucesso',
      addon,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: error.errors,
      });
      return;
    }

    if ((error as any).code === 'P2025') {
      res.status(404).json({
        error: 'Not Found',
        message: 'Complemento não encontrado',
      });
      return;
    }

    console.error('Update addon error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao atualizar complemento',
    });
  }
});

/**
 * DELETE /stores/:storeId/products/addons/:addonId
 * Deletar complemento
 */
router.delete('/:productId/addons/:addonId', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    await prisma.productAddon.delete({
      where: { id: req.params.addonId },
    });

    res.json({
      message: 'Complemento deletado com sucesso',
    });
  } catch (error) {
    if ((error as any).code === 'P2025') {
      res.status(404).json({
        error: 'Not Found',
        message: 'Complemento não encontrado',
      });
      return;
    }

    console.error('Delete addon error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao deletar complemento',
    });
  }
});

export default router;
