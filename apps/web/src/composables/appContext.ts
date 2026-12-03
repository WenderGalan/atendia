import { inject, type InjectionKey } from 'vue';
import type { AppController } from '@/composables/useAppController';

export const appContextKey: InjectionKey<AppController> = Symbol('appContext');

export function useAppContext(): AppController {
  const context = inject(appContextKey);
  if (!context) throw new Error('App context is unavailable');
  return context;
}
