import { createContext, useContext } from 'react';
import type { Actions, AppState } from './types';

export interface AppCtx {
  state: AppState;
  actions: Actions;
}

export const AppContext = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside a provider');
  return ctx;
}
