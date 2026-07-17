import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useYouTubePlaybackProvider } from "./use-youtube-playback-provider";

interface MockPlayerOptions {
  events: {
    onAutoplayBlocked: () => void;
    onError: (event: { data: number; target: MockPlayer }) => void;
    onReady: (event: { target: MockPlayer }) => void;
    onStateChange: (event: { data: number; target: MockPlayer }) => void;
  };
  playerVars: Record<string, unknown>;
}

let latestPlayer: MockPlayer | null = null;

function rememberPlayer(player: MockPlayer) {
  latestPlayer = player;
}

class MockPlayer {
  currentTime = 0;
  destroyed = false;
  duration = 240;
  state = -1;
  videoId: string | undefined;

  constructor(
    readonly element: HTMLElement,
    readonly options: MockPlayerOptions,
  ) {
    rememberPlayer(this);
    queueMicrotask(() => options.events.onReady({ target: this }));
  }

  destroy() {
    this.destroyed = true;
  }

  getCurrentTime() {
    return this.currentTime;
  }

  getDuration() {
    return this.duration;
  }

  getPlayerState() {
    return this.state;
  }

  getVideoData() {
    return { video_id: this.videoId };
  }

  loadVideoById({
    videoId,
    startSeconds,
  }: {
    videoId: string;
    startSeconds: number;
  }) {
    this.videoId = videoId;
    this.currentTime = startSeconds;
    this.state = 1;
    this.options.events.onStateChange({ data: this.state, target: this });
  }

  pauseVideo() {
    this.state = 2;
    this.options.events.onStateChange({ data: this.state, target: this });
  }

  playVideo() {
    this.state = 1;
    this.options.events.onStateChange({ data: this.state, target: this });
  }

  seekTo(seconds: number) {
    this.currentTime = seconds;
  }
}

describe("useYouTubePlaybackProvider", () => {
  beforeEach(() => {
    latestPlayer = null;
    window.YT = {
      Player: MockPlayer as never,
    };
  });

  afterEach(() => {
    delete window.YT;
  });

  it("initializes on a visible viewport and plays a resolved video id", async () => {
    const host = document.createElement("div");
    const { result } = renderHook(() => useYouTubePlaybackProvider());

    act(() => result.current.viewportRef(host));

    await waitFor(() => expect(result.current.status).toBe("authorized"));
    expect(latestPlayer?.options.playerVars).toMatchObject({
      controls: 1,
      enablejsapi: 1,
      playsinline: 1,
    });

    await act(async () => {
      await result.current.syncTrack(
        {
          id: "5NV6Rdv1a3I",
          name: "Get Lucky",
          artist: "Daft Punk",
          albumImage: null,
          durationMs: 240_000,
        },
        45_000,
      );
    });

    expect(latestPlayer?.videoId).toBe("5NV6Rdv1a3I");
    expect(latestPlayer?.currentTime).toBe(45);
    expect(result.current.snapshot).toEqual({
      trackKey: "5NV6Rdv1a3I",
      paused: false,
      positionMs: 45_000,
      durationMs: 240_000,
    });
  });

  it("toggles the native player and destroys it when the viewport unmounts", async () => {
    const host = document.createElement("div");
    const { result } = renderHook(() => useYouTubePlaybackProvider());
    act(() => result.current.viewportRef(host));
    await waitFor(() => expect(result.current.status).toBe("authorized"));

    latestPlayer!.state = 1;
    await act(async () => result.current.togglePlay());
    expect(latestPlayer?.state).toBe(2);

    const player = latestPlayer;
    act(() => result.current.viewportRef(null));
    expect(player?.destroyed).toBe(true);
    expect(result.current.status).toBe("idle");
    expect(result.current.snapshot).toBeNull();
  });

  it("surfaces the IFrame API autoplay-blocked event as NotAllowedError", async () => {
    const host = document.createElement("div");
    const { result } = renderHook(() => useYouTubePlaybackProvider());
    act(() => result.current.viewportRef(host));
    await waitFor(() => expect(result.current.status).toBe("authorized"));

    latestPlayer!.loadVideoById = () => {
      latestPlayer!.options.events.onAutoplayBlocked();
    };

    await expect(
      result.current.syncTrack(
        {
          id: "blocked-video",
          name: "Blocked",
          artist: "Artist",
          albumImage: null,
          durationMs: 180_000,
        },
        0,
      ),
    ).rejects.toMatchObject({ name: "NotAllowedError" });
  });
});
