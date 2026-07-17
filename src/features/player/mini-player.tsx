import { AlbumArt } from "@/components/album-art";
import { StopButton } from "@/components/stop-button";
import { SkipForwardButton } from "./skip-forward-button";
import { useNowPlaying } from "./use-now-playing";

export function MiniPlayer() {
  const { displayArtist, displayImage, displayName } = useNowPlaying();

  return (
    <div className="backdrop-blur-xl backdrop-invert-10 backdrop-contrast-120 backdrop-saturate-120 bg-linear-to-b from-black/33 to-black/11 gap-4 grid grid-cols-[1fr_auto] items-center m-1 overflow-hidden p-1 rounded-2xl shadow-[inset_0_1px_3px_rgba(0,0,0,0.222),0_1px_1.5px_rgba(255,255,255,0.222)]">
      <title>{`${displayName} : ${displayArtist}`}</title>
      {displayImage && <link rel="icon" href={displayImage} />}
      <div className="gap-4 grid grid-cols-[auto_1fr] items-center z-1">
        <div className="relative z-1">
          <AlbumArt src={displayImage} className="rounded-xl size-12" />
        </div>
        <div className="block mix-blend-plus-lighter space-y-1 text-left transition-opacity truncate z-0">
          <h4 className="font-medium leading-tight truncate">{displayName}</h4>
          <p className="text-[11px] leading-tight opacity-50 truncate">
            {displayArtist}
          </p>
        </div>
      </div>
      <nav className="flex flex-none items-center transition-opacity z-0">
        <StopButton />
        <SkipForwardButton />
      </nav>
    </div>
  );
}
