import type { BarReview, SerializedBarReview } from '#lib/types/bar-review.js';
import { getReviewPublicationStatus } from '#lib/server/review-publication.js';
import { normalizeBarAttributes } from '#lib/bar-attributes.js';
import { getReviewImageDimensions } from '#lib/utils/review-image.js';

export const serializeReview = ({
	mapPosition: _mapPosition,
	...review
}: BarReview): SerializedBarReview => ({
	...review,
	_id: review._id.toString(),
	attributes: normalizeBarAttributes(review.attributes),
	imageDimensions: getReviewImageDimensions(review.imageDimensions),
	publicationStatus: getReviewPublicationStatus(review)
});
