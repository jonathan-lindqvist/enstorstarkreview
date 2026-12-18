import { bars } from '#lib/db/bars.js';
import { users } from '#lib/db/users.js';
import { logAuditEvent } from '#lib/server/audit.js';
import { notifyReviewPublished } from '#lib/server/push/production.js';
import { publishDraftReview } from '#lib/server/review-publication.js';
import { softDeleteReview } from '#lib/server/review-deletion.js';
import { uploadReviewImage, cleanupReviewImageUpload } from '#lib/server/review-images.js';
import { reviewSlugReservationFilter } from './persistence';
import { findActiveReviewById } from './queries';
import { invalidatePublicReviewCaches } from './public-cache';
import { preparePublishedReviewMapMarker } from '#lib/server/review-map.js';
import { loadPlaceSelection } from '#lib/server/places/selections.js';
import type { DeleteReviewDependencies } from './delete';
import type { PublishReviewDependencies } from './publish';
import type {
	CreateReviewDependencies,
	EditReviewDependencies,
	ReviewWriteDependencies
} from './write-dependencies';

export const reviewWriteDependencies: ReviewWriteDependencies = {
	loadPlaceSelection,
	loadValidUsernames: async (authors) =>
		(
			await users.find({ username: { $in: authors } }, { projection: { username: 1 } }).toArray()
		).map((user) => user.username),
	isSlugReserved: async (slug, excludeId) =>
		(await bars.countDocuments(reviewSlugReservationFilter(slug, excludeId), { limit: 1 })) > 0,
	uploadImage: uploadReviewImage,
	cleanupImage: cleanupReviewImageUpload,
	audit: logAuditEvent,
	now: () => new Date()
};

export const createReviewDependencies: CreateReviewDependencies = {
	...reviewWriteDependencies,
	insertReview: (review) => bars.insertOne(review)
};

export const editReviewDependencies: EditReviewDependencies = {
	...reviewWriteDependencies,
	findReview: findActiveReviewById,
	updateReview: (id, update, expectedUpdatedAt) =>
		bars.updateOne(
			{ _id: id, updatedAt: expectedUpdatedAt, deletedAt: { $exists: false } },
			{ $set: update }
		),
	invalidatePublicViews: invalidatePublicReviewCaches
};

export const publishReviewDependencies: PublishReviewDependencies = {
	publishDraft: (slug, publisher, now) => publishDraftReview(bars, slug, publisher, now),
	invalidatePublicViews: invalidatePublicReviewCaches,
	prepareMapMarker: preparePublishedReviewMapMarker,
	notifyPublished: notifyReviewPublished,
	audit: logAuditEvent,
	now: () => new Date()
};

export const deleteReviewDependencies: DeleteReviewDependencies = {
	softDelete: (slug, deletedBy, now, expectedUpdatedAt) =>
		softDeleteReview(bars, slug, deletedBy, now, expectedUpdatedAt),
	invalidatePublicViews: invalidatePublicReviewCaches,
	audit: logAuditEvent,
	now: () => new Date()
};
