<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { afterNavigate } from '$app/navigation';
	import House from '@lucide/svelte/icons/house';
	import CircleHelp from '@lucide/svelte/icons/circle-help';
	import ChartBar from '@lucide/svelte/icons/chart-line';
	import Map from '@lucide/svelte/icons/map';
	import Trophy from '@lucide/svelte/icons/trophy';
	import Plus from '@lucide/svelte/icons/plus';
	import SettingsButton from './SettingsButton.svelte';
	import Settings from '@lucide/svelte/icons/settings';
	import LogOut from '@lucide/svelte/icons/log-out';
	import Menu from '@lucide/svelte/icons/menu';
	import X from '@lucide/svelte/icons/x';
	import { onMount } from 'svelte';

	const places = [
		{ href: '/', label: 'Hem', icon: House },
		{ href: '/karta', label: 'Karta', icon: Map },
		{ href: '/utmarkelser', label: 'Utmärkelser', icon: Trophy },
		{ href: '/statistik', label: 'Statistik', icon: ChartBar },
		{ href: '/about', label: 'FAQ', icon: CircleHelp },
		{ href: null, icon: Settings }
	] as const;
	const createLink = { href: '/admin/reviews/create', label: 'Skapa utkast', icon: Plus } as const;
	const signedIn = $derived(Boolean(page.data?.user));
	const links = $derived(signedIn ? [...places, createLink] : places);

	const FOCUS_RING =
		'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navigation-focus';
	const NAV_BUTTON = `rounded-xl transition-colors duration-150 ease-out ${FOCUS_RING}`;
	const REST =
		'text-navigation-rest hover:bg-navigation-hover hover:text-slate-900 active:bg-slate-200';
	const ACTIVE = 'bg-navigation-current text-navigation-ink';
	const MENU_LINK = 'inline-flex h-10 items-center gap-1.5 whitespace-nowrap px-2 xl:gap-2 xl:px-3';

	let menu = $state<HTMLDialogElement>();
	let menuOpen = $state(false);

	// The phone menu is a modal <dialog> opened declaratively (`commandfor`). It closes itself on
	// client-side navigation and when the viewport grows into the desktop layout, where the dialog
	// is hidden by CSS but would otherwise stay open (and keep the page inert).
	onMount(() => {
		const desktop = window.matchMedia('(min-width: 64rem)');
		const closeOnDesktop = () => {
			if (desktop.matches) menu?.close();
		};
		desktop.addEventListener('change', closeOnDesktop);
		return () => {
			desktop.removeEventListener('change', closeOnDesktop);
		};
	});

	afterNavigate(({ shallow }) => {
		if (!shallow) menu?.close();
	});

	// Fallback for browsers without invoker commands; a no-op where `command` already opened it.
	function openMenu() {
		if (menu && !menu.open) menu.showModal();
	}

	function closeMenu() {
		menu?.close();
	}

	// Tap-outside is handled here rather than with `closedby="any"`: native light dismiss closes the
	// dialog as the finger lifts, so on touch screens the follow-up click lands on the page below.
	// Closing inside the click itself means the backdrop consumes that click.
	function closeOnBackdropTap(event: MouseEvent) {
		if (!menu || event.target !== menu) return;
		const box = menu.getBoundingClientRect();
		const inside =
			event.clientX >= box.left &&
			event.clientX <= box.right &&
			event.clientY >= box.top &&
			event.clientY <= box.bottom;
		if (!inside) menu.close();
	}
</script>

