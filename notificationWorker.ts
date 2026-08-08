import { PrismaClient } from '@prisma/client';
import { sendSms, sendWhatsapp } from './twilioClient';
import { createSendGridClient } from './sendgridClient';

const prisma = new PrismaClient();
const sendgrid = createSendGridClient(process.env.SENDGRID_API_KEY || '');

// Simple polling worker that runs every N seconds and dispatches unsent notifications
const POLL_INTERVAL_MS = parseInt(process.env.NOTIFICATION_POLL_INTERVAL_MS || '5000', 10);

async function processPending() {
  try {
    // Buscar notificações não enviadas (simplified criteria)
    const pending = await prisma.notification.findMany({
      where: {
        sentViaEmail: false,
        OR: [
          { sentViaWhatsapp: false },
          { sentViaPush: false },
        ],
      },
      take: 50,
    });

    if (!pending.length) return;

    for (const notif of pending) {
      try {
        // Send via email if user has email
        if (!notif.sentViaEmail && notif.userId) {
          const user = await prisma.user.findUnique({ where: { id: notif.userId } });
          if (user && user.email) {
            await sendgrid.sendEmail({ to: user.email, subject: notif.title, text: notif.message, html: `<p>${notif.message}</p>` });
            await prisma.notification.update({ where: { id: notif.id }, data: { sentViaEmail: true } });
          }
        }

        // Send via WhatsApp if store has whatsapp and user phone
        if (!notif.sentViaWhatsapp && notif.storeId && notif.userId) {
          const store = await prisma.store.findUnique({ where: { id: notif.storeId } });
          const user = await prisma.user.findUnique({ where: { id: notif.userId } });
          if (store && store.whatsapp && user && user.phone) {
            await sendWhatsapp(user.phone, notif.message);
            await prisma.notification.update({ where: { id: notif.id }, data: { sentViaWhatsapp: true } });
          }
        }

        // TODO: Push notifications via FCM/APNs
      } catch (err) {
        console.error('Error processing notification', notif.id, err);
      }
    }
  } catch (err) {
    console.error('Notification worker error:', err);
  }
}

export function startWorker() {
  console.log('Starting notification worker, polling every', POLL_INTERVAL_MS, 'ms');
  setInterval(processPending, POLL_INTERVAL_MS);
}

// If started directly, run
if (require.main === module) {
  startWorker();
}
