import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import { createReviewRatingValues } from '#lib/review-metadata.js';
import type { BarReview } from '#lib/types/bar-review.js';

const mocks = vi.hoisted(() => ({
	notify: vi.fn(),
	findOne: vi.fn(),
	countDocuments: vi.fn(),
	insertOne: vi.fn(),
	updateOne: vi.fn(),
	users: vi.fn(),
	audit: vi.fn(),
	upload: vi.fn(),
	cleanup: vi.fn(),
	statistics: vi.fn(),
	map: vi.fn(),
	nearby: vi.fn()
}));
vi.mock('#lib/db/bars.js', () => ({ bars: mocks }));
vi.mock('#lib/db/users.js', () => ({ users: { find: () => ({ toArray: mocks.users }) } }));
vi.mock('#lib/server/audit.js', () => ({ logAuditEvent: mocks.audit }));
vi.mock('#lib/server/push/production.js', () => ({ notifyReviewPublished: mocks.notify }));
vi.mock('#lib/server/request.js', () => ({ getRequestIp: () => 'test-ip' }));
vi.mock('#lib/server/review-images.js', () => ({
	uploadReviewImage: mocks.upload,
	cleanupReviewImageUpload: mocks.cleanup
}));
vi.mock('#lib/server/review-statistics.js', () => ({
	invalidatePublicReviewStatisticsCache: mocks.statistics
}));
vi.mock('#lib/server/review-map.js', () => ({
	invalidatePublicReviewMapCache: mocks.map,
	preparePublishedReviewMapMarker: vi.fn()
}));
vi.mock('#lib/server/reviews/nearby-comparison.js', () => ({
	loadNearbyReviewComparison: mocks.nearby
}));

import { actions as createActions, load as createLoad } from './admin/reviews/create/+page.server';
import { actions as editActions, load as editLoad } from './[slug]/edit/+page.server';
import { load as wizardLoad } from './admin/reviews/create/wizard/+page.server';

const id = new ObjectId();
const existing: BarReview = {
	_id: id,
	title: 'Baren',
	description: 'Beskrivning',
	location: 'Gatan 1',
	slug: 'baren',
	...createReviewRatingValues(3),
	rating: 2,
	image: 'old.jpg',
	author: 'editor',
	coAuthors: [],
	publicationStatus: 'draft',
	createdAt: new Date(0),
	updatedAt: new Date(0)
};
const upload = {
	filename: 'new.jpg',
	path: '/tmp/new.jpg',
	dimensions: { width: 1200, height: 800 }
};
const form = () => {
	const data = new FormData();
	for (const [key, value] of Object.entries({
		id: id.toHexString(),
		'bar-name': 'Baren',
		description: 'Beskrivning',
		address: 'Gatan 1',
		slug: 'baren',
		'beer-brand': 'Falcon Export',
		'beer-price': '65',
		authors: 'editor',
		...createReviewRatingValues(3),
		rating: 2
	}))
		data.set(key, String(value));
	return data;
};
const event = <T>(data = form(), authenticated = true): T =>
	({
		request: { formData: async () => data },
		locals: { user: authenticated ? { username: 'editor' } : null },
		params: { slug: 'baren' }
	}) as unknown as T;

beforeEach(() => {
	vi.resetAllMocks();
	vi.spyOn(console, 'error').mockImplementation(() => {});
	mocks.users.mockResolvedValue([{ _id: id, username: 'editor' }]);
	mocks.findOne.mockResolvedValue(null);
	mocks.countDocuments.mockResolvedValue(0);
	mocks.updateOne.mockResolvedValue({ matchedCount: 1 });
	mocks.upload.mockResolvedValue({ ok: true, upload });
});

