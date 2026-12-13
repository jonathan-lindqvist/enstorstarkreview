<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';

	const heading = $derived(
		page.status === 404 ? '419 Baren är inte recenserad' : `${page.status} Något gick fel`
	);
</script>

<svelte:head>
	<title>{heading}</title>
</svelte:head>

<div class="page-shell">
	<div class="py-12 text-center">
		<h1 class="page-title">{heading}</h1>
		<a href={resolve('/')} class="btn btn-primary mt-8"> Till startsidan </a>
	</div>
</div>
