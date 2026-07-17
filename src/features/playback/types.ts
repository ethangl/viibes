// The provider-neutral track identity the playback layer drives sync off.
import type { CanonicalTrack } from "@/features/catalog/types";

export type { CanonicalTrack };

export type PlaybackProviderId = "spotify" | "apple" | "youtube";

/** Normalized view of a provider's local player. */
export interface PlaybackSnapshot {
  /** The provider track id currently loaded, or null when nothing is loaded. */
  trackKey: string | null;
  paused: boolean;
  positionMs: number;
  durationMs: number;
}

/** Initialization/connection state for the active browser player. */
export type PlaybackConnectionStatus =
  | "idle"
  | "loading"
  | "ready" // configured, not yet authorized
  | "authorized"
  | "error";

/** The surface the room UI uses for setup failures and autoplay recovery. */
export interface PlaybackConnection {
  providerId: PlaybackProviderId;
  status: PlaybackConnectionStatus;
  error: string | null;
  /** Configure, authorize, or retry the active provider. */
  connect: () => Promise<void>;
}

/**
 * The slice of a music provider that room sync drives. Deliberately narrow: it
 * covers "play this track at this offset" and "toggle play/pause" plus a
 * normalized snapshot — not the full player UI (queue, shuffle, browse), which
 * stays provider-specific for now.
 */
export interface PlaybackProvider {
  /** Which provider this is — the controller resolves the track id for it. */
  id: PlaybackProviderId;
  /**
   * Start (or re-sync) local playback to `track` at `offsetMs`. `track.id` is
   * the *resolved* provider track id (the controller resolves the canonical
   * track for `id` before calling), so each provider just plays `track.id`.
   */
  syncTrack: (track: CanonicalTrack, offsetMs: number) => Promise<void>;
  /** Toggle local play/pause. */
  togglePlay: () => Promise<void>;
  /** Normalized snapshot of the local player, or null when inactive. */
  snapshot: PlaybackSnapshot | null;
}
