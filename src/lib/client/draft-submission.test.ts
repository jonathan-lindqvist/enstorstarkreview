import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	onDestroy: vi.fn(),
	applyAction: vi.fn(),
	deserialize: vi.fn()
}));
vi.mock('svelte', () => ({ onDestroy: mocks.onDestroy }));
vi.mock('$app/forms', () => ({ applyAction: mocks.applyAction, deserialize: mocks.deserialize }));

import { createDraftSubmission } from './draft-submission.svelte';

beforeEach(() => {
	vi.resetAllMocks();
	// Bun runs this module without the Svelte compiler. Playwright covers reactivity.
	vi.stubGlobal('$state', (value: unknown) => value);
	vi.stubGlobal('location', { href: 'https://example.test/admin/reviews/create' });
});
afterEach(() => vi.unstubAllGlobals());

const startSubmission = () => {
	const request = {
		upload: {},
		open: vi.fn(),
		setRequestHeader: vi.fn(),
		send: vi.fn(),
		abort: vi.fn(),
		responseText: 'action response'
	} as unknown as XMLHttpRequest;
	vi.stubGlobal(
		'XMLHttpRequest',
		class {
			constructor() {
				return request;
			}
		}
	);
	const event = { preventDefault: vi.fn() } as unknown as SubmitEvent;
	const { state, submit } = createDraftSubmission();
	const result = submit(event);
	const finish = () => request.onload!({} as ProgressEvent<XMLHttpRequest>);
	const destroy = () => mocks.onDestroy.mock.calls[0][0]();
	return { state, request, result, finish, destroy, retry: () => submit(event) };
};

describe('draft submission', () => {
	it('blocks duplicate transfers until the action redirects', async () => {
		const { state, request, result, finish, retry } = startSubmission();
		expect(state.phase).toBe('uploading');
		request.upload.onprogress!.call(request, {
			lengthComputable: true,
			loaded: 1,
			total: 4
		} as ProgressEvent);
		expect(state.percent).toBe(25);
		request.upload.onload!.call(request, {} as ProgressEvent);
		expect(state.phase).toBe('saving');
		await retry();
		expect(request.send).toHaveBeenCalledOnce();
		const redirect = { type: 'redirect', status: 303, location: '/baren' };
		mocks.deserialize.mockReturnValue(redirect);
		mocks.applyAction.mockImplementation(() => expect(state.phase).toBe('redirecting'));
		finish();
		await result;
		expect(mocks.applyAction).toHaveBeenCalledExactlyOnceWith(redirect);
		expect(state.problem).toBeNull();
	});

	it.each([
		[503, '/', 0],
		[401, '/', 0],
		[400, '/slug', 0],
		[400, '/image', 1]
	] as const)(
		'handles %i %s in place and clears only a rejected image',
		async (status, pointer, rejected) => {
			const { state, result, finish } = startSubmission();
			const problem = { pointer, message: 'Fel' };
			mocks.deserialize.mockReturnValue({
				type: 'failure',
				status,
				data: { ...problem, barName: 'Server copy' }
			});
			finish();
			await expect(result).resolves.toEqual(problem);
			expect(state.phase).toBe('idle');
			expect(state.rejectedImages).toBe(rejected);
			expect(mocks.applyAction).not.toHaveBeenCalled();
		}
	);

	it('distinguishes a dropped connection from an invalid action on manual retry', async () => {
		const { state, request, result, finish, retry } = startSubmission();
		request.onerror!({} as ProgressEvent<XMLHttpRequest>);
		await result;
		expect(state.problem?.message).toContain('Kontrollera anslutningen');
		expect(request.send).toHaveBeenCalledOnce();
		const next = retry();
		expect(state.problem).toBeNull();
		mocks.deserialize.mockReturnValue({ type: 'failure', data: {} });
		finish();
		await next;
		expect(state.problem?.message).toContain('servern');
		expect(state.phase).toBe('idle');
		expect(mocks.applyAction).not.toHaveBeenCalled();
	});

	it('does not report a connection error when teardown interrupts the transfer', async () => {
		const { state, request, result, destroy } = startSubmission();
		destroy();
		request.onabort!({} as ProgressEvent<XMLHttpRequest>);
		await result;
		expect(state.problem).toBeNull();
		expect(mocks.applyAction).not.toHaveBeenCalled();
	});

	it('aborts on teardown and ignores a response already queued by the browser', async () => {
		const { state, request, result, finish, destroy } = startSubmission();
		finish();
		destroy();
		await result;
		expect(request.abort).toHaveBeenCalledOnce();
		expect(mocks.deserialize).not.toHaveBeenCalled();
		expect(state.problem).toBeNull();
	});
});
