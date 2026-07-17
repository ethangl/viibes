import { MainContent } from "@/components/main";
import { Section } from "@/components/section";
import { Spinner } from "@/components/ui/spinner";
import { YouTubePlaybackViewport } from "@/features/playback";
import { useRoomDetails, type RoomId } from "@/features/rooms";
import { PlaybackBanner } from "./playback-banner";
import { RoomQueue } from "./room-queue";

export function Room({ roomId }: { roomId: RoomId }) {
  const roomQuery = useRoomDetails(roomId);

  if (roomQuery.loading) {
    return (
      <div className="flex items-center justify-center py-32">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  if (roomQuery.notFound || !roomQuery.data) {
    return (
      <div className="py-32 text-center text-muted-foreground">
        That room could not be found.
      </div>
    );
  }

  const { data, resolvedPlayback } = roomQuery;

  return (
    <MainContent>
      <YouTubePlaybackViewport />
      <PlaybackBanner />
      <Section>
        <RoomQueue resolvedPlayback={resolvedPlayback} room={data} />
      </Section>
    </MainContent>
  );
}
