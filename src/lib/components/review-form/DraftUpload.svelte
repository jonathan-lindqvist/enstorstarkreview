<script lang="ts">
	import { applyAction, deserialize } from '$app/forms';
	import { onDestroy, tick } from 'svelte';
	import { sendDraft, type DraftPhase } from '#lib/client/draft-upload.js';

	let { phase = $bindable() }: { phase: DraftPhase } = $props();
	let percent = $state<number | null>(null);
	let failed = $state(false);
	let feedback: HTMLDivElement;
	let pending: XMLHttpRequest | undefined;

	onDestroy(() => {
		pending?.abort();
		pending = undefined;
	});

	export async function submit(event: SubmitEvent) {
		event.preventDefault();

		const form = event.currentTarget as HTMLFormElement;
		const request = new XMLHttpRequest();
		pending = request;
		failed = false;
		percent = null;
		phase = 'uploading';
		try {
			const response = sendDraft(
				request,
				new FormData(form),
				(value) => (percent = value),
				() => (phase = 'saving')
			);
			void tick().then(() => feedback?.scrollIntoView({ block: 'nearest' }));
			const result = deserialize(await response);
			if (!pending) return;
			if (result.type === 'redirect') phase = 'redirecting';
			else if (result.type !== 'failure') throw new Error('Unexpected draft response');
			await applyAction(result);
			if (result.type === 'failure' && result.data?.pointer === '/') {
				await tick();
				document.getElementById('draft-error')?.focus();
			}
		} catch {
			failed = true;
		}
		if (!pending) return;
		pending = undefined;
		phase = 'idle';
		if (failed) {
			await tick();
			feedback?.focus();
		}
	}
</script>

<div
	bind:this={feedback}
	tabindex="-1"
	class="scroll-mt-24 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-500"
>
	<div class="flex items-center justify-between gap-2 font-semibold text-slate-900">
		<span role="status">
			{#if phase === 'uploading'}
				Laddar upp bilden…
			{:else if phase !== 'idle'}
				Bilden är uppladdad. Sparar utkastet…
			{/if}
		</span>
		{#if phase === 'uploading' && percent !== null}
			<span class="tabular-nums" aria-hidden="true">{percent} %</span>
		{/if}
	</div>
	{#if phase === 'uploading'}
		<div
			role="progressbar"
			aria-label="Laddar upp bilden"
			aria-valuenow={percent ?? undefined}
			class="mt-2 h-2 overflow-hidden rounded-full bg-slate-200"
		>
			<div
				class="h-full origin-left rounded-full bg-amber-700 transition-transform duration-100 ease-out motion-reduce:transition-none"
				style:transform={`scaleX(${(percent ?? 0) / 100})`}
			></div>
		</div>
	{/if}
	{#if failed}
		<p class="field-error mb-3" role="alert">
			Det gick inte att bekräfta att utkastet sparades. Kontrollera anslutningen och försök igen.
		</p>
	{/if}
</div>