describe('review action contracts', () => {
	it('denies anonymous comparison reads in both forms before queries', async () => {
		for (const load of [createLoad, editLoad, wizardLoad]) {
			await expect(load(event(form(), false))).rejects.toMatchObject({
				status: 302,
				location: '/login'
			});
		}
		expect(mocks.nearby).not.toHaveBeenCalled();
		expect(mocks.users).not.toHaveBeenCalled();
		expect(mocks.findOne).not.toHaveBeenCalled();
	});
	it('loads comparison only for an authenticated editor and excludes the edited review', async () => {
		const comparison = { available: true, reviews: [], coordinatesByAddress: {} };
		mocks.nearby.mockResolvedValue(comparison);
		await expect(createLoad(event())).resolves.toMatchObject({ nearbyComparison: comparison });
		expect(mocks.nearby).toHaveBeenLastCalledWith();
		mocks.findOne.mockResolvedValue(existing);
		await expect(editLoad(event())).resolves.toMatchObject({ nearbyComparison: comparison });
		expect(mocks.nearby).toHaveBeenLastCalledWith(id);
	});
	it('denies unauthenticated writes before parsing or uploading', async () => {
		for (const action of [createActions.default!, editActions.default!]) {
			const result = await action(event(form(), false));
			expect(result).toMatchObject({ status: 401, data: { message: 'Du är inte inloggad' } });
		}
		expect(mocks.upload).not.toHaveBeenCalled();
		expect(mocks.findOne).not.toHaveBeenCalled();
	});
	it('creates only a draft, then audits success and redirects', async () => {
		const data = form();
		data.set('publicationStatus', 'published');
		await expect(createActions.default!(event(data))).rejects.toMatchObject({
			status: 303,
			location: '/baren'
		});
		expect(mocks.insertOne).toHaveBeenCalledWith(
			expect.objectContaining({
				publicationStatus: 'draft',
				author: 'editor',
				changeLog: [],
				image: 'new.jpg'
			})
		);
		expect(mocks.audit.mock.calls.map(([entry]) => entry.outcome)).toEqual(['attempt', 'success']);
		expect(mocks.notify).not.toHaveBeenCalled();
		expect(mocks.audit.mock.invocationCallOrder.at(-1)).toBeGreaterThan(
			mocks.insertOne.mock.invocationCallOrder[0]
		);
		expect(mocks.map).not.toHaveBeenCalled();
	});
	it.each([
		['image_busy', 503],
		['storage_failed', 400]
	] as const)(
		'reports %s as a draft failure without blaming the selected file',
		async (code, status) => {
			const message = 'Försök igen.';
			mocks.upload.mockResolvedValue({
				ok: false,
				problem: { status, code, pointer: '/image', message }
			});
			expect(await createActions.default!(event())).toMatchObject({
				status,
				data: { pointer: '/', message, barName: 'Baren' }
			});
			expect(mocks.insertOne).not.toHaveBeenCalled();
		}
	);
	it('retains create validation precedence and an empty author selection', async () => {
		const data = form();
		data.delete('authors');
		data.set('address', '');
		data.set('atmosphere', 'invalid');
		const result = await createActions.default!(event(data));
		expect(result).toMatchObject({
			status: 400,
			data: { authors: [], pointer: '/', message: expect.stringContaining('Ogiltiga betyg') }
		});
		expect(mocks.upload).not.toHaveBeenCalled();
	});
	it('rejects a reserved slug before reading a review or uploading', async () => {
		mocks.countDocuments.mockResolvedValue(1);
		expect(await createActions.default!(event())).toMatchObject({
			status: 400,
			data: { pointer: '/slug', message: 'En bar med den här sluggen finns redan' }
		});
		expect(mocks.countDocuments).toHaveBeenCalledExactlyOnceWith({ slug: 'baren' }, { limit: 1 });
		expect(mocks.findOne).not.toHaveBeenCalled();
		expect(mocks.upload).not.toHaveBeenCalled();
	});
	it('rejects site addresses in web create and edit before saving', async () => {
		mocks.findOne.mockResolvedValue(existing);
		const data = form();
		data.set('slug', 'logout');
		for (const action of [createActions.default!, editActions.default!]) {
			expect(await action(event(data))).toMatchObject({
				status: 400,
				data: { pointer: '/slug', message: 'Välj en annan adress för recensionen.' }
			});
		}
		expect(mocks.countDocuments).not.toHaveBeenCalled();
		expect(mocks.upload).not.toHaveBeenCalled();
		expect(mocks.insertOne).not.toHaveBeenCalled();
		expect(mocks.updateOne).not.toHaveBeenCalled();
	});
	it.each([{ code: 11000 }, new Error('write failed')])(
		'cleans up an upload when creation fails: %s',
		async (error) => {
			mocks.insertOne.mockRejectedValue(error);
			expect(await createActions.default!(event())).toMatchObject({ status: 400 });
			expect(mocks.cleanup).toHaveBeenCalledWith(upload);
			expect(mocks.audit).toHaveBeenLastCalledWith(
				expect.objectContaining({
					outcome: 'failure',
					reason: 'code' in error ? 'duplicate_slug_insert' : 'insert_failed'
				})
			);
		}
	);
	it('rejects a mismatched edit route before validation or upload', async () => {
		mocks.findOne.mockResolvedValue({ ...existing, slug: 'another' });
		expect(await editActions.default!(event())).toMatchObject({
			status: 400,
			data: { pointer: '/', message: 'Ogiltiga formulärdata' }
		});
		expect(mocks.upload).not.toHaveBeenCalled();
		expect(mocks.audit).toHaveBeenLastCalledWith(
			expect.objectContaining({ outcome: 'denied', reason: 'route_slug_mismatch' })
		);
	});
	it.each(['draft', 'published', undefined] as const)(
		'preserves publication state and invalidates only public edits: %s',
		async (publicationStatus) => {
			mocks.findOne
				.mockResolvedValueOnce({ ...existing, publicationStatus })
				.mockResolvedValueOnce(null);
			mocks.upload.mockResolvedValue({ ok: true, upload: null });
			const data = form();
			data.set('publicationStatus', 'published');
			await expect(editActions.default!(event(data))).rejects.toMatchObject({
				status: 303,
				location: '/baren'
			});
			const update = mocks.updateOne.mock.calls[0][1].$set;
			expect(update).not.toHaveProperty('publicationStatus');
			expect(update).not.toHaveProperty('image');
			expect(mocks.map).toHaveBeenCalledTimes(publicationStatus === 'draft' ? 0 : 1);
			expect(mocks.statistics).toHaveBeenCalledTimes(publicationStatus === 'draft' ? 0 : 1);
			expect(mocks.notify).not.toHaveBeenCalled();
		}
	);
	it('saves an edit made from the version the edit page showed', async () => {
		const shown = { ...existing, updatedAt: new Date(1000) };
		mocks.findOne.mockResolvedValueOnce(shown).mockResolvedValueOnce(null);
		mocks.upload.mockResolvedValue({ ok: true, upload: null });
		const data = form();
		data.set('version', '1000');

		await expect(editActions.default!(event(data))).rejects.toMatchObject({ status: 303 });
		expect(mocks.countDocuments).toHaveBeenCalledExactlyOnceWith(
			{ slug: shown.slug, _id: { $ne: shown._id } },
			{ limit: 1 }
		);
		expect(mocks.updateOne).toHaveBeenCalledTimes(1);
	});
	it('refuses an edit made from an older version and keeps the typed form data', async () => {
		mocks.findOne.mockResolvedValue({ ...existing, updatedAt: new Date(5000) });
		const data = form();
		data.set('version', '1000');
		data.set('description', 'Min ändring');

		expect(await editActions.default!(event(data))).toMatchObject({
			status: 412,
			data: {
				message: 'Recensionen ändrades samtidigt. Ladda om sidan och försök igen.',
				description: 'Min ändring'
			}
		});
		expect(mocks.upload).not.toHaveBeenCalled();
		expect(mocks.updateOne).not.toHaveBeenCalled();
		expect(mocks.statistics).not.toHaveBeenCalled();
		expect(mocks.audit).toHaveBeenLastCalledWith(
			expect.objectContaining({ outcome: 'failure', reason: 'stale_precondition' })
		);
	});
	it('rejects a malformed edit version before reading the review or uploading', async () => {
		for (const version of ['abc', '0', '1.5', '9'.repeat(17)]) {
			const data = form();
			data.set('version', version);
			expect(await editActions.default!(event(data))).toMatchObject({ status: 400 });
		}
		expect(mocks.findOne).not.toHaveBeenCalled();
		expect(mocks.upload).not.toHaveBeenCalled();
		expect(mocks.updateOne).not.toHaveBeenCalled();
	});
	it('cleans up a replacement image on duplicate edit without invalidating caches', async () => {
		mocks.findOne.mockResolvedValueOnce(existing).mockResolvedValueOnce(null);
		mocks.updateOne.mockRejectedValue({ code: 11000 });
		expect(await editActions.default!(event())).toMatchObject({
			status: 400,
			data: { pointer: '/slug', message: 'Sluggen finns redan' }
		});
		expect(mocks.cleanup).toHaveBeenCalledWith(upload);
		expect(mocks.map).not.toHaveBeenCalled();
	});
});
