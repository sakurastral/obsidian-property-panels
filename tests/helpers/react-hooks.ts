// Synchronous hook driver for component interaction tests without a browser DOM.
interface Slot { value: unknown; dependencies?: readonly unknown[]; cleanup?: () => void }
let slots: Slot[] = [];
let position = 0;
let effects: Array<() => void> = [];
export function resetHooks(): void { slots.forEach(slot => slot.cleanup?.()); slots = []; position = 0; effects = []; }
export function beginRender(): void { position = 0; effects = []; }
export function flushEffects(): void { effects.forEach(effect => effect()); effects = []; }
export function useState<T>(initial: T | (() => T)): [T, (value: T | ((previous: T) => T)) => void] {
  const index = position++;
  const slot = slots[index] ??= { value: typeof initial === "function" ? (initial as () => T)() : initial };
  return [slot.value as T, value => { slot.value = typeof value === "function" ? (value as (previous: T) => T)(slot.value as T) : value; }];
}
export function useRef<T>(initial: T): { current: T } { return useState({ current: initial })[0]; }
const unchanged = (a: readonly unknown[] | undefined, b: readonly unknown[] | undefined) => !!a && !!b && a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
export function useEffect(effect: () => void | (() => void), dependencies?: readonly unknown[]): void {
  const index = position++, previous = slots[index];
  if (previous && unchanged(previous.dependencies, dependencies)) return;
  const slot: Slot = { value: undefined, ...(dependencies ? { dependencies } : {}) };
  slots[index] = slot;
  effects.push(() => { previous?.cleanup?.(); const cleanup = effect(); if (cleanup) slot.cleanup = cleanup; });
}
export const useLayoutEffect = useEffect;
export function useMemo<T>(factory: () => T, dependencies: readonly unknown[]): T {
  const index = position++, previous = slots[index];
  if (previous && unchanged(previous.dependencies, dependencies)) return previous.value as T;
  const value = factory(); slots[index] = { value, dependencies }; return value;
}
export function useCallback<T>(callback: T, dependencies: readonly unknown[]): T { return useMemo(() => callback, dependencies); }
export function useId(): string { return "test-id"; }
