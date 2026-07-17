import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";

import {
  lookupYouTubeVideo,
  type YouTubeResolverConfig,
} from "./resolver";

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => body,
  } as Response;
}

const input = {
  isrc: "usqx91300108",
  trackName: "Get Lucky",
  trackArtists: ["Daft Punk", "Pharrell Williams"],
};

const configWith = (
  fetchImpl: typeof fetch,
  apiKey: string | null = "youtube-key",
): YouTubeResolverConfig => ({ apiKey, fetchImpl });

describe("lookupYouTubeVideo", () => {
  it("does not fetch or cache a miss when the API key is absent", async () => {
    const fetchImpl = vi.fn();

    const result = await Effect.runPromise(
      lookupYouTubeVideo(
        input,
        configWith(fetchImpl as unknown as typeof fetch, null),
      ),
    );

    expect(result).toEqual({ cacheable: false, videoId: null });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("searches by ISRC and metadata for an embeddable video", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        items: [
          { id: {} },
          { id: { videoId: "5NV6Rdv1a3I" } },
        ],
      }),
    );

    const result = await Effect.runPromise(
      lookupYouTubeVideo(
        input,
        configWith(fetchImpl as unknown as typeof fetch),
      ),
    );

    expect(result).toEqual({ cacheable: true, videoId: "5NV6Rdv1a3I" });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=5&q=USQX91300108+Get+Lucky+Daft+Punk+Pharrell+Williams&videoEmbeddable=true&videoSyndicated=true&key=youtube-key",
    );
  });

  it("makes a successful empty search a cacheable miss", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ items: [] }));

    const result = await Effect.runPromise(
      lookupYouTubeVideo(
        input,
        configWith(fetchImpl as unknown as typeof fetch),
      ),
    );

    expect(result).toEqual({ cacheable: true, videoId: null });
  });

  it("does not cache transient request failures", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}, false, 429));

    const result = await Effect.runPromise(
      lookupYouTubeVideo(
        input,
        configWith(fetchImpl as unknown as typeof fetch),
      ),
    );

    expect(result).toEqual({ cacheable: false, videoId: null });
  });

  it("does not cache network failures", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("network down");
    });

    const result = await Effect.runPromise(
      lookupYouTubeVideo(
        input,
        configWith(fetchImpl as unknown as typeof fetch),
      ),
    );

    expect(result).toEqual({ cacheable: false, videoId: null });
  });
});
