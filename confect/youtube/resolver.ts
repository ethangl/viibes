/**
 * Server-side YouTube video resolution for a canonical recording.
 *
 * The Data API does not expose an ISRC field or an ISRC filter. Instead,
 * `search.list` accepts free-text terms through `q`, so we search with the
 * recording's ISRC plus its title and artists. Results are restricted to
 * videos that can be embedded and played outside youtube.com because the
 * playback adapter will use the YouTube IFrame Player API.
 */

import { Data, Effect } from "effect";

const YOUTUBE_DATA_API = "https://www.googleapis.com/youtube/v3";
const SEARCH_LIMIT = 5;

export interface YouTubeResolverConfig {
  apiKey: string | null;
  fetchImpl: typeof fetch;
}

export function readYouTubeResolverConfig(): YouTubeResolverConfig {
  return {
    apiKey: process.env.YOUTUBE_DATA_API_KEY ?? null,
    fetchImpl: fetch,
  };
}

export class YouTubeResolverNetworkError extends Data.TaggedError(
  "YouTubeResolverNetworkError",
)<{
  readonly cause: unknown;
}> {}

export class YouTubeResolverRequestFailed extends Data.TaggedError(
  "YouTubeResolverRequestFailed",
)<{
  readonly status: number;
}> {}

type YouTubeResolverError =
  | YouTubeResolverNetworkError
  | YouTubeResolverRequestFailed;

interface YouTubeSearchResponse {
  items?: Array<{
    id?: {
      videoId?: string;
    };
  }>;
}

export interface YouTubeLookupInput {
  isrc: string;
  trackName: string;
  trackArtists: readonly string[];
}

export interface YouTubeLookupResult {
  /**
   * Whether the result is authoritative enough to cache. Missing credentials
   * and request failures are not cacheable; a successful empty search is.
   */
  cacheable: boolean;
  videoId: string | null;
}

const youtubeRequest = <T>(
  path: string,
  fetchImpl: typeof fetch,
): Effect.Effect<T, YouTubeResolverError> =>
  Effect.gen(function* () {
    const response = yield* Effect.tryPromise({
      try: () => fetchImpl(`${YOUTUBE_DATA_API}${path}`),
      catch: (cause) => new YouTubeResolverNetworkError({ cause }),
    });

    if (!response.ok) {
      return yield* Effect.fail(
        new YouTubeResolverRequestFailed({ status: response.status }),
      );
    }

    return yield* Effect.tryPromise({
      try: () => response.json() as Promise<T>,
      catch: (cause) => new YouTubeResolverNetworkError({ cause }),
    });
  });

/**
 * Resolve the first relevant, embeddable YouTube result for a recording.
 * `search.list` returns results in relevance order by default, so the ISRC-led
 * query and provider metadata do the ranking without a second quota-consuming
 * request.
 */
export function lookupYouTubeVideo(
  input: YouTubeLookupInput,
  config: YouTubeResolverConfig = readYouTubeResolverConfig(),
): Effect.Effect<YouTubeLookupResult> {
  const { apiKey, fetchImpl } = config;
  if (!apiKey) {
    return Effect.succeed({ cacheable: false, videoId: null });
  }

  const query = [
    input.isrc.trim().toUpperCase(),
    input.trackName.trim(),
    ...input.trackArtists,
  ]
    .map((term) => term.trim())
    .filter(Boolean)
    .join(" ");
  const params = new URLSearchParams({
    part: "snippet",
    type: "video",
    maxResults: String(SEARCH_LIMIT),
    q: query,
    videoEmbeddable: "true",
    videoSyndicated: "true",
    key: apiKey,
  });

  return youtubeRequest<YouTubeSearchResponse>(
    `/search?${params.toString()}`,
    fetchImpl,
  ).pipe(
    Effect.map((body): YouTubeLookupResult => ({
      cacheable: true,
      videoId:
        body.items?.find((item) => item.id?.videoId)?.id?.videoId ?? null,
    })),
    Effect.tapError((error) =>
      Effect.sync(() =>
        console.error("[youtube-resolver] lookup failed", {
          isrc: input.isrc,
          error,
        }),
      ),
    ),
    Effect.catchAll(() =>
      Effect.succeed<YouTubeLookupResult>({
        cacheable: false,
        videoId: null,
      }),
    ),
  );
}
