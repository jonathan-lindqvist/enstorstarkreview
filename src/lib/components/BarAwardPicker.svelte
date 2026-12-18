<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';

	import Search from '@lucide/svelte/icons/search';
	import { onMount, untrack } from 'svelte';
	import { barAwardPickerHref, type BarAwardKey } from '#lib/bar-awards.js';
	import { finishBarAwardSave } from '#lib/client/bar-award-form.js';
	import { observeNearEnd } from '#lib/client/observe-near-end.js';
	import BarAwardCardContent from '#lib/components/BarAwardCardContent.svelte';
	import type { BarAwardCandidateBatch } from '#lib/types/bar-awards.js';
	import { MAX_REVIEW_SEARCH_LENGTH, sanitizeReviewSearch } from '#lib/utils/review-search.js';

	interface Props {
		category: BarAwardKey;
		version: number;
		winnerId?: string;
		initial: BarAwardCandidateBatch & { search: string; cursor: string | null };
	}

	let { category, version, winnerId, initial }: Props = $props();
	let input = $state(untrack(() => initial.search));
	let search = $state(untrack(() => initial.search));
	let firstCursor = $state(untrack(() => initial.cursor));
	let reviews = $state(untrack(() => initial.reviews));
	let nextCursor = $state(untrack(() => initial.nextCursor));
	let enhanced = $state(false);
	let loading = $state(false);
	let failedRequest = $state<{ cursor: string | null }>();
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

	async function load(cursor: string | null) {
		const controller = new AbortController();
		request = controller;
		loading = true;
		failedRequest = undefined;
		const params = new URLSearchParams(cursor === null ? { search } : { search, cursor });
		try {
			const response = await fetch(resolve(`/utmarkelser/recensioner?${params}`), {
				signal: controller.signal
			});
			if (!response.ok) throw new Error('Review search failed');
			const batch: BarAwardCandidateBatch = await response.json();
			if (controller.signal.aborted) return;
			reviews = [
				...new Map([...reviews, ...batch.reviews].map((review) => [review.id, review])).values()
			];
			nextCursor = batch.nextCursor;
		} catch {
			if (!controller.signal.aborted) failedRequest = { cursor };
		} finally {
			if (!controller.signal.aborted) loading = false;
		}
	}

	function searchReviews() {
		if (!enhanced) return;
		const query = sanitizeReviewSearch(input);
		if (search === query) return;
		search = query;
		firstCursor = null;
		void goto(resolve(barAwardPickerHref(category, search)), {
			shallow: true,
			replace: true,
			state: page.state,
			reset: false
		});
		clearTimeout(timer);
		request?.abort();
		reviews = [];
		nextCursor = null;
		loading = true;
		failedRequest = undefined;
		timer = setTimeout(() => void load(null), 250);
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
		if (nextCursor !== null && !loading && !failedRequest) void load(nextCursor);
	}

	function retry() {
		if (failedRequest) void load(failedRequest.cursor);
	}

	function saveAward({ action }: Parameters<SubmitFunction>[0]): ReturnType<SubmitFunction> {
		saving = true;
		return async ({ result, update }) => {
			try {
				await finishBarAwardSave(action, result, update);
			} finally {
				saving = false;
			}
		};
	}
</script>

<div class="mt-4">
	<form
		class="flex max-w-3xl items-end gap-2"
		method="get"
		role="search"
		action={resolve(`/utmarkelser#${category}`)}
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
					id={`award-picker-search-${category}`}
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
		action={resolve(barAwardPickerHref(category, search, firstCursor, 'winner'))}
		use:enhance={saveAward}
	>
		<input type="hidden" name="category" value={category} />
		<input type="hidden" name="version" value={version} />
		{#if reviews.length > 0}
			<ul
				class="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
				aria-label="Publicerade recensioner"
			>
				{#each reviews as review (review.id)}
					{@const current = review.id === winnerId}
					{@const locationId = review.location ? `candidate-address-${review.id}` : undefined}
					<li class="min-w-0">
						<button
							class="relative isolate block aspect-square w-full overflow-hidden rounded-2xl bg-black/90 text-left enabled:cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-500"
							class:group={!current && !saving}
							type="submit"
							name="reviewId"
							value={review.id}
							aria-label={current ? `Vald bar: ${review.title}` : `Välj ${review.title}`}
							aria-describedby={locationId}
							disabled={current || saving}
						>
							<BarAwardCardContent
								title={review.title}
								location={review.location}
								{locationId}
								photo={review.photo}
							>
								{#snippet badge()}
									{#if current}
										<span
											class="absolute top-3 left-3 rounded-full bg-amber-100 px-2.5 py-1 text-sm font-semibold text-amber-950"
										>
											Vald bar
										</span>
									{/if}
								{/snippet}
								{#snippet action()}
									{#if !current}
										<span
											class="shrink-0 rounded-full bg-amber-100 px-2.5 py-1 text-sm font-semibold text-amber-950"
											>Välj</span
										>
									{/if}
								{/snippet}
							</BarAwardCardContent>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</form>
	{#if loading}
		<p class="mt-3 text-sm text-slate-600" role="status">Hämtar recensioner…</p>
	{:else if failedRequest}
		<p class="mt-3 text-sm text-slate-700" role="alert">Kunde inte hämta recensionerna.</p>
		<button class="btn btn-secondary mt-2" type="button" onclick={retry}>Försök igen</button>
	{:else if reviews.length === 0}
		<p class="mt-3 text-sm text-slate-600" role="status">
			Inga publicerade recensioner matchar sökningen.
		</p>
	{:else if nextCursor !== null}
		{#if enhanced}
			<div class="h-px" use:observeNearEnd={loadMore} aria-hidden="true"></div>
		{:else}
			<a
				class="btn btn-secondary mt-3"
				href={resolve(barAwardPickerHref(category, search, nextCursor))}
				data-sveltekit-preload-data="false">Visa fler</a
			>
		{/if}
	{/if}
</div>
