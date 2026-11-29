import type { Coordinates } from './review-location';

export interface PlaceSuggestion {
	name: string;
	address: string;
	placeSelectionId?: string;
}

export interface VerifiedMapPosition extends Coordinates {
	addressKey: string;
}
