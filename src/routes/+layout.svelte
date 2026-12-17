<script lang="ts">
	import SettingsDialog from '#lib/components/SettingsDialog.svelte';
	import AnalyticsBanner from '#lib/components/AnalyticsBanner.svelte';
	import Footer from '#lib/components/Footer.svelte';
	import Seo from '#lib/components/Seo.svelte';
	import Navbar from '../lib/components/Navbar.svelte';
	import '../app.css';
	import type { LayoutProps } from './$types';
	import { onNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import archivo from '#lib/fonts/archivo-latin.woff2?url';
	import ibmPlexSans from '#lib/fonts/ibm-plex-sans-latin.woff2?url';

	interface Props {
		children?: import('svelte').Snippet;
		data: LayoutProps['data'];
	}

	let { children, data }: Props = $props();
	const mapPage = $derived(page.route.id === '/karta');

	onNavigate(({ from, to, complete }) => {
		if (
			!document.startViewTransition ||
			!from ||
			!to ||
			from.url.pathname === to.url.pathname ||
			matchMedia('(prefers-reduced-motion: reduce)').matches
		)
			return;
		// Commit the new route between the browser's two snapshots.
		return new Promise<void>((resolve) => {
			document.startViewTransition(async () => {
				resolve();
				// Rendering is paused during capture. Some pages need a frame to finish loading.
				await Promise.race([complete, new Promise((resume) => setTimeout(resume, 80))]);
			});
		});
	});
</script>

<svelte:head>
	<link rel="preload" href={archivo} as="font" type="font/woff2" crossorigin="anonymous" />
	<link rel="preload" href={ibmPlexSans} as="font" type="font/woff2" crossorigin="anonymous" />
	<link
		rel="alternate"
		type="application/rss+xml"
		title="En Stor Stark Review | nya recensioner"
		href="/feed.xml"
	/>
</svelte:head>

<Seo />
<div class="site-shell" class:map-page={mapPage}>
	<Navbar />

	<main class="min-h-0 flex-1">
		{@render children?.()}
	</main>

	{#if !mapPage}
		<Footer />
	{/if}
</div>

<SettingsDialog />
<AnalyticsBanner consent={data.analyticsConsent} />

<style>
	.site-shell {
		display: flex;
		flex-direction: column;
		min-height: 100dvh;
	}

	.map-page {
		height: 100dvh;
		overflow: hidden;
	}
</style>
