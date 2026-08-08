import axios, { AxiosInstance } from 'axios';

// ============================================================================
// MERCADO PAGO CONFIG & UTILITIES
// ============================================================================

const MERCADO_PAGO_API_BASE_URL = 'https://api.mercadopago.com/v1';

/**
 * Classe para interagir com API do Mercado Pago
 */
export class MercadoPagoClient {
  private accessToken: string;
  private client: AxiosInstance;

  constructor(accessToken: string) {
    this.accessToken = accessToken;

    this.client = axios.create({
      baseURL: MERCADO_PAGO_API_BASE_URL,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    });
  }

  // ========================================================================
  // PAGAMENTOS
  // ========================================================================

  /**
   * Criar pagamento com token
   */
  async createPayment(paymentData: {
    transaction_amount: number;
    token: string;
    installments: number;
    payment_method_id: string;
    payer: {
      email: string;
      identification?: {
        type: string;
        number: string;
      };
    };
    description: string;
    external_reference: string;
  }) {
    try {
      const response = await this.client.post('/payments', paymentData);
      return response.data;
    } catch (error: any) {
      throw new Error(
        `Error creating payment: ${error.response?.data?.message || error.message}`
      );
    }
  }

  /**
   * Obter detalhes de um pagamento
   */
  async getPayment(paymentId: string) {
    try {
      const response = await this.client.get(`/payments/${paymentId}`);
      return response.data;
    } catch (error: any) {
      throw new Error(
        `Error fetching payment: ${error.response?.data?.message || error.message}`
      );
    }
  }

  /**
   * Cancelar pagamento
   */
  async cancelPayment(paymentId: string) {
    try {
      const response = await this.client.put(`/payments/${paymentId}`, {
        status: 'cancelled',
      });
      return response.data;
    } catch (error: any) {
      throw new Error(
        `Error cancelling payment: ${error.response?.data?.message || error.message}`
      );
    }
  }

  /**
   * Reembolsar pagamento
   */
  async refundPayment(paymentId: string) {
    try {
      const response = await this.client.post(`/payments/${paymentId}/refunds`);
      return response.data;
    } catch (error: any) {
      throw new Error(
        `Error refunding payment: ${error.response?.data?.message || error.message}`
      );
    }
  }

  // ========================================================================
  // PLANOS DE ASSINATURA
  // ========================================================================

  /**
   * Criar plano de assinatura
   */
  async createPlan(planData: {
    id: string;
    auto_recurring: {
      frequency: number;
      frequency_type: string;
      transaction_amount: number;
      currency_id: string;
    };
    back_url?: string;
    reason?: string;
  }) {
    try {
      const response = await this.client.post('/plans', planData);
      return response.data;
    } catch (error: any) {
      throw new Error(
        `Error creating plan: ${error.response?.data?.message || error.message}`
      );
    }
  }

  /**
   * Obter plano
   */
  async getPlan(planId: string) {
    try {
      const response = await this.client.get(`/plans/${planId}`);
      return response.data;
    } catch (error: any) {
      throw new Error(
        `Error fetching plan: ${error.response?.data?.message || error.message}`
      );
    }
  }

  // ========================================================================
  // ASSINATURAS
  // ========================================================================

  /**
   * Criar assinatura
   */
  async createSubscription(subscriptionData: {
    plan_id: string;
    payer: {
      email: string;
    };
    card_token: string;
    reason?: string;
  }) {
    try {
      const response = await this.client.post('/subscriptions', subscriptionData);
      return response.data;
    } catch (error: any) {
      throw new Error(
        `Error creating subscription: ${error.response?.data?.message || error.message}`
      );
    }
  }

  /**
   * Obter assinatura
   */
  async getSubscription(subscriptionId: string) {
    try {
      const response = await this.client.get(`/subscriptions/${subscriptionId}`);
      return response.data;
    } catch (error: any) {
      throw new Error(
        `Error fetching subscription: ${error.response?.data?.message || error.message}`
      );
    }
  }

  /**
   * Cancelar assinatura
   */
  async cancelSubscription(subscriptionId: string) {
    try {
      const response = await this.client.put(`/subscriptions/${subscriptionId}`, {
        status: 'cancelled',
      });
      return response.data;
    } catch (error: any) {
      throw new Error(
        `Error cancelling subscription: ${error.response?.data?.message || error.message}`
      );
    }
  }

  // ========================================================================
  // CUSTOMERS
  // ========================================================================

