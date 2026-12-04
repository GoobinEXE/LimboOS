import i18n from '../../i18n';

/** Tradução do namespace `admin` para código fora de componente (constantes, serviços, paleta). */
export function adminT(key: string, opts?: Record<string, unknown>): string {
  return i18n.t(key, { ns: 'admin', ...opts });
}
