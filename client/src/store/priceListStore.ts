import { create } from 'zustand';
import { isEmptyList, readPriceList, writePriceList, type PriceList } from '../components/Proposal/priceList';
import { useProposalStore } from './proposalStore';

/**
 * 027 R1 — "My prices" in this browser. Every edit is written to local
 * settings and copied into the open proposal's draft (`priceList`), so the
 * project carries the prices it was quoted with when it is saved.
 */
interface PriceListState {
  list: PriceList;
  /** False when the browser refused to store it (private mode, quota) */
  stored: boolean;
  set: (list: PriceList) => void;
}

export const usePriceListStore = create<PriceListState>()((set) => ({
  list: readPriceList(),
  stored: true,
  set: (list) => {
    const stored = writePriceList(list);
    set({ list, stored });
    useProposalStore.getState().patch({ priceList: isEmptyList(list) ? undefined : list });
  },
}));

/**
 * The list to price with: this browser's, or — on a browser with none — the
 * one the open project was priced with (AC-1.3).
 */
export function effectiveList(): PriceList | null {
  const own = usePriceListStore.getState().list;
  if (!isEmptyList(own)) return own;
  const project = useProposalStore.getState().priceList;
  return project && !isEmptyList(project) ? project : null;
}
