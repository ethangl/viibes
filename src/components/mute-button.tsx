import { Volume2Icon, VolumeXIcon } from "lucide-react";
import { type FC } from "react";

import { Button, type ButtonProps } from "@/components/ui/button";
import { useNowPlaying } from "@/features/player/use-now-playing";

export const MuteButton: FC<ButtonProps> = ({ ...props }) => {
  const { isRoomMode, roomPlayback } = useNowPlaying();

  if (!isRoomMode) {
    return null;
  }

  const muted = roomPlayback?.muted ?? false;

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={muted ? "Unmute" : "Mute"}
      {...props}
      disabled={!roomPlayback?.canToggleMute}
      onClick={() => roomPlayback?.toggleMute()}
    >
      {muted ? <VolumeXIcon /> : <Volume2Icon />}
    </Button>
  );
};
