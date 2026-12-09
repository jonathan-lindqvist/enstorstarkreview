import { stripControlCharacters } from './review-text';

/** Generate a URL-friendly slug using ASCII equivalents for common Latin letters. */
export function generateSlug(text: string): string {
	return (
		text
			.toLowerCase()
			.trim()
			.normalize('NFD')
			// Fold letters that don't decompose to an ASCII base letter.
			.replace(/[đð]/g, 'd')
			.replace(/ħ/g, 'h')
			.replace(/ı/g, 'i')
			.replace(/ł/g, 'l')
			.replace(/ø/g, 'o')
			.replace(/ŧ/g, 't')
			// Drop combining marks and punctuation, then convert separators to hyphens.
			.replace(/[^\w\s-]/g, '')
			.replace(/[\s_]+/g, '-')
			.replace(/^-+|-+$/g, '')
	);
}

export const sanitizeSlug = (value: string): string => {
	return stripControlCharacters(value)
		.trim()
		.replace(/\s+/g, '-')
		.replace(/[^0-9A-Za-z\u00C0-\u017F-]/g, '')
		.replace(/-+/g, '-')
		.replace(/^[-]+|[-]+$/g, '');
};
