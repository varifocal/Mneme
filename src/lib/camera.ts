// Camera stream manager with front/rear switching and clean teardown

export type FacingMode = 'environment' | 'user';

export class CameraController {
  private stream: MediaStream | null = null;
  private facing: FacingMode = 'environment';
  private active = false;

  get isActive(): boolean {
    return this.active;
  }

  get facingMode(): FacingMode {
    return this.facing;
  }

  async start(videoEl: HTMLVideoElement, preferredFacing?: FacingMode): Promise<void> {
    if (preferredFacing) this.facing = preferredFacing;
    this.stop(videoEl);

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera API is unavailable in this browser context (HTTPS required).');
    }

    const constraints: MediaStreamConstraints = {
      audio: false,
      video: {
        facingMode: { ideal: this.facing },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
    };

    try {
      this.stream = await navigator.mediaDevices.getUserMedia(constraints);
    } catch {
      // Fallback to any available camera if ideal facingMode fails on desktop
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
    }

    videoEl.srcObject = this.stream;
    await videoEl.play();
    this.active = true;
  }

  async flip(videoEl: HTMLVideoElement): Promise<FacingMode> {
    this.facing = this.facing === 'environment' ? 'user' : 'environment';
    await this.start(videoEl, this.facing);
    return this.facing;
  }

  stop(videoEl?: HTMLVideoElement): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    if (videoEl) {
      videoEl.srcObject = null;
    }
    this.active = false;
  }
}
