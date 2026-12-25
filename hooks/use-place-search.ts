import { keepPreviousData, skipToken, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { getPlaceAt, suggestPlaces } from '@/services/places';

type Point = { latitude: number; longitude: number };

const MIN_SEARCH_LENGTH = 2;
const TYPING_PAUSE_MS = 200;

const OPTIONS = { staleTime: Infinity, retry: 1 };

/** The address and sector at a point. Asks nothing while the point is null. */
export function usePlaceAt(point: Point | null) {
  return useQuery({
    ...OPTIONS,
    queryKey: ['places', 'at', point?.latitude, point?.longitude],
    queryFn: point ? ({ signal }) => getPlaceAt(point, signal) : skipToken,
  });
}

/** Suggestions for the text being typed. The previous ones stay until the next ones arrive. */
export function usePlaceSearch(text: string, near: Point) {
  const typed = text.trim();
  const [query, setQuery] = useState(typed);
  useEffect(() => {
    const timer = setTimeout(() => setQuery(typed), TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  const search = useQuery({
    ...OPTIONS,
    queryKey: ['places', 'suggest', query, near.latitude, near.longitude],
    queryFn:
      query.length >= MIN_SEARCH_LENGTH
        ? ({ signal }) => suggestPlaces(query, near, signal)
        : skipToken,
    placeholderData: keepPreviousData,
  });

  const isLongEnough = typed.length >= MIN_SEARCH_LENGTH;
  const isUpToDate = typed === query && !search.isPlaceholderData;
  return {
    results: isLongEnough ? search.data : undefined,
    isSearching: isLongEnough && (typed !== query || search.isFetching),
    hasFailed: isLongEnough && search.isError,
    hasNoResults: isLongEnough && isUpToDate && search.data?.items.length === 0,
    retry: search.refetch,
  };
}
