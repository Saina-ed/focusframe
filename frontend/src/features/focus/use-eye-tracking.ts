import { useCallback, useEffect, useRef, useState } from "react";
import type { EyeTrax } from "eyetrax";
import { faceCues, gazeKind, gazeReadingTarget, type FaceCues } from "./gaze-observation";
import { GazeRules, gazeTiming, type GazeCue } from "./gaze-rules";
import { GazeSmoother, GazeTarget } from "./gaze-stability";

export const targets = [
  [12, 12],
  [50, 12],
  [88, 12],
  [12, 50],
  [50, 50],
  [88, 50],
  [12, 86],
  [50, 86],
  [88, 86],
] as const;
export const samplesPerTarget = 5;
type Status = "idle" | "loading" | "calibrating" | "tracking";

export function useEyeTracking(onTarget: (id: string | null) => void) {
  const tracker = useRef<EyeTrax | null>(null);
  const attempt = useRef(0);
  const rules = useRef(new GazeRules());
  const smoother = useRef(new GazeSmoother());
  const target = useRef(new GazeTarget());
  const frame = useRef<{ at: number; face: FaceCues | null | undefined } | null>(null);
  const centerSamples = useRef<FaceCues[]>([]);
  const neutral = useRef<FaceCues | undefined>(undefined);
  const calibrated = useRef(false);
  const reliableGaze = useRef(false);
  const interactedAt = useRef(-Infinity);
  const onTargetRef = useRef(onTarget);
  const pointer = useRef<HTMLSpanElement>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [cue, setCue] = useState<GazeCue>("none");
  const [message, setMessage] = useState("");
  const [targetIndex, setTargetIndex] = useState(0);
  const [sampleCount, setSampleCount] = useState(0);

  useEffect(() => {
    onTargetRef.current = onTarget;
  }, [onTarget]);

  const release = useCallback(() => {
    attempt.current += 1;
    const active = tracker.current;
    tracker.current = null;
    smoother.current.reset();
    target.current.reset();
    if (pointer.current) pointer.current.hidden = true;
    frame.current = null;
    calibrated.current = false;
    if (active) {
      active.stopCamera();
      void active.dispose();
    }
  }, []);

  const resetCue = useCallback((cooldown = false) => {
    rules.current.reset(cooldown ? performance.now() + gazeTiming.cooldown : 0);
    setCue("none");
  }, []);

  const stop = useCallback(
    (reason = "") => {
      release();
      resetCue();
      onTargetRef.current(null);
      setStatus("idle");
      setMessage(reason);
    },
    [release, resetCue],
  );

  useEffect(() => release, [release]);

  useEffect(() => {
    if (status === "idle") return;
    const onResize = () => {
      if (status !== "loading")
        stop("The viewport changed. Start eye tracking again to recalibrate.");
    };
    const onHide = () => {
      if (document.hidden) stop();
    };
    const onPageHide = () => stop();
    const onInteraction = () => {
      interactedAt.current = performance.now();
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("keydown", onInteraction);
    window.addEventListener("wheel", onInteraction, { passive: true });
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("keydown", onInteraction);
      window.removeEventListener("wheel", onInteraction);
    };
  }, [status, stop]);

  async function start() {
    const current = ++attempt.current;
    setMessage("");
    setTargetIndex(0);
    setSampleCount(0);
    centerSamples.current = [];
    neutral.current = undefined;
    interactedAt.current = -Infinity;
    if (!navigator.mediaDevices?.getUserMedia) {
      setMessage("Eye tracking needs a browser with camera access on HTTPS or localhost.");
      return;
    }
    setStatus("loading");
    try {
      const [
        { EyeTrax, DEFAULT_VISION_BASE_URL, DEFAULT_FACE_MODEL_URL },
        { FaceLandmarker, FilesetResolver },
      ] = await Promise.all([import("eyetrax"), import("@mediapipe/tasks-vision")]);
      if (current !== attempt.current) return;
      const files = await FilesetResolver.forVisionTasks(`${DEFAULT_VISION_BASE_URL}/wasm`);
      if (current !== attempt.current) return;
      const landmarker = await FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: DEFAULT_FACE_MODEL_URL },
        runningMode: "VIDEO",
        numFaces: 1,
      });
      if (current !== attempt.current) {
        landmarker.close();
        return;
      }
      // Share the same MediaPipe result with EyeTrax so each video frame is processed once.
      const active = new EyeTrax({
        dependencies: {
          faceLandmarker: {
            detectForVideo(video, at) {
              const result = landmarker.detectForVideo(video, at);
              const landmarks = result.faceLandmarks[0];
              frame.current = {
                at,
                face: landmarks ? faceCues(landmarks, video.videoHeight / video.videoWidth) : null,
              };
              return result;
            },
            close: () => landmarker.close(),
          },
        },
      });
      tracker.current = active;
      await active.startCamera();
      if (current !== attempt.current) return;
      if (document.hidden) {
        stop();
        return;
      }
      let settledNote: HTMLElement | null = null;
      active.startTracking({
        onPrediction(gaze) {
          if (!calibrated.current) return;
          const now = performance.now();
          const sample =
            reliableGaze.current && gaze && Number.isFinite(gaze.rawX) && Number.isFinite(gaze.rawY)
              ? { x: gaze.rawX, y: gaze.rawY }
              : null;
          const position = smoother.current.update(sample, now);
          // The pointer can hold over a blink. Only fresh observations feed the gaze rules.
          const prediction = sample ? position : null;
          const element = prediction ? document.elementFromPoint(prediction.x, prediction.y) : null;
          if (
            pointer.current &&
            position &&
            position.x >= 0 &&
            position.y >= 0 &&
            position.x < window.innerWidth &&
            position.y < window.innerHeight
          ) {
            if (pointer.current.hidden) pointer.current.hidden = false;
            const transform = `translate3d(${position.x}px, ${position.y}px, 0)`;
            if (pointer.current.style.transform !== transform) {
              pointer.current.style.transform = transform;
            }
          } else if (pointer.current && !pointer.current.hidden) {
            pointer.current.hidden = true;
          }
          const reading = gazeReadingTarget(element, prediction, settledNote);
          const noteId = reading?.dataset["gazeNote"] || null;
          const before = rules.current.cue;
          const observation = frame.current;
          if (observation && now - observation.at < gazeTiming.sampleGap) {
            const recentlyInteracted = observation.at - interactedAt.current < 1_800;
            const onContent =
              reading || recentlyInteracted || (before === "paused" && element)
                ? true
                : prediction
                  ? false
                  : undefined;
            const kind = gazeKind(observation.face, neutral.current, onContent);
            const after = rules.current.observe({
              at: observation.at,
              kind,
              ...(prediction && element && !recentlyInteracted
                ? {
                    point: {
                      x: prediction.x / window.innerWidth,
                      y: prediction.y / window.innerHeight,
                      region: reading
                        ? (noteId ?? reading.dataset["gazeReading"] ?? "study")
                        : null,
                    },
                  }
                : {}),
            });
            if (after !== before) setCue(after);
          }
          if (!position) target.current.reset();
          const settledId = prediction ? target.current.update(noteId, now) : target.current.hold();
          if (settledId === null) settledNote = null;
          else if (settledId === noteId) settledNote = reading;
          onTargetRef.current(settledId);
        },
        onError() {
          stop("The camera stopped. Start eye tracking to try again.");
        },
      });
      setStatus("calibrating");
    } catch (error) {
      if (current !== attempt.current) return;
      const denied = error instanceof DOMException && error.name === "NotAllowedError";
      stop(
        denied
          ? "Camera access was denied. Allow it in your browser to use eye tracking."
          : "EyeTrax could not start. Check the camera and your connection, then try again.",
      );
    }
  }

  function capture(target: HTMLButtonElement) {
    const active = tracker.current;
    if (!active) return;
    const rect = target.getBoundingClientRect();
    if (!active.addCalibrationPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)) {
      setMessage("Look at the target, keep your face in view, and try again.");
      return;
    }
    if (targetIndex === 4 && frame.current?.face) centerSamples.current.push(frame.current.face);
    setMessage("");
    if (sampleCount + 1 < samplesPerTarget) {
      setSampleCount(sampleCount + 1);
      return;
    }
    if (targetIndex + 1 < targets.length) {
      setTargetIndex(targetIndex + 1);
      setSampleCount(0);
      return;
    }
    try {
      const fit = active.finalizeCalibration();
      reliableGaze.current =
        fit.trainingRmsePx < Math.hypot(window.innerWidth, window.innerHeight) * 0.12;
      if (centerSamples.current.length) {
        const count = centerSamples.current.length;
        neutral.current = centerSamples.current.reduce(
          (average, face) => ({
            yaw: average.yaw + face.yaw / count,
            pitch: average.pitch + face.pitch / count,
            leftEye: average.leftEye + face.leftEye / count,
            rightEye: average.rightEye + face.rightEye / count,
          }),
          { yaw: 0, pitch: 0, leftEye: 0, rightEye: 0 },
        );
      }
      calibrated.current = true;
      setStatus("tracking");
      if (!reliableGaze.current)
        setMessage(
          "Calibration was imprecise. EyeTrax is using head direction. Recalibrate for card-level gaze.",
        );
    } catch {
      active.resetCalibration();
      centerSamples.current = [];
      setTargetIndex(0);
      setSampleCount(0);
      setMessage("Calibration could not finish. Keep your head steady and try the targets again.");
    }
  }

  return {
    status,
    cue,
    message,
    targetIndex,
    sampleCount,
    start,
    stop,
    capture,
    resetCue,
    pointer,
  };
}
