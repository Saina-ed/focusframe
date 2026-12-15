import { useEffect, useRef } from "react";
import { Play, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { GazeCue } from "./gaze-rules";
import type { Note } from "./model";

export function GazeIntervention({
  cue,
  note,
  next,
  dismiss,
}: {
  cue: GazeCue;
  note: Note;
  next?: Note | undefined;
  dismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const expanded = cue === "center" || cue === "paused" || cue === "recap";
  useEffect(() => {
    if (!expanded) return;
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, [expanded]);

  if (cue === "nudge" || cue === "popup") {
    return (
      <div
        className={cue === "popup" ? "recovery-banner gaze-popup" : "recovery-banner gaze-nudge"}
      >
        <Sparkles size={18} aria-hidden="true" />
        <p role="status">
          {cue === "nudge" ? "Take it one card at a time." : "Ready to return to your notes?"}{" "}
          <strong>{note.title}</strong>
        </p>
        <Button variant="ghost" size="icon" aria-label="Dismiss focus reminder" onClick={dismiss}>
          <X />
        </Button>
      </div>
    );
  }
  if (!expanded) return null;

  const recap = note.text.split(/\n|(?<=[.!?])\s+/)[0];
  return (
    <dialog
      ref={dialog}
      className={`gaze-study-dialog ${cue === "center" ? "gaze-centered-note" : ""}`}
      aria-labelledby="gaze-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      data-gaze-reading="focus-assist"
    >
      <div className="gaze-dialog-content">
        <h2 id="gaze-dialog-title">
          {cue === "paused"
            ? "Study paused"
            : cue === "recap"
              ? "Pick up where you left off"
              : note.title}
        </h2>
        {cue === "paused" ? (
          <p>Resume whenever you’re ready.</p>
        ) : cue === "recap" ? (
          <>
            <p>
              <strong>{note.title}</strong>
            </p>
            <p>{recap}</p>
            {next && <p>Next card: {next.title}</p>}
          </>
        ) : (
          <p>{note.text}</p>
        )}
        <Button onClick={dismiss}>
          {cue === "center" ? (
            "Back to canvas"
          ) : (
            <>
              <Play aria-hidden="true" /> Resume study
            </>
          )}
        </Button>
      </div>
    </dialog>
  );
}
