import { useLayoutEffect, useState } from "react";
import type { RefObject } from "react";
import { useShellScrollRef } from "../providers/useShellScroll";

/**
 * Offset of `sizerRef` from the top of the shell's main scroller.
 *
 * Rows are positioned inside the shell's main scroller, so the virtualizer
 * needs the sizer's offset from that scroller (scrollMargin). Sibling grids
 * resize on measureElement corrections and on every check-in, which shifts
 * this grid; observe the scroller's content so any height change re-measures.
 * `count` (band count) is observed too: when a card moves between grids and
 * total content height stays the same, the content root does not resize and
 * the ResizeObserver never fires.
 */
export function useScrollerScrollMargin(
  sizerRef: RefObject<HTMLDivElement | null>,
  count: number,
): number {
  const scrollRef = useShellScrollRef();
  const [scrollMargin, setScrollMargin] = useState(0);
  useLayoutEffect(() => {
    const el = sizerRef.current;
    if (count === 0 || !el) return;
    const measure = () => {
      const scroller = scrollRef.current;
      if (!scroller) return;
      const top =
        el.getBoundingClientRect().top -
        scroller.getBoundingClientRect().top +
        scroller.scrollTop;
      setScrollMargin((prev) => (Math.abs(prev - top) < 0.5 ? prev : top));
    };
    measure();
    const observer = new ResizeObserver(measure);
    const content = scrollRef.current?.firstElementChild;
    if (content) observer.observe(content);
    return () => observer.disconnect();
  }, [count, scrollRef, sizerRef]);
  return scrollMargin;
}
