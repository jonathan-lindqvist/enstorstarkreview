import { describe, expect, it } from 'vitest';
import { readBoundedRequestBody } from './bounded-request-body';

const streamed = (body: ReadableStream<Uint8Array>) =>
	new Request('https://example.test', { method: 'POST', body, duplex: 'half' } as RequestInit);

describe('bounded request streams', () => {
	it('accepts a missing body', async () => {
		expect(await readBoundedRequestBody(new Request('https://example.test'), 0)).toBe('');
	});

	it('counts bytes across a split UTF-8 character and releases the stream', async () => {
		const bytes = new TextEncoder().encode('öl');
		for (const limit of [2, 3]) {
			const request = streamed(
				new ReadableStream({
					start(controller) {
						controller.enqueue(bytes.slice(0, 1));
						controller.enqueue(bytes.slice(1));
						controller.close();
					}
				})
			);
			expect(await readBoundedRequestBody(request, limit)).toBe(limit === 3 ? 'öl' : null);
			expect(request.body?.locked).toBe(false);
		}
	});

	it('recognizes adapter size failures and propagates other stream failures', async () => {
		for (const error of [
			{ status: 413 },
			{ status: 500 },
			new Error('disconnect'),
			null,
			'closed'
		]) {
			const request = streamed(
				new ReadableStream({ start: (controller) => controller.error(error) })
			);
			const result = readBoundedRequestBody(request, 10);
			if (error && typeof error === 'object' && 'status' in error && error.status === 413) {
				expect(await result).toBeNull();
			} else {
				await expect(result).rejects.toBe(error);
			}
			expect(request.body?.locked).toBe(false);
		}
	});
});
