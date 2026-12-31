'use client';

import { useEffect, useRef } from 'react';

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorClass = new (options: { formats: string[] }) => Detector;

export type CameraProblem = 'insecure' | 'unsupported' | 'denied' | 'no_camera' | 'failed';

export const CAMERA_MESSAGES: Record<CameraProblem, string> = {
  insecure: 'The camera only opens on a secure (https) page. Scan the code with your phone’s camera app instead, or open A1 360 at its https address.',
  unsupported: 'This browser can’t open the camera. Scan the code with your phone’s camera app instead.',
  denied: 'Camera access is blocked for this site. Allow the camera in your browser’s site settings and try again, or scan with your phone’s camera app.',
  no_camera: 'No camera was found on this device. Scan the code with your phone’s camera app instead.',
  failed: 'The camera could not be opened. Try again, or scan with your phone’s camera app.',
};

/** Why the camera can't be used here at all, before asking for it (null when it can be tried). */
export function cameraBlocker(): CameraProblem | null {
  if (typeof window === 'undefined') return null;
  if (!window.isSecureContext) return 'insecure';
  if (!navigator.mediaDevices?.getUserMedia) return 'unsupported';
  return null;
}

type Props = {
  /** Called once with the first code read; the camera is stopped first. */
  onResult: (text: string) => void;
  onProblem: (problem: CameraProblem) => void;
  hint: string;
  facing?: 'environment' | 'user';
};

/**
 * The camera viewfinder (canvas MobileCheckIn): reads a QR code with the
 * browser's own reader where there is one (Chrome on Android), and with jsQR
 * everywhere else (iPhone, Firefox, laptops). Frames stay on the device:
 * nothing is recorded or uploaded.
 */
export function QrScanner({ onResult, onProblem, hint, facing = 'environment' }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  // The latest callbacks, without restarting the camera when the parent re-renders.
  const handlers = useRef({ onResult, onProblem });
  useEffect(() => {
    handlers.current = { onResult, onProblem };
  });

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    let stopped = false;
    const stop = () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
    };

    void (async () => {
      const blocked = cameraBlocker();
      if (blocked) return handlers.current.onProblem(blocked);
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing } }, audio: false });
      } catch (error) {
        const name = (error as { name?: string }).name;
        return handlers.current.onProblem(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'no_camera' : 'failed');
      }
      if (stopped) return stop();
      const video = videoRef.current;
      if (!video) return stop();
      video.srcObject = stream;
      await video.play().catch(() => undefined);

      const Native = (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
      let native: Detector | null = null;
      try {
        native = Native ? new Native({ formats: ['qr_code'] }) : null;
      } catch {
        native = null;
      }
      const jsQR = native ? null : (await import('jsqr')).default;
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d', { willReadFrequently: true });

      const read = async (): Promise<string | null> => {
        if (!video.videoWidth) return null;
        if (native) return (await native.detect(video).catch(() => []))[0]?.rawValue ?? null;
        if (!jsQR || !context) return null;
        // A smaller frame reads faster and is plenty for a code filling part of the view.
        const scale = Math.min(1, 640 / video.videoWidth);
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const image = context.getImageData(0, 0, canvas.width, canvas.height);
        return jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' })?.data ?? null;
      };

      const tick = async () => {
        if (stopped) return;
        const text = await read();
        if (stopped) return;
        if (text) {
          stop();
          handlers.current.onResult(text);
          return;
        }
        timer = window.setTimeout(() => void tick(), 200);
      };
      void tick();
    })();

    return stop;
  }, [facing]);

  return (
    <div className="vf">
      <video ref={videoRef} playsInline muted aria-label="Camera view" />
      <span className="corner c1" aria-hidden="true" />
      <span className="corner c2" aria-hidden="true" />
      <span className="corner c3" aria-hidden="true" />
      <span className="corner c4" aria-hidden="true" />
      <span className="hint">{hint}</span>
    </div>
  );
}
