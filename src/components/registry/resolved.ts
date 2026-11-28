import { createContext, useContext } from 'react';

/** True inside a card whose ask is already answered/expired: its decision buttons are not rendered at all. */
export const ResolvedContext = createContext(false);
export const useCardResolved = () => useContext(ResolvedContext);
