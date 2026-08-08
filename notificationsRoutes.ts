import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authMiddleware, requireRoles } from './authMiddleware';
import { tenantMiddleware, validateTenantIdMiddleware, filterByTenant } from './tenantMiddleware';
import { createSendGridClient } from './sendgridClient';
import { z } from 'zod';

const router = Router();
const prisma = new PrismaClient();
const sendgrid = createSendGridClient(process.env.SENDGRID_API_KEY || '');

// ============================================================================
// Schemas
// ============================================================================

const SendEmailSchema = z.object({
  to: z.string().email(),
  subject: z.string().min(1),
  text: z.string().optional(),
  html: z.string().optional(),
  templateId: z.string().optional(),
  data: z.any().optional(),
});

const CreateNotificationSchema = z.object({
  type: z.enum(['EMAIL', 'SMS', 'PUSH']),
  title: z.string().min(1),
  body: z.string().min(1),
  toUserId: z.string().optional(),
  toStoreId: z.string().optional(),
  metadata: z.any().optional(),
});

// ============================================================================
// Enviar email (utilitário rápido, usado para testes)
// ============================================================================

/**
 * POST /notifications/email/send
 * Envia um email simples via SendGrid (requer SENDGRID_API_KEY)
 */
router.post('/email/send', authMiddleware, async (req: Request, res: Response) => {
  try {
    const body = SendEmailSchema.parse(req.body);

    if (!process.env.SENDGRID_API_KEY) {
      res.status(500).json({ error: 'Configuration Error', message: 'SENDGRID_API_KEY não configurado' });
      return;
    }

    const result = await sendgrid.sendEmail({
      to: body.to,
      subject: body.subject,
      text: body.text,
      html: body.html,
      templateId: body.templateId,
      data: body.data,
    });

    res.json({ message: 'Email enviado (request queued)', result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation error', details: error.errors });
      return;
    }

    console.error('Send email error:', error);
    res.status(500).json({ error: 'Internal Server Error', message: 'Erro ao enviar email' });
  }
});

// ============================================================================
// Criar notificação (gravada no banco e dispatch para canal apropriado)
// ============================================================================

/**
 * POST /notifications
 * Cria uma notificação (EMAIL, SMS, PUSH)
 */
router.post('/', authMiddleware, tenantMiddleware, async (req: Request, res: Response) => {
  try {
    const body = CreateNotificationSchema.parse(req.body);

    // Garantir que pelo menos um destinatário seja definido
    if (!body.toUserId && !body.toStoreId) {
      res.status(400).json({ error: 'Bad Request', message: 'toUserId ou toStoreId é obrigatório' });
      return;
    }

    // Criar registro de notificação
    const notification = await prisma.notification.create({
      data: {
        type: body.type,
        title: body.title,
        body: body.body,
        toUserId: body.toUserId || null,
        toStoreId: body.toStoreId || null,
        metadata: body.metadata || {},
        isRead: false,
      },
    });

    // Dispatch por tipo (simplificado)
    if (body.type === 'EMAIL' && body.toUserId) {
      // Buscar usuário
      const user = await prisma.user.findUnique({ where: { id: body.toUserId } });
      if (user && user.email) {
        await sendgrid.sendEmail({ to: user.email, subject: body.title, text: body.body, html: `<p>${body.body}</p>` });
      }
    }

    // TODO: integrar provedores SMS (Twilio), WhatsApp, Push (FCM/APNs)

    res.status(201).json({ message: 'Notificação criada', notification });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation error', details: error.errors });
      return;
    }

    console.error('Create notification error:', error);
    res.status(500).json({ error: 'Internal Server Error', message: 'Erro ao criar notificação' });
  }
});

// ============================================================================
// Listar notificações por usuário
// ============================================================================

/**
 * GET /users/:userId/notifications
 * Listar notificações de um usuário (somente o próprio usuário ou admin)
 */
router.get('/users/:userId', authMiddleware, async (req: Request, res: Response) => {
  try {
    const { page = '1', pageSize = '20' } = req.query;
    const userId = req.params.userId;

    // Permissão: usuário pode ver suas notificações, admin pode ver qualquer
    if (req.user?.sub !== userId && req.user?.role !== 'SUPER_ADMIN' && req.user?.role !== 'STORE_ADMIN') {
      res.status(403).json({ error: 'Forbidden', message: 'Sem permissão para ver estas notificações' });
      return;
    }

    const skip = (parseInt(page as string) - 1) * parseInt(pageSize as string);
    const take = parseInt(pageSize as string);

    const [items, total] = await Promise.all([
      prisma.notification.findMany({ where: { toUserId: userId }, orderBy: { createdAt: 'desc' }, skip, take }),
      prisma.notification.count({ where: { toUserId: userId } }),
    ]);

    res.json({ message: 'Notificações listadas', notifications: items, pagination: { page: parseInt(page as string), pageSize: take, total } });
  } catch (error) {
    console.error('List user notifications error:', error);
    res.status(500).json({ error: 'Internal Server Error', message: 'Erro ao listar notificações' });
  }
});

// ============================================================================
// Listar notificações por loja (admin)
// ============================================================================

/**
 * GET /stores/:storeId/notifications
 * Listar notificações de uma loja (store admin)
 */
router.get('/stores/:storeId', authMiddleware, tenantMiddleware, validateTenantIdMiddleware, async (req: Request, res: Response) => {
  try {
    const { page = '1', pageSize = '20' } = req.query;
    const skip = (parseInt(page as string) - 1) * parseInt(pageSize as string);
    const take = parseInt(pageSize as string);

    const where: any = filterByTenant(req.storeId!);

    const [items, total] = await Promise.all([
      prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
      prisma.notification.count({ where }),
    ]);

    res.json({ message: 'Notificações listadas', notifications: items, pagination: { page: parseInt(page as string), pageSize: take, total } });
  } catch (error) {
    console.error('List store notifications error:', error);
    res.status(500).json({ error: 'Internal Server Error', message: 'Erro ao listar notificações' });
  }
});

// ============================================================================
// Marcar como lida
// ============================================================================

/**
 * PATCH /notifications/:id/read
 * Marcar notificação como lida
 */
router.patch('/:id/read', authMiddleware, async (req: Request, res: Response) => {
  try {
    const notification = await prisma.notification.findUnique({ where: { id: req.params.id } });
    if (!notification) {
      res.status(404).json({ error: 'Not Found', message: 'Notificação não encontrada' });
      return;
    }

    // Permissão: apenas destinatário ou admin
    if (notification.toUserId && req.user?.sub !== notification.toUserId && req.user?.role !== 'SUPER_ADMIN' && req.user?.role !== 'STORE_ADMIN') {
      res.status(403).json({ error: 'Forbidden', message: 'Sem permissão' });
      return;
    }

    const updated = await prisma.notification.update({ where: { id: req.params.id }, data: { isRead: true } });
    res.json({ message: 'Notificação marcada como lida', notification: updated });
  } catch (error) {
    console.error('Mark notification read error:', error);
    res.status(500).json({ error: 'Internal Server Error', message: 'Erro ao marcar notificação' });
  }
});

export default router;
