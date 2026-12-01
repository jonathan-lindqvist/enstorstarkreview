import type { Coordinates } from './review-location';

export interface VenueSelection {
	placeSelectionId?: string;
	position?: Coordinates;
}

export interface PlaceSuggestion extends VenueSelection {
	name: string;
	address: string;
	source?: 'publishedReview' | 'openStreetMap';
}

export type LocatedVenue = Coordinates & Pick<PlaceSuggestion, 'name' | 'address'>;

export interface VerifiedMapPosition extends Coordinates {
	addressKey: string;
}
