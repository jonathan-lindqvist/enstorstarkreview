<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import X from '@lucide/svelte/icons/x';
	import {
		getBrowserPreferences,
		onPreferencesChange,
		setAnalyticsConsent,
		setLocationEnabled
	} from '#lib/preferences.js';
	import { isDarkThemeActive, onThemeChange, setTheme, type Theme } from '#lib/theme.js';
	import type { AnalyticsConsent } from '#lib/types/preferences.js';

	let dialog: HTMLDialogElement;
	let locationEnabled = $state(false);
	let analyticsConsent = $state<AnalyticsConsent>('unset');
	let theme = $state<Theme>('light');

	afterNavigate(({ shallow }) => {
		if (!shallow) dialog.close();
	});

	function closeSettings() {
		dialog.close();
	}

	function closeOnBackdrop(event: MouseEvent) {
		if (event.target !== dialog) return;
		const { left, right, top, bottom } = dialog.getBoundingClientRect();
		if (
			event.clientX < left ||
			event.clientX > right ||
			event.clientY < top ||
			event.clientY > bottom
		)
			closeSettings();
	}

	const CONTROL =
		'size-5 shrink-0 cursor-pointer accent-selected focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-500 disabled:cursor-not-allowed';
	const CHOICE =
		'flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-base text-slate-800 transition-colors hover:bg-white/70 has-checked:bg-amber-100 has-checked:font-semibold has-checked:text-amber-950 has-disabled:cursor-not-allowed';

	onMount(() => {
		function synchronizePreferences() {
			const preferences = getBrowserPreferences();
			locationEnabled = preferences.locationEnabled;
			analyticsConsent = preferences.analyticsConsent;
		}
		function synchronizeTheme() {
			theme = isDarkThemeActive() ? 'dark' : 'light';
		}
		synchronizePreferences();
		synchronizeTheme();

		const stopPreferences = onPreferencesChange(synchronizePreferences);
		const stopTheme = onThemeChange(synchronizeTheme);
		return () => {
			stopPreferences();
			stopTheme();
		};
	});

	function changeLocation(event: Event) {
		setLocationEnabled((event.currentTarget as HTMLInputElement).checked);
	}

	function changeTheme(event: Event) {
		setTheme((event.currentTarget as HTMLInputElement).value as Theme);
	}

	function changeAnalytics(event: Event) {
		setAnalyticsConsent((event.currentTarget as HTMLInputElement).value as 'granted' | 'denied');
	}
</script>

<dialog
	id="settings-dialog"
	aria-labelledby="settings-heading"
	bind:this={dialog}
	onclick={closeOnBackdrop}
	class="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-hidden rounded-3xl border border-slate-200 bg-white text-slate-900 dialog-transition flex-col open:flex"
>
	<div
		class="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 py-3 pr-3 pl-5 sm:pl-6"
	>
		<h2 id="settings-heading" class="text-2xl font-semibold">Inställningar</h2>
		<button
			type="button"
			class="btn btn-secondary size-11 px-0"
			aria-label="Stäng inställningar"
			onclick={closeSettings}
		>
			<X size={20} aria-hidden="true" />
		</button>
	</div>
	<div class="overflow-y-auto overscroll-contain p-5 sm:p-6">
		<section aria-labelledby="location-heading">
			<h3 id="location-heading" class="text-xl font-semibold text-slate-900">Platsåtkomst</h3>
			<p id="location-help" class="mt-2 text-base leading-relaxed text-slate-600">
				Visa avstånd till barer och din position på kartan. Platsåtkomst är på från början, men
				webbläsaren bestämmer behörigheten. Din position stannar i webbläsarens minne och sparas
				inte.
			</p>
			<label class="{CHOICE} mt-3">
				<input
					type="checkbox"
					class={CONTROL}
					checked={locationEnabled}
					onchange={changeLocation}
					aria-describedby="location-help"
				/>
				Använd min position
			</label>
			<p class="mt-2 text-sm leading-relaxed text-slate-600">
				Om du tidigare har nekat platsåtkomst behöver du också tillåta den i webbläsarens
				platsinställningar.
			</p>
		</section>

		<fieldset class="mt-5 border-t border-slate-200 pt-5" aria-describedby="theme-help">
			<legend class="float-left w-full text-xl font-semibold text-slate-900">Tema</legend>
			<div class="clear-both pt-2">
				<p id="theme-help" class="text-base leading-relaxed text-slate-600">
					Välj hur sajten ska se ut.
				</p>
				<div class="mt-3 grid gap-1 sm:grid-cols-2">
					{#each [{ value: 'light', label: 'Ljust' }, { value: 'dark', label: 'Mörkt' }] as choice (choice.value)}
						<label class={CHOICE}>
							<input
								type="radio"
								name="theme"
								value={choice.value}
								checked={theme === choice.value}
								class={CONTROL}
								onchange={changeTheme}
							/>
							{choice.label}
						</label>
					{/each}
				</div>
			</div>
		</fieldset>

		<fieldset class="mt-5 border-t border-slate-200 pt-5" aria-describedby="analytics-help">
			<legend class="float-left w-full text-xl font-semibold text-slate-900">Analys</legend>
			<div class="clear-both pt-2">
				<p id="analytics-help" class="text-base leading-relaxed text-slate-600">
					Hjälp oss förstå hur sajten används. Om du avböjer görs fortfarande en begränsad mätning
					utan analyscookies. Din position skickas aldrig.
				</p>
				<div class="mt-3 grid gap-1 sm:grid-cols-2">
					{#each [{ value: 'granted', label: 'Tillåt analyscookies' }, { value: 'denied', label: 'Avböj analyscookies' }] as choice (choice.value)}
						<label class={CHOICE}>
							<input
								type="radio"
								name="analytics"
								value={choice.value}
								checked={analyticsConsent === choice.value}
								class={CONTROL}
								onchange={changeAnalytics}
							/>
							{choice.label}
						</label>
					{/each}
				</div>
			</div>
		</fieldset>
	</div>
</dialog>

<style>
	:global(html:has(#settings-dialog[open])) {
		overflow: hidden;
	}
</style>
