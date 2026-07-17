import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useOptionalRooms } from "../runtime/rooms-context";

/** Surfaces provider initialization failures and browser autoplay recovery. */
export function PlaybackBanner() {
  const rooms = useOptionalRooms();
  const [connecting, setConnecting] = useState(false);

  if (!rooms) return null;

  const { providerId, status, error, connect } = rooms.playbackConnection;

  if (status === "error") {
    const handleRetry = async () => {
      setConnecting(true);
      try {
        await connect();
      } finally {
        setConnecting(false);
      }
    };

    return (
      <Banner
        title="YouTube player unavailable"
        description={error ?? "The video player could not be initialized."}
        action={connecting ? "Retrying…" : "Retry"}
        disabled={connecting}
        onClick={() => void handleRetry()}
      />
    );
  }

  // The Apple adapter remains in-tree for library migration, but it is no
  // longer the active room playback provider.
  if (providerId === "apple" && status !== "authorized") {
    return (
      <Banner
        title="Connect Apple Music"
        description="Connect to hear what the room is playing."
        action="Connect Apple Music"
        onClick={() => void connect()}
      />
    );
  }

  if (status === "authorized" && rooms.autoplayBlocked) {
    return (
      <Banner
        title="Start listening"
        description="Your browser paused playback until you tap. Press play to join the room."
        action="Start listening"
        onClick={() => rooms.startPlayback()}
      />
    );
  }

  return null;
}

function Banner({
  title,
  description,
  action,
  disabled = false,
  onClick,
}: {
  title: string;
  description: string;
  action: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white/5 p-4">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <Button size="sm" disabled={disabled} onClick={onClick}>
        {action}
      </Button>
    </div>
  );
}
