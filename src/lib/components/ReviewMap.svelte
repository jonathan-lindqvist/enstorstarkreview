<script lang="ts">
	import RatingGlass from '#lib/components/RatingGlass.svelte';
	import { onMount, untrack, type Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import 'maplibre-gl/dist/maplibre-gl.css';
	import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
	import type { PublicReviewMapMarker } from '#lib/types/review-map.js';
	import type { SunShadowSettings, SunShadowStatus } from '#lib/types/sun-shadows.js';
	import { createReviewMarkers } from './review-map/markers';
	import { startUserLocationTracking } from './review-map/location';
	import { setReviewMapStyle } from './review-map/style';
	import BarAttributePills from './BarAttributePills.svelte';
	import X from '@lucide/svelte/icons/x';
	import { isDarkThemeActive, onThemeChange } from '#lib/theme.js';

	interface Props {
		markers: PublicReviewMapMarker[];
		onReady?: () => void;
		controls?: Snippet;
		messages?: Snippet;
		sunSettings?: SunShadowSettings;
	}
	let {
		markers,
		onReady,
		controls,
		messages,
		sunSettings = { enabled: false, timestamp: 0 }
	}: Props = $props();
	let sunStatus = $state<SunShadowStatus>('off');
	let synchronizeSun: ((settings: SunShadowSettings) => void) | undefined;
	const sunMessages: Record<SunShadowStatus, string> = {
		off: '',
		loading: 'Beräknar skuggor…',
		ready: 'Beräknade byggnadsskuggor.',
		partial: 'Beräknade byggnadsskuggor. Underlag saknas för vissa byggnader.',
		zoom: 'Zooma in för att se skuggor.',
		night: 'Solen är nere vid vald tid.',
		'low-sun': 'Solen står för lågt för tillförlitliga byggnadsskuggor.',
		unavailable: 'Skuggorna kunde inte beräknas. Zooma in eller försök igen.',
		limit: 'För mycket kartdata för att beräkna skuggor. Zooma in och försök igen.'
	};
	$effect(() => {
		const settings = sunSettings;
		synchronizeSun?.(settings);
	});
	let container = $state<HTMLDivElement>();
	// Marker data is replaced as a whole; retain its identity when synchronizing the preview.
	let selectedMarker = $state.raw<PublicReviewMapMarker | null>(null);
	let mapUnavailable = $state(false);
	let userLocationError = $state<string | null>(null);
	let markerController: ReturnType<typeof createReviewMarkers> | null = null;
	let selectedElement: HTMLButtonElement | null = null;
	const GOTHENBURG_CENTER: [number, number] = [11.9746, 57.7089];
	const GOTHENBURG_START_ZOOM = 12.5;
	const showMarker = (marker: PublicReviewMapMarker, element: HTMLButtonElement) => {
		selectedMarker = marker;
		selectedElement = element;
		markerController?.select(marker.slug);
	};
	const closePreview = () => {
		selectedMarker = null;
		markerController?.select(null);
		selectedElement?.focus();
	};
	const handleKeydown = (event: KeyboardEvent) => {
		if (
			event.key === 'Escape' &&
			selectedMarker &&
			!event.defaultPrevented &&
			!document.querySelector(':popover-open, dialog[open]')
		) {
			event.preventDefault();
			closePreview();
		}
	};
	$effect(() => {
		const items = markers;
		markerController?.sync(items);
		untrack(() => {
			if (selectedMarker) {
				const next = items.find((marker) => marker.slug === selectedMarker?.slug) ?? null;
				if (next !== selectedMarker) selectedMarker = next;
				if (!next) {
					markerController?.select(null);
					selectedElement = null;
				}
			}
		});
	});
	onMount(() => {
		let destroyed = false;
		let map: import('maplibre-gl').Map | null = null;
		let stopLocation: (() => void) | null = null;
		let stopThemeListener: (() => void) | null = null;
		let resizeObserver: ResizeObserver | null = null;
		let sunController: ReturnType<
			typeof import('./review-map/sun-shadows').createSunShadowController
		> | null = null;
		let loadingSunController = false;
		const initialize = async () => {
			try {
				const maplibre = await import('maplibre-gl');
				maplibre.setWorkerUrl(maplibreWorkerUrl);
				if (destroyed || !container) return;
				const initializedMap = new maplibre.Map({
					container,
					attributionControl: false,
					center: GOTHENBURG_CENTER,
					zoom: GOTHENBURG_START_ZOOM
				});
				map = initializedMap;
				let darkTheme = isDarkThemeActive();
				setReviewMapStyle(initializedMap, darkTheme);
				synchronizeSun = async (settings) => {
					if (!settings.enabled) {
						sunController?.update(settings);
						sunStatus = 'off';
						return;
					}
					if (sunController) {
						sunController.update(settings);
						return;
					}
					if (loadingSunController) return;
					loadingSunController = true;
					sunStatus = 'loading';
					try {
						const { createSunShadowController } = await import('./review-map/sun-shadows');
						if (destroyed) return;
						sunController = createSunShadowController(initializedMap, (status) => {
							sunStatus = status;
						});
						sunController.update(sunSettings);
					} catch {
						if (!destroyed && sunSettings.enabled) sunStatus = 'unavailable';
					} finally {
						loadingSunController = false;
					}
				};
				synchronizeSun(sunSettings);
				resizeObserver = new ResizeObserver(() => initializedMap.resize());
				resizeObserver.observe(container);
				// Review and location markers are DOM markers, so swapping the style keeps them.
				stopThemeListener = onThemeChange(() => {
					const nextTheme = isDarkThemeActive();
					if (nextTheme === darkTheme) return;
					darkTheme = nextTheme;
					setReviewMapStyle(initializedMap, darkTheme);
				});
				initializedMap.addControl(
					new maplibre.NavigationControl({ showCompass: false }),
					'top-right'
				);
				initializedMap.addControl(new maplibre.AttributionControl(), 'top-right');
				markerController = createReviewMarkers(initializedMap, maplibre, showMarker);
				stopLocation = startUserLocationTracking(initializedMap, maplibre, (message) => {
					userLocationError = message;
				});
				markerController.sync(markers);
				initializedMap.once('load', () => {
					markerController?.sync(markers);
					onReady?.();
				});
				initializedMap.once('error', () => {
					mapUnavailable = true;
				});
			} catch (error) {
				console.error('Kartan kunde inte laddas:', error);
				mapUnavailable = true;
			}
		};
		void initialize();
		return () => {
			destroyed = true;
			synchronizeSun = undefined;
			sunController?.destroy();
			stopLocation?.();
			stopThemeListener?.();
			resizeObserver?.disconnect();
			markerController?.destroy();
			markerController = null;
			map?.remove();
		};
	});
</script>

<svelte:window onkeydown={handleKeydown} />

<div class="map-frame relative isolate h-full overflow-hidden bg-slate-100">
	<div bind:this={container} class="h-full w-full" aria-label="Karta över recenserade barer"></div>

	<div class="map-scrim pointer-events-none absolute inset-x-0 top-0 h-40"></div>
	<div
		class="map-controls page-container pointer-events-none absolute inset-x-0 top-6 z-10 flex flex-col gap-3 sm:top-8.5"
	>
		<div class="shrink-0">{@render controls?.()}</div>
		{#if messages || mapUnavailable || userLocationError || sunSettings.enabled}
			<!-- svelte-ignore a11y_no_noninteractive_tabindex (Scrollable messages need a keyboard focus target.) -->
			<div
				role="region"
				aria-label="Kartmeddelanden"
				tabindex="0"
				class="pointer-events-auto min-h-0 w-fit max-w-[min(100%,var(--container-lg))] overflow-y-auto overscroll-contain rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500"
			>
				<div class="flex flex-col items-start gap-3">
					{#if sunSettings.enabled && sunStatus !== 'off'}
						<p
							role="status"
							class={sunStatus === 'ready' || sunStatus === 'loading'
								? 'sr-only'
								: 'max-w-xs rounded-xl bg-white/95 px-3 py-2 text-sm text-slate-700'}
						>
							{sunMessages[sunStatus]}
						</p>
					{/if}
					{@render messages?.()}
					{#if mapUnavailable}
						<div
							class="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
							role="status"
						>
							Kartan kunde inte laddas just nu. Försök igen om en liten stund.
						</div>
					{/if}
					{#if userLocationError}
						<div
							class="bar-map-user-location-error rounded-2xl border border-slate-200 bg-white p-3 text-sm text-slate-700"
							role="status"
						>
							{userLocationError}
						</div>
					{/if}
				</div>
			</div>
		{/if}
	</div>

	{#if selectedMarker}
		<section
			class="map-preview absolute inset-x-4 z-10 flex flex-col overflow-hidden rounded-2xl bg-white p-4 shadow-[0_8px_24px_-8px_color-mix(in_oklab,var(--color-glass-shadow)_70%,transparent)] sm:right-auto sm:w-80"
			aria-label={`Information om ${selectedMarker.title}`}
		>
			<div class="flex shrink-0 items-start justify-between gap-3">
				<h2
					class="min-w-0 line-clamp-2 break-words text-balance text-xl font-semibold text-slate-900"
					title={selectedMarker.title}
				>
					{selectedMarker.title}
				</h2>
				<button
					type="button"
					class="-m-1 inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500"
					onclick={closePreview}
					aria-label="Stäng förhandsvisning"
				>
					<X size={20} strokeWidth={1.75} aria-hidden="true" />
				</button>
			</div>
			<div class="min-h-0 overflow-y-auto overscroll-contain">
				<p class="mt-2 text-sm text-slate-600">{selectedMarker.location}</p>
				<div class="mt-3">
					<BarAttributePills attributes={selectedMarker.attributes} />
				</div>
				<RatingGlass rating={selectedMarker.rating} class="mt-3 size-10" />
			</div>
			<a
				href={resolve('/[slug]', { slug: encodeURIComponent(selectedMarker.slug) })}
				class="btn btn-primary mt-4 shrink-0 self-start"
			>
				Läs recension
			</a>
		</section>
	{/if}
</div>

<style>
	.map-controls {
		padding-right: calc(4rem + env(safe-area-inset-right));
		max-height: calc(100% - 4rem - env(safe-area-inset-bottom));
	}

	.map-scrim {
		background: linear-gradient(
			to bottom,
			color-mix(in oklab, var(--color-white) 94%, transparent),
			transparent
		);
	}

	.map-preview {
		bottom: calc(1rem + env(safe-area-inset-bottom));
		max-height: calc(100% - 6rem - env(safe-area-inset-bottom));
		left: max(1rem, env(safe-area-inset-left));
		scroll-padding-block: 1rem;
	}

	.map-frame :global(.maplibregl-ctrl-top-right) {
		right: env(safe-area-inset-right);
	}

	.map-frame :global(.maplibregl-ctrl-attrib) {
		box-sizing: border-box;
		max-width: min(
			18rem,
			calc(100vw - 2rem - env(safe-area-inset-left) - env(safe-area-inset-right))
		);
	}

	:global(.bar-map-marker-positioner) {
		width: 2rem;
		height: 2rem;
	}

	:global(.bar-map-marker-positioner:focus-within) {
		z-index: 1;
	}

	@media (hover: hover) and (pointer: fine) {
		:global(.bar-map-marker-positioner:hover) {
			z-index: 1;
		}

		:global(.bar-map-marker:hover) {
			transform: scale(1.08);
		}
	}

	:global(.bar-map-marker-positioner.is-selected) {
		z-index: 2;
	}

	:global(.bar-map-marker) {
		display: grid;
		width: 100%;
		height: 100%;
		place-items: center;
		cursor: pointer;
		border: 3px solid var(--color-on-photo);
		border-radius: 9999px;
		background: var(--color-ember);
		box-shadow: 0 4px 12px color-mix(in oklab, var(--color-slate-950) 30%, transparent);
		transition:
			transform 150ms cubic-bezier(0.16, 1, 0.3, 1),
			background-color 150ms ease-out;
	}

	:global(.bar-map-marker::after) {
		width: 0.42rem;
		height: 0.42rem;
		content: '';
		border-radius: 9999px;
		background: var(--color-on-photo);
	}

	:global(.bar-map-marker.is-selected) {
		transform: scale(1.14);
		background: var(--color-primary-gray);
	}

	:global(.bar-map-marker:focus-visible) {
		outline: 3px solid var(--color-sky-500);
		outline-offset: 3px;
	}

	:global(.bar-map-marker-price) {
		position: absolute;
		top: 50%;
		left: calc(100% + 0.375rem);
		padding: 0.38rem 0.55rem;
		pointer-events: none;
		transform: translateY(-50%);
		border-radius: 9999px;
		background: var(--color-white);
		box-shadow: 0 4px 12px color-mix(in oklab, var(--color-slate-950) 20%, transparent);
		color: var(--color-slate-900);
		font-size: 0.75rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		line-height: 1;
		white-space: nowrap;
		transition:
			color 150ms ease-out,
			background-color 150ms ease-out;
	}

	:global(.bar-map-marker-positioner.is-selected .bar-map-marker-price) {
		background: var(--color-primary-gray);
		color: var(--color-on-photo);
	}

	:global(.bar-map-marker-description) {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
		border: 0;
	}

	:global(.bar-map-user-location-positioner) {
		z-index: 1;
		width: 0;
		height: 0;
		pointer-events: none;
	}

	:global(.bar-map-user-location-accuracy),
	:global(.bar-map-user-location-dot) {
		position: absolute;
		top: 0;
		left: 0;
		pointer-events: none;
		transform: translate(-50%, -50%);
		border-radius: 9999px;
	}

	:global(.bar-map-user-location-accuracy) {
		border: 1px solid color-mix(in oklab, var(--color-sky-500) 36%, transparent);
		background: color-mix(in oklab, var(--color-sky-400) 16%, transparent);
	}

	:global(.bar-map-user-location-dot) {
		width: 1rem;
		height: 1rem;
		border: 3px solid var(--color-on-photo);
		background: var(--color-sky-500);
		box-shadow: 0 2px 10px color-mix(in oklab, var(--color-slate-950) 30%, transparent);
	}

	:global(.maplibregl-ctrl-group) {
		overflow: hidden;
		border-radius: 1rem;
		box-shadow: 0 4px 12px color-mix(in oklab, var(--color-slate-950) 18%, transparent);
	}

	:global(.maplibregl-ctrl-group button) {
		width: 2.4rem;
		height: 2.4rem;
	}

	:global(.maplibregl-ctrl-attrib) {
		border-radius: 0.5rem 0 0 0;
		background: color-mix(in oklab, var(--color-white) 85%, transparent);
	}
</style>
