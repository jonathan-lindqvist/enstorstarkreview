<script lang="ts">
	import { resolve } from '$app/paths';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import { BAR_AWARD_CATEGORIES } from '$lib/bar-awards';
	import BarAwardCardContent from '$lib/components/BarAwardCardContent.svelte';
	import type { BarAward } from '$lib/types/bar-awards';
	import type { PageProps } from './$types';

	const cardFocus =
		'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-500';

	let { data }: PageProps = $props();
	const assignedCategories = $derived(data.categories.filter(({ winner }) => winner !== null));
	const openCategories = $derived(data.categories.filter(({ winner }) => winner === null));
</script>

{#snippet categoryHeading(award: BarAward)}
	<h3 class="text-lg leading-tight font-semibold wrap-break-word text-slate-900">{award.label}</h3>
	<p id={`${award.key}-description`} class="mt-1 leading-snug text-slate-600">
		{BAR_AWARD_CATEGORIES.find(({ key }) => key === award.key)?.description}
	</p>
{/snippet}

<div class="page-shell">
	<h1 class="text-2xl font-semibold text-balance text-slate-900 sm:text-3xl">Utmärkelser</h1>
	<p class="mt-2 max-w-3xl text-slate-600">
		Recensenterna lyfter fram barer som sticker ut, från pris till stämning.
	</p>
	{#if assignedCategories.length}
		<section class="mt-7" aria-labelledby="assigned-awards">
			<h2 id="assigned-awards" class="mb-4 text-xl font-semibold text-slate-900">
				Utdelade utmärkelser
			</h2>
			<ul class="grid gap-x-5 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
				{#each assignedCategories as award (award.key)}
					{#if award.winner}
						<li id={award.key} class="flex min-w-0 scroll-mt-20 flex-col">
							{@render categoryHeading(award)}
							<div class="mt-auto pt-3">
								<a
									href={resolve('/[slug]', { slug: encodeURIComponent(award.winner.slug) })}
									aria-label={award.winner.title}
									aria-describedby={`${award.key}-description`}
									class="group relative isolate block aspect-square overflow-hidden rounded-2xl bg-black/90 {cardFocus}"
								>
									<BarAwardCardContent title={award.winner.title} photo={award.winner.photo}>
										{#snippet action()}
											<ArrowRight
												size={20}
												strokeWidth={1.75}
												class="shrink-0"
												aria-hidden="true"
											/>
										{/snippet}
									</BarAwardCardContent>
								</a>
							</div>
						</li>
					{/if}
				{/each}
			</ul>
		</section>
	{/if}
	{#if openCategories.length}
		<section class="mt-8" aria-labelledby="open-awards">
			<h2 id="open-awards" class="mb-4 text-xl font-semibold text-slate-900">Öppna kategorier</h2>
			<ul class="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
				{#each openCategories as award (award.key)}
					<li id={award.key} class="scroll-mt-20 border-b border-slate-200 py-3">
						{@render categoryHeading(award)}
					</li>
				{/each}
			</ul>
		</section>
	{/if}
</div>
