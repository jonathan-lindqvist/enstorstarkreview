import { MongoServerError, ObjectId } from 'mongodb';
import { beforeEach, expect, it, vi } from 'vitest';
import { BAR_AWARD_CATEGORIES } from '#lib/bar-awards.js';
import { PUBLIC_REVIEW_FILTER } from './review-publication';
import { loadBarAwardLabels, loadBarAwards, updateBarAward } from './bar-awards';

const mocks = vi.hoisted(() => ({
	findAssignments: vi.fn(),
	findReviews: vi.fn(),
	insert: vi.fn(),
	update: vi.fn(),
	audit: vi.fn()
}));
vi.mock('#lib/db/db.js', () => ({
	default: {
		collection: () => ({
			find: mocks.findAssignments,
			insertOne: mocks.insert,
			updateOne: mocks.update
		})
	}
}));
vi.mock('#lib/db/bars.js', () => ({ bars: { find: mocks.findReviews } }));
vi.mock('./audit', () => ({ logAuditEvent: mocks.audit }));

const review = { _id: new ObjectId(), title: 'Barens nya namn', slug: 'barens-nya-adress' };
const hiddenId = new ObjectId();
const reviewId = review._id.toHexString();
const editor = { username: 'editor', ip: 'test-ip' };

beforeEach(() => {
	vi.resetAllMocks();
	mocks.findAssignments.mockReturnValue({ toArray: async () => [] });
	mocks.findReviews.mockReturnValue({ toArray: async () => [review] });
	mocks.update.mockResolvedValue({ modifiedCount: 1 });
});

it('lists all categories before any awards have been assigned', async () => {
	expect(await loadBarAwards()).toEqual(
		BAR_AWARD_CATEGORIES.map(({ key, label }) => ({ key, label, version: 0, winner: null }))
	);
	expect(mocks.findReviews).not.toHaveBeenCalled();
});

it('resolves current published review names and links, including several awards for one review', async () => {
	mocks.findAssignments.mockReturnValue({
		toArray: async () => [
			{ _id: 'bast-pris', reviewId: hiddenId, version: 2 },
			{ _id: 'bast-vibe', reviewId: review._id, version: 1 },
			{ _id: 'bast-sunkhak', reviewId: review._id, version: 1 }
		]
	});
	const categories = await loadBarAwards();
	expect(categories.find(({ key }) => key === 'bast-pris')).toMatchObject({
		version: 2,
		winner: null
	});
	expect(categories.find(({ key }) => key === 'bast-sunkhak')?.winner).toEqual({
		id: reviewId,
		title: review.title,
		slug: review.slug
	});
	expect(await loadBarAwardLabels()).toEqual({ [reviewId]: ['Bäst sunkhak', 'Bäst vibe'] });
	expect(mocks.findReviews).toHaveBeenCalledWith(
		{ $and: [{ _id: { $in: [hiddenId, review._id, review._id] } }, PUBLIC_REVIEW_FILTER] },
		{ projection: { _id: 1, title: 1, slug: 1 } }
	);
});

it('leaves the homepage usable if the award lookup fails', async () => {
	const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
	try {
		mocks.findAssignments.mockImplementation(() => {
			throw new Error('test failure');
		});
		await expect(loadBarAwardLabels()).resolves.toEqual({});
		expect(consoleError).toHaveBeenCalledWith('Bar award labels could not be loaded');
	} finally {
		consoleError.mockRestore();
	}
});

it('provides the public winner’s review photo and crop for the web cards', async () => {
	const photo = {
		image: `${reviewId}.webp`,
		imageFocusX: 24,
		imageFocusY: 72,
		imageDimensions: { width: 1200, height: 900 }
	};
	mocks.findAssignments.mockReturnValue({
		toArray: async () => [{ _id: 'bast-pris', reviewId: review._id, version: 1 }]
	});
	mocks.findReviews.mockReturnValue({ toArray: async () => [{ ...review, ...photo }] });
	const categories = await loadBarAwards({ includePhotos: true });
	expect(categories.find(({ key }) => key === 'bast-pris')?.winner).toMatchObject({ photo });
	expect(mocks.findReviews).toHaveBeenLastCalledWith(
		{ $and: [{ _id: { $in: [review._id] } }, PUBLIC_REVIEW_FILTER] },
		{
			projection: {
				_id: 1,
				title: 1,
				slug: 1,
				image: 1,
				imageFocusX: 1,
				imageFocusY: 1,
				imageDimensions: 1
			}
		}
	);
	expect((await loadBarAwards()).find(({ key }) => key === 'bast-pris')?.winner).not.toHaveProperty(
		'photo'
	);
});

