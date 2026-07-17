import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefCallback,
} from "react";

import type {
  CanonicalTrack,
  PlaybackConnectionStatus,
  PlaybackProvider,
  PlaybackSnapshot,
} from "./types";

const YOUTUBE_IFRAME_API_SRC = "https://www.youtube.com/iframe_api";
const PLAYBACK_START_TIMEOUT_MS = 10_000;

const PLAYER_STATE = {
  ended: 0,
  playing: 1,
  paused: 2,
  buffering: 3,
  cued: 5,
  unstarted: -1,
} as const;

interface YouTubeVideoData {
  video_id?: string;
}

interface YouTubePlayer {
  destroy(): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  getVideoData(): YouTubeVideoData;
  loadVideoById(options: { videoId: string; startSeconds: number }): void;
  pauseVideo(): void;
  playVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
}

interface YouTubePlayerEvent {
  target: YouTubePlayer;
}

interface YouTubePlayerStateEvent extends YouTubePlayerEvent {
  data: number;
}

interface YouTubePlayerErrorEvent extends YouTubePlayerEvent {
  data: number;
}

interface YouTubePlayerOptions {
  width: string;
  height: string;
  playerVars: {
    controls: 1;
    enablejsapi: 1;
    origin: string;
    playsinline: 1;
  };
  events: {
    onAutoplayBlocked: () => void;
    onError: (event: YouTubePlayerErrorEvent) => void;
    onReady: (event: YouTubePlayerEvent) => void;
    onStateChange: (event: YouTubePlayerStateEvent) => void;
  };
}

interface YouTubeIframeApi {
  Player: new (
    element: HTMLElement,
    options: YouTubePlayerOptions,
  ) => YouTubePlayer;
}

declare global {
  interface Window {
    YT?: YouTubeIframeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let iframeApiPromise: Promise<YouTubeIframeApi> | null = null;

function loadYouTubeIframeApi(): Promise<YouTubeIframeApi> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("YouTube playback requires a browser."));
  }
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (iframeApiPromise) return iframeApiPromise;

  iframeApiPromise = new Promise<YouTubeIframeApi>((resolve, reject) => {
    const previousReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      window.onYouTubeIframeAPIReady = previousReady;
      previousReady?.();
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        reject(new Error("YouTube IFrame API loaded without a player."));
      }
    };

    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${YOUTUBE_IFRAME_API_SRC}"]`,
    );
    if (existing) {
      existing.addEventListener(
        "error",
        () => reject(new Error("YouTube IFrame API failed to load.")),
        { once: true },
      );
      return;
    }

    const script = document.createElement("script");
    script.src = YOUTUBE_IFRAME_API_SRC;
    script.async = true;
    script.onerror = () => {
      iframeApiPromise = null;
      reject(new Error("YouTube IFrame API failed to load."));
    };
    document.head.appendChild(script);
  });

  const pendingPromise = iframeApiPromise;
  void pendingPromise.catch(() => {
    if (iframeApiPromise === pendingPromise) iframeApiPromise = null;
  });

  return iframeApiPromise;
}

interface PendingPlayback {
  reject: (reason: Error) => void;
  resolve: () => void;
  timeoutId: ReturnType<typeof setTimeout>;
}

export interface YouTubePlaybackProvider extends PlaybackProvider {
  error: string | null;
  status: PlaybackConnectionStatus;
  /** Retry player initialization after a script or construction failure. */
  connect: () => Promise<void>;
  /** Mount point for the policy-required visible YouTube player. */
  viewportRef: RefCallback<HTMLDivElement>;
}

