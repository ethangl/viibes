import { useMemo, type ReactNode } from "react";

import {
  usePlaybackProvider,
  YouTubePlaybackViewportProvider,
} from "@/features/playback";
import { useRoomDetails, useRoomList } from "../client/room-hooks";
import { type RoomDetails, type RoomSummary } from "../client/room-types";
import { RoomsContext, type RoomsContextValue } from "./rooms-context";
import type { ResolvedRoomPlayback } from "./room-sync";
import { useRoomActions } from "./use-room-actions";
import { useRoomPageState } from "./use-room-page-state";
import { useRoomPresence } from "./use-room-presence";
import { useRoomSyncController } from "./use-room-sync-controller";

interface RoomRuntimeState {
  activeRoom: RoomDetails | null;
  activeRoomLoading: boolean;
  roomId: Parameters<ReturnType<typeof useRoomPageState>["joinRoom"]>[0] | null;
  resolvedPlayback: ResolvedRoomPlayback | null;
  rooms: RoomSummary[];
  roomsLoading: boolean;
  joinRoom: (
    roomId: Parameters<ReturnType<typeof useRoomPageState>["joinRoom"]>[0],
  ) => Promise<void>;
  leaveRoom: () => Promise<void>;
}

function useRoomRuntimeState(): RoomRuntimeState {
  const roomsQuery = useRoomList();
  const { joinRoom, leaveRoom, roomId } = useRoomPageState();
  const activeRoomQuery = useRoomDetails(roomId ?? undefined);
  const activeRoom = activeRoomQuery.data;

  return useMemo(
    () => ({
      activeRoom,
      activeRoomLoading: activeRoomQuery.loading,
      joinRoom,
      leaveRoom,
      roomId,
      resolvedPlayback: activeRoomQuery.resolvedPlayback,
      rooms: roomsQuery.data ?? [],
      roomsLoading: roomsQuery.loading,
    }),
    [
      activeRoom,
      activeRoomQuery.loading,
      activeRoomQuery.resolvedPlayback,
      joinRoom,
      leaveRoom,
      roomId,
      roomsQuery.data,
      roomsQuery.loading,
    ],
  );
}

export function RoomsProvider({ children }: { children: ReactNode }) {
  const runtime = useRoomRuntimeState();
  useRoomPresence(runtime.activeRoom?.room._id ?? null);
  // One provider instance owns both room sync and the visible IFrame mount.
  const playback = usePlaybackProvider();
  const sync = useRoomSyncController({
    activeRoom: runtime.activeRoom,
    roomId: runtime.roomId,
    resolvedPlayback: runtime.resolvedPlayback,
    provider: playback,
    ready: playback.status === "authorized",
  });
  const actions = useRoomActions({
    roomId: runtime.roomId,
    joinRoom: runtime.joinRoom,
    leaveRoom: runtime.leaveRoom,
  });

  const value = useMemo<RoomsContextValue>(
    () => ({
      roomId: runtime.roomId,
      activeRoom: runtime.activeRoom,
      activeRoomLoading: runtime.activeRoomLoading,
      clearQueue: actions.clearQueue,
      createRoom: actions.createRoom,
      enqueueTrack: actions.enqueueTrack,
      enqueueTracks: actions.enqueueTracks,
      followRoom: actions.followRoom,
      joinRoom: actions.joinRoom,
      leaveRoom: actions.leaveRoom,
      moveQueueItem: actions.moveQueueItem,
      playbackConnection: {
        providerId: playback.id,
        status: playback.status,
        error: playback.error,
        connect: playback.connect,
      },
      autoplayBlocked: sync.autoplayBlocked,
      listeningPaused: sync.listeningPaused,
      startPlayback: sync.startPlayback,
      toggleListening: sync.toggleListening,
      removeQueueItem: actions.removeQueueItem,
      repairSync: sync.repairSync,
      resolvedPlayback: runtime.resolvedPlayback,
      rooms: runtime.rooms,
      roomsLoading: runtime.roomsLoading,
      skipRoom: actions.skipRoom,
      syncState: sync.syncState,
      unfollowRoom: actions.unfollowRoom,
    }),
    [
      actions.clearQueue,
      actions.createRoom,
      actions.enqueueTrack,
      actions.enqueueTracks,
      actions.followRoom,
      actions.joinRoom,
      actions.leaveRoom,
      actions.moveQueueItem,
      actions.removeQueueItem,
      actions.skipRoom,
      actions.unfollowRoom,
      playback.status,
      playback.error,
      playback.id,
      playback.connect,
      runtime.activeRoom,
      runtime.activeRoomLoading,
      runtime.roomId,
      runtime.resolvedPlayback,
      runtime.rooms,
      runtime.roomsLoading,
      sync.autoplayBlocked,
      sync.listeningPaused,
      sync.repairSync,
      sync.startPlayback,
      sync.syncState,
      sync.toggleListening,
    ],
  );

  return (
    <YouTubePlaybackViewportProvider viewportRef={playback.viewportRef}>
      <RoomsContext.Provider value={value}>{children}</RoomsContext.Provider>
    </YouTubePlaybackViewportProvider>
  );
}

export { useOptionalRooms, useRooms } from "./rooms-context";
