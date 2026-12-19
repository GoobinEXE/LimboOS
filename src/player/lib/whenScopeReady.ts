import { getTenantScope, onTenantScopeChange } from '../../lib/tenantScope';

/**
 * Roda `start` assim que a pasta da sessão for `wsId` e devolve quem desfaz. A
 * sincronização derruba a pasta por instantes ao reassinar (PlayerSyncService.stopAll);
 * assinar nesse intervalo lançaria NoTenantScopeError.
 */
export function whenScopeReady(wsId: string, start: () => () => void): () => void {
  let stop: (() => void) | null = null;
  const tryStart = () => {
    if (stop || getTenantScope()?.wsId !== wsId) return;
    stop = start();
  };
  const offScope = onTenantScopeChange(tryStart);
  tryStart();
  return () => {
    offScope();
    stop?.();
  };
}
