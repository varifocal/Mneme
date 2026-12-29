// Camera stream manager with autofocus selection, continuous AF, tap-to-focus, and clean teardown

export type FacingMode = 'environment' | 'user';

interface ExtendedTrackCapabilities extends MediaTrackCapabilities {
  focusMode?: string[];
  exposureMode?: string[];
  whiteBalanceMode?: string[];
}

interface ExtendedConstraintSet extends MediaTrackConstraintSet {
  focusMode?: string;
  exposureMode?: string;
  whiteBalanceMode?: string;
  pointsOfInterest?: Array<{ x: number; y: number }>;
}

export class CameraController {
  private stream: MediaStream | null = null;
  private facing: FacingMode = 'environment';
  private active = false;
  private refocusTimer: number | null = null;

  get isActive(): boolean {
    return this.active;
  }

  get facingMode(): FacingMode {
    return this.facing;
  }

  private getVideoTrack(): MediaStreamTrack | null {
    return this.stream?.getVideoTracks()[0] ?? null;
  }

  private getCapabilities(track: MediaStreamTrack | null): ExtendedTrackCapabilities | null {
    if (!track || typeof track.getCapabilities !== 'function') return null;
    try {
      return track.getCapabilities() as ExtendedTrackCapabilities;
    } catch {
      return null;
    }
  }

  private hasAutofocus(track: MediaStreamTrack | null): boolean {
    const caps = this.getCapabilities(track);
    if (!caps?.focusMode?.length) return false;
    return caps.focusMode.includes('continuous') || caps.focusMode.includes('single-shot');
  }

  private async enableContinuousAutofocus(track: MediaStreamTrack | null): Promise<void> {
    if (!track || typeof track.applyConstraints !== 'function') return;
    const caps = this.getCapabilities(track);
    if (!caps) return;

    const adv: ExtendedConstraintSet = {};
    if (caps.focusMode?.includes('continuous')) {
      adv.focusMode = 'continuous';
    } else if (caps.focusMode?.includes('single-shot')) {
      adv.focusMode = 'single-shot';
    }
    if (caps.exposureMode?.includes('continuous')) {
      adv.exposureMode = 'continuous';
    }
    if (caps.whiteBalanceMode?.includes('continuous')) {
      adv.whiteBalanceMode = 'continuous';
    }

    if (Object.keys(adv).length === 0) return;
    try {
      await track.applyConstraints({ advanced: [adv] } as MediaTrackConstraints);
    } catch {
      // Ignore partial constraint rejection on strict mobile WebRTC implementations
    }
  }

  // On multi-lens Android phones, facingMode:'environment' can pick a fixed-focus
  // ultrawide or macro lens. Probe rear cameras for one that advertises autofocus.
  private async pickAutofocusRearCamera(currentTrack: MediaStreamTrack): Promise<MediaStream | null> {
    if (!navigator.mediaDevices?.enumerateDevices) return null;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const currentId = currentTrack.getSettings().deviceId;
      const rearCandidates = devices
        .filter((d) => d.kind === 'videoinput' && d.deviceId && d.deviceId !== currentId)
        .filter((d) => {
          const label = d.label.toLowerCase();
          if (!label) return true;
          if (/front|user|selfie/.test(label)) return false;
          return /back|rear|environment|camera2 0|main/.test(label) || !/front/.test(label);
        })
        .sort((a, b) => {
          const score = (lbl: string): number => {
            const l = lbl.toLowerCase();
            let s = 0;
            if (/camera2 0|main|wide\b/.test(l) && !/ultra/.test(l)) s += 3;
            if (/ultra|macro|depth|tele|bokeh/.test(l)) s -= 4;
            return s;
          };
          return score(b.label) - score(a.label);
        });

      for (const dev of rearCandidates.slice(0, 4)) {
        try {
          const candidateStream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
              deviceId: { exact: dev.deviceId },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
          });
          const track = candidateStream.getVideoTracks()[0] ?? null;
          if (this.hasAutofocus(track)) {
            return candidateStream;
          }
          for (const t of candidateStream.getTracks()) t.stop();
        } catch {
          // Try next camera lens
        }
      }
    } catch {
      // Ignore enumeration errors
    }
    return null;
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
        advanced: [{ focusMode: 'continuous' } as ExtendedConstraintSet],
      } as MediaTrackConstraints,
    };

    try {
      this.stream = await navigator.mediaDevices.getUserMedia(constraints);
    } catch {
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: this.facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
      } catch {
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
      }
    }

    let track = this.getVideoTrack();

    // If rear camera landed on a fixed-focus secondary lens, swap to an autofocus lens
    if (this.facing === 'environment' && track && !this.hasAutofocus(track)) {
      const better = await this.pickAutofocusRearCamera(track);
      if (better) {
        for (const t of this.stream.getTracks()) t.stop();
        this.stream = better;
        track = this.getVideoTrack();
      }
    }

    await this.enableContinuousAutofocus(track);

    videoEl.srcObject = this.stream;
    await videoEl.play();
    this.active = true;
  }

  async refocus(normX = 0.5, normY = 0.5): Promise<boolean> {
    const track = this.getVideoTrack();
    if (!track || typeof track.applyConstraints !== 'function') return false;
    const caps = this.getCapabilities(track);
    if (!caps?.focusMode?.length) return false;

    const x = Math.min(1, Math.max(0, normX));
    const y = Math.min(1, Math.max(0, normY));

    if (this.refocusTimer !== null) {
      window.clearTimeout(this.refocusTimer);
      this.refocusTimer = null;
    }

    try {
      if (caps.focusMode.includes('single-shot')) {
        await track.applyConstraints({
          advanced: [{ focusMode: 'single-shot', pointsOfInterest: [{ x, y }] } as ExtendedConstraintSet],
        } as MediaTrackConstraints);

        if (caps.focusMode.includes('continuous')) {
          this.refocusTimer = window.setTimeout(() => {
            void this.enableContinuousAutofocus(this.getVideoTrack());
          }, 900);
        }
        return true;
      }

      if (caps.focusMode.includes('continuous')) {
        await track.applyConstraints({
          advanced: [{ focusMode: 'continuous', pointsOfInterest: [{ x, y }] } as ExtendedConstraintSet],
        } as MediaTrackConstraints);
        return true;
      }
    } catch {
      // Retry without pointsOfInterest for browsers that only accept focusMode
      try {
        const mode = caps.focusMode.includes('single-shot') ? 'single-shot' : 'continuous';
        await track.applyConstraints({
          advanced: [{ focusMode: mode } as ExtendedConstraintSet],
        } as MediaTrackConstraints);
        if (mode === 'single-shot' && caps.focusMode.includes('continuous')) {
          this.refocusTimer = window.setTimeout(() => {
            void this.enableContinuousAutofocus(this.getVideoTrack());
          }, 900);
        }
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  async flip(videoEl: HTMLVideoElement): Promise<FacingMode> {
    this.facing = this.facing === 'environment' ? 'user' : 'environment';
    await this.start(videoEl, this.facing);
    return this.facing;
  }

  stop(videoEl?: HTMLVideoElement): void {
    if (this.refocusTimer !== null) {
      window.clearTimeout(this.refocusTimer);
      this.refocusTimer = null;
    }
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
