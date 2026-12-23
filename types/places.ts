/** Any other value from the server counts as 'place'. */
export type PlaceKind = 'address' | 'street' | 'place';

export type PlaceSuggestion = {
  label: string;
  secondaryText: string;
  kind: PlaceKind;
  /** Ready to store, for example "Strada Reșița 14, București". */
  address: string;
  latitude: number;
  longitude: number;
  district: string;
  /** False for an estimated house number and for a street without one. */
  isExact: boolean;
};

export type PlaceSuggestions = {
  items: PlaceSuggestion[];
  /** Must be visible wherever the results are. */
  attribution: string;
};

export type PlaceAtPoint = {
  inServiceArea: boolean;
  district: string | null;
  address: string | null;
  street: string | null;
  houseNumber: string | null;
  distanceMeters: number | null;
  nearDistrictBorder: boolean;
  nearbyDistricts: string[];
  attribution: string;
};
