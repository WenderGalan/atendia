export const pageIds = ['home', 'inbox', 'knowledge', 'categories', 'settings'] as const;

export type Page = (typeof pageIds)[number];

export function isPage(value: string): value is Page {
  return pageIds.some((page) => page === value);
}
