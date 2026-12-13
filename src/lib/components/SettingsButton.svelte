<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		class?: string;
		children?: Snippet;
		beforeOpen?: () => void;
	}

	let {
		class: classes = 'font-semibold underline underline-offset-4',
		children,
		beforeOpen
	}: Props = $props();

	function openSettings() {
		const dialog = document.getElementById('settings-dialog');
		if (dialog instanceof HTMLDialogElement) {
			beforeOpen?.();
			dialog.showModal();
		}
	}
</script>

<button
	type="button"
	class="cursor-pointer {classes}"
	aria-label={children ? 'Inställningar' : undefined}
	title={children ? 'Inställningar' : undefined}
	aria-haspopup="dialog"
	aria-controls="settings-dialog"
	onclick={openSettings}
>
	{#if children}{@render children()}{:else}Inställningar{/if}
</button>
