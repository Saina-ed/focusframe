import { useEffect, useRef } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { targets, samplesPerTarget, type useEyeTracking } from "./use-eye-tracking";

export function EyeTrackingControls({
  gaze,
  enabled,
}: {
  gaze: ReturnType<typeof useEyeTracking>;
  enabled: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, [gaze.status]);

  const [x, y] = targets[gaze.targetIndex] ?? targets[0];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant={gaze.status === "tracking" ? "default" : "outline"}
        disabled={!enabled}
        onClick={() => (gaze.status === "idle" ? void gaze.start() : gaze.stop())}
      >
        {gaze.status === "idle" ? <Eye /> : <EyeOff />}
        {gaze.status === "idle"
          ? "Start eye tracking"
          : gaze.status === "loading"
            ? "Cancel camera setup"
            : "Stop eye tracking"}
      </Button>
      {gaze.status === "loading" && (
        <span role="status" className="text-sm">
          Preparing EyeTrax camera…
        </span>
      )}
      {gaze.status === "tracking" && (
        <span role="status" className="text-sm">
          Eye tracking on
        </span>
      )}
      {gaze.status !== "calibrating" && gaze.message && (
        <span role="status" className="text-sm">
          {gaze.message}
        </span>
      )}
      {gaze.status === "calibrating" && (
        <dialog
          ref={dialog}
          aria-labelledby="calibration-title"
          className="eyetrax-calibration"
          onCancel={(event) => {
            event.preventDefault();
            gaze.stop();
          }}
        >
          <div className="eyetrax-calibration-help">
            <div>
              <h2 id="calibration-title">Calibrate EyeTrax</h2>
              <p>Keep your head steady. Look at each target and click it five times.</p>
              <p role="status">
                {gaze.message ||
                  `Target ${gaze.targetIndex + 1} of 9 · ${gaze.sampleCount} of ${samplesPerTarget} samples`}
              </p>
            </div>
            <Button variant="outline" onClick={() => gaze.stop()}>
              Cancel
            </Button>
          </div>
          <button
            type="button"
            className="eyetrax-calibration-target"
            style={{ left: `${x}%`, top: `${y}%` }}
            aria-label={`Capture sample for target ${gaze.targetIndex + 1}`}
            onClick={(event) => gaze.capture(event.currentTarget)}
          >
            <span />
          </button>
        </dialog>
      )}
    </div>
  );
}
