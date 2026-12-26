import { createContext, useContext } from 'react';
import type { PlayerDeviceType } from '../../data/campaigns';

/**
 * Aparelho do jogador para o que abre por cima dele. Fica fora de PlayerProviders porque o
 * leitor também aparece no console do mestre, que não carrega a árvore do jogador.
 */
export const PlayerDeviceContext = createContext<PlayerDeviceType | null>(null);

export const useOptionalPlayerDevice = () => useContext(PlayerDeviceContext);
