export const YOUTUBE_VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

export function isValidYouTubeVideoId(videoId?: string | null): videoId is string {
  return typeof videoId === 'string' && YOUTUBE_VIDEO_ID_REGEX.test(videoId.trim());
}

export function getYouTubeErrorMessage(code: number): string {
  switch (code) {
    case 2:
      return 'Invalid YouTube video ID for this track.';
    case 5:
      return 'YouTube player encountered a playback error in this browser.';
    case 100:
      return 'This YouTube track is unavailable, private, or deleted.';
    case 101:
    case 150:
      return 'This YouTube track is restricted from embedded playback.';
    case -3:
      return 'YouTube stream timed out while loading. Please try again.';
    case -2:
      return 'Could not connect to the YouTube player. Check your connection.';
    default:
      return 'YouTube stream is unavailable for this track.';
  }
}

export interface YTPlayerInstance {
  loadVideoById: (videoId: string, startSeconds?: number) => void;
  cueVideoById: (videoId: string, startSeconds?: number) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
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
    let settled = false;
    const finishResolve = (yt: YTNamespace) => {
      if (settled) return;
      settled = true;
      window.clearInterval(checkTimer);
      window.clearTimeout(timeoutTimer);
      resolve(yt);
    };
    const finishReject = (err: Error) => {
      if (settled) return;
      settled = true;
      window.clearInterval(checkTimer);
      window.clearTimeout(timeoutTimer);
      apiLoadPromise = null;
      reject(err);
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src*="youtube.com/iframe_api"]'
    );

    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      if (window.YT?.Player) {
        finishResolve(window.YT);
      } else {
        finishReject(new Error('YouTube API failed to expose YT.Player'));
      }
    };

    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        finishReject(new Error('Failed to load YouTube IFrame API script'));
      };
      document.head.appendChild(script);
    }

    // Fallback poll in case onYouTubeIframeAPIReady fired before listener attached
    const checkTimer = window.setInterval(() => {
      if (window.YT?.Player) {
        finishResolve(window.YT);
      }
    }, 150);

    const timeoutTimer = window.setTimeout(() => {
      if (!window.YT?.Player) {
        finishReject(new Error('Timed out loading YouTube IFrame API'));
      }
    }, 12000);
  });

  return apiLoadPromise;
}

export interface YouTubeControllerCallbacks {
  onStateChange: (state: number, player: YTPlayerInstance, sessionId: number) => void;
  onError: (errorCode: number, sessionId: number) => void;
}

const YT_LOAD_WATCHDOG_MS = 14000;

export class YouTubeAudioController {
  private player: YTPlayerInstance | null = null;
  private isReady = false;
  private isDestroyed = false;
  private pendingVideoId: string | null = null;
  private pendingVolume = 82;
  private pendingMuted = false;
  private pendingSeek: number | null = null;
  private activeSessionId = 0;
  private loadWatchdogTimer: number | null = null;
  private initPromise: Promise<void> | null = null;
  private containerEl: HTMLElement | null = null;
  private callbacks: YouTubeControllerCallbacks;

  constructor(callbacks: YouTubeControllerCallbacks) {
    this.callbacks = callbacks;
  }

  private clearLoadWatchdog() {
    if (this.loadWatchdogTimer !== null) {
      window.clearTimeout(this.loadWatchdogTimer);
      this.loadWatchdogTimer = null;
    }
  }

  private armLoadWatchdog(sessionId: number) {
    this.clearLoadWatchdog();
    if (typeof window === 'undefined') return;
    this.loadWatchdogTimer = window.setTimeout(() => {
      this.loadWatchdogTimer = null;
      if (this.isDestroyed || this.activeSessionId !== sessionId) return;
      this.stop();
      this.callbacks.onError(-3, sessionId);
    }, YT_LOAD_WATCHDOG_MS);
  }

  public setCallbacks(callbacks: YouTubeControllerCallbacks) {
    this.callbacks = callbacks;
  }

  public attachContainer(el: HTMLElement | null) {
    this.containerEl = el;
  }

