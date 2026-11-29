import { describe, expect, it } from 'vitest';
import { serializeReview } from './serialization';
import { createExistingReview } from './test-fixtures';

describe('review serialization', () => {
	it('keeps a draft position out of the browser contract', () => {
		const review = createExistingReview({
			publicationStatus: 'draft',
			mapPosition: { addressKey: 'gatan 1', latitude: 57.7, longitude: 11.95 }
		});
		expect(serializeReview(review)).not.toHaveProperty('mapPosition');
	});

	it('serializes attributes and defaults missing legacy values to empty', () => {
		expect(
			serializeReview(createExistingReview({ attributes: ['quiz', 'darts'] })).attributes
		).toEqual(['quiz', 'darts']);
		expect(serializeReview(createExistingReview()).attributes).toEqual([]);
	});
});
