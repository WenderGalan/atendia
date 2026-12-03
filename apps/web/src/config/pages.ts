export const pageIds = ['home', 'inbox', 'knowledge', 'settings', 'account'] as const;

export type Page = (typeof pageIds)[number];

export const pageMeta: Record<Page, { title: string; subtitle: string }> = {
  home: {
    title: 'Início',
    subtitle: 'Acompanhe os atendimentos e chegue rápido ao que precisa.',
  },
  inbox: {
    title: 'Conversas',
    subtitle: 'Acompanhe e responda os atendimentos do WhatsApp.',
  },
  knowledge: {
    title: 'Conhecimento',
    subtitle: 'Informações verificadas usadas nas respostas da IA.',
  },
  settings: {
    title: 'Configurações',
    subtitle: 'Controle a conexão e as regras da automação.',
  },
  account: {
    title: 'Minha conta',
    subtitle: 'Edite seus dados de acesso e a segurança da conta.',
  },
};

export function isPage(value: string): value is Page {
  return pageIds.some((page) => page === value);
}
