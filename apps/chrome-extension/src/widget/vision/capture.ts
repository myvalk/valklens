export interface ScreenCaptureFrame {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
}

/**
 * Captures a single frame from any screen, window, or browser tab via getDisplayMedia.
 * Stops all capture tracks immediately after grabbing the frame so OS sharing banners close right away.
 */
export async function captureScreenFrame(): Promise<ScreenCaptureFrame> {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    throw new Error('Screen capture is not supported in this browser context.');
  }

  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: {
      cursor: 'never',
    } as MediaTrackConstraints,
    audio: false,
  });

  try {
    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;

    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => {
        video
          .play()
          .then(() => {
            // Wait one frame for decoded video pixels to be ready
            requestAnimationFrame(() => resolve());
          })
          .catch(reject);
      };
      video.onerror = () => reject(new Error('Failed to read screen capture stream.'));
    });

    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) {
      throw new Error('Captured frame was empty.');
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.drawImage(video, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/png');
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((out) => {
        if (out) resolve(out);
        else reject(new Error('Failed to encode captured frame.'));
      }, 'image/png');
    });

    return { blob, dataUrl, width, height };
  } finally {
    for (const track of stream.getTracks()) {
      track.stop();
    }
  }
}

/**
 * Crops a normalized rectangle (0..1 fractions) out of an image data URL into a PNG Blob.
 */
export async function cropNormalizedRegion(
  dataUrl: string,
  norm: { x: number; y: number; width: number; height: number }
): Promise<Blob> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const bitmap = await createImageBitmap(blob);

  try {
    const sx = Math.max(0, Math.round(norm.x * bitmap.width));
    const sy = Math.max(0, Math.round(norm.y * bitmap.height));
    const sw = Math.min(bitmap.width - sx, Math.max(1, Math.round(norm.width * bitmap.width)));
    const sh = Math.min(bitmap.height - sy, Math.max(1, Math.round(norm.height * bitmap.height)));

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((out) => {
        if (out) resolve(out);
        else reject(new Error('Failed to encode cropped frame.'));
      }, 'image/png');
    });
  } finally {
    bitmap.close();
  }
}
