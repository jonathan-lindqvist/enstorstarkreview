import { describe, expect, it } from 'vitest';
import { API_IMAGE_MAX_BYTES, reviewProblemResponse, toReviewFormData } from './review-input';
import type { ApiSchemas } from './openapi';

const input: ApiSchemas['ReviewUpdateRequest'] = {
	title: 'Baren',
	description: 'Text',
	location: 'Gatan 1',
	ratings: {
		atmosphere: 4,
		service: 4,
		selection: 3,
		quality: 5,
		price: 3,
		cleanliness: 4,
		soundLevel: 2,
		barhopPotential: 5
	},
	beer: { brand: 'Falcon Export', priceKr: 59, isHappyHourPrice: false },
	authors: ['editor'],
	imageFocus: { x: 50, y: 50 }
};

const attributesOf = (
	body: ApiSchemas['ReviewUpdateRequest'],
	options?: Parameters<typeof toReviewFormData>[1]
) => {
	const result = toReviewFormData(body, options);
	if (!result.ok) throw new Error('Expected form data');
	return result.data.getAll('attributes');
};

describe('toReviewFormData slug', () => {
	it('derives a slug from the title when omitted', () => {
		const result = toReviewFormData({ ...input, title: 'Kafé Øresund' });
		if (!result.ok) throw new Error('Expected form data');
		expect(result.data.get('slug')).toBe('kafe-oresund');
	});

	it('passes an explicit slug through for form validation', () => {
		const result = toReviewFormData({ ...input, title: 'Kafé Øresund', slug: 'Kafé-Øresund' });
		if (!result.ok) throw new Error('Expected form data');
		expect(result.data.get('slug')).toBe('Kafé-Øresund');
	});
});

describe('toReviewFormData beer brand', () => {
	const brandFields = (brand: string | null) => {
		const result = toReviewFormData({ ...input, beer: { ...input.beer, brand } });
		if (!result.ok) throw new Error('Expected form data');
		return [result.data.get('beer-brand'), result.data.get('custom-beer-brand')];
	};

	it('sends a listed brand, a custom brand, or no brand', () => {
		expect(brandFields('Falcon Export')).toEqual(['Falcon Export', null]);
		expect(brandFields('Husets lager')).toEqual(['__other_beer__', 'Husets lager']);
		expect(brandFields(null)).toEqual(['', null]);
	});
});

describe('toReviewFormData attributes', () => {
	it('maps explicit, omitted and cleared serving sizes without erasing an older client edit', () => {
		for (const [volume, expected] of [
			[50, '50'],
			[null, ''],
			[undefined, '40']
		] as const) {
			const result = toReviewFormData(
				{
					...input,
					beer: { ...input.beer, ...(volume !== undefined ? { volumeCl: volume } : {}) }
				},
				{ currentBeerVolumeCl: 40 }
			);
			if (!result.ok) throw new Error('Expected form data');
			expect(result.data.get('beer-volume')).toBe(expected);
		}
	});
	it('sends the requested attributes', () => {
		expect(attributesOf({ ...input, attributes: ['quiz', 'darts'] })).toEqual(['quiz', 'darts']);
	});

	it('gives a new review no attributes when they are omitted', () => {
		expect(attributesOf(input)).toEqual([]);
	});

	it('keeps the current attributes when an edit omits them', () => {
		expect(attributesOf(input, { currentAttributes: ['karaoke'] })).toEqual(['karaoke']);
	});

	it('removes all attributes when an edit sends an empty array', () => {
		expect(attributesOf({ ...input, attributes: [] }, { currentAttributes: ['karaoke'] })).toEqual(
			[]
		);
	});
});

describe('API image decoding', () => {
	it('reports exhausted image processing capacity as retryable', async () => {
		const response = reviewProblemResponse({
			status: 503,
			code: 'image_busy',
			pointer: '/image',
			message: 'Försök igen.'
		});
		expect(response.status).toBe(503);
		expect(response.headers.get('retry-after')).toBe('3');
		expect(await response.json()).toMatchObject({
			code: 'service_unavailable',
			detail: 'Försök igen.'
		});
	});

	it.each([
		['image/jpeg', 'upload.jpg'],
		['image/png', 'upload.png'],
		['image/webp', 'upload.webp']
	] as const)('constructs the canonical filename for %s', (contentType, name) => {
		const result = toReviewFormData({ ...input, image: { contentType, data: 'YQ==' } });
		if (!result.ok) throw new Error('Expected form data');
		expect(result.data.get('image')).toMatchObject({ name, type: contentType });
	});

	it.each([4 * 1024 * 1024, API_IMAGE_MAX_BYTES])(
		'decodes %i bytes without overflowing the regex stack',
		async (size) => {
			const bytes = Buffer.alloc(size, 0xab);
			const result = toReviewFormData({
				...input,
				image: { contentType: 'image/png', data: bytes.toString('base64') }
			});
			if (!result.ok) throw new Error('Expected a decoded file');
			const file = result.data.get('image') as File;
			expect(file.size).toBe(size);
			expect(file.type).toBe('image/png');
			expect(Buffer.from(await file.arrayBuffer()).equals(bytes)).toBe(true);
		}
	);

	it.each(['', 'a', 'abc', 'a===', 'ab=c', '!!!!', 'YWJj\n', 'äaaa', 'YWJj===='])(
		'rejects malformed base64 %j',
		async (data) => {
			const result = toReviewFormData({ ...input, image: { contentType: 'image/png', data } });
			if (result.ok) throw new Error('Expected rejection');
			expect(result.response.status).toBe(422);
			expect(await result.response.json()).toMatchObject({
				code: 'validation_failed',
				errors: [{ pointer: '/image/data' }]
			});
		}
	);

	it.each(['YQ==', 'YWI=', 'YWJj', 'YWJjZA=='])('accepts valid padding for %s', (data) => {
		const result = toReviewFormData({ ...input, image: { contentType: 'image/png', data } });
		expect(result.ok).toBe(true);
		if (!result.ok) throw new Error('Expected a decoded file');
		expect((result.data.get('image') as File).size).toBe(Buffer.from(data, 'base64').length);
	});

	it('rejects a decoded image above the limit', async () => {
		const result = toReviewFormData({
			...input,
			image: {
				contentType: 'image/png',
				data: Buffer.alloc(API_IMAGE_MAX_BYTES + 1).toString('base64')
			}
		});
		if (result.ok) throw new Error('Expected rejection');
		expect(result.response.status).toBe(413);
		expect(await result.response.json()).toMatchObject({ code: 'payload_too_large' });
	});
});
