import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useOptionalRooms } from "../runtime/rooms-context";
import { PlaybackBanner } from "./playback-banner";

vi.mock("../runtime/rooms-context", () => ({
  useOptionalRooms: vi.fn(),
}));

const useOptionalRoomsMock = vi.mocked(useOptionalRooms);

describe("PlaybackBanner", () => {
  it("retries a failed YouTube player initialization", async () => {
    const connect = vi.fn().mockResolvedValue(undefined);
    useOptionalRoomsMock.mockReturnValue({
      playbackConnection: {
        providerId: "youtube",
        status: "error",
        error: "YouTube IFrame API failed to load.",
        connect,
      },
    } as never);

    render(<PlaybackBanner />);
    expect(screen.getByText("YouTube player unavailable")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(connect).toHaveBeenCalledTimes(1));
  });

  it("surfaces a user gesture when autoplay is blocked", () => {
    const startPlayback = vi.fn();
    useOptionalRoomsMock.mockReturnValue({
      playbackConnection: {
        providerId: "youtube",
        status: "authorized",
        error: null,
        connect: vi.fn(),
      },
      autoplayBlocked: true,
      startPlayback,
    } as never);

    render(<PlaybackBanner />);
    expect(screen.getByText(/already in the room/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Start listening" }));
    expect(startPlayback).toHaveBeenCalledTimes(1);
  });
});
