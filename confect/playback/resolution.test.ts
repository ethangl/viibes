import { describe, expect, it } from "vitest";

import { chooseResolution } from "./resolution";

describe("chooseResolution", () => {
  const base = {
    isrc: "USRC17607839",
    trackId: "spotify-track-1",
    sourceProvider: "spotify" as const,
    trackName: "Track One",
    trackArtists: ["Artist One"],
    hints: {},
  };

  it("resolves Spotify to the origin trackId without a fetch", () => {
    expect(chooseResolution("spotify", base)).toEqual({
      kind: "resolved",
      providerTrackId: "spotify-track-1",
    });
  });

  it("requests an Apple catalog fetch when the ISRC is present and uncached", () => {
    expect(chooseResolution("apple", base)).toEqual({
      kind: "needsAppleFetch",
      isrc: "USRC17607839",
    });
  });

  it("does not mistake a Deezer source id for a Spotify id", () => {
    expect(
      chooseResolution("spotify", {
        ...base,
        trackId: "3135556",
        sourceProvider: "deezer",
        hints: { deezer: "3135556" },
      }),
    ).toEqual({ kind: "unavailable" });
  });

  it("resolves an Apple source id without an ISRC lookup", () => {
    expect(
      chooseResolution("apple", {
        ...base,
        trackId: "apple-song-1",
        sourceProvider: "apple",
      }),
    ).toEqual({ kind: "resolved", providerTrackId: "apple-song-1" });
  });

  it("keeps legacy source-less rows resolvable through ISRC", () => {
    expect(
      chooseResolution("apple", { ...base, sourceProvider: null }),
    ).toEqual({ kind: "needsAppleFetch", isrc: "USRC17607839" });
  });

  it("requests a YouTube search using ISRC and track metadata", () => {
    expect(chooseResolution("youtube", base)).toEqual({
      kind: "needsYouTubeFetch",
      isrc: "USRC17607839",
      trackName: "Track One",
      trackArtists: ["Artist One"],
    });
  });

  it("reports YouTube unavailable when there is no ISRC to search", () => {
    expect(chooseResolution("youtube", { ...base, isrc: null })).toEqual({
      kind: "unavailable",
    });
  });

  it("returns a cached YouTube video id without searching again", () => {
    expect(
      chooseResolution("youtube", {
        ...base,
        hints: { youtube: "video-9" },
      }),
    ).toEqual({ kind: "cached", providerTrackId: "video-9" });
  });

  it("reports Apple unavailable when there is no ISRC to look up", () => {
    expect(chooseResolution("apple", { ...base, isrc: null })).toEqual({
      kind: "unavailable",
    });
  });

  it("returns a cached positive hint without re-resolving", () => {
    expect(
      chooseResolution("apple", { ...base, hints: { apple: "apple-song-9" } }),
    ).toEqual({ kind: "cached", providerTrackId: "apple-song-9" });
  });

  it("returns a cached negative hint (null) without re-fetching", () => {
    expect(
      chooseResolution("apple", { ...base, hints: { apple: null } }),
    ).toEqual({ kind: "cached", providerTrackId: null });
  });

  it("prefers a cached Spotify hint over identity resolution", () => {
    expect(
      chooseResolution("spotify", { ...base, hints: { spotify: "other-id" } }),
    ).toEqual({ kind: "cached", providerTrackId: "other-id" });
  });
});