export function useYouTubePlaybackProvider(): YouTubePlaybackProvider {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const pendingPlaybackRef = useRef<PendingPlayback | null>(null);
  const [status, setStatus] = useState<PlaybackConnectionStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<PlaybackSnapshot | null>(null);

  const recomputeSnapshot = useCallback(() => {
    const player = playerRef.current;
    if (!player) {
      setSnapshot(null);
      return;
    }

    const state = player.getPlayerState();
    setSnapshot({
      trackKey: player.getVideoData().video_id ?? null,
      paused:
        state !== PLAYER_STATE.playing && state !== PLAYER_STATE.buffering,
      positionMs: Math.round(player.getCurrentTime() * 1000),
      durationMs: Math.round(player.getDuration() * 1000),
    });
  }, []);

  const settlePendingPlayback = useCallback(
    (result: { error: Error } | { started: true }) => {
      const pending = pendingPlaybackRef.current;
      if (!pending) return;
      pendingPlaybackRef.current = null;
      clearTimeout(pending.timeoutId);
      if ("error" in result) pending.reject(result.error);
      else pending.resolve();
    },
    [],
  );

  const initialize = useCallback(async () => {
    const host = hostRef.current;
    if (!host || playerRef.current) return;

    setStatus("loading");
    setError(null);
    try {
      const YT = await loadYouTubeIframeApi();
      if (hostRef.current !== host || playerRef.current) return;

      // Let React own the wrapper and the IFrame API own only an imperative
      // child. The API replaces its target node with an iframe.
      const mount = document.createElement("div");
      host.replaceChildren(mount);
      const player = new YT.Player(mount, {
        width: "100%",
        height: "100%",
        playerVars: {
          controls: 1,
          enablejsapi: 1,
          origin: window.location.origin,
          playsinline: 1,
        },
        events: {
          onReady: (event) => {
            playerRef.current = event.target;
            setStatus("authorized");
            recomputeSnapshot();
          },
          onStateChange: (event) => {
            if (event.data === PLAYER_STATE.playing) {
              settlePendingPlayback({ started: true });
            }
            recomputeSnapshot();
          },
          onAutoplayBlocked: () => {
            settlePendingPlayback({
              error: new DOMException(
                "YouTube playback was blocked until the user interacts.",
                "NotAllowedError",
              ),
            });
          },
          onError: (event) => {
            settlePendingPlayback({
              error: new Error(
                `YouTube could not play this video (error ${event.data}).`,
              ),
            });
            recomputeSnapshot();
          },
        },
      });
      playerRef.current = player;
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : "YouTube player failed.";
      setStatus("error");
      setError(message);
    }
  }, [recomputeSnapshot, settlePendingPlayback]);

  const destroyPlayer = useCallback(() => {
    settlePendingPlayback({
      error: new Error("YouTube player was removed before playback started."),
    });
    playerRef.current?.destroy();
    playerRef.current = null;
    hostRef.current?.replaceChildren();
    setSnapshot(null);
  }, [settlePendingPlayback]);

  const viewportRef = useCallback<RefCallback<HTMLDivElement>>(
    (node) => {
      if (node === hostRef.current) return;
      if (hostRef.current) destroyPlayer();
      hostRef.current = node;
      if (node) {
        void initialize();
      } else {
        setStatus("idle");
        setError(null);
      }
    },
    [destroyPlayer, initialize],
  );

  const connect = useCallback(async () => {
    if (status === "error") destroyPlayer();
    await initialize();
  }, [destroyPlayer, initialize, status]);

  const syncTrack = useCallback(
    async (track: CanonicalTrack, offsetMs: number) => {
      const player = playerRef.current;
      if (!player || status !== "authorized") {
        throw new Error("YouTube player is not ready.");
      }

      const startSeconds = Math.max(0, offsetMs / 1000);
      const currentVideoId = player.getVideoData().video_id;

      if (
        currentVideoId === track.id &&
        player.getPlayerState() === PLAYER_STATE.playing
      ) {
        player.seekTo(startSeconds, true);
        recomputeSnapshot();
        return;
      }

      await new Promise<void>((resolve, reject) => {
        settlePendingPlayback({
          error: new Error("A newer YouTube playback request replaced this one."),
        });
        const timeoutId = setTimeout(() => {
          settlePendingPlayback({
            error: new Error("YouTube playback did not start in time."),
          });
        }, PLAYBACK_START_TIMEOUT_MS);
        pendingPlaybackRef.current = { reject, resolve, timeoutId };

        if (currentVideoId === track.id) {
          player.seekTo(startSeconds, true);
          player.playVideo();
        } else {
          player.loadVideoById({ videoId: track.id, startSeconds });
        }
      });
      recomputeSnapshot();
    },
    [recomputeSnapshot, settlePendingPlayback, status],
  );

  const togglePlay = useCallback(async () => {
    const player = playerRef.current;
    if (!player) return;
    const state = player.getPlayerState();
    if (state === PLAYER_STATE.playing || state === PLAYER_STATE.buffering) {
      player.pauseVideo();
    } else {
      player.playVideo();
    }
    recomputeSnapshot();
  }, [recomputeSnapshot]);

  useEffect(() => {
    if (snapshot?.paused !== false) return;
    const intervalId = setInterval(recomputeSnapshot, 1000);
    return () => clearInterval(intervalId);
  }, [recomputeSnapshot, snapshot?.paused]);

  return useMemo(
    () => ({
      id: "youtube" as const,
      status,
      error,
      connect,
      snapshot,
      syncTrack,
      togglePlay,
      viewportRef,
    }),
    [
      connect,
      error,
      snapshot,
      status,
      syncTrack,
      togglePlay,
      viewportRef,
    ],
  );
}
