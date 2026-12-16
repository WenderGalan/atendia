export const pageIds = [
  'home',
  'results',
  'inbox',
  'orders',
  'deliveries',
  'payments',
  'knowledge',
  'settings',
  'account',
] as const;

export type Page = (typeof pageIds)[number];

export const pageMeta: Record<Page, { title: string; subtitle: string }> = {
  home: {
    title: 'Início',
    subtitle: 'O que precisa de atenção agora.',
  },
  results: {
    title: 'Resultados',
    subtitle: 'Atendimentos, pedidos e entregas.',
  },
  inbox: {
    title: 'Conversas',
    subtitle: 'Acompanhe e responda o WhatsApp.',
  },
  orders: {
    title: 'Pedidos',
    subtitle: 'Acompanhe e confirme os pedidos da IA.',
  },
  deliveries: {
    title: 'Entregas',
    subtitle: 'Cotações, entregas de pedidos e avulsas.',
  },
  payments: {
    title: 'Pagamentos',
    subtitle: 'Cobranças dos pedidos e confirmação pelo Mercado Pago.',
  },
  knowledge: {
    title: 'Conhecimento',
    subtitle: 'Informações verificadas usadas pela IA.',
  },
  settings: {
    title: 'Configurações',
    subtitle: 'Controle a conexão e a automação.',
  },
  account: {
    title: 'Minha conta',
    subtitle: 'Edite seus dados e a segurança da conta.',
  },
};

export function isPage(value: string): value is Page {
  return pageIds.some((page) => page === value);
}
