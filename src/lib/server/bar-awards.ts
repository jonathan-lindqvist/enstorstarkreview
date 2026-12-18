import { MongoServerError, ObjectId } from 'mongodb';
import { BAR_AWARD_CATEGORIES, isBarAwardKey, type BarAwardKey } from '#lib/bar-awards.js';
import db from '#lib/db/db.js';
import type { BarAward, BarAwardWinner } from '#lib/types/bar-awards.js';
import { logAuditEvent } from './audit';
import { BAR_AWARD_PHOTO_PROJECTION, getBarAwardPhoto } from './bar-award-photos';
import { listVisibleReviews } from './reviews/queries';

interface Assignment {
	_id: BarAwardKey;
	reviewId: ObjectId | null;
	version: number;
}

const assignments = db.collection<Assignment>('bar_awards');
const winnerProjection = { _id: 1, title: 1, slug: 1 };

export const loadBarAwards = async ({ includePhotos = false } = {}): Promise<BarAward[]> => {
	const rows = await assignments
		.find({ _id: { $in: BAR_AWARD_CATEGORIES.map(({ key }) => key) } })
		.toArray();
	const ids = rows.flatMap(({ reviewId }) => (reviewId instanceof ObjectId ? [reviewId] : []));
	const reviews = ids.length
		? await listVisibleReviews({ _id: { $in: ids } }, false, {
				projection: includePhotos
					? { ...winnerProjection, ...BAR_AWARD_PHOTO_PROJECTION }
					: winnerProjection
			})
		: [];
	const reviewsById = new Map(
		reviews.map((review) => {
			const id = review._id.toHexString();
			const winner: BarAwardWinner = { id, title: review.title, slug: review.slug };
			const photo = includePhotos ? getBarAwardPhoto(review) : undefined;
			return [id, photo ? { ...winner, photo } : winner];
		})
	);
	const assignmentsByKey = new Map(rows.map((row) => [row._id, row]));
	return BAR_AWARD_CATEGORIES.map(({ key, label }) => {
		const assignment = assignmentsByKey.get(key);
		const reviewId = assignment?.reviewId;
		return {
			key,
			label,
			version: assignment?.version ?? 0,
			winner:
				reviewId instanceof ObjectId ? (reviewsById.get(reviewId.toHexString()) ?? null) : null
		};
	});
};

export const loadBarAwardLabels = async (): Promise<Record<string, string[]>> => {
	try {
		const labels: Record<string, string[]> = {};
		for (const { winner, label } of await loadBarAwards()) {
			if (winner) (labels[winner.id] ??= []).push(label);
		}
		return labels;
	} catch {
		console.error('Bar award labels could not be loaded');
		return {};
	}
};

const saveAssignment = async (
	category: BarAwardKey,
	reviewId: ObjectId | null,
	version: number
) => {
	if (version === 0) {
		try {
			await assignments.insertOne({ _id: category, reviewId, version: 1 });
			return true;
		} catch (error) {
			if (error instanceof MongoServerError && error.code === 11000) return false;
			throw error;
		}
	}
	const result = await assignments.updateOne(
		{ _id: category, version },
		{ $set: { reviewId }, $inc: { version: 1 } }
	);
	return result.modifiedCount === 1;
};

export const updateBarAward = async (
	category: unknown,
	selection: { reviewId: unknown; version: unknown },
	context: { username: string; ip: string }
) => {
	if (!isBarAwardKey(category)) {
		return { status: 404, code: 'not_found', message: 'Kategorin finns inte.' } as const;
	}
	const { reviewId, version } = selection;
	if (
		(reviewId !== null && (typeof reviewId !== 'string' || !/^[0-9a-f]{24}$/.test(reviewId))) ||
		typeof version !== 'number' ||
		!Number.isSafeInteger(version) ||
		version < 0 ||
		version >= Number.MAX_SAFE_INTEGER
	) {
		return {
			status: 400,
			code: 'bad_request',
			message: 'Valet kunde inte läsas. Ladda om sidan och försök igen.'
		} as const;
	}

	const event = {
		eventType: 'bar_award_update',
		...context,
		targetId: reviewId ?? undefined,
		details: { category }
	};
	await logAuditEvent({ ...event, outcome: 'attempt' });
	try {
		const id = reviewId === null ? null : new ObjectId(reviewId);
		if (id) {
			const rows = await listVisibleReviews({ _id: id }, false, {
				projection: { _id: 1 },
				limit: 1
			});
			if (!rows.length) {
				await logAuditEvent({ ...event, outcome: 'failure', reason: 'review_not_public' });
				return {
					status: 404,
					code: 'not_found',
					message: 'Den publicerade recensionen finns inte längre.'
				} as const;
			}
		}
		if (!(await saveAssignment(category, id, version))) {
			await logAuditEvent({ ...event, outcome: 'failure', reason: 'concurrent_update' });
			return {
				status: 409,
				code: 'concurrent_update',
				message: 'Någon hann ändra utmärkelsen. Ladda om sidan och försök igen.'
			} as const;
		}
		await logAuditEvent({ ...event, outcome: 'success' });
		return { status: 204 } as const;
	} catch {
		await logAuditEvent({ ...event, outcome: 'failure', reason: 'storage_failed' });
		return {
			status: 500,
			code: 'internal_error',
			message: 'Kunde inte spara utmärkelsen. Försök igen.'
		} as const;
	}
};
