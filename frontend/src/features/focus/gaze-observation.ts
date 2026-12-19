import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import type { GazeKind } from "./gaze-rules";
import type { GazePoint } from "./gaze-stability";

export type FaceCues = { yaw: number; pitch: number; leftEye: number; rightEye: number };
type Vector = [number, number, number];
const noteEdgeTolerancePx = 28;

export function gazeReadingTarget(
  element: Element | null,
  point: GazePoint | null,
  lastNote: HTMLElement | null,
) {
  const direct = element?.closest<HTMLElement>("[data-gaze-reading]");
  if (direct || !element || !point || !lastNote?.isConnected) return direct ?? null;

  const { left, right, top, bottom } = lastNote.getBoundingClientRect();
  if (right <= left || bottom <= top) return null;
  const dx = Math.max(left - point.x, 0, point.x - right);
  const dy = Math.max(top - point.y, 0, point.y - bottom);
  return Math.hypot(dx, dy) <= noteEdgeTolerancePx ? lastNote : null;
}

export function faceCues(landmarks: NormalizedLandmark[], aspect: number): FaceCues | undefined {
  const [left, right, top, leftInner, leftUpper, leftLower, rightInner, rightUpper, rightLower] = [
    33, 263, 10, 133, 159, 145, 362, 386, 374,
  ].map((index) => landmarks[index]);
  if (
    !left ||
    !right ||
    !top ||
    !leftInner ||
    !leftUpper ||
    !leftLower ||
    !rightInner ||
    !rightUpper ||
    !rightLower
  )
    return undefined;

  const across: Vector = [right.x - left.x, (right.y - left.y) * aspect, right.z - left.z];
  const up: Vector = [
    top.x - (left.x + right.x) / 2,
    (top.y - (left.y + right.y) / 2) * aspect,
    top.z - (left.z + right.z) / 2,
  ];
  const normal: Vector = [
    across[1] * up[2] - across[2] * up[1],
    across[2] * up[0] - across[0] * up[2],
    across[0] * up[1] - across[1] * up[0],
  ];
  if (Math.hypot(...normal) < 1e-5) return undefined;
  const distance = (a: NormalizedLandmark, b: NormalizedLandmark) =>
    Math.hypot(a.x - b.x, (a.y - b.y) * aspect);
  const leftWidth = distance(left, leftInner);
  const rightWidth = distance(right, rightInner);
  if (Math.min(leftWidth, rightWidth) < 1e-5) return undefined;
  return {
    yaw: Math.atan2(normal[0], -normal[2]),
    pitch: Math.atan2(normal[1], Math.hypot(normal[0], normal[2])),
    leftEye: distance(leftUpper, leftLower) / leftWidth,
    rightEye: distance(rightUpper, rightLower) / rightWidth,
  };
}

export function gazeKind(
  face: FaceCues | null | undefined,
  neutral: FaceCues | undefined,
  onContent: boolean | undefined,
): GazeKind {
  if (face === null) return "no-face";
  if (!face) return onContent === undefined ? "unknown" : onContent ? "reading" : "eye-away";

  const bothEyesClosed =
    face.leftEye < Math.max(0.06, (neutral?.leftEye ?? 0.25) * 0.5) &&
    face.rightEye < Math.max(0.06, (neutral?.rightEye ?? 0.25) * 0.5);
  if (bothEyesClosed) return "eyes-closed";
  const headTurned =
    neutral &&
    (Math.abs(Math.atan2(Math.sin(face.yaw - neutral.yaw), Math.cos(face.yaw - neutral.yaw))) >
      0.34 ||
      Math.abs(face.pitch - neutral.pitch) > 0.27);
  if (onContent === true) return "reading";
  if (headTurned) return "head-away";
  if (onContent === false) return "eye-away";
  return neutral ? "forward" : "unknown";
}
