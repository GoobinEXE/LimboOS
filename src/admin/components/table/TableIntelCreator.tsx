import React, { useEffect, useRef } from 'react';
import type { Campaign } from '../../../data/campaigns';
import { useIntelCatalog } from '../../hooks/useIntelCatalog';
import IntelEditorHost from '../intel/IntelEditorHost';

/**
 * Editor de documento aberto da mesa, já na missão ativa. Só monta quando o
 * mestre pede o primeiro, porque `useIntelCatalog` assina a biblioteca inteira.
 * Cada `openKey` novo abre um documento em branco.
 */
export default function TableIntelCreator({
  openKey,
  campaignId,
  campaigns,
  onCreated,
}: {
  openKey: number;
  campaignId?: string;
  campaigns: Campaign[];
  onCreated: () => void;
}) {
  const intel = useIntelCatalog({ campaignScope: campaignId ?? 'all' });
  const { handleNewItem, feedback, showEditor } = intel;
  const openRef = useRef(handleNewItem);
  openRef.current = handleNewItem;
  const creatingRef = useRef(false);
  const onCreatedRef = useRef(onCreated);
  onCreatedRef.current = onCreated;

  useEffect(() => {
    creatingRef.current = true;
    openRef.current(campaignId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey]);

  useEffect(() => {
    if (!creatingRef.current || showEditor || feedback?.type !== 'success') return;
    creatingRef.current = false;
    onCreatedRef.current();
  }, [feedback, showEditor]);

  return (
    <>
      {intel.modal}
      <IntelEditorHost intel={intel} campaigns={campaigns} toastFeedback />
    </>
  );
}
