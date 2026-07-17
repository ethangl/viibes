import { FunctionImpl, GroupImpl } from "@confect/server";
import {
  anyApi,
  type FunctionReference,
} from "convex/server";
import { Effect, Layer, Option } from "effect";

import type { Id } from "../convex/_generated/dataModel";
import api from "./_generated/api";
import { ActionCtx, DatabaseReader, DatabaseWriter } from "./_generated/services";
import {
  getAppleAlbum,
  getAppleArtist,
  lookupAppleSongIdByIsrc,
  searchAppleCatalog,
} from "./applemusic/catalog";
import { searchDeezerCatalog } from "./deezer/catalog";
import {
  chooseResolution,
  type PlaybackProviderId,
  type ProviderHints,
} from "./playback/resolution";
import { lookupYouTubeVideo } from "./youtube/resolver";

interface ResolutionInputsWire {
  isrc: string | null;
  trackId: string;
  sourceProvider: "spotify" | "apple" | "deezer" | null;
  trackName: string;
  trackArtists: string[];
  providerHints: ProviderHints;
}

// ── Internal function references (anyApi paths cast; matches spotify.impl) ─────
const r = anyApi.playback;
const inputsRef = r.queueItemResolutionInputs as FunctionReference<
  "query",
  "internal",
  { queueItemId: Id<"roomQueueItems"> },
  ResolutionInputsWire | null
>;
const cacheRef = r.cacheProviderHint as FunctionReference<
  "mutation",
  "internal",
  {
    queueItemId: Id<"roomQueueItems">;
    provider: PlaybackProviderId;
    providerTrackId: string | null;
  },
  null
>;

const requireIdentity = async (ctx: ActionCtx) => {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new Error("Unauthorized");
  }
  return identity;
};

const readQueueItem = (queueItemId: Id<"roomQueueItems">) =>
  Effect.gen(function* () {
    const reader = yield* DatabaseReader;
    return yield* reader
      .table("roomQueueItems")
      .get(queueItemId)
      .pipe(
        Effect.map(Option.some),
        Effect.catchTag("GetByIdFailure", () => Effect.succeedNone),
      );
  });

const queueItemResolutionInputs = FunctionImpl.make(
  api,
  "playback",
  "queueItemResolutionInputs",
  ({ queueItemId }) =>
    Effect.gen(function* () {
      const item = yield* readQueueItem(queueItemId);
      if (Option.isNone(item)) return null;
      return {
        isrc: item.value.isrc ?? null,
        trackId: item.value.trackId,
        sourceProvider: item.value.sourceProvider ?? null,
        trackName: item.value.trackName,
        trackArtists: item.value.trackArtists,
        providerHints: item.value.providerHints ?? {},
      };
    }).pipe(Effect.orDie),
);

const cacheProviderHint = FunctionImpl.make(
  api,
  "playback",
  "cacheProviderHint",
  ({ queueItemId, provider, providerTrackId }) =>
    Effect.gen(function* () {
      const writer = yield* DatabaseWriter;
      const item = yield* readQueueItem(queueItemId);
      if (Option.isNone(item)) return null;

      // Copy existing hints explicitly (a spread would carry `undefined`-valued
      // optionals, which exactOptionalPropertyTypes rejects), then set ours.
      const prev = item.value.providerHints;
      const nextHints: ProviderHints = {};
      if (prev?.spotify !== undefined) nextHints.spotify = prev.spotify;
      if (prev?.apple !== undefined) nextHints.apple = prev.apple;
      if (prev?.deezer !== undefined) nextHints.deezer = prev.deezer;
      if (prev?.youtube !== undefined) nextHints.youtube = prev.youtube;
      nextHints[provider] = providerTrackId;
      yield* writer
        .table("roomQueueItems")
        .patch(queueItemId, { providerHints: nextHints });
      return null;
    }).pipe(Effect.orDie),
);

