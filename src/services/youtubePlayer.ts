export interface YTPlayerInstance {
  loadVideoById: (videoId: string, startSeconds?: number) => void;
  cueVideoById: (videoId: string, startSeconds?: number) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (volume: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

export const YT_STATE = {
  UNSTARTED: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5,
} as const;

interface YTNamespace {
  Player: new (
    elementId: HTMLElement | string,
    options: {
      height?: string | number;
      width?: string | number;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { target: YTPlayerInstance; data: number }) => void;
        onError?: (event: { target: YTPlayerInstance; data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState?: typeof YT_STATE;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiLoadPromise: Promise<YTNamespace> | null = null;

export function loadYouTubeIframeAPI(): Promise<YTNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window unavailable'));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (apiLoadPromise) {
    return apiLoadPromise;
  }

  apiLoadPromise = new Promise<YTNamespace>((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src*="youtube.com/iframe_api"]'
    );

    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        reject(new Error('YouTube API failed to expose YT.Player'));
      }
    };

    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        apiLoadPromise = null;
        reject(new Error('Failed to load YouTube IFrame API script'));
      };
      document.head.appendChild(script);
    }

    // Fallback poll in case onYouTubeIframeAPIReady fired before listener attached
    const checkTimer = window.setInterval(() => {
      if (window.YT?.Player) {
        window.clearInterval(checkTimer);
        resolve(window.YT);
      }
    }, 150);

    window.setTimeout(() => {
      window.clearInterval(checkTimer);
      if (!window.YT?.Player) {
        apiLoadPromise = null;
        reject(new Error('Timed out loading YouTube IFrame API'));
      }
    }, 12000);
  });

  return apiLoadPromise;
}

export interface YouTubeControllerCallbacks {
  onStateChange: (state: number, player: YTPlayerInstance) => void;
  onError: (errorCode: number) => void;
}

export class YouTubeAudioController {
  private player: YTPlayerInstance | null = null;
  private isReady = false;
  private pendingVideoId: string | null = null;
  private pendingVolume = 82;
  private pendingSeek: number | null = null;
  private initPromise: Promise<void> | null = null;
  private containerEl: HTMLElement | null = null;
  private callbacks: YouTubeControllerCallbacks;

  constructor(callbacks: YouTubeControllerCallbacks) {
    this.callbacks = callbacks;
  }

  public setCallbacks(callbacks: YouTubeControllerCallbacks) {
    this.callbacks = callbacks;
  }

  public attachContainer(el: HTMLElement | null) {
    this.containerEl = el;
  }

  public async ensureReady(): Promise<void> {
    if (this.player && this.isReady) return;
    if (this.initPromise) return this.initPromise;

    if (!this.containerEl) {
      throw new Error('YouTube host container not mounted');
    }

    this.initPromise = loadYouTubeIframeAPI()
      .then(
        (YT) =>
          new Promise<void>((resolve) => {
            if (!this.containerEl) {
              resolve();
              return;
            }
            const mountTarget = document.createElement('div');
            this.containerEl.innerHTML = '';
            this.containerEl.appendChild(mountTarget);

            this.player = new YT.Player(mountTarget, {
              height: '200',
              width: '200',
              playerVars: {
                autoplay: 0,
                controls: 0,
                disablekb: 1,
                fs: 0,
                iv_load_policy: 3,
                modestbranding: 1,
                playsinline: 1,
                rel: 0,
                origin: window.location.origin,
              },
              events: {
                onReady: (e) => {
                  this.isReady = true;
                  e.target.setVolume(this.pendingVolume);
                  if (this.pendingVideoId) {
                    const vid = this.pendingVideoId;
                    const seek = this.pendingSeek || 0;
                    this.pendingVideoId = null;
                    this.pendingSeek = null;
                    e.target.loadVideoById(vid, seek);
                  }
                  resolve();
                },
                onStateChange: (e) => {
                  this.callbacks.onStateChange(e.data, e.target);
                },
                onError: (e) => {
                  this.callbacks.onError(e.data);
                },
              },
            });
          })
      )
      .catch((err) => {
        this.initPromise = null;
        throw err;
      });

    return this.initPromise;
  }

  public loadAndPlay(videoId: string, startSeconds = 0) {
    if (this.player && this.isReady) {
      this.player.setVolume(this.pendingVolume);
      this.player.loadVideoById(videoId, startSeconds);
      return;
    }
    this.pendingVideoId = videoId;
    this.pendingSeek = startSeconds;
    void this.ensureReady();
  }

  public play() {
    if (this.player && this.isReady) {
      this.player.playVideo();
    }
  }

  public pause() {
    this.pendingVideoId = null;
    if (this.player && this.isReady) {
      try {
        this.player.pauseVideo();
      } catch {
        // Ignore if player not active
      }
    }
  }

  public stop() {
    this.pendingVideoId = null;
    if (this.player && this.isReady) {
      try {
        this.player.stopVideo();
      } catch {
        // Ignore
      }
    }
  }

  public seekTo(seconds: number) {
    if (this.player && this.isReady) {
      this.player.seekTo(Math.max(0, seconds), true);
    } else {
      this.pendingSeek = seconds;
    }
  }

  public setVolume(normalized01: number) {
    const vol100 = Math.round(Math.min(1, Math.max(0, normalized01)) * 100);
    this.pendingVolume = vol100;
    if (this.player && this.isReady) {
      try {
        this.player.setVolume(vol100);
      } catch {
        // Ignore
      }
    }
  }

  public getCurrentTime(): number {
    if (this.player && this.isReady) {
      try {
        const t = this.player.getCurrentTime();
        return Number.isFinite(t) ? t : 0;
      } catch {
        return 0;
      }
    }
    return 0;
  }

  public getDuration(): number {
    if (this.player && this.isReady) {
      try {
        const d = this.player.getDuration();
        return Number.isFinite(d) && d > 0 ? d : 0;
      } catch {
        return 0;
      }
    }
    return 0;
  }

  public destroy() {
    if (this.player) {
      try {
        this.player.destroy();
      } catch {
        // Ignore
      }
      this.player = null;
    }
    this.isReady = false;
    this.initPromise = null;
  }
}
