import { useEffect } from "react";
import Lenis from "lenis";
import "lenis/dist/lenis.css";

// Smooth wheel scrolling (Lenis, https://github.com/darkroomengineering/lenis) on one scrolling
// element. Lenis moves the element's own scroll position, so sticky toolbars and the display
// options keep working. Scroll areas inside it (wide tables, lists) scroll natively, and people who
// ask their system for reduced motion get native scrolling everywhere (Lenis's default).
// `key`: falsy turns it off; a new value starts it again (for a scroller whose content swaps).
export function useSmoothScroll(ref, key) {
  useEffect(() => {
    const wrapper = ref.current;
    if (!key || !wrapper) return undefined;
    // lerp 0.2 (Lenis default 0.1): each frame closes a fifth of the gap, so a wheel step settles in about half the time (21 frames to 1%, against 44).
    const lenis = new Lenis({ wrapper, content: wrapper.lastElementChild || wrapper, autoRaf: true, allowNestedScroll: true, lerp: 0.2 });
    return () => lenis.destroy();
  }, [ref, key]);
}
