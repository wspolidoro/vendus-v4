import { useCallback, useEffect, useState } from 'react';
import type { SellerPipelineFilters } from '@/hooks/useSellerPipeline';

export type PipelineView = 'kanban' | 'list' | 'table';

export interface PipelineSessionState {
  filters: SellerPipelineFilters;
  view: PipelineView;
  activeStageIndex: number;
}

const keyFor = (productId: string) => `seller:pipeline:${productId}`;

function reviveFilters(value: Partial<SellerPipelineFilters> | undefined, fallback: SellerPipelineFilters): SellerPipelineFilters {
  if (!value) return fallback;
  return {
    ...fallback,
    ...value,
    dateFrom: value.dateFrom ? new Date(value.dateFrom) : null,
    dateTo: value.dateTo ? new Date(value.dateTo) : null,
  };
}

export function loadPipelineSession(productId: string, fallback: SellerPipelineFilters): PipelineSessionState {
  try {
    const raw = sessionStorage.getItem(keyFor(productId));
    if (!raw) return { filters: fallback, view: 'kanban', activeStageIndex: 0 };
    const parsed = JSON.parse(raw) as Partial<PipelineSessionState>;
    return {
      filters: reviveFilters(parsed.filters, fallback),
      view: parsed.view === 'list' || parsed.view === 'table' ? parsed.view : 'kanban',
      activeStageIndex: typeof parsed.activeStageIndex === 'number' ? parsed.activeStageIndex : 0,
    };
  } catch {
    return { filters: fallback, view: 'kanban', activeStageIndex: 0 };
  }
}

export function usePipelineViewSession(productId: string) {
  const [view, setViewState] = useState<PipelineView>(() => loadPipelineSession(productId, {} as SellerPipelineFilters).view);
  const [activeStageIndex, setActiveStageIndexState] = useState(() => loadPipelineSession(productId, {} as SellerPipelineFilters).activeStageIndex);

  const patch = useCallback((next: Partial<PipelineSessionState>) => {
    try {
      const current = JSON.parse(sessionStorage.getItem(keyFor(productId)) || '{}');
      sessionStorage.setItem(keyFor(productId), JSON.stringify({ ...current, ...next }));
    } catch { /* storage unavailable */ }
  }, [productId]);

  const setView = useCallback((next: PipelineView) => { setViewState(next); patch({ view: next }); }, [patch]);
  const setActiveStageIndex = useCallback((next: number) => { setActiveStageIndexState(next); patch({ activeStageIndex: next }); }, [patch]);

  useEffect(() => {
    const saved = loadPipelineSession(productId, {} as SellerPipelineFilters);
    setViewState(saved.view);
    setActiveStageIndexState(saved.activeStageIndex);
  }, [productId]);

  return { view, setView, activeStageIndex, setActiveStageIndex };
}

export function savePipelineScroll(productId: string, horizontal: number, vertical: number) {
  try { sessionStorage.setItem(`${keyFor(productId)}:scroll`, JSON.stringify({ horizontal, vertical })); } catch { /* noop */ }
}

export function restorePipelineScroll(productId: string): { horizontal: number; vertical: number } | null {
  try { return JSON.parse(sessionStorage.getItem(`${keyFor(productId)}:scroll`) || 'null'); } catch { return null; }
}
