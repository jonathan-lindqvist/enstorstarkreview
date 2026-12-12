/** Count actual streamed bytes before parsing, including requests without Content-Length. */
export const readBoundedRequestBody = async (request: Request, maxBytes: number) => {
	if (Number(request.headers.get('content-length')) > maxBytes) return null;

	const reader = request.body?.getReader();
	if (!reader) return '';

	const decoder = new TextDecoder();
	const parts: string[] = [];
	let bytesRead = 0;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			bytesRead += value.byteLength;
			// Cancelling the reader destroys adapter-node's socket before it can reply with 413.
			if (bytesRead > maxBytes) return null;
			parts.push(decoder.decode(value, { stream: true }));
		}
		parts.push(decoder.decode());
		return parts.join('');
	} catch (error) {
		// adapter-node can reject the body in its stream before this limit is reached.
		if (typeof error === 'object' && error && 'status' in error && Number(error.status) === 413) {
			return null;
		}
		throw error;
	} finally {
		reader.releaseLock();
	}
};
