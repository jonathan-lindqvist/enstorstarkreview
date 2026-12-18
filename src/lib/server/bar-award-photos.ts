import type { BarAwardPhoto } from '#lib/types/bar-awards.js';
import {
	clampImageFocus,
	getReviewImageDimensions,
	isReviewImageFilename
} from '#lib/utils/review-image.js';

export const BAR_AWARD_PHOTO_PROJECTION = {
	image: 1,
	imageDimensions: 1,
	imageFocusX: 1,
	imageFocusY: 1
};

export const getBarAwardPhoto = ({
	image,
	imageDimensions,
	imageFocusX,
	imageFocusY
}: BarAwardPhoto): BarAwardPhoto | undefined => {
	if (typeof image !== 'string' || !isReviewImageFilename(image)) return;
	return {
		image,
		imageDimensions: getReviewImageDimensions(imageDimensions),
		imageFocusX: clampImageFocus(imageFocusX ?? 50),
		imageFocusY: clampImageFocus(imageFocusY ?? 50)
	};
};
