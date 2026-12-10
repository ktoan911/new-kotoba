import type { RegisterSWOptions } from 'virtual:pwa-register'

/** Stands in for vite-plugin-pwa's virtual module, which only exists in Vite builds (see vitest.config.ts). */
export function registerSW(options: RegisterSWOptions = {}): (reloadPage?: boolean) => Promise<void> {
  void options
  return async () => {}
}
