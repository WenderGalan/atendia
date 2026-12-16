export type PaymentState =
  | 'awaiting'
  | 'processing'
  | 'paid'
  | 'paid_manual'
  | 'rejected'
  | 'expired'
  | 'refunded'
  | 'partially_refunded'
  | 'charged_back'
  | 'review';

export type PaymentSummary = {
  id: string;
  state: PaymentState;
  label: string;
  providerState?: PaymentState;
  amountCents: number;
  paidAmountCents: number;
  paidAt?: string | null;
  manuallyConfirmed?: boolean;
};

export type PaymentAudit = {
  action: 'manual-confirm' | 'manual-reverse';
  at: string;
  by: string;
  reason: string;
  providerState: string;
  providerVerified: boolean;
};

export type PaymentAttempt = {
  providerPaymentId: string;
  status: string;
  statusDetail: string;
  amountCents: number;
  refundedCents: number;
  currency: string;
  methodId: string;
  paymentTypeId: string;
  dateCreated: string;
  dateApproved: string;
  dateLastUpdated: string;
  eligible: boolean;
  reviewReason: string;
};

export type Payment = PaymentSummary & {
  testEnvironment: boolean;
  orderId: string;
  orderNumber?: number | null;
  chatId: string;
  contactName: string;
  currency: string;
  orderValueCents: number;
  deliveryFeeCents: number;
  deliveryFeeWaived: boolean;
  checkoutUrl: string;
  linkExpiresAt?: string | null;
  linkOpen: boolean;
  createdAt: string;
  stateUpdatedAt?: string | null;
  lastSyncedAt?: string | null;
  linkDeliveryStatus: 'pending' | 'sending' | 'sent' | 'failed' | 'skipped';
  linkDeliveryError?: string;
  customerConfirmationStatus: 'pending' | 'sending' | 'sent' | 'failed' | 'skipped';
  customerConfirmationAt?: string | null;
  customerConfirmationError?: string;
  manualResolution?: {
    active: boolean;
    reason: string;
    createdAt: string;
    providerState: string;
    providerVerified: boolean;
  } | null;
  manualAudit: PaymentAudit[];
  attempts: PaymentAttempt[];
};
