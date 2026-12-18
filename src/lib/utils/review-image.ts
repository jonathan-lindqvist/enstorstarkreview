import {
	MAX_REVIEW_IMAGE_SIZE_BYTES,
	REVIEW_IMAGE_EXTENSIONS,
	ALLOWED_REVIEW_IMAGE_MIME_TYPES,
	REVIEW_IMAGE_TOO_LARGE_MESSAGE,
	REVIEW_IMAGE_ALLOWED_TYPES_LABEL
} from '#lib/constants.js';
import type { ReviewImageDimensions, ReviewImagePreview } from '#lib/types/review-image.js';
import {
	REVIEW_IMAGE_PRESETS,
	RESPONSIVE_REVIEW_IMAGE_PREVIEWS
} from '#lib/review-image-previews.js';

export function getImageExtension(mimeType: string): string | undefined {
	const type = ALLOWED_REVIEW_IMAGE_MIME_TYPES.find((type) => type === mimeType);
	return type && REVIEW_IMAGE_EXTENSIONS[type][0];
}

export function getReviewImageMimeType(filename: string): string | undefined {
	const dot = filename.lastIndexOf('.');
	if (dot <= 0) return undefined;
	const extension = filename.slice(dot + 1).toLowerCase();
	return ALLOWED_REVIEW_IMAGE_MIME_TYPES.find((type) =>
		REVIEW_IMAGE_EXTENSIONS[type].some((candidate) => candidate === extension)
	);
}

export function isReviewImageFilename(filename: string): boolean {
	return /^[0-9a-f]{24}\.[a-z]+$/i.test(filename) && !!getReviewImageMimeType(filename);
}

export function getReviewImageSources(
	image: string | undefined,
	preview: ReviewImagePreview,
	fallback: string
): { initial: string; original: string; srcset?: string } {
	if (!image) return { initial: fallback, original: fallback };
	if (isReviewImageFilename(image)) {
		const original = `/images/${image}`;
		return {
			initial: `${original}?preview=${preview}`,
			original,
			...(REVIEW_IMAGE_PRESETS[preview].responsive
				? {
						srcset: RESPONSIVE_REVIEW_IMAGE_PREVIEWS.map(
							(preset) => `${original}?preview=${preset} ${REVIEW_IMAGE_PRESETS[preset].width}w`
						).join(', ')
					}
				: {})
		};
	}
	const original = /^(https?:|blob:|\/)/.test(image) ? image : `/images/${image}`;
	return { initial: original, original };
}

export function getReviewImageDimensions(value: unknown): ReviewImageDimensions | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const { width, height } = value as ReviewImageDimensions;
	return Number.isSafeInteger(width) && width > 0 && Number.isSafeInteger(height) && height > 0
		? { width, height }
		: undefined;
}

/** Scale each layout slot for a landscape photo covering a square; CSS handles viewport changes. */
export function getReviewImageSizes(sizes: string, dimensions: unknown): string {
	const valid = getReviewImageDimensions(dimensions);
	if (!valid || valid.width <= valid.height) return sizes;
	const ratio = valid.width / valid.height;
	return sizes.replace(
		/(calc\([^,]+\)|[\d.]+(?:px|vw|vh|rem|em))(?=\s*(?:,|$))/g,
		(length) => `calc(${length} * ${ratio})`
	);
}

export function validateImageFile(file: File | undefined, required: boolean): string {
	if (!file) {
		return required ? 'Välj en bildfil' : '';
	}

	if (file.size > MAX_REVIEW_IMAGE_SIZE_BYTES) {
		return REVIEW_IMAGE_TOO_LARGE_MESSAGE;
	}

	if (!getImageExtension(file.type)) {
		return `Ogiltig filtyp. Endast ${REVIEW_IMAGE_ALLOWED_TYPES_LABEL} är tillåtna`;
	}
	if (getReviewImageMimeType(file.name) !== file.type) {
		return 'Filändelsen matchar inte bildtypen';
	}

	return '';
}

export function clampImageFocus(value: number): number {
	if (!Number.isFinite(value)) return 50;
	return Math.min(100, Math.max(0, value));
}
