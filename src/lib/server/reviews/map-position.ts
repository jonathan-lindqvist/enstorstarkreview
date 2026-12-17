import type { VerifiedMapPosition } from '#lib/types/place-suggestion.js';
import { normalizeMapAddress } from '#lib/utils/map-address.js';
import { isValidCoordinates } from '#lib/utils/review-distance.js';
import type { ReviewWriteDependencies } from './write-dependencies';

export const positionMatchesAddress = (
	position: VerifiedMapPosition | null | undefined,
	addressKey: string
): position is VerifiedMapPosition =>
	position?.addressKey === addressKey && isValidCoordinates(position);

export const parsePlaceSelectionId = (value: unknown): string | undefined =>
	typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)
		? value.toLowerCase()
		: undefined;

export const resolveSelectedMapPosition = async (
	address: string,
	placeSelectionId: string | undefined,
	loadPlaceSelection: ReviewWriteDependencies['loadPlaceSelection']
): Promise<VerifiedMapPosition | undefined> => {
	if (!placeSelectionId) return;

	try {
		const position = await loadPlaceSelection(placeSelectionId);
		if (positionMatchesAddress(position, normalizeMapAddress(address))) return position;
	} catch {
		console.error('Could not read the selected venue position.');
	}
};
