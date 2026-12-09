import { describe, expect, it } from 'vitest';
import { generateSlug, sanitizeSlug } from './slug';

describe('generateSlug', () => {
	it('converts Swedish characters to ascii', () => {
		expect(generateSlug('Öl på Ångbåten')).toBe('ol-pa-angbaten');
	});

	it.each([
		['Kafé', 'kafe'],
		['Kafe\u0301', 'kafe'],
		['Crème Brûlée & Piñata', 'creme-brulee-pinata'],
		['Ǿresund Łódź', 'oresund-lodz'],
		['Đ Ð Ħ ı Ŧ', 'd-d-h-i-t']
	])('generates %s as %s', (name, slug) => {
		expect(generateSlug(name)).toBe(slug);
	});

	it('removes special characters and collapses separators', () => {
		expect(generateSlug('  Hello,   world___bar!!  ')).toBe('hello-world-bar');
	});

	it('returns an empty string for input with only separators', () => {
		expect(generateSlug('___   ---')).toBe('');
	});
});

describe('slug sanitization', () => {
	it('sanitizeSlug keeps letters, digits, accents, and hyphens', () => {
		expect(sanitizeSlug('  Café åäö ! test---slug  ')).toBe('Café-åäö-test-slug');
	});
});
