import type { BarAwardKey } from '$lib/bar-awards';

export interface BarAwardWinner {
	id: string;
	title: string;
	slug: string;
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
}

export interface BarAwardCandidateBatch {
	reviews: BarAwardCandidate[];
	nextPage: number | null;
}
