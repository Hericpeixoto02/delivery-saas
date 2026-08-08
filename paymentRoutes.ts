import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authMiddleware, requireRoles } from './authMiddleware';
import { tenantMiddleware, validateTenantIdMiddleware, filterByTenant } from './tenantMiddleware';
import { z } from 'zod';
import Stripe from 'stripe';
import mercadopago from 'mercadopago';

const router = Router({ mergeParams: true });
const prisma = new PrismaClient();

// ============================================================================
// SCHEMAS
// ============================================================================

const ConnectMercadoPagoSchema = z.object({
  authorizationCode: z.string().min(1, 'Código de autorização é obrigatório'),
});

const CreatePaymentSchema = z.object({
  orderId: z.string().uuid('ID do pedido inválido'),
  method: z.enum(['STRIPE', 'MERCADO_PAGO', 'CASH']),
  // Para Stripe
  paymentMethodId: z.string().optional(),
  // Para Mercado Pago
  paymentToken: z.string().optional(),
});

const ConfirmPaymentSchema = z.object({
  paymentIntentId: z.string().min(1, 'ID do pagamento é obrigatório'),
});

// ============================================================================
// STRIPE SETUP
// ============================================================================

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '', {
  apiVersion: '2024-04-10',
});

// ============================================================================
// MERCADO PAGO SETUP
// ============================================================================

mercadopago.configure({
  access_token: process.env.MERCADO_PAGO_ACCESS_TOKEN || '',
});

// ============================================================================
// CONECTAR MERCADO PAGO OAUTH
// ============================================================================

/**
 * GET /stores/:storeId/payments/mercadopago/auth
 * Gerar URL de autorização para Mercado Pago OAuth
 */
router.get(
  '/mercadopago/auth',
  authMiddleware,
  tenantMiddleware,
  validateTenantIdMiddleware,
  async (req: Request, res: Response) => {
    try {
      const clientId = process.env.MERCADO_PAGO_CLIENT_ID;
      const redirectUri = process.env.MERCADO_PAGO_REDIRECT_URI;

      if (!clientId || !redirectUri) {
        res.status(500).json({
          error: 'Configuration Error',
          message: 'Mercado Pago não está configurado',
        });
        return;
      }

      const authUrl = `https://auth.mercadopago.com.br/authorization?client_id=${clientId}&response_type=code&platform_id=mp&redirect_uri=${encodeURIComponent(redirectUri)}&state=${req.storeId}`;

      res.json({
        message: 'URL de autorização gerada com sucesso',
        authUrl,
        note: 'Redirecione o usuário para esta URL para autorizar acesso ao Mercado Pago',
      });
    } catch (error) {
      console.error('Generate MP auth URL error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Erro ao gerar URL de autorização',
      });
    }
  }
);

// ============================================================================
// CALLBACK MERCADO PAGO OAUTH
// ============================================================================

/**
 * GET /payments/mercadopago/callback
 * Callback do Mercado Pago OAuth
 */
router.get('/mercadopago/callback', async (req: Request, res: Response) => {
  try {
    const { code, state: storeId } = req.query;

    if (!code || !storeId) {
      res.status(400).json({
        error: 'Bad Request',
        message: 'Faltam parâmetros obrigatórios',
      });
      return;
    }

    // TODO: Implementar troca de código por token de acesso
    // Este é um processo de 2 etapas no Mercado Pago

    const store = await prisma.store.findUnique({
      where: { id: storeId as string },
    });

    if (!store) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Loja não encontrada',
      });
      return;
    }

    res.redirect(`/dashboard/settings/payments?status=success&provider=mercadopago`);
  } catch (error) {
    console.error('MP callback error:', error);
    res.redirect(`/dashboard/settings/payments?status=error&provider=mercadopago`);
  }
});

// ============================================================================
// CONECTAR MERCADO PAGO (via código de autorização)
// ============================================================================

/**
 * POST /stores/:storeId/payments/mercadopago/connect
 * Conectar loja ao Mercado Pago
 */
router.post(
  '/mercadopago/connect',
  authMiddleware,
  tenantMiddleware,
  validateTenantIdMiddleware,
  async (req: Request, res: Response) => {
    try {
      const body = ConnectMercadoPagoSchema.parse(req.body);

      // TODO: Trocar código por token de acesso (faz requisição HTTPS)
      // POST https://api.mercadopago.com/oauth/token
      // com client_id, client_secret, code, redirect_uri

      // Por enquanto, apenas armazenar o código
      const store = await prisma.store.update({
        where: { id: req.storeId! },
        data: {
          mercadoPagoAuthCode: body.authorizationCode,
          // accessToken será preenchido após trocar o código
        },
      });

      res.json({
        message: 'Mercado Pago conectado com sucesso',
        store: {
          id: store.id,
          name: store.name,
          mercadoPagoConnected: true,
        },
        nextStep: 'Aguardando validação do token de acesso',
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({
          error: 'Validation error',
          details: error.errors,
        });
        return;
      }

      console.error('Connect MP error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Erro ao conectar Mercado Pago',
      });
    }
  }
);

