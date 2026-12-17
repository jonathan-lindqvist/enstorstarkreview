import { error } from '@sveltejs/kit';
import { ObjectId, type Filter } from 'mongodb';
import { HOME_REVIEW_PAGE_SIZE } from '#lib/home-reviews.js';
import type { BarAwardCandidateBatch } from '#lib/types/bar-awards.js';
import type { BarReview } from '#lib/types/bar-review.js';
import { BAR_AWARD_PHOTO_PROJECTION, getBarAwardPhoto } from './bar-award-photos';
import { literalReviewSearchPattern, sanitizeReviewSearch } from './reviews/listing';
import { listVisibleReviews } from './reviews/queries';

const undatedReviews: Filter<BarReview> = {
	$or: [{ createdAt: { $exists: false } }, { createdAt: { $type: 'null' } }]
};

const parseCursor = (cursor: string) => {
	const parts = /^(undated|-?\d{1,16})\.([0-9a-f]{24})$/.exec(cursor);
	if (!parts) throw error(400, 'Ogiltig sökning.');
	const [, timestamp, id] = parts;
	const createdAt = timestamp === 'undated' ? null : new Date(Number(timestamp));
	if (createdAt && !Number.isFinite(createdAt.getTime())) throw error(400, 'Ogiltig sökning.');
	return { createdAt, id: new ObjectId(id) };
};

const getCursor = (review: Pick<BarReview, 'createdAt' | '_id'>) => {
	const timestamp = review.createdAt instanceof Date ? review.createdAt.getTime() : NaN;
	return `${Number.isFinite(timestamp) ? timestamp : 'undated'}.${review._id.toHexString()}`;
};

export const parseBarAwardCandidateQuery = (url: URL) => {
	if (url.search.length > 2048) throw error(400, 'Sökningen är för lång.');
	const cursors = url.searchParams.getAll('cursor');
	if (cursors.length > 1) throw error(400, 'Ogiltig sökning.');
	const cursor = cursors[0] ?? null;
	return {
		search: sanitizeReviewSearch(url.searchParams.get('search')),
		cursor,
		after: cursor === null ? null : parseCursor(cursor)
	};
};

const afterReview = ({ createdAt, id }: ReturnType<typeof parseCursor>): Filter<BarReview> =>
	createdAt === null
		? { $and: [undatedReviews, { _id: { $lt: id } }] }
		: {
				$or: [{ createdAt: { $lt: createdAt } }, { createdAt, _id: { $lt: id } }, undatedReviews]
			};

export const loadBarAwardCandidates = async ({
	search,
	after
}: ReturnType<typeof parseBarAwardCandidateQuery>): Promise<BarAwardCandidateBatch> => {
	const pattern = literalReviewSearchPattern(search);
	const matches: Filter<BarReview> = search
		? { $or: [{ title: pattern }, { location: pattern }] }
		: {};
	const rows = await listVisibleReviews(
		after ? { $and: [matches, afterReview(after)] } : matches,
		false,
		{
			projection: { _id: 1, title: 1, location: 1, createdAt: 1, ...BAR_AWARD_PHOTO_PROJECTION },
			sort: { createdAt: -1, _id: -1 },
			limit: HOME_REVIEW_PAGE_SIZE + 1
		}
	);
	return {
		reviews: rows.slice(0, HOME_REVIEW_PAGE_SIZE).map((review) => ({
			id: review._id.toHexString(),
			title: review.title,
			location: review.location,
			photo: getBarAwardPhoto(review)
		})),
		nextCursor:
			rows.length > HOME_REVIEW_PAGE_SIZE ? getCursor(rows[HOME_REVIEW_PAGE_SIZE - 1]) : null
	};
};
