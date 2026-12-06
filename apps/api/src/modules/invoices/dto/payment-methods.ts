import type { PaymentMethod } from '@prisma/client';

export const PAYMENT_METHODS = ['upi', 'bank_transfer', 'card', 'cash', 'cheque', 'razorpay', 'other'] as const satisfies readonly PaymentMethod[];