// ============================================================================
// DESCONECTAR MERCADO PAGO
// ============================================================================

/**
 * POST /stores/:storeId/payments/mercadopago/disconnect
 * Desconectar Mercado Pago
 */
router.post(
  '/mercadopago/disconnect',
  authMiddleware,
  tenantMiddleware,
  validateTenantIdMiddleware,
  async (req: Request, res: Response) => {
    try {
      const store = await prisma.store.update({
        where: { id: req.storeId! },
        data: {
          mercadoPagoId: null,
          mercadoPagoAuthCode: null,
          mercadoPagoAccessToken: null,
        },
      });

      res.json({
        message: 'Mercado Pago desconectado com sucesso',
        store: {
          id: store.id,
          name: store.name,
          mercadoPagoConnected: false,
        },
      });
    } catch (error) {
      console.error('Disconnect MP error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Erro ao desconectar Mercado Pago',
      });
    }
  }
);

// ============================================================================
// CRIAR PAGAMENTO (Order Checkout)
// ============================================================================

/**
 * POST /orders/:orderId/payment
 * Criar pagamento para um pedido
 */
router.post('/:orderId/payment', authMiddleware, async (req: Request, res: Response) => {
  try {
    const body = CreatePaymentSchema.parse(req.body);

    const order = await prisma.order.findUnique({
      where: { id: body.orderId },
      include: {
        store: true,
        customer: true,
      },
    });

    if (!order) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Pedido não encontrado',
      });
      return;
    }

    // Validar que o order já não foi pago
    if (order.paymentStatus === 'PAID') {
      res.status(409).json({
        error: 'Conflict',
        message: 'Este pedido já foi pago',
      });
      return;
    }

    // Ignorar pagamento em dinheiro (cash)
    if (body.method === 'CASH') {
      const payment = await prisma.payment.create({
        data: {
          orderId: body.orderId,
          storeId: order.storeId,
          method: 'CASH',
          status: 'PENDING',
          amount: order.total,
          currency: 'BRL',
        },
      });

      res.status(201).json({
        message: 'Pagamento em dinheiro registrado',
        payment,
      });
      return;
    }

    // STRIPE Payment
    if (body.method === 'STRIPE') {
      if (!body.paymentMethodId) {
        res.status(400).json({
          error: 'Bad Request',
          message: 'paymentMethodId é obrigatório para Stripe',
        });
        return;
      }

      try {
        const paymentIntent = await stripe.paymentIntents.create({
          amount: Math.round(order.total * 100), // em centavos
          currency: 'brl',
          payment_method: body.paymentMethodId,
          customer: order.store.stripeCustomerId || undefined,
          metadata: {
            orderId: order.id,
            storeId: order.storeId,
            orderNumber: order.orderNumber,
          },
          confirm: true,
          return_url: `${process.env.FRONTEND_URL}/orders/${order.id}/confirmation`,
        });

        const payment = await prisma.payment.create({
          data: {
            orderId: body.orderId,
            storeId: order.storeId,
            method: 'STRIPE',
            status: 'PENDING',
            amount: order.total,
            currency: 'BRL',
            stripePaymentIntentId: paymentIntent.id,
            metadata: {
              clientSecret: paymentIntent.client_secret,
            },
          },
        });

        res.status(201).json({
          message: 'Pagamento Stripe iniciado',
          payment: {
            id: payment.id,
            status: paymentIntent.status,
            clientSecret: paymentIntent.client_secret,
          },
        });
      } catch (error: any) {
        console.error('Stripe payment error:', error);
        res.status(400).json({
          error: 'Payment Error',
          message: error.message || 'Erro ao processar pagamento Stripe',
        });
      }
      return;
    }

    // MERCADO PAGO Payment
    if (body.method === 'MERCADO_PAGO') {
      if (!body.paymentToken) {
        res.status(400).json({
          error: 'Bad Request',
          message: 'paymentToken é obrigatório para Mercado Pago',
        });
        return;
      }

      if (!order.store.mercadoPagoAccessToken) {
        res.status(400).json({
          error: 'Configuration Error',
          message: 'Esta loja não está conectada ao Mercado Pago',
        });
        return;
      }

      try {
        // TODO: Implementar criar pagamento no Mercado Pago
        // POST /v1/payments com token do cartão

        const payment = await prisma.payment.create({
          data: {
            orderId: body.orderId,
            storeId: order.storeId,
            method: 'MERCADO_PAGO',
            status: 'PENDING',
            amount: order.total,
            currency: 'BRL',
            mercadoPagoPaymentId: 'TBD', // Será preenchido após criar no MP
          },
        });

        res.status(201).json({
          message: 'Pagamento Mercado Pago iniciado',
          payment,
          note: 'Integração parcialmente implementada - completo na fase 2',
        });
      } catch (error: any) {
        console.error('MP payment error:', error);
        res.status(400).json({
          error: 'Payment Error',
          message: error.message || 'Erro ao processar pagamento Mercado Pago',
        });
      }
      return;
    }
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: error.errors,
      });
      return;
    }

    console.error('Create payment error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao criar pagamento',
    });
  }
});

