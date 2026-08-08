import axios from 'axios';

/**
 * Simple Twilio client wrapper for SMS and WhatsApp
 * Requires:
 * - TWILIO_ACCOUNT_SID
 * - TWILIO_AUTH_TOKEN
 * - TWILIO_PHONE_NUMBER (from)
 * - TWILIO_WHATSAPP_NUMBER (from) e.g. 'whatsapp:+1415...'
 */

const accountSid = process.env.TWILIO_ACCOUNT_SID || '';
const authToken = process.env.TWILIO_AUTH_TOKEN || '';
const fromNumber = process.env.TWILIO_PHONE_NUMBER || '';
const whatsappFrom = process.env.TWILIO_WHATSAPP_NUMBER || '';

function buildAuthHeader() {
  const token = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
  return `Basic ${token}`;
}

export async function sendSms(to: string, body: string) {
  if (!accountSid || !authToken || !fromNumber) {
    throw new Error('Twilio not configured. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER');
  }

  const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
  const payload = new URLSearchParams();
  payload.append('From', fromNumber);
  payload.append('To', to);
  payload.append('Body', body);

  try {
    const res = await axios.post(url, payload.toString(), {
      headers: {
        Authorization: buildAuthHeader(),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    });

    return { success: true, data: res.data };
  } catch (err: any) {
    console.error('Twilio SMS error:', err.response?.data || err.message);
    return { success: false, error: err.response?.data || err.message };
  }
}

export async function sendWhatsapp(to: string, body: string) {
  if (!accountSid || !authToken || !whatsappFrom) {
    throw new Error('Twilio WhatsApp not configured. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_NUMBER');
  }

  // Twilio WhatsApp uses the same Messages API with whatsapp: prefix
  const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
  const payload = new URLSearchParams();
  payload.append('From', whatsappFrom);
  payload.append('To', `whatsapp:${to}`);
  payload.append('Body', body);

  try {
    const res = await axios.post(url, payload.toString(), {
      headers: {
        Authorization: buildAuthHeader(),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    });

    return { success: true, data: res.data };
  } catch (err: any) {
    console.error('Twilio WhatsApp error:', err.response?.data || err.message);
    return { success: false, error: err.response?.data || err.message };
  }
}
