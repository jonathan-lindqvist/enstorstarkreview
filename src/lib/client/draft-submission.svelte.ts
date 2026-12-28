import { applyAction, deserialize } from '$app/forms';
import { onDestroy } from 'svelte';
import { sendDraft, type DraftPhase } from './draft-upload.js';

type DraftProblem = { pointer: string; message: string };

const NETWORK_ERROR =
	'Det gick inte att bekräfta att utkastet sparades. Kontrollera anslutningen och försök igen.';
const SERVER_ERROR =
	'Det gick inte att bekräfta att utkastet sparades på servern. Försök igen om en stund.';

export const createDraftSubmission = () => {
	const state = $state({
		phase: 'idle' as DraftPhase,
		percent: null as number | null,
		problem: null as DraftProblem | null,
		rejectedImages: 0
	});
	let pending: XMLHttpRequest | undefined;

	onDestroy(() => {
		pending?.abort();
		pending = undefined;
	});

	const submit = async (event: SubmitEvent) => {
		event.preventDefault();
		if (state.phase !== 'idle') return;
		const form = event.currentTarget as HTMLFormElement;
		const request = new XMLHttpRequest();
		pending = request;
		state.problem = null;
		state.percent = null;
		state.phase = 'uploading';
		let receivedResponse = false;
		try {
			const response = await sendDraft(
				request,
				new FormData(form),
				(value) => (state.percent = value),
				() => (state.phase = 'saving')
			);
			if (!pending) return;
			receivedResponse = true;
			const result = deserialize<undefined, DraftProblem>(response);
			if (result.type === 'redirect' && typeof result.location === 'string') {
				state.phase = 'redirecting';
				await applyAction(result);
				return;
			}
			// Applying a failure would replace the live form with the server's partial copy.
			if (
				result.type !== 'failure' ||
				typeof result.data?.pointer !== 'string' ||
				typeof result.data.message !== 'string'
			)
				throw new Error('Unexpected draft response');
			const { pointer, message } = result.data;
			// Remount just the file picker when the server rejects the photo itself.
			if (pointer === '/image') state.rejectedImages++;
			state.problem = { pointer, message };
			return state.problem;
		} catch {
			if (pending)
				state.problem = { pointer: '/', message: receivedResponse ? SERVER_ERROR : NETWORK_ERROR };
		} finally {
			pending = undefined;
			state.phase = 'idle';
		}
	};

	return { state, submit };
};