// ============================================================================
// CONFIRMAR PAGAMENTO
// ============================================================================

/**
 * POST /payments/:paymentId/confirm
 * Confirmar pagamento (após autenticação do cliente)
 */
router.post('/:paymentId/confirm', authMiddleware, async (req: Request, res: Response) => {
  try {
    const body = ConfirmPaymentSchema.parse(req.body);

    const payment = await prisma.payment.findUnique({
      where: { id: req.params.paymentId },
      include: {
        order: true,
      },
    });

    if (!payment) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Pagamento não encontrado',
      });
      return;
    }

    if (payment.method === 'STRIPE') {
      try {
        const paymentIntent = await stripe.paymentIntents.retrieve(body.paymentIntentId);

        if (paymentIntent.status === 'succeeded') {
          // Atualizar pagamento e pedido
          const updated = await prisma.payment.update({
            where: { id: req.params.paymentId },
            data: {
              status: 'PAID',
              paidAt: new Date(),
            },
            include: {
              order: true,
            },
          });

          // Atualizar status do pedido
          if (updated.order) {
            await prisma.order.update({
              where: { id: updated.order.id },
              data: {
                paymentStatus: 'PAID',
                status: 'ACCEPTED',
              },
            });
          }

          res.json({
            message: 'Pagamento confirmado com sucesso',
            payment: updated,
          });
        } else {
          res.status(400).json({
            error: 'Payment Error',
            message: `Pagamento não foi aprovado. Status: ${paymentIntent.status}`,
          });
        }
      } catch (error: any) {
        console.error('Stripe confirmation error:', error);
        res.status(400).json({
          error: 'Payment Error',
          message: 'Erro ao confirmar pagamento Stripe',
        });
      }
      return;
    }

    // TODO: Implementar confirmação para Mercado Pago
    res.status(501).json({
      error: 'Not Implemented',
      message: 'Confirmação de Mercado Pago ainda não implementada',
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: error.errors,
      });
      return;
    }

    console.error('Confirm payment error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao confirmar pagamento',
    });
  }
});

// ============================================================================
// OBTER PAGAMENTO
// ============================================================================

/**
 * GET /payments/:paymentId
 * Obter detalhes do pagamento
 */
router.get('/:paymentId', authMiddleware, async (req: Request, res: Response) => {
  try {
    const payment = await prisma.payment.findUnique({
      where: { id: req.params.paymentId },
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            total: true,
          },
        },
      },
    });

    if (!payment) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Pagamento não encontrado',
      });
      return;
    }

    res.json({
      message: 'Pagamento obtido com sucesso',
      payment,
    });
  } catch (error) {
    console.error('Get payment error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao obter pagamento',
    });
  }
});

// ============================================================================
// LISTAR PAGAMENTOS (Admin)
// ============================================================================

/**
 * GET /stores/:storeId/payments
 * Listar pagamentos da loja
 */
