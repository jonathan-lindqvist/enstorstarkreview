import { beforeEach, expect, it, vi } from 'vitest';
import { placeSuggestionResponse } from './http';

const mocks = vi.hoisted(() => ({
	consume: vi.fn(),
	search: vi.fn()
}));
vi.mock('#lib/server/review-request-rate-limit.js', () => ({
	consumeReviewRequestRateLimit: mocks.consume
}));
vi.mock('./production', () => ({ findPlaceSuggestions: mocks.search }));

const request = (query: string) =>
	new Request('https://example.com/api/v1/place-suggestions', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ query })
	});

beforeEach(() => {
	vi.resetAllMocks();
	mocks.consume.mockResolvedValue({ allowed: true });
	mocks.search.mockResolvedValue({ suggestions: [] });
});

it('validates the normalized query before charging quota or searching', async () => {
	const response = await placeSuggestionResponse(request('  a  '), 'reviewer');
	expect(response.status).toBe(422);
	expect(await response.json()).toMatchObject({ code: 'validation_failed' });
	expect(mocks.consume).not.toHaveBeenCalled();
	expect(mocks.search).not.toHaveBeenCalled();
});

it('rejects exhausted per-editor quota before searching', async () => {
	mocks.consume.mockResolvedValue({ allowed: false, retryAfterSeconds: 5 });
	const response = await placeSuggestionResponse(request('Ölbaren'), 'reviewer');
	expect(response.status).toBe(429);
	expect(response.headers.get('retry-after')).toBe('5');
	expect(await response.json()).toMatchObject({ code: 'rate_limited' });
	expect(mocks.search).not.toHaveBeenCalled();
});

it('preserves the provider retry delay when there are no published matches', async () => {
	mocks.search.mockResolvedValue({ retryAfterSeconds: 2 });
	const response = await placeSuggestionResponse(request('Ölbaren'), 'reviewer');
	expect(response.status).toBe(429);
	expect(response.headers.get('retry-after')).toBe('2');
	expect(await response.json()).toMatchObject({ code: 'rate_limited' });
});

it('uses private uncached results and admits trimmed Swedish search text', async () => {
	const response = await placeSuggestionResponse(request('  Ölbaren  '), 'reviewer');
	expect(response.status).toBe(200);
	expect(response.headers.get('cache-control')).toContain('no-store');
	expect(await response.json()).toEqual({ suggestions: [] });
	expect(mocks.consume.mock.calls.map(([scope]) => scope)).toEqual(['place_search_user']);
	expect(mocks.search).toHaveBeenCalledExactlyOnceWith('Ölbaren');
});
