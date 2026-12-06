import { AsyncLocalStorage } from 'node:async_hooks';

/** Per-request data that cross-cutting services (audit, logging) read implicitly. */
export interface RequestContextStore {
  requestId: string;
  ip?: string;
  userAgent?: string;
}

const storage = new AsyncLocalStorage<RequestContextStore>();

export const RequestContext = {
  run<T>(store: RequestContextStore, fn: () => T): T {
    return storage.run(store, fn);
  },
  get(): RequestContextStore | undefined {
    return storage.getStore();
  },
};
