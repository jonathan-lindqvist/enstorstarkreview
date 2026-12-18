import {
	MAX_BEER_BRAND_LENGTH,
	OTHER_BEER_BRAND_VALUE,
	UNKNOWN_BEER_BRAND_VALUE,
	isListedBeerBrand
} from '#lib/beer-brands.js';
import { REVIEW_RATING_METRICS, getReviewRatingValues } from '#lib/review-metadata.js';
import type { BarReviewFormData, ReviewRatingValues } from '#lib/types/bar-review.js';
import type {
	ReviewFormProblem,
	ReviewFailureStatus,
	ReviewFormValidationResult,
	ReviewFormValidationOptions
} from '#lib/types/review-form.js';
import { isValidBeerPriceKr } from '#lib/utils/price.js';
import { isValidBeerVolumeCl } from '#lib/utils/beer-value.js';
import { normalizeBarAttributes } from '#lib/bar-attributes.js';
import { sanitizePlainText, sanitizeLongText } from '#lib/utils/review-text.js';
import { sanitizeSlug } from '#lib/utils/slug.js';
import { MAX_LONG_TEXT, MAX_SHORT_TEXT, MAX_SLUG_LENGTH } from '#lib/constants.js';
import { parsePlaceSelectionId } from './map-position';

export { MAX_LONG_TEXT, MAX_SHORT_TEXT, MAX_SLUG_LENGTH };

export const MAX_AUTHORS = 51;
export const DEFAULT_IMAGE_FOCUS = 50;

const RESERVED_REVIEW_SLUGS = new Set([
	'about',
	'api',
	'installningar',
	'karta',
	'login',
	'logout',
	'statistik',
	'utmarkelser'
]);

const formNumber = (value: FormDataEntryValue | null): number => {
	return typeof value === 'string' ? Number(value) : Number.NaN;
};

const optionalFormNumber = (value: FormDataEntryValue | null): number | null =>
	value === null || (typeof value === 'string' && value.trim() === '') ? null : formNumber(value);

export const normalizeImageFocus = (
	value: FormDataEntryValue | number | null | undefined
): number => {
	const numberValue = typeof value === 'number' ? value : formNumber(value ?? null);
	if (!Number.isFinite(numberValue)) return DEFAULT_IMAGE_FOCUS;
	return Math.min(100, Math.max(0, numberValue));
};

const buildReviewRatingFormData = (data: FormData): ReviewRatingValues =>
	Object.fromEntries(
		REVIEW_RATING_METRICS.map((metric) => [metric.key, formNumber(data.get(metric.key))])
	) as ReviewRatingValues;

export const buildReviewFormData = (data: FormData): BarReviewFormData => {
	return {
		barName:
			typeof data.get('bar-name') === 'string'
				? sanitizePlainText(data.get('bar-name') as string)
				: '',
		description:
			typeof data.get('description') === 'string'
				? sanitizeLongText(data.get('description') as string)
				: '',
		address:
			typeof data.get('address') === 'string'
				? sanitizePlainText(data.get('address') as string)
				: '',
		placeSelectionId: parsePlaceSelectionId(data.get('place-selection-id')),
		slug: typeof data.get('slug') === 'string' ? sanitizeSlug(data.get('slug') as string) : '',
		beerBrandSelection:
			typeof data.get('beer-brand') === 'string'
				? sanitizePlainText(data.get('beer-brand') as string)
				: '',
		customBeerBrand:
			typeof data.get('custom-beer-brand') === 'string'
				? sanitizePlainText(data.get('custom-beer-brand') as string)
				: '',
		beerPriceKr: formNumber(data.get('beer-price')),
		beerVolumeCl: optionalFormNumber(data.get('beer-volume')),
		isHappyHourPrice: typeof data.get('happy-hour-price') === 'string',
		attributes: normalizeBarAttributes(data.getAll('attributes')),
		authors: [
			...new Set(
				data
					.getAll('authors')
					.filter((name): name is string => typeof name === 'string' && name.length > 0)
			)
		],
		imageFocusX: normalizeImageFocus(data.get('imageFocusX')),
		imageFocusY: normalizeImageFocus(data.get('imageFocusY')),
		rating: formNumber(data.get('rating')),
		...buildReviewRatingFormData(data)
	};
};

