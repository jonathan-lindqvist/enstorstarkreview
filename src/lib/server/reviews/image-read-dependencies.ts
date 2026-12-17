import { readFile } from 'fs/promises';
import { readReviewImagePreview } from '#lib/server/review-image-previews.js';
import type { ReviewImageReadDependencies } from '#lib/server/review-image-response.js';
import { findVisibleReviewForImage } from './queries';

export const reviewImageReadDependencies: ReviewImageReadDependencies = {
	findVisibleReview: findVisibleReviewForImage,
	readImage: async (path) => new Uint8Array(await readFile(path)),
	readPreview: readReviewImagePreview
};
