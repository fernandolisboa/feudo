import { useEffect, useRef } from "react";

// The button that answered goes away with its row, and the focus would end on
// body, where a screen reader loses its place.
export function useFocusAfterRemoval<Section extends HTMLElement>(count: number) {
  const sectionRef = useRef<Section>(null);
  const shownRef = useRef(count);
  useEffect(() => {
    const removed = count < shownRef.current;
    shownRef.current = count;
    if (!removed || document.activeElement !== document.body) {
      return;
    }
    const heading =
      sectionRef.current?.querySelector("h2") ?? document.querySelector<HTMLElement>("main h1");
    if (!heading) {
      return;
    }
    heading.tabIndex = -1;
    heading.addEventListener(
      "blur",
      () => {
        heading.removeAttribute("tabindex");
      },
      { once: true },
    );
    heading.focus();
  }, [count]);
  return sectionRef;
}
