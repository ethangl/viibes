import { describe, expect, it } from "vitest";

import { toQueuedTrackInput } from "./use-room-actions";

describe("toQueuedTrackInput", () => {
  it("preserves the catalog source and provider track id for resolution", () => {
    expect(
      toQueuedTrackInput({
        id: "3135556",
        sourceProvider: "deezer",
        name: "Harder, Better, Faster, Stronger",
        artist: "Daft Punk",
        albumName: "Discovery",
        albumImage: "cover.jpg",
        durationMs: 226_000,
        isrc: "GBDUW0000059",
      }),
    ).toEqual({
      trackId: "3135556",
      sourceProvider: "deezer",
      isrc: "GBDUW0000059",
      trackName: "Harder, Better, Faster, Stronger",
      trackArtists: ["Daft Punk"],
      trackImageUrl: "cover.jpg",
      trackDurationMs: 226_000,
    });
  });
});
