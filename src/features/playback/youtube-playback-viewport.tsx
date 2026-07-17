import {
  createContext,
  useContext,
  type PropsWithChildren,
  type RefCallback,
} from "react";

const YouTubeViewportRefContext =
  createContext<RefCallback<HTMLDivElement> | null>(null);

export function YouTubePlaybackViewportProvider({
  children,
  viewportRef,
}: PropsWithChildren<{ viewportRef: RefCallback<HTMLDivElement> }>) {
  return (
    <YouTubeViewportRefContext.Provider value={viewportRef}>
      {children}
    </YouTubeViewportRefContext.Provider>
  );
}

/**
 * Policy-required visible mount for the active YouTube IFrame player. It stays
 * sticky while the room queue scrolls and never overlays the native controls.
 */
export function YouTubePlaybackViewport() {
  const viewportRef = useContext(YouTubeViewportRefContext);
  if (!viewportRef) return null;

  return (
    <div className="sticky top-0 z-20 px-3 pt-3">
      <div className="aspect-video min-h-[200px] min-w-[200px] overflow-hidden rounded-2xl bg-black shadow-lg shadow-black/25">
        <div
          ref={viewportRef}
          className="size-full [&>iframe]:block [&>iframe]:size-full [&>iframe]:border-0"
        />
      </div>
    </div>
  );
}