it('assigns the first winner, replaces it at the prior version, and keeps the version when cleared', async () => {
	expect(await updateBarAward('bast-pris', { reviewId, version: 0 }, editor)).toEqual({
		status: 204
	});
	expect(mocks.insert).toHaveBeenCalledWith({ _id: 'bast-pris', reviewId: review._id, version: 1 });
	expect(await updateBarAward('bast-pris', { reviewId, version: 1 }, editor)).toEqual({
		status: 204
	});
	expect(mocks.update).toHaveBeenCalledWith(
		{ _id: 'bast-pris', version: 1 },
		{ $set: { reviewId: review._id }, $inc: { version: 1 } }
	);
	expect(await updateBarAward('bast-pris', { reviewId: null, version: 2 }, editor)).toEqual({
		status: 204
	});
	expect(mocks.update).toHaveBeenLastCalledWith(
		{ _id: 'bast-pris', version: 2 },
		{ $set: { reviewId: null }, $inc: { version: 1 } }
	);
	expect(mocks.audit).toHaveBeenLastCalledWith(
		expect.objectContaining({
			outcome: 'success',
			username: editor.username,
			details: { category: 'bast-pris' }
		})
	);
});

it('rejects unknown categories and invalid selections before review or award queries', async () => {
	await expect(updateBarAward('okand', { reviewId, version: 0 }, editor)).resolves.toMatchObject({
		status: 404
	});
	for (const input of [
		{ reviewId, version: -1 },
		{ reviewId, version: '1' },
		{ reviewId: 'draft', version: 0 }
	]) {
		await expect(updateBarAward('bast-pris', input, editor)).resolves.toMatchObject({
			status: 400
		});
	}
	expect(mocks.findReviews).not.toHaveBeenCalled();
	expect(mocks.insert).not.toHaveBeenCalled();
	expect(mocks.update).not.toHaveBeenCalled();
});

it('rejects a target outside public visibility before assigning it', async () => {
	mocks.findReviews.mockReturnValue({ toArray: async () => [] });
	await expect(
		updateBarAward('bast-pris', { reviewId, version: 0 }, editor)
	).resolves.toMatchObject({ status: 404 });
	expect(mocks.findReviews).toHaveBeenCalledWith(
		{ $and: [{ _id: review._id }, PUBLIC_REVIEW_FILTER] },
		{ projection: { _id: 1 }, limit: 1 }
	);
	expect(mocks.insert).not.toHaveBeenCalled();
	expect(mocks.update).not.toHaveBeenCalled();
});

it('returns a conflict for a concurrent first write and a stale later write', async () => {
	mocks.insert.mockRejectedValue(new MongoServerError({ code: 11000, message: 'duplicate' }));
	mocks.update.mockResolvedValue({ modifiedCount: 0 });
	for (const version of [0, 1]) {
		await expect(updateBarAward('bast-pris', { reviewId, version }, editor)).resolves.toMatchObject(
			{
				status: 409,
				code: 'concurrent_update'
			}
		);
	}
});

it('returns a generic failure when the write dependency fails', async () => {
	mocks.insert.mockRejectedValue(new Error('private database details'));
	await expect(
		updateBarAward('bast-pris', { reviewId, version: 0 }, editor)
	).resolves.toMatchObject({
		status: 500,
		code: 'internal_error'
	});
	expect(mocks.audit).toHaveBeenLastCalledWith(
		expect.objectContaining({ outcome: 'failure', reason: 'storage_failed' })
	);
});
