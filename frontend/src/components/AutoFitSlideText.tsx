import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

type AutoFitSlideTextProps = {
  text: string;
  backgroundImageUrl?: string;
  compact?: boolean;
  className?: string;
  fixedSize?: boolean;
  maxFontSize?: number;
  children?: ReactNode;
};

export function AutoFitSlideText({
  text,
  backgroundImageUrl,
  compact = false,
  className = "",
  fixedSize = false,
  maxFontSize,
  children,
}: AutoFitSlideTextProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLPreElement>(null);
  const [fontSize, setFontSize] = useState<number>(maxFontSize ?? (compact ? 12 : 72));

  useLayoutEffect(() => {
    const frame = frameRef.current;
    const pre = textRef.current;
    if (!frame || !pre) {
      return;
    }

    if (fixedSize) {
      const size = maxFontSize ?? (compact ? 12 : 72);
      pre.style.fontSize = `${size}px`;
      setFontSize(size);
      return;
    }

    const min = compact ? 7 : 8;
    const baseMax = maxFontSize ?? (compact ? 14 : 76);

    function availableSpace(element: HTMLElement) {
      const styles = window.getComputedStyle(element);
      const verticalPadding = Number.parseFloat(styles.paddingTop) + Number.parseFloat(styles.paddingBottom);
      return Math.max(0, element.clientHeight - verticalPadding);
    }

    function fits(candidate: number) {
      const activeFrame = frameRef.current;
      const activePre = textRef.current;
      if (!activeFrame || !activePre) {
        return true;
      }

      activePre.style.fontSize = `${candidate}px`;
      const availableHeight = availableSpace(activeFrame);
      const verticalBreathingRoom = Math.max(5, Math.ceil(candidate * (compact ? 0.08 : 0.22)));
      return activePre.scrollHeight + verticalBreathingRoom <= availableHeight;
    }

    function updateSize() {
      const activeFrame = frameRef.current;
      const activePre = textRef.current;
      if (!activeFrame || !activePre) {
        return;
      }

      const frameScale = compact
        ? 1
        : Math.min(activeFrame.clientWidth / 960, activeFrame.clientHeight / 540);
      const max = Math.max(min, Math.round(baseMax * Math.max(0.3, Math.min(2.5, frameScale))));
      let low = min;
      let high = max;
      let best = min;

      while (low <= high) {
        const mid = Math.floor((low + high) / 2);
        if (fits(mid)) {
          best = mid;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }

      // Keep a small proportional safety margin for late font/layout rounding.
      // A fixed three-pixel deduction is negligible on a projector but removes
      // a quarter of a fitted 12px mobile verse, making it look needlessly tiny.
      const safetyMargin = compact ? 0 : Math.min(3, Math.floor(best * 0.04));
      const settled = Math.max(min, best - safetyMargin);
      activePre.style.fontSize = `${settled}px`;
      setFontSize(settled);
    }

    let resizeObserver: ResizeObserver | null = null;
    let firstFrame = 0;
    let secondFrame = 0;
    let settleTimer = 0;

    // Always perform an initial fit, including on browsers without ResizeObserver.
    updateSize();
    firstFrame = window.requestAnimationFrame(() => {
      updateSize();
      secondFrame = window.requestAnimationFrame(updateSize);
    });
    settleTimer = window.setTimeout(updateSize, 250);
    window.addEventListener("resize", updateSize);
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(updateSize);
      resizeObserver.observe(frame);
    }
    void document.fonts?.ready.then(updateSize).catch(() => undefined);

    return () => {
      resizeObserver?.disconnect();
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
      window.clearTimeout(settleTimer);
      window.removeEventListener("resize", updateSize);
    };
  }, [compact, fixedSize, maxFontSize, text]);

  return (
    <div className={`fit-slide-box ${compact ? "fit-slide-box-compact" : "fit-slide-box-live"} ${backgroundImageUrl ? "has-text-background" : ""}`} ref={frameRef}>
      {backgroundImageUrl ? <div aria-hidden="true" className="text-slide-background" style={{ backgroundImage: `linear-gradient(#0006, #0006), url(${JSON.stringify(backgroundImageUrl)})` }} /> : null}
      <pre
        className={`fit-slide-text ${compact ? "fit-slide-text-compact" : "fit-slide-text-live"} ${className}`.trim()}
        ref={textRef}
        style={{ fontSize: `${fontSize}px` }}
      >
        {children ?? text}
      </pre>
    </div>
  );
}
