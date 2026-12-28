export type DraftPhase = 'idle' | 'uploading' | 'saving' | 'redirecting';

/** The browser measures the entire multipart body. Only the action response confirms a save. */
export const sendDraft = (
	request: XMLHttpRequest,
	data: FormData,
	progress: (percent: number | null) => void,
	uploaded: () => void
): Promise<string> =>
	new Promise((resolve, reject) => {
		request.upload.onprogress = ({ lengthComputable, loaded, total }) => {
			progress(lengthComputable && total > 0 ? Math.floor((loaded / total) * 100) : null);
		};
		request.upload.onload = uploaded;
		request.onload = () => resolve(request.responseText);
		const interrupted = () => reject(new Error('Draft upload interrupted'));
		request.onerror = interrupted;
		request.ontimeout = interrupted;
		request.onabort = interrupted;

		request.open('POST', location.href);
		request.setRequestHeader('accept', 'application/json');
		request.setRequestHeader('x-sveltekit-action', 'true');
		request.send(data);
	});
