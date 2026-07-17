/**
 * Pure track-resolution logic, shared by `playback.resolveTrack`. Kept free of
 * Convex/Effect so it's trivially unit-testable: given what we know about a
 * queue item (its canonical ISRC, source provider/id, and cached hints), decide
 * how to produce the requested provider's track id.
 */

export type PlaybackProviderId = "spotify" | "apple";
export type TrackSourceProvider = PlaybackProviderId | "deezer";

export interface ProviderHints {
  apple?: string | null;
  deezer?: string | null;
  spotify?: string | null;
}

export interface ResolutionInputs {
  /** Canonical recording id; may be absent (album-track adds, legacy rows). */
  isrc: string | null;
  /** Provider-local id supplied by sourceProvider. */
  trackId: string;
  /** Catalog that supplied trackId; null on legacy queue documents. */
  sourceProvider: TrackSourceProvider | null;
  /** Previously cached per-provider results. */
  hints: ProviderHints;
}

export type Resolution =
  /** Already known (string id, or null = known-unavailable). No write needed. */
  | { kind: "cached"; providerTrackId: string | null }
  /** Freshly derived id to return and persist as a positive hint. */
  | { kind: "resolved"; providerTrackId: string }
  /** Apple id must be fetched from the catalog by ISRC, then cached. */
  | { kind: "needsAppleFetch"; isrc: string }
  /** Cannot resolve (no ISRC to look up). Persist a negative hint. */
  | { kind: "unavailable" };

export function chooseResolution(
  provider: PlaybackProviderId,
  inputs: ResolutionInputs,
): Resolution {
  const cached = inputs.hints[provider];
  if (cached !== undefined) {
    return { kind: "cached", providerTrackId: cached };
  }

  if (inputs.sourceProvider === provider) {
    // The source id is already in the requested provider's namespace. Cache it
    // as a hint so subsequent reads no longer need the origin fallback.
    return { kind: "resolved", providerTrackId: inputs.trackId };
  }

  if (provider === "apple" && inputs.isrc) {
    return { kind: "needsAppleFetch", isrc: inputs.isrc };
  }

  return { kind: "unavailable" };
}
