/**
 * Cadastro por e-mail em andamento. O aceite dos termos vem do formulário e é gravado
 * logo depois de criar a conta; enquanto isso a porteira (LegalConsentGate) não pede
 * o aceite de novo para a conta recém-criada.
 */
let signupInFlight = 0;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

export function beginSignupConsent(): void {
  signupInFlight += 1;
  emit();
}

export function endSignupConsent(): void {
  signupInFlight = Math.max(0, signupInFlight - 1);
  emit();
}

export function isSignupInFlight(): boolean {
  return signupInFlight > 0;
}

export function subscribeSignupConsent(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
