<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { MAX_SHORT_TEXT } from '#lib/constants.js';
	import type { PlaceSuggestion } from '#lib/types/place-suggestion.js';
	import { sanitizePlainText } from '#lib/utils/review-text.js';

	interface Props {
		value: string;
		inputClass?: string;
		invalid?: boolean;
		describedBy?: string;
		onSelect: (suggestion: PlaceSuggestion) => void;
	}

	let {
		value = $bindable(),
		inputClass = 'field',
		invalid,
		describedBy,
		onSelect
	}: Props = $props();

	let autocompleteEnabled = $state(false);
	let suggestions = $state<PlaceSuggestion[]>([]);
	let highlighted = $state(-1);
	let status = $state<'idle' | 'loading' | 'results' | 'empty' | 'error' | 'limited'>('idle');
	let timer: ReturnType<typeof setTimeout> | undefined;
	let pending: AbortController | undefined;
	let retryAt = 0;
	let field: HTMLDivElement;
	const expanded = $derived(autocompleteEnabled && suggestions.length > 0);

	onMount(() => {
		autocompleteEnabled = true;
		return cancelSearch;
	});

	function cancelSearch() {
		clearTimeout(timer);
		pending?.abort();
		pending = undefined;
		suggestions = [];
		highlighted = -1;
		status = 'idle';
	}

	function queueSearch(event: Event) {
		if (!autocompleteEnabled) return;
		cancelSearch();
		if (event instanceof InputEvent && event.isComposing) return;
		const query = sanitizePlainText((event.currentTarget as HTMLInputElement).value);
		const length = [...query].length;
		if (length < 3 || length > 120) return;
		const retryDelay = retryAt - Date.now();
		if (retryDelay > 0) status = 'limited';
		timer = setTimeout(() => void search(query), Math.max(600, retryDelay));
	}

	async function search(query: string) {
		const controller = new AbortController();
		pending = controller;
		status = 'loading';
		try {
			const response = await fetch(resolve('/admin/reviews/place-suggestions'), {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ query }),
				signal: controller.signal
			});
			if (controller.signal.aborted) return;
			if (response.status === 429) {
				const retryAfter = Number(response.headers.get('Retry-After'));
				if (Number.isSafeInteger(retryAfter) && retryAfter > 0) {
					retryAt = Date.now() + Math.min(retryAfter * 1_000, 2_147_483_647);
				}
				status = 'limited';
				return;
			}
			if (!response.ok) throw new Error('Venue search failed');
			const result = (await response.json()) as { suggestions: PlaceSuggestion[] };
			if (controller.signal.aborted) return;
			suggestions = result.suggestions;
			status = suggestions.length ? 'results' : 'empty';
		} catch {
			if (!controller.signal.aborted) status = 'error';
		} finally {
			if (pending === controller) pending = undefined;
		}
	}

	function select(suggestion: PlaceSuggestion) {
		value = suggestion.name;
		onSelect(suggestion);
		cancelSearch();
	}

	function keepInputFocus(event: MouseEvent) {
		event.preventDefault();
	}

	function handleFocusOut(event: FocusEvent) {
		if (event.relatedTarget instanceof Node && field.contains(event.relatedTarget)) return;
		cancelSearch();
	}

	function navigateSuggestions(event: KeyboardEvent) {
		if (event.isComposing || !autocompleteEnabled) return;
		if (event.key === 'Escape') {
			cancelSearch();
			return;
		}
		if (!expanded) return;
		switch (event.key) {
			case 'ArrowDown':
			case 'ArrowUp': {
				event.preventDefault();
				const direction = event.key === 'ArrowDown' ? 1 : -1;
				highlighted =
					highlighted < 0 && direction === -1
						? suggestions.length - 1
						: (highlighted + direction + suggestions.length) % suggestions.length;
				document
					.getElementById(`bar-name-option-${highlighted}`)
					?.scrollIntoView({ block: 'nearest' });
				break;
			}
			case 'Enter':
				if (highlighted >= 0) {
					event.preventDefault();
					select(suggestions[highlighted]);
				}
				break;
		}
	}
</script>

<div bind:this={field} onfocusout={handleFocusOut}>
	<input
		type="text"
		name="bar-name"
		id="bar-name"
		role={autocompleteEnabled ? 'combobox' : undefined}
		autocomplete={autocompleteEnabled ? 'off' : 'organization'}
		aria-autocomplete={autocompleteEnabled ? 'list' : undefined}
		aria-controls={expanded ? 'bar-name-options' : undefined}
		aria-expanded={autocompleteEnabled ? expanded : undefined}
		aria-activedescendant={expanded && highlighted >= 0
			? `bar-name-option-${highlighted}`
			: undefined}
		aria-invalid={invalid || undefined}
		aria-describedby={describedBy}
		maxlength={MAX_SHORT_TEXT}
		class={inputClass}
		bind:value
		oninput={queueSearch}
		oncompositionend={queueSearch}
		onkeydown={navigateSuggestions}
		required
	/>

	{#if expanded}
		<div class="mt-2 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
			<ul
				id="bar-name-options"
				role="listbox"
				aria-label="Adressförslag"
				class="max-h-48 divide-y divide-slate-200 overflow-y-auto"
			>
				{#each suggestions as suggestion, index (index)}
					<li role="presentation">
						<button
							type="button"
							role="option"
							id="bar-name-option-{index}"
							aria-selected={index === highlighted}
							tabindex="-1"
							class="block min-h-12 w-full px-3 py-2 text-left hover:bg-amber-100 aria-selected:bg-amber-100"
							onmousedown={keepInputFocus}
							onclick={() => select(suggestion)}
						>
							<span class="block font-semibold break-words text-slate-900">{suggestion.name}</span>
							<span class="block text-sm break-words text-slate-700">{suggestion.address}</span>
							{#if suggestion.source}
								<span class="block text-xs text-slate-600">
									{suggestion.source === 'publishedReview' ? 'Tidigare recension' : 'OpenStreetMap'}
								</span>
							{/if}
						</button>
					</li>
				{/each}
			</ul>
			<p class="border-t border-slate-200 px-3 py-1.5 text-xs text-slate-600">
				<a
					href="https://www.openstreetmap.org/copyright"
					rel="external"
					class="underline underline-offset-2"
				>
					© OpenStreetMaps bidragsgivare
				</a>
			</p>
		</div>
	{/if}
</div>

{#if autocompleteEnabled}
	<p
		role="status"
		class={status === 'idle' || status === 'results' ? 'sr-only' : 'field-help mt-2'}
	>
		{#if status === 'loading'}
			Söker efter adresser …
		{:else if status === 'results'}
			{suggestions.length} adressförslag
		{:else if status === 'empty'}
			Inga adressförslag. Du kan skriva adressen själv.
		{:else if status === 'limited'}
			Vänta en stund och försök igen, eller skriv adressen själv.
		{:else if status === 'error'}
			Adressökningen är tillfälligt otillgänglig. Du kan skriva adressen själv.
		{/if}
	</p>
{/if}
