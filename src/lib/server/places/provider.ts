export const VENUE_TAGS = new Set([
	'amenity:bar',
	'amenity:pub',
	'amenity:restaurant',
	'amenity:biergarten',
	'amenity:nightclub',
	'amenity:cafe',
	'amenity:fast_food',
	'tourism:hotel',
	'craft:brewery',
	'microbrewery:yes'
]);
const MAX_RESPONSE_BYTES = 128 * 1024;

export const readProviderJson = async (response: Response): Promise<unknown> => {
	const reader = response.body?.getReader();
	if (!reader) throw new Error('Missing venue search response');
	const decoder = new TextDecoder();
	let bytesRead = 0;
	let body = '';
	try {
		while (true) {
			const { value, done } = await reader.read();
			if (done) break;
			bytesRead += value.byteLength;
			if (bytesRead > MAX_RESPONSE_BYTES) {
				void reader.cancel().catch(() => {});
				throw new Error('Venue search response exceeded its size limit');
			}
			body += decoder.decode(value, { stream: true });
		}
	} finally {
		reader.releaseLock();
	}
	return JSON.parse(body + decoder.decode());
};
