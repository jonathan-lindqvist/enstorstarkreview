<script lang="ts">
	import type { DraftPhase } from '#lib/client/draft-upload.js';

	let { phase, percent }: { phase: DraftPhase; percent: number | null } = $props();
	let feedback: HTMLDivElement;

	$effect(() => {
		if (phase === 'uploading') feedback.scrollIntoView({ block: 'nearest' });
	});
</script>

<div bind:this={feedback} class="scroll-mt-24">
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
</div>