  public async ensureReady(): Promise<void> {
    if (this.isDestroyed) {
      throw new Error('YouTube controller has been destroyed');
    }
    if (this.player && this.isReady) return;
    if (this.initPromise) return this.initPromise;

    if (!this.containerEl) {
      throw new Error('YouTube host container not mounted');
    }

    this.initPromise = loadYouTubeIframeAPI()
      .then(
        (YT) =>
          new Promise<void>((resolve, reject) => {
            if (this.isDestroyed || !this.containerEl) {
              resolve();
              return;
            }
            const mountTarget = document.createElement('div');
            this.containerEl.innerHTML = '';
            this.containerEl.appendChild(mountTarget);

            const readyTimeout = window.setTimeout(() => {
              if (!this.isReady && !this.isDestroyed) {
                this.initPromise = null;
                if (this.player) {
                  try {
                    this.player.destroy();
                  } catch {
                    // Ignore destroy errors
                  }
                  this.player = null;
                }
                reject(new Error('YouTube player onReady timed out'));
              }
            }, 12000);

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
                  window.clearTimeout(readyTimeout);
                  if (this.isDestroyed) {
                    try {
                      e.target.destroy();
                    } catch {
                      // Ignore
                    }
                    resolve();
                    return;
                  }
                  this.isReady = true;
                  try {
                    e.target.setVolume(this.pendingVolume);
                    if (this.pendingMuted) e.target.mute();
                    else e.target.unMute();
                  } catch {
                    // Ignore initial volume errors
                  }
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
                  if (this.isDestroyed) return;
                  if (
                    e.data === YT_STATE.PLAYING ||
                    e.data === YT_STATE.PAUSED ||
                    e.data === YT_STATE.ENDED
                  ) {
                    this.clearLoadWatchdog();
                  }
                  this.callbacks.onStateChange(e.data, e.target, this.activeSessionId);
                },
                onError: (e) => {
                  if (this.isDestroyed) return;
                  this.clearLoadWatchdog();
                  this.callbacks.onError(e.data, this.activeSessionId);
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

  public loadAndPlay(videoId: string, startSeconds = 0, sessionId = 0) {
    if (this.isDestroyed) return;
    this.activeSessionId = sessionId;
    this.clearLoadWatchdog();

    const cleanVideoId = videoId.trim();
    if (!isValidYouTubeVideoId(cleanVideoId)) {
      this.pendingVideoId = null;
      this.pendingSeek = null;
      this.callbacks.onError(2, sessionId);
      return;
    }

    this.armLoadWatchdog(sessionId);

    if (this.player && this.isReady) {
      try {
        this.player.setVolume(this.pendingVolume);
        if (this.pendingMuted) this.player.mute();
        else this.player.unMute();
        this.player.loadVideoById(cleanVideoId, startSeconds);
      } catch {
        this.clearLoadWatchdog();
        this.callbacks.onError(-1, sessionId);
      }
      return;
    }

    this.pendingVideoId = cleanVideoId;
    this.pendingSeek = startSeconds;
    void this.ensureReady().catch(() => {
      if (!this.isDestroyed && this.activeSessionId === sessionId) {
        this.clearLoadWatchdog();
        this.pendingVideoId = null;
        this.pendingSeek = null;
        this.callbacks.onError(-2, sessionId);
      }
    });
  }

  public play() {
    if (this.player && this.isReady && !this.isDestroyed) {
      try {
        this.player.playVideo();
      } catch {
        // Ignore if player not active
      }
    }
  }

  public pause() {
    this.clearLoadWatchdog();
    this.pendingVideoId = null;
    if (this.player && this.isReady && !this.isDestroyed) {
      try {
        this.player.pauseVideo();
      } catch {
        // Ignore if player not active
      }
    }
  }

  public stop() {
    this.clearLoadWatchdog();
    this.pendingVideoId = null;
    this.pendingSeek = null;
    if (this.player && this.isReady && !this.isDestroyed) {
      try {
        this.player.stopVideo();
      } catch {
        // Ignore
      }
    }
  }

  public seekTo(seconds: number) {
    const safeSec = Math.max(0, seconds);
    if (this.player && this.isReady && !this.isDestroyed) {
      try {
        this.player.seekTo(safeSec, true);
      } catch {
        // Ignore
      }
    } else {
      this.pendingSeek = safeSec;
    }
  }

  public setVolume(normalized01: number) {
    const vol100 = Math.round(Math.min(1, Math.max(0, normalized01)) * 100);
    this.pendingVolume = vol100;
    if (this.player && this.isReady && !this.isDestroyed) {
      try {
        this.player.setVolume(vol100);
      } catch {
        // Ignore
      }
    }
  }

  public setMuted(muted: boolean) {
    this.pendingMuted = muted;
    if (this.player && this.isReady && !this.isDestroyed) {
      try {
        if (muted) this.player.mute();
        else this.player.unMute();
      } catch {
        // Ignore
      }
    }
  }

  public getCurrentTime(): number {
    if (this.player && this.isReady && !this.isDestroyed) {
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
    if (this.player && this.isReady && !this.isDestroyed) {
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
    this.isDestroyed = true;
    this.clearLoadWatchdog();
    this.pendingVideoId = null;
    this.pendingSeek = null;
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
