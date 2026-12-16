import {
  Bell,
  Bot,
  CreditCard,
  Hand,
  MessageCircle,
  Package,
  Paintbrush,
  Sparkles,
  Truck,
} from 'lucide-vue-next';

export const settingsSections = [
  {
    id: 'connection',
    label: 'Conexão',
    description: 'WhatsApp, QR Code e sessão',
    icon: MessageCircle,
  },
  {
    id: 'automation',
    label: 'Automação',
    description: 'Respostas automáticas e regras',
    icon: Bot,
  },
  {
    id: 'orders',
    label: 'Pedidos',
    description: 'Mensagens e captura de pedidos',
    icon: Package,
  },
  {
    id: 'delivery',
    label: 'Entrega',
    description: 'Uber Direct, cotação e endereço',
    icon: Truck,
  },
  {
    id: 'payment',
    label: 'Pagamento',
    description: 'Mercado Pago e cobrança pelo Checkout Pro',
    icon: CreditCard,
  },
  {
    id: 'ai',
    label: 'IA',
    description: 'Modelo, histórico e temperatura',
    icon: Sparkles,
  },
  {
    id: 'human',
    label: 'Humano',
    description: 'Horários e transição de atendimento',
    icon: Hand,
  },
  {
    id: 'notifications',
    label: 'Notificações',
    description: 'Avisos da equipe e mensagens automáticas',
    icon: Bell,
  },
  {
    id: 'appearance',
    label: 'Aparência',
    description: 'Tema e personalização',
    icon: Paintbrush,
  },
] as const;

export type SettingsSection = (typeof settingsSections)[number]['id'];

export function settingsSectionLabel(section: SettingsSection) {
  return settingsSections.find((item) => item.id === section)?.label || 'Configurações';
}
