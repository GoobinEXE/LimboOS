import { EVIDENCE_INTEL_FOR_ADMIN } from '../../data/intel_registry';
import type { IntelBase } from '../../services/IntelEngine';

/** Conquistas e o conteúdo embutido dos mini-apps ficam com quem achou; o servidor recusa os dois. */
export function isTransferable(intel: IntelBase): boolean {
  return intel.type !== 'META' && !EVIDENCE_INTEL_FOR_ADMIN.some((item) => item.id === intel.id);
}
