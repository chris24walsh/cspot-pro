import { useEffect, useRef, useSyncExternalStore } from 'react';

type Listening = { url: string; label: string; enabled: boolean };
let listening: Listening = { url: '', label: '', enabled: false };
const listeners = new Set<() => void>();
const priorities = new Set<symbol>();
let priorityActive = false;
const notify = () => listeners.forEach(listener => listener());
export const setMixerListening = (patch: Partial<Listening>) => { listening = { ...listening, ...patch }; notify(); };
export const useMixerListening = () => useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => listening);
export const useMixerAudioPriority = () => useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => priorityActive);
export function usePriorityAudio(active: boolean) {
  const key = useRef(Symbol());
  useEffect(() => {
    if (active) priorities.add(key.current);
    priorityActive = priorities.size > 0; notify();
    return () => { priorities.delete(key.current); priorityActive = priorities.size > 0; notify(); };
  }, [active]);
}
