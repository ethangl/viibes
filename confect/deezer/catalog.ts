/**
 * Deezer-backed implementation of the provider-neutral catalog search.
 *
 * Deezer's public track search needs no user authorization. The adapter keeps
 * Deezer-specific response fields at this boundary and returns the narrow track
 * shape consumed by the queue and search UI. Artist results intentionally stay
 * empty until artist pages are moved off Apple Music; exposing Deezer artist
 * ids to the existing Apple-backed routes would create broken navigation.
 */

import { Data, Effect } from "effect";

const DEEZER_API = "https://api.deezer.com";
const SEARCH_LIMIT = 25;

export interface DeezerCatalogConfig {
  fetchImpl: typeof fetch;
}

export function readDeezerCatalogConfig(): DeezerCatalogConfig {
  return { fetchImpl: fetch };
}

/** The request failed before Deezer returned a usable HTTP response. */
export class DeezerCatalogNetworkError extends Data.TaggedError(
  "DeezerCatalogNetworkError",
)<{
  readonly cause: unknown;
}> {}

/** Deezer returned a non-successful HTTP response. */
export class DeezerCatalogRequestFailed extends Data.TaggedError(
  "DeezerCatalogRequestFailed",
)<{
  readonly status: number;
}> {}

type DeezerCatalogError =
  | DeezerCatalogNetworkError
  | DeezerCatalogRequestFailed;

const deezerRequest = <T>(
  path: string,
  fetchImpl: typeof fetch,
): Effect.Effect<T, DeezerCatalogError> =>
  Effect.gen(function* () {
    const response = yield* Effect.tryPromise({
      try: () => fetchImpl(`${DEEZER_API}${path}`),
      catch: (cause) => new DeezerCatalogNetworkError({ cause }),
    });

    if (!response.ok) {
      return yield* Effect.fail(
        new DeezerCatalogRequestFailed({ status: response.status }),
      );
    }

    return yield* Effect.tryPromise({
      try: () => response.json() as Promise<T>,
      catch: (cause) => new DeezerCatalogNetworkError({ cause }),
    });
  });

interface DeezerTrackResource {
  id?: number;
  title?: string;
  title_short?: string;
  isrc?: string;
  duration?: number;
  rank?: number;
  artist?: {
    name?: string;
  };
  album?: {
    title?: string;
    cover_medium?: string;
  };
}

interface DeezerSearchResponse {
  data?: DeezerTrackResource[];
  error?: unknown;
}

export interface DeezerCatalogTrack {
  id: string;
  sourceProvider: "deezer";
  name: string;
  artist: string;
  albumName: string;
  albumImage: string | null;
  durationMs: number;
  isrc: string | null;
}

export interface DeezerCatalogSearchResults {
  tracks: DeezerCatalogTrack[];
  artists: [];
}

const EMPTY_SEARCH_RESULTS: DeezerCatalogSearchResults = {
  tracks: [],
  artists: [],
};

function mapTrack(track: DeezerTrackResource): DeezerCatalogTrack | null {
  if (track.id === undefined) return null;

  const isrc = track.isrc?.trim().toUpperCase() || null;
  const durationSeconds = track.duration ?? 0;

  return {
    id: String(track.id),
    sourceProvider: "deezer",
    name: track.title ?? track.title_short ?? "(unknown)",
    artist: track.artist?.name ?? "",
    albumName: track.album?.title ?? "",
    albumImage: track.album?.cover_medium ?? null,
    durationMs: Number.isFinite(durationSeconds)
      ? Math.max(0, Math.round(durationSeconds * 1_000))
      : 0,
    isrc,
  };
}

function popularityRank(track: DeezerTrackResource): number {
  return Number.isFinite(track.rank) ? (track.rank ?? 0) : 0;
}

/**
 * Search Deezer tracks by free text. Search is best-effort: request and payload
 * failures are logged and folded into an empty result so the search UI remains
 * usable when the provider is unavailable.
 */
export function searchDeezerCatalog(
  query: string,
  config: DeezerCatalogConfig = readDeezerCatalogConfig(),
): Effect.Effect<DeezerCatalogSearchResults> {
  const params = new URLSearchParams({
    q: query,
    limit: String(SEARCH_LIMIT),
  });

  return deezerRequest<DeezerSearchResponse>(
    `/search/track?${params.toString()}`,
    config.fetchImpl,
  ).pipe(
    Effect.map((body): DeezerCatalogSearchResults => {
      if (body.error) return EMPTY_SEARCH_RESULTS;

      return {
        tracks: [...(body.data ?? [])]
          .sort(
            (left, right) => popularityRank(right) - popularityRank(left),
          )
          .flatMap((track) => {
            const mapped = mapTrack(track);
            return mapped ? [mapped] : [];
          }),
        artists: [],
      };
    }),
    Effect.tapError((error) =>
      Effect.sync(() =>
        console.error("[deezer-catalog] search failed", { query, error }),
      ),
    ),
    Effect.catchAll(() => Effect.succeed(EMPTY_SEARCH_RESULTS)),
  );
}