router.get(
  '/',
  authMiddleware,
  tenantMiddleware,
  validateTenantIdMiddleware,
  async (req: Request, res: Response) => {
    try {
      const { status, method, page = '1', pageSize = '20' } = req.query;

      const where: any = filterByTenant(req.storeId!);

      if (status) where.status = status;
      if (method) where.method = method;

      const skip = (parseInt(page as string) - 1) * parseInt(pageSize as string);
      const take = parseInt(pageSize as string);

      const [payments, total] = await Promise.all([
        prisma.payment.findMany({
          where,
          include: {
            order: {
              select: {
                orderNumber: true,
                customerName: true,
                total: true,
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          skip,
          take,
        }),
        prisma.payment.count({ where }),
      ]);

      res.json({
        message: 'Pagamentos listados com sucesso',
        payments,
        pagination: {
          page: parseInt(page as string),
          pageSize: parseInt(pageSize as string),
          total,
          totalPages: Math.ceil(total / parseInt(pageSize as string)),
        },
      });
    } catch (error) {
      console.error('List payments error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Erro ao listar pagamentos',
      });
    }
  }
);

// ============================================================================
// DASHBOARD DE PAGAMENTOS (Admin)
// ============================================================================

/**
 * GET /stores/:storeId/payments/dashboard
 * Dashboard com estatísticas de pagamentos
 */
router.get(
  '/dashboard',
  authMiddleware,
  tenantMiddleware,
  validateTenantIdMiddleware,
  async (req: Request, res: Response) => {
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const where = filterByTenant(req.storeId!);

      const [
        totalReceivedToday,
        totalReceivedMonth,
        totalReceivedAll,
        paidCount,
        pendingCount,
        failedCount,
      ] = await Promise.all([
        // Recebido hoje
        prisma.payment.aggregate({
          where: {
            ...where,
            status: 'PAID',
            paidAt: { gte: today },
          },
          _sum: { amount: true },
        }),

        // Recebido este mês
        prisma.payment.aggregate({
          where: {
            ...where,
            status: 'PAID',
            createdAt: {
              gte: new Date(today.getFullYear(), today.getMonth(), 1),
            },
          },
          _sum: { amount: true },
        }),

        // Recebido no total
        prisma.payment.aggregate({
          where: { ...where, status: 'PAID' },
          _sum: { amount: true },
        }),

        // Contagem por status
        prisma.payment.count({
          where: { ...where, status: 'PAID' },
        }),
        prisma.payment.count({
          where: { ...where, status: 'PENDING' },
        }),
        prisma.payment.count({
          where: { ...where, status: 'FAILED' },
        }),
      ]);

      res.json({
        message: 'Dashboard de pagamentos obtido com sucesso',
        summary: {
          totalReceivedToday: totalReceivedToday._sum.amount || 0,
          totalReceivedMonth: totalReceivedMonth._sum.amount || 0,
          totalReceivedAll: totalReceivedAll._sum.amount || 0,
        },
        counts: {
          paid: paidCount,
          pending: pendingCount,
          failed: failedCount,
        },
      });
    } catch (error) {
      console.error('Payment dashboard error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Erro ao obter dashboard',
      });
    }
  }
);

// ============================================================================
// REEMBOLSO
// ============================================================================

/**
 * POST /payments/:paymentId/refund
 * Processar reembolso (admin)
 */
router.post(
  '/:paymentId/refund',
  authMiddleware,
  tenantMiddleware,
  validateTenantIdMiddleware,
  async (req: Request, res: Response) => {
    try {
      const schema = z.object({
        reason: z.string().min(5, 'Razão do reembolso é obrigatória'),
      });

      const body = schema.parse(req.body);

      const payment = await prisma.payment.findFirst({
        where: {
          id: req.params.paymentId,
          storeId: req.storeId!,
        },
      });

      if (!payment) {
        res.status(404).json({
          error: 'Not Found',
          message: 'Pagamento não encontrado',
        });
        return;
      }

      if (payment.status !== 'PAID') {
        res.status(409).json({
          error: 'Conflict',
          message: 'Apenas pagamentos aprovados podem ser reembolsados',
        });
        return;
      }

      // Processar reembolso no provedor (Stripe ou MP)
      if (payment.method === 'STRIPE' && payment.stripePaymentIntentId) {
        try {
          const refund = await stripe.refunds.create({
            payment_intent: payment.stripePaymentIntentId,
          });

          const updated = await prisma.payment.update({
            where: { id: req.params.paymentId },
            data: {
              status: 'REFUNDED',
              refundedAt: new Date(),
              refundReason: body.reason,
              stripeRefundId: refund.id,
            },
          });

          res.json({
            message: 'Reembolso processado com sucesso',
            payment: updated,
          });
        } catch (error: any) {
          console.error('Stripe refund error:', error);
          res.status(400).json({
            error: 'Refund Error',
            message: error.message || 'Erro ao processar reembolso',
          });
        }
        return;
      }

      // TODO: Implementar reembolso para Mercado Pago
      res.status(501).json({
        error: 'Not Implemented',
        message: 'Reembolso para Mercado Pago ainda não implementado',
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({
          error: 'Validation error',
          details: error.errors,
        });
        return;
      }

      console.error('Refund error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Erro ao processar reembolso',
      });
    }
  }
);

export default router;
