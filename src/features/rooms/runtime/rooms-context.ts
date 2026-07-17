import { createContext, useContext } from "react";

import type { PlaybackConnection } from "@/features/playback";
import type { Track } from "@/features/catalog/types";
import type {
  RoomDetails,
  RoomId,
  RoomQueueItemId,
  RoomSummary,
  RoomSyncState,
} from "../client/room-types";
import type { ResolvedRoomPlayback } from "./room-sync";

export interface RoomsContextValue {
  roomId: RoomId | null;
  activeRoom: RoomDetails | null;
  activeRoomLoading: boolean;
  resolvedPlayback: ResolvedRoomPlayback | null;
  rooms: RoomSummary[];
  roomsLoading: boolean;
  syncState: RoomSyncState;
  /** Initialization and recovery surface for the active playback provider. */
  playbackConnection: PlaybackConnection;
  /** Playback is ready but blocked by the browser pending a user gesture. */
  autoplayBlocked: boolean;
  /** Start playback from a user gesture (clears `autoplayBlocked`). */
  startPlayback: () => void;
  /** Whether this browser's room audio is locally paused. */
  listeningPaused: boolean;
  /** Toggle only this browser's room audio without changing room presence. */
  toggleListening: () => void;
  createRoom: (input: {
    name: string;
    description?: string;
  }) => Promise<RoomId | null>;
  followRoom: (roomId: RoomId) => Promise<void>;
  joinRoom: (roomId: RoomId) => Promise<void>;
  leaveRoom: () => Promise<void>;
  unfollowRoom: (roomId: RoomId) => Promise<void>;
  enqueueTrack: (track: Track, roomId?: RoomId | null) => Promise<void>;
  enqueueTracks: (
    tracks: Track[],
    roomId?: RoomId | null,
  ) => Promise<void>;
  removeQueueItem: (
    roomId: RoomId,
    queueItemId: RoomQueueItemId,
  ) => Promise<void>;
  moveQueueItem: (
    roomId: RoomId,
    queueItemId: RoomQueueItemId,
    targetIndex: number,
  ) => Promise<void>;
  clearQueue: (roomId: RoomId) => Promise<void>;
  skipRoom: (roomId: RoomId) => Promise<void>;
  repairSync: () => void;
}

export const RoomsContext = createContext<RoomsContextValue | null>(null);

export function useRooms() {
  const context = useContext(RoomsContext);
  if (!context) {
    throw new Error("useRooms must be used within a RoomsProvider.");
  }

  return context;
}

export function useOptionalRooms() {
  return useContext(RoomsContext);
}
