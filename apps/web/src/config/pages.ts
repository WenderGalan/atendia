export const pageIds = ['home', 'inbox', 'knowledge', 'categories', 'settings'] as const;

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
  categories: {
    title: 'Categorias',
    subtitle: 'Organize os assuntos da base de conhecimento.',
  },
  settings: {
    title: 'Configurações',
    subtitle: 'Controle a conexão e as regras da automação.',
  },
};

export function isPage(value: string): value is Page {
  return pageIds.some((page) => page === value);
}
