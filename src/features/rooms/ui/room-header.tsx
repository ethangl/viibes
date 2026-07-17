import { ArrowLeftIcon, ShipIcon } from "lucide-react";

import { FC } from "react";

import { MainHeader } from "@/components/main";
import { Square } from "@/components/square";
import { Button } from "@/components/ui/button";
import { RoomId, useRoomDetails, useRooms } from "@/features/rooms";
import { RoomHeaderMenu } from "./room-header-menu";

export const RoomHeader: FC<{ roomId: RoomId }> = ({ roomId }) => {
  const { data } = useRoomDetails(roomId);
  const { leaveRoom } = useRooms();

  if (!data) {
    return null;
  }

  const { room } = data;

  return (
    <MainHeader title={room.name}>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Leave room"
        onClick={() => void leaveRoom()}
      >
        <ArrowLeftIcon />
      </Button>
      <Square className="size-8">
        <ShipIcon className="size-5" />
      </Square>
      <RoomHeaderMenu roomDetails={data} />
    </MainHeader>
  );
};