export const hasInvalidRatingValues = (values: number[]): boolean => {
	return values.some((v) => Number.isNaN(v) || v < 0 || v > 5);
};

export const hasInvalidOverallRating = (value: number): boolean => {
	return Number.isNaN(value) || !Number.isInteger(value) || value < 0 || value > 3;
};

type ReviewFormValidator = (formData: BarReviewFormData) => ReviewFormProblem | null;

const problem = (
	message: string,
	pointer: string,
	status: ReviewFailureStatus = 400
): ReviewFormProblem => ({
	status,
	message,
	pointer
});

const baseValidators: ReviewFormValidator[] = [
	(formData) =>
		!formData.barName.length || formData.barName.length > MAX_SHORT_TEXT
			? problem('Ogiltigt namn på baren', '/bar-name')
			: null,
	(formData) =>
		!formData.description.length || formData.description.length > MAX_LONG_TEXT
			? problem('Ogiltig beskrivning', '/description')
			: null
];

const detailValidators: ReviewFormValidator[] = [
	(formData) =>
		!formData.address.length || formData.address.length > MAX_SHORT_TEXT
			? problem('Ogiltig adress', '/address')
			: null,
	(formData) =>
		!isListedBeerBrand(formData.beerBrandSelection) &&
		formData.beerBrandSelection !== OTHER_BEER_BRAND_VALUE &&
		formData.beerBrandSelection !== UNKNOWN_BEER_BRAND_VALUE
			? problem('Välj vilken öl som serveras', '/beer-brand')
			: null,
	(formData) =>
		formData.beerBrandSelection === OTHER_BEER_BRAND_VALUE &&
		(!formData.customBeerBrand.length || formData.customBeerBrand.length > MAX_BEER_BRAND_LENGTH)
			? problem('Ange ett giltigt ölnamn', '/custom-beer-brand')
			: null,
	(formData) =>
		!isValidBeerPriceKr(formData.beerPriceKr) ? problem('Ogiltigt pris', '/beer-price') : null,
	(formData) =>
		formData.beerVolumeCl !== null && !isValidBeerVolumeCl(formData.beerVolumeCl)
			? problem(
					'Ange volymen i hela centiliter, mellan 1 och 200 cl, eller lämna fältet tomt.',
					'/beer-volume'
				)
			: null,
	(formData) =>
		!formData.slug.length || formData.slug.length > MAX_SLUG_LENGTH
			? problem('Ogiltig slug', '/slug')
			: null,
	(formData) =>
		RESERVED_REVIEW_SLUGS.has(formData.slug)
			? problem('Välj en annan adress för recensionen.', '/slug')
			: null,
	(formData) =>
		formData.authors.length === 0 ? problem('Välj minst en författare', '/authors') : null,
	(formData) =>
		formData.authors.length > MAX_AUTHORS ? problem('För många författare', '/authors') : null
];

const ratingValidators = (invalidRatingMessage: string): ReviewFormValidator[] => [
	(formData) =>
		hasInvalidRatingValues(getReviewRatingValues(formData))
			? problem(invalidRatingMessage, '/')
			: null,
	(formData) =>
		hasInvalidOverallRating(formData.rating) ? problem('Ogiltigt helhetsbetyg', '/rating') : null
];

export const validateReviewFormData = (
	data: FormData,
	options: ReviewFormValidationOptions = {}
): ReviewFormValidationResult => {
	const formData = buildReviewFormData(data);
	return validateReviewFormFields(formData, options);
};

const validateReviewFormFields = (
	formData: BarReviewFormData,
	options: ReviewFormValidationOptions = {}
): ReviewFormValidationResult => {
	const ratings = ratingValidators(options.invalidRatingMessage ?? 'Ogiltiga betyg');
	const validators =
		options.ratingValidationPosition === 'beforeDetails'
			? [...baseValidators, ...ratings, ...detailValidators]
			: [...baseValidators, ...detailValidators, ...ratings];

	for (const validate of validators) {
		const validationProblem = validate(formData);
		if (validationProblem) {
			return {
				ok: false,
				formData,
				problem: validationProblem
			};
		}
	}

	return {
		ok: true,
		formData
	};
};
