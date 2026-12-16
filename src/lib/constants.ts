export const MAX_REVIEW_IMAGE_SIZE_MB = 25;
export const MAX_REVIEW_IMAGE_SIZE_BYTES = MAX_REVIEW_IMAGE_SIZE_MB * 1024 * 1024;
export const MAX_REVIEW_IMAGE_PIXELS = 25_000_000;
// The first extension is used for generated filenames.
export const REVIEW_IMAGE_EXTENSIONS = {
	'image/jpeg': ['jpg', 'jpeg'],
	'image/png': ['png'],
	'image/webp': ['webp']
} as const;
export const ALLOWED_REVIEW_IMAGE_MIME_TYPES = Object.keys(REVIEW_IMAGE_EXTENSIONS) as Array<
	keyof typeof REVIEW_IMAGE_EXTENSIONS
>;
export const REVIEW_IMAGE_ACCEPT = ALLOWED_REVIEW_IMAGE_MIME_TYPES.join(',');
export const REVIEW_IMAGE_ALLOWED_TYPES_LABEL = 'JPEG, PNG och WebP';
export const REVIEW_IMAGE_TOO_LARGE_MESSAGE = `Bilden är för stor (max ${MAX_REVIEW_IMAGE_SIZE_MB} MB)`;

export const descriptionTemplate = `## Ditt helhetsintryck

Beskriv vad som stack ut med den här baren. Vad gjorde den speciell, och vad kan bli bättre?

### Förslag på innehåll:
- Minnesvärda detaljer eller ögonblick
- Jämförelse med andra barer du har besökt
- Vem som skulle uppskatta baren mest
- Konkreta tips (vad man bör beställa, bästa tid att besöka, osv.)
- Något oväntat (positivt eller negativt)

Använd reglagen ovan för detaljerade betyg, och använd det här fältet för din personliga kommentar.`;

// Review text limits. The server enforces them; forms use them to stop early.
export const MAX_SHORT_TEXT = 300;
export const MAX_LONG_TEXT = 20000;
export const MAX_SLUG_LENGTH = 200;
