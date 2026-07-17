import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";

import {
  searchDeezerCatalog,
  type DeezerCatalogConfig,
} from "./catalog";

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => body,
  } as Response;
}

const configWith = (fetchImpl: typeof fetch): DeezerCatalogConfig => ({
  fetchImpl,
});

describe("searchDeezerCatalog", () => {
  it("maps Deezer tracks into the provider-neutral search shape", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        data: [
          {
            id: 3135556,
            title: "Harder, Better, Faster, Stronger",
            title_short: "Harder, Better, Faster, Stronger",
            isrc: " gbduw0000059 ",
            duration: 226,
            artist: { name: "Daft Punk" },
            album: {
              title: "Discovery",
              cover_medium: "https://images/cover.jpg",
            },
          },
        ],
        next:
          "https://api.deezer.com/search/track?q=harder+better&limit=25&order=RANKING&index=25",
      }),
    );

    const results = await Effect.runPromise(
      searchDeezerCatalog(
        { query: "harder better", index: 0 },
        configWith(fetchImpl as unknown as typeof fetch),
      ),
    );

    expect(results).toEqual({
      tracks: [
        {
          id: "3135556",
          sourceProvider: "deezer",
          name: "Harder, Better, Faster, Stronger",
          artist: "Daft Punk",
          albumName: "Discovery",
          albumImage: "https://images/cover.jpg",
          durationMs: 226_000,
          isrc: "GBDUW0000059",
        },
      ],
      artists: [],
      nextIndex: 25,
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.deezer.com/search/track?q=harder+better&limit=25&index=0&order=RANKING",
    );
  });

  it("preserves Deezer's ranking across pages", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        data: [
          { id: 1, title: "Middle", rank: 500_000 },
          { id: 2, title: "Most popular", rank: 900_000 },
          { id: 3, title: "No popularity" },
          { id: 4, title: "Least popular", rank: 100_000 },
        ],
        next:
          "https://api.deezer.com/search/track?q=ranked&limit=25&order=RANKING&index=50",
      }),
    );

    const results = await Effect.runPromise(
      searchDeezerCatalog(
        { query: "ranked", index: 25 },
        configWith(fetchImpl as unknown as typeof fetch),
      ),
    );

    expect(results.tracks.map((track) => track.name)).toEqual([
      "Middle",
      "Most popular",
      "No popularity",
      "Least popular",
    ]);
    expect(results.nextIndex).toBe(50);
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.deezer.com/search/track?q=ranked&limit=25&index=25&order=RANKING",
    );
  });

  it("drops malformed rows and defaults missing optional metadata", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        data: [
          {},
          {
            id: 42,
            title_short: "Unknown album track",
            duration: Number.NaN,
          },
        ],
      }),
    );

    const results = await Effect.runPromise(
      searchDeezerCatalog(
        { query: "unknown", index: 0 },
        configWith(fetchImpl as unknown as typeof fetch),
      ),
    );

    expect(results.tracks).toEqual([
      {
        id: "42",
        sourceProvider: "deezer",
        name: "Unknown album track",
        artist: "",
        albumName: "",
        albumImage: null,
        durationMs: 0,
        isrc: null,
      },
    ]);
  });

  it("returns empty results when Deezer returns an API error payload", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ error: { type: "DataException", message: "bad query" } }),
    );

    const results = await Effect.runPromise(
      searchDeezerCatalog(
        { query: "anything", index: 0 },
        configWith(fetchImpl as unknown as typeof fetch),
      ),
    );

    expect(results).toEqual({ tracks: [], artists: [], nextIndex: null });
  });

  it("returns empty results on a non-ok response", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}, false, 500));

    const results = await Effect.runPromise(
      searchDeezerCatalog(
        { query: "anything", index: 0 },
        configWith(fetchImpl as unknown as typeof fetch),
      ),
    );

    expect(results).toEqual({ tracks: [], artists: [], nextIndex: null });
  });

  it("returns empty results when the request throws", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("network down");
    });

    const results = await Effect.runPromise(
      searchDeezerCatalog(
        { query: "anything", index: 0 },
        configWith(fetchImpl as unknown as typeof fetch),
      ),
    );

    expect(results).toEqual({ tracks: [], artists: [], nextIndex: null });
  });
});
