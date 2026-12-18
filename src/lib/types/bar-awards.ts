import type { BarAwardKey } from '#lib/bar-awards.js';
import type { SerializedBarReview } from './bar-review';

export type BarAwardPhoto = Pick<
	SerializedBarReview,
	'image' | 'imageDimensions' | 'imageFocusX' | 'imageFocusY'
>;

export interface BarAwardWinner {
	id: string;
	title: string;
	slug: string;
	photo?: BarAwardPhoto;
}

export interface BarAward {
	key: BarAwardKey;
	label: string;
	version: number;
	winner: BarAwardWinner | null;
}

export interface BarAwardCandidate {
	id: string;
	title: string;
	location: string;
	photo?: BarAwardPhoto;
}

export interface BarAwardCandidateBatch {
	reviews: BarAwardCandidate[];
	nextCursor: string | null;
}
