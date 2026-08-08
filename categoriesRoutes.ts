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

const CreateCategorySchema = z.object({
  name: z.string().min(3, 'Nome deve ter no mínimo 3 caracteres').max(100),
  description: z.string().optional(),
  imageUrl: z.string().url().optional(),
  order: z.number().int().optional().default(0),
});

const UpdateCategorySchema = z.object({
  name: z.string().min(3).optional(),
  description: z.string().optional(),
  imageUrl: z.string().url().optional(),
  order: z.number().int().optional(),
});

// ============================================================================
// CRIAR CATEGORIA
// ============================================================================

/**
 * POST /stores/:storeId/categories
 * Criar nova categoria
 */
router.post('/', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const body = CreateCategorySchema.parse(req.body);

    // Validar que nome é único por loja
    const existing = await prisma.category.findUnique({
      where: {
        storeId_name: {
          storeId: req.storeId!,
          name: body.name,
        },
      },
    });

    if (existing) {
      res.status(409).json({
        error: 'Conflict',
        message: 'Categoria com este nome já existe',
      });
      return;
    }

    const category = await prisma.category.create({
      data: {
        storeId: req.storeId!,
        ...body,
      },
    });

    res.status(201).json({
      message: 'Categoria criada com sucesso',
      category,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: error.errors,
      });
      return;
    }

    console.error('Create category error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao criar categoria',
    });
  }
});

// ============================================================================
// LISTAR CATEGORIAS
// ============================================================================

/**
 * GET /stores/:storeId/categories
 * Listar todas as categorias da loja
 */
router.get('/', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const categories = await prisma.category.findMany({
      where: filterByTenant(req.storeId!),
      include: {
        _count: {
          select: { products: true },
        },
      },
      orderBy: { order: 'asc' },
    });

    res.json({
      message: 'Categorias listadas com sucesso',
      categories,
    });
  } catch (error) {
    console.error('List categories error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao listar categorias',
    });
  }
});

// ============================================================================
// OBTER CATEGORIA
// ============================================================================

/**
 * GET /stores/:storeId/categories/:categoryId
 * Obter dados de uma categoria
 */
router.get('/:categoryId', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const category = await prisma.category.findFirst({
      where: {
        id: req.params.categoryId,
        storeId: req.storeId!,
      },
      include: {
        products: {
          where: { deletedAt: null },
          select: {
            id: true,
            name: true,
            price: true,
            isAvailable: true,
          },
        },
      },
    });

    if (!category) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Categoria não encontrada',
      });
      return;
    }

    res.json({
      message: 'Categoria obtida com sucesso',
      category,
    });
  } catch (error) {
    console.error('Get category error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao obter categoria',
    });
  }
});

// ============================================================================
// ATUALIZAR CATEGORIA
// ============================================================================

/**
 * PUT /stores/:storeId/categories/:categoryId
 * Atualizar categoria
 */
router.put('/:categoryId', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const body = UpdateCategorySchema.parse(req.body);

    const category = await prisma.category.update({
      where: {
        id: req.params.categoryId,
      },
      data: body,
    });

    res.json({
      message: 'Categoria atualizada com sucesso',
      category,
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
        message: 'Categoria não encontrada',
      });
      return;
    }

    console.error('Update category error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao atualizar categoria',
    });
  }
});

// ============================================================================
// DELETAR CATEGORIA
// ============================================================================

/**
 * DELETE /stores/:storeId/categories/:categoryId
 * Deletar categoria (apenas se não tem produtos)
 */
router.delete('/:categoryId', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    // Verificar se tem produtos
    const productsCount = await prisma.product.count({
      where: { categoryId: req.params.categoryId },
    });

    if (productsCount > 0) {
      res.status(409).json({
        error: 'Conflict',
        message: 'Não é possível deletar categoria com produtos. Mova ou delete os produtos primeiro.',
      });
      return;
    }

    await prisma.category.delete({
      where: { id: req.params.categoryId },
    });

    res.json({
      message: 'Categoria deletada com sucesso',
    });
  } catch (error) {
    if ((error as any).code === 'P2025') {
      res.status(404).json({
        error: 'Not Found',
        message: 'Categoria não encontrada',
      });
      return;
    }

    console.error('Delete category error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao deletar categoria',
    });
  }
});

// ============================================================================
// REORDENAR CATEGORIAS
// ============================================================================

/**
 * PUT /stores/:storeId/categories/reorder
 * Reordenar categorias via drag & drop
 */
router.put('/reorder', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const schema = z.object({
      categories: z.array(
        z.object({
          id: z.string(),
          order: z.number().int(),
        })
      ),
    });

    const body = schema.parse(req.body);

    // Atualizar ordem de todas as categorias
    await Promise.all(
      body.categories.map(cat =>
        prisma.category.update({
          where: { id: cat.id },
          data: { order: cat.order },
        })
      )
    );

    res.json({
      message: 'Categorias reordenadas com sucesso',
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: error.errors,
      });
      return;
    }

    console.error('Reorder categories error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao reordenar categorias',
    });
  }
});

export default router;
