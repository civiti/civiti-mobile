import type { PlaceAtPoint, PlaceSuggestions } from '@/types/places';

import { apiClient } from './api-client';

type Point = { latitude: number; longitude: number };

/** Address suggestions for the text typed so far, nearer ones first when `near` is given. */
export function suggestPlaces(
  text: string,
  near: Point | null,
  signal?: AbortSignal,
): Promise<PlaceSuggestions> {
  return apiClient('/places/suggest', {
    params: { q: text, lat: near?.latitude, lng: near?.longitude },
    signal,
  });
}

/** The address and sector at a point of the map. */
export function getPlaceAt(point: Point, signal?: AbortSignal): Promise<PlaceAtPoint> {
  return apiClient('/places/reverse', {
    params: { lat: point.latitude, lng: point.longitude },
    signal,
  });
}
