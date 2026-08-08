import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import axios from 'axios';

const router = Router();
const prisma = new PrismaClient();

// ============================================================================
// MERCADO PAGO WEBHOOK HANDLER
// ============================================================================

/**
 * POST /webhooks/mercadopago
 * Webhook para eventos do Mercado Pago
 *
 * Eventos tratados:
 * - payment: Atualização de status de pagamento
 * - subscription: Atualização de assinatura
 *
 * O Mercado Pago envia notificações para URLs configuradas
 * Documentação: https://www.mercadopago.com.br/developers/es/docs/checkout-api/integration-configuration/webhooks
 */
router.post('/', async (req: Request, res: Response) => {
  try {
    const { id, type, data } = req.body;

    console.log(`Mercado Pago webhook: type=${type}, id=${id}`);

    // Validar que é um evento do Mercado Pago
    if (!type) {
      res.status(400).json({
        error: 'Bad Request',
        message: 'type é obrigatório',
      });
      return;
    }

    // ========================================================================
    // EVENTO DE PAGAMENTO
    // ========================================================================

    if (type === 'payment') {
      try {
        // Buscar detalhes do pagamento do Mercado Pago
        const paymentDetails = await getMercadoPagoPaymentDetails(data.id);

        if (!paymentDetails) {
          res.json({ received: true });
          return;
        }

        const orderId = paymentDetails.description?.split('|')[0]; // Format: "orderId|storeId"

        if (!orderId) {
          console.warn('Payment missing orderId in description');
          res.json({ received: true });
          return;
        }

        // Buscar pagamento no banco
        const payment = await prisma.payment.findFirst({
          where: {
            mercadoPagoPaymentId: paymentDetails.id.toString(),
          },
          include: {
            order: true,
          },
        });

        if (!payment) {
          console.warn(`Payment record not found for MP payment ${paymentDetails.id}`);
          res.json({ received: true });
          return;
        }

        // Mapear status do Mercado Pago
        let newStatus = 'PENDING';
        if (paymentDetails.status === 'approved') {
          newStatus = 'PAID';
        } else if (paymentDetails.status === 'rejected') {
          newStatus = 'FAILED';
        } else if (paymentDetails.status === 'cancelled') {
          newStatus = 'CANCELLED';
        } else if (paymentDetails.status === 'refunded') {
          newStatus = 'REFUNDED';
        }

        // Atualizar pagamento
        const updated = await prisma.payment.update({
          where: { id: payment.id },
          data: {
            status: newStatus,
            paidAt: newStatus === 'PAID' ? new Date() : payment.paidAt,
            errorMessage:
              newStatus === 'FAILED'
                ? paymentDetails.status_detail
                : payment.errorMessage,
          },
        });

        // Se pagamento foi aprovado, aceitar pedido
        if (newStatus === 'PAID' && payment.order) {
          await prisma.order.update({
            where: { id: payment.order.id },
            data: {
              paymentStatus: 'PAID',
              status: 'ACCEPTED',
              acceptedAt: new Date(),
            },
          });

          console.log(`Order ${payment.order.orderNumber} marked as PAID and ACCEPTED`);
        }

        res.json({ received: true });
      } catch (error) {
        console.error('Error processing payment webhook:', error);
        res.json({ received: true }); // Mercado Pago espera 200
      }
    }

    // ========================================================================
    // EVENTO DE ASSINATURA (Subscription)
    // ========================================================================

    else if (type === 'subscription') {
      try {
        // TODO: Implementar webhook de assinatura do Mercado Pago
        // Mercado Pago tem um sistema diferente para assinaturas
        // Usar para renovação/cancelamento de planos SaaS

        console.log(`Subscription webhook: ${data.id}`);

        res.json({ received: true });
      } catch (error) {
        console.error('Error processing subscription webhook:', error);
        res.json({ received: true });
      }
    }

    // ========================================================================
    // OUTROS EVENTOS
    // ========================================================================

    else {
      console.log(`Unhandled webhook type: ${type}`);
      res.json({ received: true });
    }
  } catch (error) {
    console.error('Webhook error:', error);
    res.status(500).json({
      error: 'Processing Error',
      message: 'Erro ao processar webhook',
    });
  }
});

// ============================================================================
// HELPER: Obter detalhes do pagamento do Mercado Pago
// ============================================================================

/**
 * Buscar detalhes de um pagamento do Mercado Pago
 */
async function getMercadoPagoPaymentDetails(paymentId: string) {
  try {
    const response = await axios.get(
      `https://api.mercadopago.com/v1/payments/${paymentId}`,
      {
        headers: {
          Authorization: `Bearer ${process.env.MERCADO_PAGO_ACCESS_TOKEN}`,
        },
      }
    );

    return response.data;
  } catch (error) {
    console.error(`Error fetching MP payment ${paymentId}:`, error);
    return null;
  }
}

export default router;