{#snippet logoutButton(classes: string, iconSize: number, iconClasses = '')}
	<form method="post" action={resolve('/logout')}>
		<button type="submit" class={classes}>
			<LogOut
				size={iconSize}
				strokeWidth={1.75}
				class="shrink-0 {iconClasses}"
				aria-hidden="true"
			/>
			Logga ut
		</button>
	</form>
{/snippet}

<header
	class="sticky top-0 z-30 shrink-0 border-b border-navigation-edge bg-navigation shadow-[inset_0_1px_0_color-mix(in_oklab,var(--color-glass-highlight)_90%,transparent)] backdrop-blur-xl"
>
	<nav aria-label="Huvudmeny" class="page-container flex h-16 items-center gap-3 lg:gap-4 xl:gap-6">
		<a
			draggable="false"
			href={resolve('/')}
			class="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl {FOCUS_RING}"
		>
			<img
				draggable="false"
				src="/logo.svg"
				width="640"
				height="644"
				alt=""
				class="size-10 shrink-0 object-contain"
			/>
			<span class="truncate text-base font-semibold tracking-wide text-slate-900">
				En Stor Stark Review
			</span>
		</a>

		<ul class="hidden shrink-0 items-center gap-1 text-sm font-semibold lg:flex xl:gap-1.5">
			{#each links as link (link.href)}
				{@const active = page.url.pathname === link.href}
				{@const Icon = link.icon}
				<li>
					{#if link.href}
						<a
							href={resolve(link.href)}
							aria-current={active ? 'page' : undefined}
							class="{MENU_LINK} {NAV_BUTTON} {active ? ACTIVE : REST}"
						>
							<Icon size={15} strokeWidth={1.75} class="shrink-0" aria-hidden="true" />
							{link.label}
						</a>
					{:else}
						<SettingsButton
							class="inline-flex size-10 items-center justify-center {NAV_BUTTON} {REST}"
						>
							<Icon size={18} strokeWidth={1.75} class="shrink-0" aria-hidden="true" />
						</SettingsButton>
					{/if}
				</li>
			{/each}
			{#if signedIn}
				<li>
					{@render logoutButton(`${MENU_LINK} cursor-pointer ${NAV_BUTTON} ${REST}`, 15)}
				</li>
			{/if}
		</ul>

		<div class="flex shrink-0 items-center lg:hidden">
			<button
				type="button"
				commandfor="site-menu"
				command="show-modal"
				onclick={openMenu}
				aria-controls="site-menu"
				aria-expanded={menuOpen}
				aria-label="Meny"
				class="inline-flex size-11 cursor-pointer items-center justify-center lg:hidden {NAV_BUTTON} {menuOpen
					? ACTIVE
					: REST}"
			>
				{#if menuOpen}
					<X size={20} strokeWidth={1.75} aria-hidden="true" />
				{:else}
					<Menu size={20} strokeWidth={1.75} aria-hidden="true" />
				{/if}
			</button>
		</div>

		<!-- Narrow screens: a modal dialog with the same links and controls as the wide-screen menu. -->
		<dialog
			id="site-menu"
			closedby="closerequest"
			aria-label="Meny"
			bind:this={menu}
			ontoggle={(event) => (menuOpen = (event as ToggleEvent).newState === 'open')}
			onclose={() => (menuOpen = false)}
			onclick={closeOnBackdropTap}
			class="fixed inset-x-3 top-[4.25rem] overscroll-contain bottom-auto m-0 max-h-[calc(100dvh-5rem)] w-auto max-w-none origin-top-right overflow-y-auto rounded-3xl border border-white/90 bg-white/90 p-2 text-slate-900 shadow-[inset_0_1px_0_color-mix(in_oklab,var(--color-glass-highlight)_95%,transparent)] backdrop-blur-2xl dialog-transition sm:left-auto sm:right-6 sm:w-96 lg:hidden"
		>
			<ul class="flex flex-col gap-1">
				{#each links as link (link.href)}
					{@const active = page.url.pathname === link.href}
					{@const Icon = link.icon}
					<li>
						{#if link.href}
							<a
								href={resolve(link.href)}
								aria-current={active ? 'page' : undefined}
								class="flex min-h-12 items-center gap-3 px-4 text-base font-semibold {NAV_BUTTON} {active
									? ACTIVE
									: REST}"
							>
								<Icon
									size={20}
									strokeWidth={1.75}
									class={active ? 'text-current' : 'text-slate-500'}
									aria-hidden="true"
								/>
								{link.label}
							</a>
						{:else}
							<SettingsButton
								beforeOpen={closeMenu}
								class="flex min-h-12 w-full items-center gap-3 px-4 text-base font-semibold {NAV_BUTTON} {REST}"
							>
								<Icon size={20} strokeWidth={1.75} class="text-slate-500" aria-hidden="true" />
								Inställningar
							</SettingsButton>
						{/if}
					</li>
				{/each}
				{#if signedIn}
					<li>
						{@render logoutButton(
							`flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-2xl px-4 text-base font-semibold text-slate-700 transition-colors duration-150 hover:bg-white hover:text-slate-900 active:bg-white ${FOCUS_RING}`,
							20,
							'text-slate-500'
						)}
					</li>
				{/if}
			</ul>
		</dialog>
	</nav>
</header>

<style>
	/* The phone menu has its own, more opaque surface. */
	#site-menu {
		--color-navigation-rest: var(--color-slate-700);
		--color-navigation-focus: var(--color-sky-500);
	}

	/* Keep the page from scrolling behind the open phone menu. */
	:global(html:has(#site-menu[open])) {
		overflow: hidden;
	}
</style>
