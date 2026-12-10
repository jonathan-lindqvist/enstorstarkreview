<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Search from '@lucide/svelte/icons/search';
	import { onMount, untrack } from 'svelte';
	import { barAwardPickerHref, type BarAwardKey } from '$lib/bar-awards';
	import { observeNearEnd } from '$lib/client/observe-near-end';
	import type { BarAwardCandidateBatch } from '$lib/types/bar-awards';
	import { MAX_REVIEW_SEARCH_LENGTH, sanitizeReviewSearch } from '$lib/utils/review-search';

	interface Props {
		category: BarAwardKey;
		version: number;
		winnerId?: string;
		initial: BarAwardCandidateBatch & { search: string };
	}

	let { category, version, winnerId, initial }: Props = $props();
	let input = $state(untrack(() => initial.search));
	let search = untrack(() => initial.search);
	let reviews = $state(untrack(() => initial.reviews));
	let nextPage = $state(untrack(() => initial.nextPage));
	let enhanced = $state(false);
	let loading = $state(false);
	let failedPage = $state<number | null>(null);
	let saving = $state(false);
	let timer: ReturnType<typeof setTimeout>;
	let request: AbortController | undefined;

	onMount(() => {
		enhanced = typeof IntersectionObserver !== 'undefined';
		return () => {
			clearTimeout(timer);
			request?.abort();
		};
	});

	async function load(page: number) {
		const controller = new AbortController();
		request = controller;
		loading = true;
		failedPage = null;
		const params = new URLSearchParams({ search, page: String(page) });
		try {
			const response = await fetch(resolve(`/barfavoriter/recensioner?${params}`), {
				signal: controller.signal
			});
			if (!response.ok) throw new Error('Review search failed');
			const batch: BarAwardCandidateBatch = await response.json();
			if (controller.signal.aborted) return;
			const combined = page === 1 ? batch.reviews : [...reviews, ...batch.reviews];
			reviews = [...new Map(combined.map((review) => [review.id, review])).values()];
			nextPage = batch.nextPage;
		} catch {
			if (!controller.signal.aborted) failedPage = page;
		} finally {
			if (!controller.signal.aborted) loading = false;
		}
	}

	function searchReviews() {
		if (!enhanced) return;
		const query = sanitizeReviewSearch(input);
		if (search === query) return;
		search = query;
		clearTimeout(timer);
		request?.abort();
		reviews = [];
		nextPage = null;
		loading = true;
		failedPage = null;
		timer = setTimeout(() => void load(1), 250);
	}

	function submitSearch(event: SubmitEvent) {
		if (!enhanced) return;
		event.preventDefault();
		searchReviews();
	}

	function handleSearchInput(event: Event) {
		input = (event.currentTarget as HTMLInputElement).value;
		searchReviews();
	}

	function loadMore() {
		if (nextPage !== null && !loading && failedPage === null) void load(nextPage);
	}

	function retry() {
		if (failedPage !== null) void load(failedPage);
	}
</script>

<div class="mt-4 rounded-xl bg-white/70 p-4 sm:p-5">
	<form
		class="flex items-end gap-2"
		method="get"
		role="search"
		action={resolve(`/barfavoriter#${category}`)}
		onsubmit={submitSearch}
	>
		<input type="hidden" name="redigera" value={category} />
		<label class="min-w-0 flex-1">
			<span class="field-label">Sök bland publicerade recensioner</span>
			<span class="relative mt-2 block">
				<Search
					size={18}
					strokeWidth={1.75}
					class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-500"
					aria-hidden="true"
				/>
				<input
					class="field pl-10!"
					type="search"
					name="search"
					placeholder="Barnamn eller adress"
					maxlength={MAX_REVIEW_SEARCH_LENGTH}
					value={input}
					oninput={handleSearchInput}
				/>
			</span>
		</label>
		{#if !enhanced}
			<button class="btn btn-secondary" type="submit">Sök</button>
		{/if}
	</form>

	<form
		method="post"
		action="?/winner"
		use:enhance={() => {
			saving = true;
			return async ({ update }) => {
				saving = false;
				await update();
			};
		}}
	>
		<input type="hidden" name="category" value={category} />
		<input type="hidden" name="version" value={version} />
		{#if reviews.length > 0}
			<ul class="mt-3 divide-y divide-slate-200" aria-label="Publicerade recensioner">
				{#each reviews as review (review.id)}
					<li class="flex items-center justify-between gap-3 py-2.5">
						<div class="min-w-0">
							<p class="font-semibold wrap-break-word text-slate-900">{review.title}</p>
							<p class="text-sm wrap-break-word text-slate-600">{review.location}</p>
						</div>
						{#if review.id === winnerId}
							<span class="shrink-0 text-sm font-semibold text-slate-700">Nuvarande vinnare</span>
						{:else}
							<button
								class="btn btn-secondary shrink-0"
								type="submit"
								name="reviewId"
								value={review.id}
								aria-label={`Välj ${review.title}`}
								disabled={saving}>Välj</button
							>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</form>
	{#if loading}
		<p class="mt-3 text-sm text-slate-600" role="status">Hämtar recensioner…</p>
	{:else if failedPage !== null}
		<p class="mt-3 text-sm text-slate-700" role="alert">Kunde inte hämta recensionerna.</p>
		<button class="btn btn-secondary mt-2" type="button" onclick={retry}>Försök igen</button>
	{:else if reviews.length === 0}
		<p class="mt-3 text-sm text-slate-600" role="status">
			Inga publicerade recensioner matchar sökningen.
		</p>
	{:else if nextPage !== null}
		{#if enhanced}
			<div class="h-px" use:observeNearEnd={loadMore} aria-hidden="true"></div>
		{:else}
			<a
				class="btn btn-secondary mt-3"
				href={resolve(barAwardPickerHref(category, initial.search, nextPage))}
				data-sveltekit-preload-data="off">Visa fler</a
			>
		{/if}
	{/if}
</div>
