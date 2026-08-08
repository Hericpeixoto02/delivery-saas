import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import Stripe from 'stripe';
import { raw } from 'express';

const router = Router();
const prisma = new PrismaClient();

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '', {
  apiVersion: '2024-04-10',
});

const endpointSecret = process.env.STRIPE_WEBHOOK_SECRET || '';

// ============================================================================
// STRIPE WEBHOOK HANDLER
// ============================================================================

/**
 * POST /webhooks/stripe
 * Webhook para eventos do Stripe
 *
 * Eventos tratados:
 * - payment_intent.succeeded (pagamento aprovado)
 * - payment_intent.payment_failed (pagamento falhou)
 * - customer.subscription.updated (assinatura atualizada)
 * - invoice.payment_succeeded (fatura paga)
 * - invoice.payment_failed (fatura não paga)
 */
router.post(
  '/',
  raw({ type: 'application/json' }),
  async (req: Request, res: Response) => {
    const sig = req.headers['stripe-signature'] as string;

    let event: Stripe.Event;

    try {
      event = stripe.webhooks.constructEvent(
        req.body,
        sig,
        endpointSecret
      ) as Stripe.Event;
    } catch (err: any) {
      console.error('Webhook signature verification failed:', err.message);
      res.status(400).json({
        error: 'Webhook Error',
        message: `Webhook Error: ${err.message}`,
      });
      return;
    }

    // ========================================================================
    // PAGAMENTO DE PEDIDO APROVADO
    // ========================================================================

    if (event.type === 'payment_intent.succeeded') {
      const paymentIntent = event.data.object as Stripe.PaymentIntent;

      try {
        const orderId = paymentIntent.metadata?.orderId;

        if (!orderId) {
          console.warn('Payment intent missing orderId in metadata');
          res.json({ received: true });
          return;
        }

        // Buscar pagamento
        const payment = await prisma.payment.findFirst({
          where: {
            stripePaymentIntentId: paymentIntent.id,
          },
          include: {
            order: true,
          },
        });

        if (!payment) {
          console.warn(`Payment record not found for intent ${paymentIntent.id}`);
          res.json({ received: true });
          return;
        }

        // Atualizar pagamento
        await prisma.payment.update({
          where: { id: payment.id },
          data: {
            status: 'PAID',
            paidAt: new Date(),
          },
        });

        // Atualizar pedido
        if (payment.order) {
          await prisma.order.update({
            where: { id: payment.order.id },
            data: {
              paymentStatus: 'PAID',
              status: 'ACCEPTED', // Automáticamente aceitar pedido após pagamento
              acceptedAt: new Date(),
            },
          });

          console.log(`Order ${payment.order.orderNumber} marked as PAID and ACCEPTED`);
        }

        res.json({ received: true });
      } catch (error) {
        console.error('Error processing payment_intent.succeeded:', error);
        res.status(500).json({
          error: 'Processing Error',
          message: 'Erro ao processar pagamento',
        });
      }
    }

    // ========================================================================
    // PAGAMENTO DE PEDIDO FALHOU
    // ========================================================================

    else if (event.type === 'payment_intent.payment_failed') {
      const paymentIntent = event.data.object as Stripe.PaymentIntent;

      try {
        // Buscar pagamento
        const payment = await prisma.payment.findFirst({
          where: {
            stripePaymentIntentId: paymentIntent.id,
          },
        });

        if (!payment) {
          res.json({ received: true });
          return;
        }

        // Atualizar pagamento para FAILED
        await prisma.payment.update({
          where: { id: payment.id },
          data: {
            status: 'FAILED',
            errorMessage: paymentIntent.last_payment_error?.message,
          },
        });

        console.log(
          `Payment ${payment.id} marked as FAILED: ${paymentIntent.last_payment_error?.message}`
        );

        res.json({ received: true });
      } catch (error) {
        console.error('Error processing payment_intent.payment_failed:', error);
        res.status(500).json({
          error: 'Processing Error',
          message: 'Erro ao processar falha de pagamento',
        });
      }
    }

    // ========================================================================
    // ASSINATURA CRIADA (SaaS Subscription)
    // ========================================================================

    else if (event.type === 'customer.subscription.created') {
      const subscription = event.data.object as Stripe.Subscription;

      try {
        const storeId = subscription.metadata?.storeId;

        if (!storeId) {
          console.warn('Subscription missing storeId in metadata');
          res.json({ received: true });
          return;
        }

        // Atualizar loja com subscription
        await prisma.store.update({
          where: { id: storeId },
          data: {
            stripeSubscriptionId: subscription.id,
            subscriptionStatus: 'ACTIVE',
            subscriptionStartDate: new Date(subscription.current_period_start * 1000),
            subscriptionEndDate: new Date(subscription.current_period_end * 1000),
          },
        });

        console.log(`Subscription created for store ${storeId}`);

        res.json({ received: true });
      } catch (error) {
        console.error('Error processing customer.subscription.created:', error);
        res.status(500).json({
          error: 'Processing Error',
          message: 'Erro ao processar criação de assinatura',
        });
      }
    }

    // ========================================================================
    // ASSINATURA ATUALIZADA
    // ========================================================================

    else if (event.type === 'customer.subscription.updated') {
      const subscription = event.data.object as Stripe.Subscription;

      try {
        const storeId = subscription.metadata?.storeId;

        if (!storeId) {
          res.json({ received: true });
          return;
        }

        const store = await prisma.store.findUnique({
          where: { id: storeId },
        });

        if (!store) {
          res.json({ received: true });
          return;
        }

        // Determinar novo status
        let newStatus = 'ACTIVE';
        if (subscription.status === 'past_due') newStatus = 'PAST_DUE';
        if (subscription.status === 'unpaid') newStatus = 'UNPAID';
        if (subscription.status === 'cancelled') newStatus = 'CANCELLED';

        await prisma.store.update({
          where: { id: storeId },
          data: {
            subscriptionStatus: newStatus,
            subscriptionEndDate: new Date(subscription.current_period_end * 1000),
          },
        });

        console.log(`Subscription updated for store ${storeId}: status=${newStatus}`);

        res.json({ received: true });
      } catch (error) {
        console.error('Error processing customer.subscription.updated:', error);
        res.status(500).json({
          error: 'Processing Error',
          message: 'Erro ao processar atualização de assinatura',
        });
      }
    }

    // ========================================================================
    // ASSINATURA DELETADA / CANCELADA
    // ========================================================================

    else if (event.type === 'customer.subscription.deleted') {
      const subscription = event.data.object as Stripe.Subscription;

      try {
        const storeId = subscription.metadata?.storeId;

        if (!storeId) {
          res.json({ received: true });
          return;
        }

        await prisma.store.update({
          where: { id: storeId },
          data: {
            subscriptionStatus: 'CANCELLED',
            stripeSubscriptionId: null,
          },
        });

        console.log(`Subscription cancelled for store ${storeId}`);

        // TODO: Desativar loja ou bloquear acesso após cancelamento

        res.json({ received: true });
      } catch (error) {
        console.error('Error processing customer.subscription.deleted:', error);
        res.status(500).json({
          error: 'Processing Error',
          message: 'Erro ao processar cancelamento de assinatura',
        });
      }
    }

    // ========================================================================
    // FATURA PAGA
    // ========================================================================

    else if (event.type === 'invoice.payment_succeeded') {
      const invoice = event.data.object as Stripe.Invoice;

      try {
        if (invoice.subscription) {
          console.log(`Invoice paid for subscription ${invoice.subscription}`);
          // Já é tratado pelo payment_intent.succeeded
        }

        res.json({ received: true });
      } catch (error) {
        console.error('Error processing invoice.payment_succeeded:', error);
        res.json({ received: true }); // Mesmo assim retorna 200
      }
    }

    // ========================================================================
    // FATURA NÃO PAGA
    // ========================================================================

    else if (event.type === 'invoice.payment_failed') {
      const invoice = event.data.object as Stripe.Invoice;

      try {
        if (invoice.subscription) {
          const storeId = invoice.metadata?.storeId;

          if (storeId) {
            // Marcar subscription como PAST_DUE
            await prisma.store.update({
              where: { id: storeId },
              data: {
                subscriptionStatus: 'PAST_DUE',
              },
            });

            console.log(`Invoice failed for store ${storeId}, marking as PAST_DUE`);

            // TODO: Notificar cliente sobre pagamento falho
            // TODO: Enviar email com instruções para atualizar método de pagamento
          }
        }

        res.json({ received: true });
      } catch (error) {
        console.error('Error processing invoice.payment_failed:', error);
        res.json({ received: true });
      }
    }

    // ========================================================================
    // OUTROS EVENTOS (apenas logar)
    // ========================================================================

    else {
      console.log(`Unhandled event type ${event.type}`);
      res.json({ received: true });
    }
  }
);

export default router;
