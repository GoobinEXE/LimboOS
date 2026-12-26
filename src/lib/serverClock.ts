/**
 * Relógio do servidor visto daqui. A presença vence por tempo, e o carimbo dela é do
 * servidor: um computador adiantado em três minutos veria a mesa inteira fora do ar.
 */

/** Abaixo disso a diferença é só atraso de rede. */
const NOISE_MS = 10_000;

let offset: number | null = null;

/** Registra um carimbo recém-gravado. Vale a menor diferença, a que teve menos atraso. */
export function observeServerTime(serverMs: number): void {
  const sample = Date.now() - serverMs;
  offset = offset === null ? sample : Math.min(offset, sample);
}

/** Converte um instante deste aparelho para o relógio do servidor. */
export function toServerTime(localMs: number): number {
  return offset === null || Math.abs(offset) < NOISE_MS ? localMs : localMs - offset;
}
