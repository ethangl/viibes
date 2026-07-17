import { GenericId } from "@confect/core";
import { Table } from "@confect/server";
import { Schema } from "effect";

import { TrackSourceProvider } from "../schemas";

export const RoomQueueItems = Table.make(
  "roomQueueItems",
  Schema.Struct({
    roomId: GenericId.GenericId("rooms"),
    position: Schema.Number,
    // Provider-local id paired with sourceProvider on all new writes.
    trackId: Schema.String,
    // Widening field: new queue items record which catalog supplied trackId.
    // Optional until existing queue documents have aged out or are backfilled.
    sourceProvider: Schema.optional(TrackSourceProvider),
    // Canonical cross-service recording id. Optional: absent on legacy rows or
    // when the source catalog does not expose one.
    isrc: Schema.optional(Schema.String),
    // Per-provider track ids, shared across everyone in the room. The origin
    // provider is seeded when the item is queued; other providers are resolved
    // from ISRC. A string is a known id, null is known-unavailable, and absence
    // means unresolved.
    providerHints: Schema.optional(
      Schema.Struct({
        apple: Schema.optional(Schema.NullOr(Schema.String)),
        deezer: Schema.optional(Schema.NullOr(Schema.String)),
        spotify: Schema.optional(Schema.NullOr(Schema.String)),
        youtube: Schema.optional(Schema.NullOr(Schema.String)),
      }),
    ),
    trackName: Schema.String,
    trackArtists: Schema.Array(Schema.String),
    trackImageUrl: Schema.optional(Schema.String),
    trackDurationMs: Schema.Number,
    addedByUserId: Schema.String,
    addedByUserTokenIdentifier: Schema.String,
    addedAt: Schema.Number,
    removedAt: Schema.NullOr(Schema.Number),
  }),
)
  .index("by_roomId_and_removedAt_and_position", [
    "roomId",
    "removedAt",
    "position",
  ])
  .index("by_roomId_and_addedAt", ["roomId", "addedAt"]);
