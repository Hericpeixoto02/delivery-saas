import sgMail from '@sendgrid/mail';

export function createSendGridClient(apiKey: string) {
  if (!apiKey) {
    return {
      sendEmail: async () => {
        throw new Error('SENDGRID_API_KEY não configurado');
      },
    };
  }

  sgMail.setApiKey(apiKey);

  return {
    sendEmail: async ({ to, subject, text, html, templateId, data }: { to: string; subject: string; text?: string; html?: string; templateId?: string; data?: any }) => {
      const msg: any = {
        to,
        from: process.env.SENDGRID_FROM_EMAIL || 'no-reply@seu-app.com',
        subject,
      };

      if (templateId) {
        msg.templateId = templateId;
        msg.dynamic_template_data = data || {};
      } else {
        msg.text = text;
        msg.html = html;
      }

      try {
        const res = await sgMail.send(msg);
        return { success: true, response: res };
      } catch (error: any) {
        console.error('SendGrid send error:', error?.response?.body || error.message);
        return { success: false, error: error?.response?.body || error.message };
      }
    },
  };
}
