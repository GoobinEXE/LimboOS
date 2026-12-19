import React from 'react';

/**
 * Barra de ação presa ao pé da área rolável: no celular fica logo acima da
 * `AdminTabBar`, que já cuida da área segura. As margens negativas cobrem o
 * respiro do `<main>` para o conteúdo não aparecer por baixo.
 */
export default function TableActionBar({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div
      role="toolbar"
      aria-label={label}
      className="sticky -bottom-6 z-20 -mx-4 bg-surface-container-low px-4 pb-3 pt-2.5 shadow-hairline sm:mx-0 sm:rounded-t-panel sm:shadow-panel"
    >
      {children}
    </div>
  );
}
