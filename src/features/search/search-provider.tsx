import {
  createContext,
  type ReactNode,
  useCallback,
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

interface CatalogSearchPage {
  readonly tracks: readonly CatalogTrack[];
  readonly artists: readonly CatalogArtist[];
  nextIndex: number | null;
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
  loadingMore: boolean;
  nextIndex: number | null;
  results: SearchResults;
};

const IDLE_SEARCH_STATE: SearchState = {
  error: null,
  loading: false,
  loadingMore: false,
  nextIndex: null,
  results: EMPTY_RESULTS,
};

interface SearchContextValue {
  open: boolean;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
  query: string;
  setQuery: (query: string) => void;
  results: SearchResults;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  loadMore: () => void;
  error: string | null;
}

const SearchContext = createContext<SearchContextValue | null>(null);

export function useSearch() {
  const ctx = useContext(SearchContext);
  if (!ctx) throw new Error("useSearch must be used within a SearchProvider");
  return ctx;
}

function appendUniqueById<T extends { id: string }>(
  current: T[],
  next: T[],
): T[] {
  const seen = new Set(current.map((item) => item.id));
  return [
    ...current,
    ...next.filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    }),
  ];
}

function toSearchResults(page: CatalogSearchPage): SearchResults {
  return {
    tracks: page.tracks.map(toTrack),
    artists: page.artists.map(toArtist),
  };
}

export function SearchProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const searchCatalog = useAction(api.playback.searchCatalog);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searchState, setSearchState] = useState(IDLE_SEARCH_STATE);
  const debouncedQuery = useDebounce(query, 300);
  const lastLocationKeyRef = useRef(location.key);
  const activeQueryRef = useRef("");
  const loadMoreRequestRef = useRef<symbol | null>(null);
  const trimmedQuery = query.trim();
  const canSearch =
    trimmedQuery !== "" && debouncedQuery.trim() === trimmedQuery;
  activeQueryRef.current = canSearch ? trimmedQuery : "";

  useEffect(() => {
    if (lastLocationKeyRef.current === location.key) {
      return;
    }

    lastLocationKeyRef.current = location.key;
    loadMoreRequestRef.current = null;
    window.scrollTo(0, 0);
    setQuery("");
    setSearchState(IDLE_SEARCH_STATE);
  }, [location.key]);

  useEffect(() => {
    if (!canSearch) {
      loadMoreRequestRef.current = null;
      setSearchState(IDLE_SEARCH_STATE);
      return;
    }

    let cancelled = false;
    loadMoreRequestRef.current = null;

    setSearchState({
      error: null,
      loading: true,
      loadingMore: false,
      nextIndex: null,
      results: EMPTY_RESULTS,
    });

    void searchCatalog({ query: trimmedQuery, index: 0 })
      .then((nextResults) => {
        if (cancelled) {
          return;
        }

        setSearchState({
          error: null,
          loading: false,
          loadingMore: false,
          nextIndex: nextResults.nextIndex,
          results: toSearchResults(nextResults),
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
          loadingMore: false,
          nextIndex: null,
          results: EMPTY_RESULTS,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [canSearch, searchCatalog, trimmedQuery]);

  const loadMore = useCallback(() => {
    if (
      !canSearch ||
      searchState.nextIndex === null ||
      loadMoreRequestRef.current !== null
    ) {
      return;
    }

    const requestId = Symbol("search-load-more");
    const requestedQuery = trimmedQuery;
    const requestedIndex = searchState.nextIndex;
    loadMoreRequestRef.current = requestId;

    setSearchState((current) => ({
      ...current,
      error: null,
      loadingMore: true,
    }));

    void searchCatalog({ query: requestedQuery, index: requestedIndex })
      .then((nextPage) => {
        if (
          loadMoreRequestRef.current !== requestId ||
          activeQueryRef.current !== requestedQuery
        ) {
          return;
        }

        loadMoreRequestRef.current = null;
        const nextResults = toSearchResults(nextPage);
        setSearchState((current) => ({
          ...current,
          error: null,
          loadingMore: false,
          nextIndex: nextPage.nextIndex,
          results: {
            tracks: appendUniqueById(
              current.results.tracks,
              nextResults.tracks,
            ),
            artists: appendUniqueById(
              current.results.artists,
              nextResults.artists,
            ),
          },
        }));
      })
      .catch((nextError) => {
        if (
          loadMoreRequestRef.current !== requestId ||
          activeQueryRef.current !== requestedQuery
        ) {
          return;
        }

        loadMoreRequestRef.current = null;
        setSearchState((current) => ({
          ...current,
          error:
            nextError instanceof Error
              ? nextError.message
              : "Could not load more Deezer results.",
          loadingMore: false,
        }));
      });
  }, [canSearch, searchCatalog, searchState.nextIndex, trimmedQuery]);

  const value = useMemo(
    () => ({
      open,
      error: canSearch ? searchState.error : null,
      hasMore: canSearch && searchState.nextIndex !== null,
      loadMore,
      loading: canSearch ? searchState.loading : false,
      loadingMore: canSearch ? searchState.loadingMore : false,
      query,
      results: canSearch ? searchState.results : EMPTY_RESULTS,
      setOpen,
      setQuery,
    }),
    [canSearch, loadMore, open, query, searchState],
  );

  return (
    <SearchContext.Provider value={value}>{children}</SearchContext.Provider>
  );
}
