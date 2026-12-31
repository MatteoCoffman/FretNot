import { useLayoutEffect, useRef } from "react";

const DESKTOP_MIN_WIDTH = 1101;
const MOBILE_SCROLL_MAX_WIDTH = 767;
const MOBILE_TOUCH_SCALE = 0.78;

export function useFretboardFit() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const layoutRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const layout = layoutRef.current;
    const scroll = wrap?.parentElement;
    if (!wrap || !layout || !scroll) return;

    const resetDesktop = () => {
      wrap.style.removeProperty("width");
      wrap.style.removeProperty("height");
      wrap.style.setProperty("--fretboard-fit", "1");
      layout.style.position = "static";
      layout.style.removeProperty("top");
      layout.style.removeProperty("left");
    };

    const apply = () => {
      if (window.innerWidth >= DESKTOP_MIN_WIDTH) {
        resetDesktop();
        return;
      }

      const available = scroll.clientWidth;
      const naturalW = layout.offsetWidth;
      const naturalH = layout.offsetHeight;
      if (!available || !naturalW || !naturalH) return;

      // On phones (< 768px), keep frets large & finger-tappable inside a horizontal scroll tray
      if (window.innerWidth <= MOBILE_SCROLL_MAX_WIDTH) {
        const mobileScale = Math.min(1, Math.max(MOBILE_TOUCH_SCALE, available / naturalW));
        wrap.style.width = `${Math.ceil(naturalW * mobileScale)}px`;
        wrap.style.height = `${Math.ceil(naturalH * mobileScale)}px`;
        wrap.style.setProperty("--fretboard-fit", String(mobileScale));
        layout.style.position = "absolute";
        layout.style.top = "0";
        layout.style.left = "0";
        return;
      }

      // Tablets (768–1100px): scale cleanly to fit width
      const fit = Math.min(1.06, (available / naturalW) * 1.05);
      wrap.style.width = "100%";
      wrap.style.height = `${naturalH * fit}px`;

      if (fit >= 0.999) {
        wrap.style.setProperty("--fretboard-fit", "1");
        layout.style.position = "static";
        layout.style.removeProperty("top");
        layout.style.removeProperty("left");
        return;
      }

      wrap.style.setProperty("--fretboard-fit", String(fit));
      layout.style.position = "absolute";
      layout.style.top = "0";
      layout.style.left = "0";
    };

    apply();

    const observer = new ResizeObserver(apply);
    observer.observe(scroll);
    observer.observe(layout);
    window.addEventListener("resize", apply);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", apply);
    };
  }, []);

  return { wrapRef, layoutRef };
}
