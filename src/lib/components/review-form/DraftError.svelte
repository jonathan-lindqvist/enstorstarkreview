<script lang="ts">
	let { message, focus }: { message: string; focus: boolean } = $props();
	let alert: HTMLDivElement;

	$effect(() => {
		if (focus) alert.focus();
	});
</script>

<div
	bind:this={alert}
	class="mx-auto mb-6 scroll-mt-24 rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-800"
	tabindex="-1"
	role="alert"
>
	{message}
</div>
