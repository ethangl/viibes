import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLocation } from "react-router-dom";
import { useAction } from "convex/react";

import type {
  Artist,
  SearchResults,
  Track,
  TrackSourceProvider,
} from "@/features/catalog/types";
import { useDebounce } from "@/hooks/use-debounce";
import { api } from "@api";

const EMPTY_RESULTS: SearchResults = {
  tracks: [],
  artists: [],
};

interface CatalogTrack {
  id: string;
  sourceProvider: TrackSourceProvider;
  name: string;
  artist: string;
  albumName: string;
  albumImage: string | null;
  durationMs: number;
  isrc: string | null;
}

interface CatalogArtist {
  id: string;
  name: string;
  image: string | null;
}

/** Map a catalog result onto the track shape the queue/UI consume. */
function toTrack(song: CatalogTrack): Track {
  return {
    id: song.id,
    sourceProvider: song.sourceProvider,
    name: song.name,
    artist: song.artist,
    albumName: song.albumName,
    albumImage: song.albumImage,
    durationMs: song.durationMs,
    // exactOptionalPropertyTypes: omit `isrc` entirely rather than set undefined.
    ...(song.isrc ? { isrc: song.isrc } : {}),
  };
}

/** Map a catalog artist onto the artist shape the search row consumes. */
function toArtist(artist: CatalogArtist): Artist {
  return {
    id: artist.id,
    name: artist.name,
    image: artist.image,
    followerCount: 0,
    genres: [],
  };
}

type SearchState = {
  error: string | null;
  loading: boolean;
  results: SearchResults;
};

const IDLE_SEARCH_STATE: SearchState = {
  error: null,
  loading: false,
  results: EMPTY_RESULTS,
};

interface SearchContextValue {
  open: boolean;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
  query: string;
  setQuery: (query: string) => void;
  results: SearchResults;
  loading: boolean;
  error: string | null;
}

const SearchContext = createContext<SearchContextValue | null>(null);

export function useSearch() {
  const ctx = useContext(SearchContext);
  if (!ctx) throw new Error("useSearch must be used within a SearchProvider");
  return ctx;
}

export function SearchProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const searchCatalog = useAction(api.playback.searchCatalog);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searchState, setSearchState] = useState(IDLE_SEARCH_STATE);
  const debouncedQuery = useDebounce(query, 300);
  const lastLocationKeyRef = useRef(location.key);
  const trimmedQuery = query.trim();
  const canSearch =
    trimmedQuery !== "" && debouncedQuery.trim() === trimmedQuery;

  useEffect(() => {
    if (lastLocationKeyRef.current === location.key) {
      return;
    }

    lastLocationKeyRef.current = location.key;
    window.scrollTo(0, 0);
    setQuery("");
    setSearchState(IDLE_SEARCH_STATE);
  }, [location.key]);

  useEffect(() => {
    if (!canSearch) {
      setSearchState(IDLE_SEARCH_STATE);
      return;
    }

    let cancelled = false;

    setSearchState({
      error: null,
      loading: true,
      results: EMPTY_RESULTS,
    });

    void searchCatalog({ query: trimmedQuery })
      .then((nextResults) => {
        if (cancelled) {
          return;
        }

        setSearchState({
          error: null,
          loading: false,
          results: {
            tracks: nextResults.tracks.map(toTrack),
            artists: nextResults.artists.map(toArtist),
          },
        });
      })
      .catch((nextError) => {
        if (cancelled) {
          return;
        }

        setSearchState({
          error:
            nextError instanceof Error
              ? nextError.message
              : "Could not search Deezer right now.",
          loading: false,
          results: EMPTY_RESULTS,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [canSearch, searchCatalog, trimmedQuery]);

  const value = useMemo(
    () => ({
      open,
      error: canSearch ? searchState.error : null,
      loading: canSearch ? searchState.loading : false,
      query,
      results: canSearch ? searchState.results : EMPTY_RESULTS,
      setOpen,
      setQuery,
    }),
    [canSearch, open, query, searchState],
  );

  return (
    <SearchContext.Provider value={value}>{children}</SearchContext.Provider>
  );
}
