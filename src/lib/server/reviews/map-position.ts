import type { VerifiedMapPosition } from '$lib/types/place-suggestion';
import { normalizeMapAddress } from '$lib/utils/map-address';
import { isValidCoordinates } from '$lib/utils/review-distance';
import type { ReviewWriteDependencies } from './write-dependencies';

export const positionMatchesAddress = (
	position: VerifiedMapPosition | null | undefined,
	addressKey: string
): position is VerifiedMapPosition =>
	position?.addressKey === addressKey && isValidCoordinates(position);

export const resolveDraftMapPosition = async (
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
