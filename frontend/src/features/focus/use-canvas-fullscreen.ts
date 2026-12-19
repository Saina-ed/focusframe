import { useEffect, useRef, useState } from "react";

export function useCanvasFullscreen() {
  const target = useRef<HTMLDivElement>(null);
  const [native, setNative] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const sync = () => {
      setNative(target.current !== null && document.fullscreenElement === target.current);
    };
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  useEffect(() => {
    if (!expanded) return;
    const exit = (event: KeyboardEvent) => {
      // Escape closes an open dialog first; only exit fullscreen when none is open.
      const dialogOpen = document.querySelector(
        'dialog[open], [role="dialog"], [role="alertdialog"]',
      );
      if (event.key === "Escape" && !dialogOpen) {
        setExpanded(false);
      }
    };
    window.addEventListener("keydown", exit);
    return () => window.removeEventListener("keydown", exit);
  }, [expanded]);

  async function toggle() {
    const canvas = target.current;
    if (!canvas) return;
    if (document.fullscreenElement === canvas) {
      try {
        await document.exitFullscreen();
      } catch {
        setNative(document.fullscreenElement === canvas);
      }
    } else if (expanded) {
      setExpanded(false);
    } else {
      if (document.fullscreenEnabled && canvas.requestFullscreen) {
        try {
          await canvas.requestFullscreen();
          return;
        } catch {
          if (!canvas.isConnected) return;
        }
      }
      setExpanded(true);
    }
  }

  return { active: native || expanded, target, toggle };
}
