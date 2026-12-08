/**
 * OBS-Ready Canvas Snapshot (PNG) & WebM Video Clip Recorder for BlockRig Studio.
 * Uses native Canvas captureStream(60) + MediaRecorder with automatic VP9/VP8 codec selection.
 */

export function triggerDataUrlDownload(dataUrl: string, filename: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function sanitizeFileSlug(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return slug || 'blockrig-avatar';
}

export function pickSupportedWebmMimeType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return null;
}

export class StudioClipRecorder {
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private stream: MediaStream | null = null;
  private active = false;

  isRecording(): boolean {
    return this.active;
  }

  start(canvas: HTMLCanvasElement, onComplete: (blob: Blob) => void, onError?: (err: string) => void): void {
    if (this.active) return;

    const mimeType = pickSupportedWebmMimeType();
    if (!mimeType || typeof canvas.captureStream !== 'function') {
      onError?.('WebM canvas recording is not supported in this browser.');
      return;
    }

    try {
      const stream = canvas.captureStream(60);
      const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: 6_000_000,
      });

      this.chunks = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          this.chunks.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const blob = new Blob(this.chunks, { type: mimeType });
        this.chunks = [];
        this.cleanupTracks();
        this.active = false;
        if (blob.size > 0) {
          onComplete(blob);
        }
      };

      recorder.onerror = () => {
        this.cleanupTracks();
        this.active = false;
        onError?.('Recording stopped unexpectedly.');
      };

      this.stream = stream;
      this.recorder = recorder;
      this.active = true;
      recorder.start(250);
    } catch {
      this.cleanupTracks();
      this.active = false;
      onError?.('Unable to start WebM clip recording.');
    }
  }

  stop(): void {
    if (!this.active || !this.recorder) return;
    if (this.recorder.state !== 'inactive') {
      this.recorder.stop();
    }
  }

  private cleanupTracks(): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    this.recorder = null;
  }

  dispose(): void {
    this.stop();
    this.cleanupTracks();
  }
}
