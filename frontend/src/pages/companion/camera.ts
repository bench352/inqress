export const CAMERA_KEY = "settings.webcamDeviceId";

// Camera start errors arrive within this window; later errors are per-frame
// detection hiccups and should not replace the preview with an error message.
export const CAMERA_START_MS = 4000;

export function isCameraStartError(
  error: { kind: string },
  startedAt: number,
): boolean {
  return (
    error.kind === "permission-denied" ||
    error.kind === "no-camera" ||
    Date.now() - startedAt < CAMERA_START_MS
  );
}

export function cameraErrorMessage(kind: string): string {
  switch (kind) {
    case "permission-denied":
      return "Allow camera access in your browser settings, then try again.";
    case "no-camera":
      return "No camera was found on this device. Connect a camera or switch camera, then try again.";
    case "in-use":
      return "The camera is being used by another app. Close that app, then try again.";
    case "overconstrained":
      return "This camera does not support the needed video settings. Switch camera, then try again.";
    case "insecure-context":
      return "Camera access needs a secure connection. Open this page over HTTPS, then try again.";
    case "unsupported":
      return "This browser cannot access the camera. Try another browser or device.";
    default:
      return "The camera could not be started. Check the camera settings on the Companion device page, then try again.";
  }
}