  /**
   * Criar cliente
   */
  async createCustomer(customerData: {
    email: string;
    first_name?: string;
    last_name?: string;
    phone?: {
      area_code?: string;
      number?: string;
    };
    identification?: {
      type: string;
      number: string;
    };
  }) {
    try {
      const response = await this.client.post('/customers', customerData);
      return response.data;
    } catch (error: any) {
      throw new Error(
        `Error creating customer: ${error.response?.data?.message || error.message}`
      );
    }
  }

  /**
   * Obter cliente
   */
  async getCustomer(customerId: string) {
    try {
      const response = await this.client.get(`/customers/${customerId}`);
      return response.data;
    } catch (error: any) {
      throw new Error(
        `Error fetching customer: ${error.response?.data?.message || error.message}`
      );
    }
  }

  /**
   * Buscar clientes por email
   */
  async searchCustomers(email: string) {
    try {
      const response = await this.client.get(`/customers/search`, {
        params: { email },
      });
      return response.data;
    } catch (error: any) {
      throw new Error(
        `Error searching customers: ${error.response?.data?.message || error.message}`
      );
    }
  }

  // ========================================================================
  // CARTÕES
  // ========================================================================

  /**
   * Criar cartão para cliente
   */
  async createCard(customerId: string, cardData: {
    token: string;
  }) {
    try {
      const response = await this.client.post(
        `/customers/${customerId}/cards`,
        cardData
      );
      return response.data;
    } catch (error: any) {
      throw new Error(
        `Error creating card: ${error.response?.data?.message || error.message}`
      );
    }
  }

  /**
   * Deletar cartão
   */
  async deleteCard(customerId: string, cardId: string) {
    try {
      const response = await this.client.delete(
        `/customers/${customerId}/cards/${cardId}`
      );
      return response.data;
    } catch (error: any) {
      throw new Error(
        `Error deleting card: ${error.response?.data?.message || error.message}`
      );
    }
  }

  // ========================================================================
  // WEBHOOKS
  // ========================================================================

  /**
   * Criar webhook
   */
  async createWebhook(webhookData: {
    url: string;
    events: string[];
  }) {
    try {
      const response = await this.client.post('/notifications/webhooks', webhookData);
      return response.data;
    } catch (error: any) {
      throw new Error(
        `Error creating webhook: ${error.response?.data?.message || error.message}`
      );
    }
  }

  /**
   * Listar webhooks
   */
  async listWebhooks() {
    try {
      const response = await this.client.get('/notifications/webhooks');
      return response.data;
    } catch (error: any) {
      throw new Error(
        `Error listing webhooks: ${error.response?.data?.message || error.message}`
      );
    }
  }

  /**
   * Deletar webhook
   */
  async deleteWebhook(webhookId: string) {
    try {
      const response = await this.client.delete(`/notifications/webhooks/${webhookId}`);
      return response.data;
    } catch (error: any) {
      throw new Error(
        `Error deleting webhook: ${error.response?.data?.message || error.message}`
      );
    }
  }

  // ========================================================================
  // AUTENTICAÇÃO OAUTH
  // ========================================================================

  /**
   * Trocar código de autorização por token de acesso
   */
  static async exchangeCodeForToken(code: string, redirectUri: string) {
    try {
      const response = await axios.post(
        'https://api.mercadopago.com/oauth/token',
        {
          client_id: process.env.MERCADO_PAGO_CLIENT_ID,
          client_secret: process.env.MERCADO_PAGO_CLIENT_SECRET,
          code,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }
      );

      return {
        accessToken: response.data.access_token,
        refreshToken: response.data.refresh_token,
        expiresIn: response.data.expires_in,
      };
    } catch (error: any) {
      throw new Error(
        `Error exchanging code: ${error.response?.data?.message || error.message}`
      );
    }
  }

  /**
   * Renovar token de acesso usando refresh token
   */
  static async refreshAccessToken(refreshToken: string) {
    try {
      const response = await axios.post(
        'https://api.mercadopago.com/oauth/token',
        {
          client_id: process.env.MERCADO_PAGO_CLIENT_ID,
          client_secret: process.env.MERCADO_PAGO_CLIENT_SECRET,
          refresh_token: refreshToken,
          grant_type: 'refresh_token',
        }
      );

      return {
        accessToken: response.data.access_token,
        refreshToken: response.data.refresh_token,
        expiresIn: response.data.expires_in,
      };
    } catch (error: any) {
      throw new Error(
        `Error refreshing token: ${error.response?.data?.message || error.message}`
      );
    }
  }
}

/**
 * Factory para criar cliente Mercado Pago
 */
export function createMercadoPagoClient(accessToken: string) {
  return new MercadoPagoClient(accessToken);
}