const resolveTrack = FunctionImpl.make(
  api,
  "playback",
  "resolveTrack",
  ({ queueItemId, provider }) =>
    Effect.gen(function* () {
      const ctx = yield* ActionCtx;
      yield* Effect.tryPromise(() => requireIdentity(ctx));

      const inputs = yield* Effect.tryPromise(() =>
        ctx.runQuery(inputsRef, { queueItemId }),
      );
      if (!inputs) return null;

      const decision = chooseResolution(provider, {
        isrc: inputs.isrc,
        trackId: inputs.trackId,
        sourceProvider: inputs.sourceProvider,
        trackName: inputs.trackName,
        trackArtists: inputs.trackArtists,
        hints: inputs.providerHints,
      });

      switch (decision.kind) {
        case "cached":
          return decision.providerTrackId;
        case "resolved":
          yield* Effect.tryPromise(() =>
            ctx.runMutation(cacheRef, {
              queueItemId,
              provider,
              providerTrackId: decision.providerTrackId,
            }),
          );
          return decision.providerTrackId;
        case "unavailable":
          yield* Effect.tryPromise(() =>
            ctx.runMutation(cacheRef, {
              queueItemId,
              provider,
              providerTrackId: null,
            }),
          );
          return null;
        case "needsAppleFetch": {
          const { configured, songId } = yield* lookupAppleSongIdByIsrc(
            decision.isrc,
          );
          // Don't poison the cache with a null before credentials exist —
          // only persist a real (configured) lookup result.
          if (!configured) return null;
          yield* Effect.tryPromise(() =>
            ctx.runMutation(cacheRef, {
              queueItemId,
              provider: "apple",
              providerTrackId: songId,
            }),
          );
          return songId;
        }
        case "needsYouTubeFetch": {
          const { cacheable, videoId } = yield* lookupYouTubeVideo({
            isrc: decision.isrc,
            trackName: decision.trackName,
            trackArtists: decision.trackArtists,
          });
          if (!cacheable) return null;
          yield* Effect.tryPromise(() =>
            ctx.runMutation(cacheRef, {
              queueItemId,
              provider: "youtube",
              providerTrackId: videoId,
            }),
          );
          return videoId;
        }
      }
    }).pipe(Effect.orDie),
);

const appleDeveloperToken = FunctionImpl.make(
  api,
  "playback",
  "appleDeveloperToken",
  () =>
    Effect.gen(function* () {
      const ctx = yield* ActionCtx;
      return yield* Effect.tryPromise(async () => {
        await requireIdentity(ctx);
        return process.env.APPLE_MUSIC_DEVELOPER_TOKEN ?? null;
      });
    }).pipe(Effect.orDie),
);

const searchCatalog = FunctionImpl.make(
  api,
  "playback",
  "searchCatalog",
  ({ query, index }) =>
    Effect.gen(function* () {
      const ctx = yield* ActionCtx;
      yield* Effect.tryPromise(() => requireIdentity(ctx));
      const trimmed = query.trim();
      if (!trimmed) return { tracks: [], artists: [], nextIndex: null };
      return yield* searchDeezerCatalog({ query: trimmed, index: index ?? 0 });
    }).pipe(Effect.orDie),
);

const searchAppleArtists = FunctionImpl.make(
  api,
  "playback",
  "searchAppleArtists",
  ({ query }) =>
    Effect.gen(function* () {
      const ctx = yield* ActionCtx;
      yield* Effect.tryPromise(() => requireIdentity(ctx));
      const trimmed = query.trim();
      if (!trimmed) return [];
      const results = yield* searchAppleCatalog(trimmed);
      return results.artists;
    }).pipe(Effect.orDie),
);

const artist = FunctionImpl.make(
  api,
  "playback",
  "artist",
  ({ artistId }) =>
    Effect.gen(function* () {
      const ctx = yield* ActionCtx;
      yield* Effect.tryPromise(() => requireIdentity(ctx));
      return yield* getAppleArtist(artistId);
    }).pipe(Effect.orDie),
);

const album = FunctionImpl.make(
  api,
  "playback",
  "album",
  ({ albumId }) =>
    Effect.gen(function* () {
      const ctx = yield* ActionCtx;
      yield* Effect.tryPromise(() => requireIdentity(ctx));
      return yield* getAppleAlbum(albumId);
    }).pipe(Effect.orDie),
);

export const playback = GroupImpl.make(api, "playback").pipe(
  Layer.provide(queueItemResolutionInputs),
  Layer.provide(cacheProviderHint),
  Layer.provide(resolveTrack),
  Layer.provide(appleDeveloperToken),
  Layer.provide(searchCatalog),
  Layer.provide(searchAppleArtists),
  Layer.provide(artist),
  Layer.provide(album),
);
