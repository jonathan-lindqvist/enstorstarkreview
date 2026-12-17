<script lang="ts">
	import type { Snippet } from 'svelte';
	import ReviewImage from '#lib/components/ReviewImage.svelte';
	import type { BarAwardPhoto } from '#lib/types/bar-awards.js';

	const photoSizes =
		'(min-width: 1344px) 414px, (min-width: 1024px) calc((100vw - 104px) / 3), (min-width: 640px) calc((100vw - 68px) / 2), calc(100vw - 32px)';

	interface Props {
		title: string;
		photo?: BarAwardPhoto;
		location?: string;
		locationId?: string;
		badge?: Snippet;
		action?: Snippet;
	}

	let { title, photo, location, locationId, badge, action }: Props = $props();
</script>

{#if photo}
	<ReviewImage
		{...photo}
		alt=""
		sizes={photoSizes}
		class="absolute inset-0 h-full w-full transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
	/>
{/if}
{@render badge?.()}
<span
	class="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-black/90 via-black/60 to-transparent p-4 pt-12 text-on-photo"
>
	<span class="min-w-0">
		<span class="line-clamp-2 text-xl leading-tight font-semibold wrap-break-word">{title}</span>
		{#if location}
			<span id={locationId} class="mt-1 block truncate text-sm text-on-photo/85" title={location}
				>{location}</span
			>
		{/if}
	</span>
	{@render action?.()}
</span>
