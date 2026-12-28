import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendDraft } from './draft-upload';

afterEach(() => vi.unstubAllGlobals());

const startUpload = () => {
	const url = 'https://example.test/admin/reviews/create/wizard';
	vi.stubGlobal('location', { href: url });
	const request = {
		upload: {},
		open: vi.fn(),
		setRequestHeader: vi.fn(),
		send: vi.fn(),
		responseText: 'action response'
	} as unknown as XMLHttpRequest;
	const progress = vi.fn();
	const uploaded = vi.fn();
	const data = new FormData();
	data.set('authors', 'test');
	data.append('authors', 'dj');
	const response = sendDraft(request, data, progress, uploaded);
	return { request, data, progress, uploaded, response, url };
};

describe('draft upload', () => {
	it('sends the original multipart fields to the current web action exactly once', async () => {
		const { request, data, url, response } = startUpload();
		expect(request.open).toHaveBeenCalledWith('POST', url);
		expect(request.setRequestHeader).toHaveBeenCalledWith('accept', 'application/json');
		expect(request.setRequestHeader).toHaveBeenCalledWith('x-sveltekit-action', 'true');
		expect(request.send).toHaveBeenCalledExactlyOnceWith(data);
		request.onload!({} as ProgressEvent<XMLHttpRequest>);
		await expect(response).resolves.toBe('action response');
	});

	it('reports only measured progress and waits for the server after the upload finishes', async () => {
		const { request, progress, uploaded, response } = startUpload();
		const report = (loaded: number, total: number, lengthComputable = true) =>
			request.upload.onprogress!.call(request, {
				loaded,
				total,
				lengthComputable
			} as ProgressEvent);
		report(1, 2, false);
		report(0, 0);
		report(1, 3);
		report(999, 1000);
		expect(progress.mock.calls).toEqual([[null], [null], [33], [99]]);
		expect(uploaded).not.toHaveBeenCalled();
		request.upload.onload!.call(request, {} as ProgressEvent);
		expect(uploaded).toHaveBeenCalledOnce();
		// A connection failure can still happen after the browser has sent every byte.
		request.onerror!({} as ProgressEvent<XMLHttpRequest>);
		await expect(response).rejects.toThrow('interrupted');
	});

	it.each(['ontimeout', 'onabort'] as const)('rejects on %s without retrying', async (event) => {
		const { request, response, uploaded } = startUpload();
		request[event]!({} as ProgressEvent<XMLHttpRequest>);
		await expect(response).rejects.toThrow('interrupted');
		expect(uploaded).not.toHaveBeenCalled();
		expect(request.send).toHaveBeenCalledOnce();
	});
});
