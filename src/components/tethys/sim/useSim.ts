import { useEffect, useRef, useState } from 'preact/hooks';
import { sim, type State } from './engine';

/** The shared simulation's state, re-rendered on every change while mounted. */
export function useSim<T extends Element>() {
  const [, force] = useState(0);
  const ref = useRef<T>(null);
  useEffect(() => {
    const off = sim.subscribe(() => force((n) => n + 1));
    const unwatch = ref.current ? sim.watch(ref.current) : () => {};
    return () => { off(); unwatch(); };
  }, []);
  return [sim.s, ref] as [State, typeof ref];
}
