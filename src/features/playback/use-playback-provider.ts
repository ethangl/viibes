import {
  useYouTubePlaybackProvider,
  type YouTubePlaybackProvider,
} from "./use-youtube-playback-provider";

/**
 * Returns the active playback provider. Room tracks are resolved server-side
 * to YouTube video ids, then played through the visible IFrame provider.
 */
export function usePlaybackProvider(): YouTubePlaybackProvider {
  return useYouTubePlaybackProvider();
}
