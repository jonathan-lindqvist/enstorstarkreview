import { randomUUID } from 'node:crypto';
import db from '#lib/db/db.js';
import type {
	LocatedVenue,
	PlaceSuggestion,
	VerifiedMapPosition
} from '#lib/types/place-suggestion.js';
import { normalizeMapAddress } from '#lib/utils/map-address.js';

type PlaceSelection = VerifiedMapPosition & { _id: string; expiresAt: Date };
const selections = db.collection<PlaceSelection>('place_selections');
const SELECTION_LIFETIME_MS = 24 * 60 * 60 * 1000;

export const savePlaceSelections = async (venues: LocatedVenue[]): Promise<PlaceSuggestion[]> => {
	if (!venues.length) return [];
	const expiresAt = new Date(Date.now() + SELECTION_LIFETIME_MS);
	const rows = venues.map(({ address, latitude, longitude }) => ({
		_id: randomUUID(),
		addressKey: normalizeMapAddress(address),
		latitude,
		longitude,
		expiresAt
	}));
	await selections.insertMany(rows, { timeoutMS: 2_000 });
	return venues.map(({ name, address, latitude, longitude }, index) => ({
		name,
		address,
		placeSelectionId: rows[index]._id,
		position: { latitude, longitude }
	}));
};

export const loadPlaceSelection = (id: string): Promise<VerifiedMapPosition | null> =>
	selections.findOne<VerifiedMapPosition>(
		{ _id: id, expiresAt: { $gt: new Date() } },
		{ projection: { _id: 0, addressKey: 1, latitude: 1, longitude: 1 }, timeoutMS: 2_000 }
	);
