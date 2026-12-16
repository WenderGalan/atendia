import type { Component } from 'vue';
import { Copy, FileSearch, Pencil, RefreshCw, Send, Trash2, Undo2 } from 'lucide-vue-next';
import type { Payment } from '@/types/payments';
import type { ActionSheetItem } from '@/types/ui';

export type PaymentAction =
  | 'copy-link'
  | 'resend-link'
  | 'reissue'
  | 'resend-confirmation'
  | 'recheck'
  | 'manual'
  | 'reverse'
  | 'delete'
  | 'details';

export function paymentSettled(payment: Payment) {
  return ['paid', 'paid_manual'].includes(payment.state);
}

function paymentNeedsReview(payment: Payment) {
  return ['review', 'refunded', 'partially_refunded', 'charged_back'].includes(payment.state);
}

export function paymentCanCopy(payment: Payment) {
  return payment.linkOpen && !paymentSettled(payment) && !!payment.checkoutUrl;
}

function paymentCanReissue(payment: Payment) {
  return (
    !paymentSettled(payment) &&
    !payment.manualResolution?.active &&
    !payment.linkOpen &&
    !paymentNeedsReview(payment)
  );
}

function paymentCanConfirmManually(payment: Payment) {
  return (
    !paymentSettled(payment) && !payment.manualResolution?.active && !paymentNeedsReview(payment)
  );
}

export function paymentCanDelete(payment: Payment) {
  return (
    ['awaiting', 'rejected', 'expired'].includes(payment.state) ||
    (payment.testEnvironment && ['paid', 'paid_manual'].includes(payment.state))
  );
}

export function paymentPrimaryAction(payment: Payment): {
  key: PaymentAction;
  label: string;
  icon: Component;
} {
  if (paymentCanCopy(payment)) return { key: 'copy-link', label: 'Copiar link', icon: Copy };
  if (paymentCanReissue(payment))
    return { key: 'reissue', label: 'Gerar novo link', icon: RefreshCw };
  if (paymentSettled(payment))
    return { key: 'resend-confirmation', label: 'Reenviar confirmação', icon: Send };
  return { key: 'recheck', label: 'Verificar agora', icon: RefreshCw };
}

export function paymentMenuItems(
  payment: Payment,
  options: { expanded: boolean; busy: boolean },
): ActionSheetItem[] {
  const primary = paymentPrimaryAction(payment).key;
  const menuItems: ActionSheetItem[] = [];
  if (paymentCanCopy(payment)) {
    if (primary !== 'copy-link')
      menuItems.push({
        key: 'copy-link',
        label: 'Copiar link',
        icon: Copy,
        disabled: options.busy,
      });
    menuItems.push({
      key: 'resend-link',
      label: 'Reenviar link',
      icon: Send,
      disabled: options.busy,
    });
  }
  if (paymentCanReissue(payment) && primary !== 'reissue')
    menuItems.push({
      key: 'reissue',
      label: 'Gerar novo link',
      icon: RefreshCw,
      disabled: options.busy,
    });
  if (paymentSettled(payment) && primary !== 'resend-confirmation')
    menuItems.push({
      key: 'resend-confirmation',
      label: 'Reenviar confirmação',
      icon: Send,
      disabled: options.busy,
    });
  if (primary !== 'recheck')
    menuItems.push({
      key: 'recheck',
      label: 'Verificar agora',
      icon: RefreshCw,
      disabled: options.busy,
    });
  if (paymentCanConfirmManually(payment))
    menuItems.push({
      key: 'manual',
      label: 'Confirmar manualmente',
      icon: Pencil,
      disabled: options.busy,
    });
  if (payment.manualResolution?.active)
    menuItems.push({
      key: 'reverse',
      label: 'Desfazer confirmação manual',
      icon: Undo2,
      disabled: options.busy,
      danger: true,
    });
  menuItems.push({
    key: 'details',
    label: options.expanded ? 'Ocultar detalhes' : 'Ver detalhes',
    icon: FileSearch,
  });
  if (paymentCanDelete(payment))
    menuItems.push({
      key: 'delete',
      label: 'Excluir cobrança',
      icon: Trash2,
      disabled: options.busy,
      danger: true,
    });
  return menuItems;
}
