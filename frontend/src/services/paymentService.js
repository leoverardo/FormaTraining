import api from './api';

export const paymentService = {
  getBillingOptions: (planId) => api.get(`/payments/plans/${planId}/billing-options`),
  // Só existe com Billing:CouponsEnabled=true (senão a API responde 404).
  validateCoupon: (data) => api.post('/payments/subscriptions/validate-coupon', data),
  createCheckout: (data) => api.post('/payments/subscriptions/checkout', data),
};
