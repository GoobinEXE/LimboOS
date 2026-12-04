import React, { useId } from 'react';

/**
 * Logotipo do Docintosh, o computador de paródia do jogo: pirulito em silhueta
 * chapada, com a espiral recortada e uma mordida à direita.
 */
export default function DoceIcon({ size = 16, className }: { size?: number; className?: string }) {
  const maskId = `doce-${useId().replace(/:/g, '')}`;
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="48">
        <circle cx="23" cy="18" r="16" fill="#fff" />
        <path
          d="M23 18 a3 3 0 0 1 6 0 a6 6 0 0 1 -12 0 a9 9 0 0 1 18 0 a12 12 0 0 1 -24 0"
          fill="none"
          stroke="#000"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <circle cx="40" cy="14" r="7" fill="#000" />
      </mask>
      <rect width="48" height="48" fill="currentColor" mask={`url(#${maskId})`} />
      <path d="M23 36 V45.5" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" />
    </svg>
  );
}
