import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Note } from "./model";

function paginate(text: string, probe: HTMLDivElement) {
  const pieces = text.match(/\s+|[^\s]{1,24}/gu) ?? [];
  const pages: string[] = [];
  let start = 0;
  while (start < pieces.length) {
    let low = start + 1;
    let high = pieces.length;
    let end = low;
    while (low <= high) {
      const middle = Math.floor((low + high) / 2);
      probe.textContent = pieces.slice(start, middle).join("").trim();
      if (probe.scrollHeight <= probe.clientHeight) {
        end = middle;
        low = middle + 1;
      } else {
        high = middle - 1;
      }
    }
    const page = pieces.slice(start, end).join("").trim();
    if (page) pages.push(page);
    start = end;
  }
  probe.textContent = "";
  return pages.length ? pages : [""];
}

export function FullscreenNote({
  note,
  index,
  count,
  highlighted,
  question,
  revealed,
  reveal,
  startAtEnd,
  changeCard,
  children,
}: {
  note: Note;
  index: number;
  count: number;
  highlighted: boolean;
  question: boolean;
  revealed: boolean;
  reveal: () => void;
  startAtEnd: boolean;
  changeCard: (delta: number) => void;
  children: ReactNode;
}) {
  const probe = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLElement>(null);
  const [pages, setPages] = useState<string[]>([note.text]);
  const [pageIndex, setPageIndex] = useState(startAtEnd ? Infinity : 0);
  const hidden = question && !revealed;
  const heading = question ? note.question : note.title;
  const currentPage = hidden ? 0 : Math.min(pageIndex, pages.length - 1);

  useEffect(() => {
    const element = probe.current;
    if (!element) return;
    let mounted = true;
    const layout = () => {
      if (mounted && element.clientHeight > 0 && element.clientWidth > 0) {
        setPages(paginate(note.text, element));
      }
    };
    const observer = new ResizeObserver(layout);
    observer.observe(element);
    layout();
    void document.fonts?.ready.then(layout);
    return () => {
      mounted = false;
      observer.disconnect();
    };
  }, [note.text]);

  const move = useCallback(
    (direction: -1 | 1) => {
      const next = currentPage + direction;
      if (!hidden && next >= 0 && next < pages.length) setPageIndex(next);
      else changeCard(direction);
    },
    [changeCard, currentPage, hidden, pages.length],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (stage.current?.querySelector("dialog[open]")) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("input, textarea, select, [contenteditable]")
      )
        return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      move(event.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [move]);

  return (
    <main className="canvas-presentation" ref={stage}>
      {children}
      <article
        className={`note-card canvas-presentation-card ${note.color} ${highlighted ? "gaze-highlight" : ""}`}
        aria-label={note.title}
        data-gaze-reading="note"
        data-gaze-note={note.id}
      >
        <header>
          <span className="note-topic">{note.topic}</span>
          <h2 title={heading}>{heading}</h2>
        </header>
        <div className="canvas-presentation-copy">
          <div
            className="canvas-presentation-text canvas-presentation-probe"
            ref={probe}
            aria-hidden="true"
          />
          {hidden ? (
            <Button variant="outline" onClick={reveal}>
              <Eye />
              Reveal explanation
            </Button>
          ) : (
            <p className="canvas-presentation-text">{pages[currentPage]}</p>
          )}
        </div>
      </article>
      <nav className="canvas-presentation-nav" aria-label="Fullscreen note navigation">
        <Button
          variant="outline"
          disabled={index === 0 && currentPage === 0}
          onClick={() => move(-1)}
        >
          <ArrowLeft /> Previous
        </Button>
        <span role="status" aria-live="polite" aria-atomic="true">
          Note {index + 1} / {count}
          {!hidden && pages.length > 1 && (
            <small>
              Page {currentPage + 1} / {pages.length}
            </small>
          )}
        </span>
        <Button
          variant="outline"
          disabled={index === count - 1 && (hidden || currentPage === pages.length - 1)}
          onClick={() => move(1)}
        >
          Next <ArrowRight />
        </Button>
      </nav>
    </main>
  );
}
