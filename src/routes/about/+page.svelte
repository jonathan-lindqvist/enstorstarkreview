<script lang="ts">
	import { enhance } from '$app/forms';
	import RatingGlass from '$lib/components/RatingGlass.svelte';
	import { resolve } from '$app/paths';
	import type { SubmitFunction } from '@sveltejs/kit';
	import type { ActionData } from './$types';

	type ReviewRequestActionData = ActionData & {
		values?: { barName: string; location: string; motivation: string };
		fieldErrors?: Partial<Record<'barName' | 'location' | 'motivation', string>>;
	};

	let { form }: { form: ReviewRequestActionData | null } = $props();
	let submitting = $state(false);

	const enhanceReviewRequest: SubmitFunction = () => {
		submitting = true;

		return async ({ update }) => {
			try {
				await update();
			} finally {
				submitting = false;
			}
		};
	};
</script>

<div class="page-shell">
	<h1 class="text-balance text-3xl font-semibold text-slate-900 sm:text-4xl">Vanliga frågor</h1>

	<div class="glass-panel mt-8 p-6 sm:p-8">
		<div class="max-w-prose space-y-10">
			<section id="sa-recenserar-vi" class="scroll-mt-24">
				<h2 class="text-2xl font-semibold text-slate-900">Hur recenserar ni?</h2>
				<p class="mt-2 text-slate-700">
					Vi besöker barer och skriver kort om ölen, priset och kvällen. Foton och omdömen kommer
					från besöken, främst i Göteborg och ibland på annan ort. Priser och utbud kan ha ändrats
					sedan dess.
				</p>
			</section>

			<section>
				<h2 class="text-2xl font-semibold text-slate-900">Hur fungerar stämplarna?</h2>
				<p class="mt-2 text-slate-700">
					Barer som sticker ut får en stämpel för helhetsupplevelsen. Ju mer glaset är fyllt, desto
					större utmärkelse. Ingen stämpel betyder att baren inte fick någon extra utmärkelse.
				</p>
				<ul class="mt-3 space-y-2 text-slate-700">
					{#each [{ rating: 1, description: 'Sticker ut lite från mängden.' }, { rating: 2, description: 'Riktigt bra.' }, { rating: 3, description: 'Måste upplevas. Väldigt sällsynt.' }] as stamp (stamp.rating)}
						<li class="flex items-center gap-4">
							<RatingGlass rating={stamp.rating} sizes="56px" class="size-14" />
							<span>{stamp.description}</span>
						</li>
					{/each}
				</ul>
			</section>

			<section>
				<h2 class="text-2xl font-semibold text-slate-900">Vilka står bakom recensionerna?</h2>
				<p class="mt-2 text-slate-700">
					Vi är anonyma för att kunna bedöma varje ställe utan specialbehandling. Fokus ligger på
					upplevelsen, inte på vilka vi är.
				</p>
			</section>

			<section>
				<h2 class="text-2xl font-semibold text-slate-900">Vad betyder era stickers?</h2>
				<p class="mt-2 text-slate-700">
					Stickers visar att en bar är recenserad av oss, och antalet stjärnor på stickern motsvarar
					direkt betyget i vår recension. På så sätt får du en snabb uppfattning direkt på plats.
				</p>
				<p class="mt-2 text-slate-700">
					För hela bilden och alla detaljer hänvisar vi alltid till recensionen här på sajten.
				</p>
			</section>

			<section>
				<h2 class="text-2xl font-semibold text-slate-900">Varför saknas vissa barer?</h2>
				<p class="mt-2 text-slate-700">Enkelt. Vi har inte varit där än.</p>
			</section>

			<section>
				<h2 class="text-2xl font-semibold text-slate-900">Recenserar ni läsk också?</h2>
				<p class="mt-2 text-slate-700">
					<a
						href="https://enstorlaskreview.se"
						rel="external"
						class="font-semibold text-slate-900 underline underline-offset-4 hover:text-slate-600 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-600 active:text-slate-950"
						>En stor läsk</a
					>
					är en parodisida som recenserar läsk i stället för öl.
				</p>
			</section>

			<section>
				<h2 class="text-2xl font-semibold text-slate-900">Hur följer jag nya recensioner?</h2>
				<p class="mt-2 text-slate-700">
					Följ vårt
					<a
						href={resolve('/feed.xml')}
						data-sveltekit-reload
						class="font-semibold underline underline-offset-4">RSS-flöde</a
					>
					genom att lägga till länkens adress i din RSS-läsare. Du behöver inget konto. Flödet visar
					de 50 senaste publicerade recensionerna och fylls på när vi publicerar nya.
				</p>
				<p class="mt-2 text-slate-700">
					Din RSS-läsare styr hur ofta nya recensioner hämtas. Ändringar i en redan publicerad
					recension skapar ingen ny post i flödet.
				</p>
			</section>

			<section>
				<h2 class="text-2xl font-semibold text-slate-900">
					Hur fungerar avstånd och platsåtkomst?
				</h2>
				<p class="mt-2 text-slate-700">
					Platsåtkomst är på från början. När du öppnar startsidan, en recension eller kartan ber
					webbläsaren om tillgång till din position, om du inte redan har gjort ditt val. Om du
					tillåter platsåtkomst visas ungefärliga avstånd i kilometer på recensionskorten och i
					recensionen. Avståndet visas med en ruttikon och räknas fågelvägen, inte längs en gång-
					eller körväg.
				</p>
				<p class="mt-2 text-slate-700">
					Startsidan visar de senaste recensionerna först. Välj Närmast under Sortera för att se
					barer med kortast avstånd först. Barer som saknar sparade koordinater visas sist utan
					avstånd. Sökning och övriga filter fungerar samtidigt. Om positionen saknas eller
					platsåtkomst nekas visas de senaste recensionerna först även när Närmast är valt.
				</p>
				<p class="mt-2 text-slate-700">
					Din position används och uppdateras bara i webbläsaren medan startsidan, recensionen eller
					kartan är öppen. Vi skickar inte positionen till vår server eller Nominatim och sparar den
					inte. Du kan stänga av platsåtkomst för hela sajten i
					<a href={resolve('/installningar')} class="font-semibold underline underline-offset-4"
						>Inställningar</a
					>. Om du tidigare har nekat behörighet behöver du också tillåta den i webbläsarens
					platsinställningar.
				</p>
			</section>

			<section>
				<h2 class="text-2xl font-semibold text-slate-900">
					Hur ändrar jag tema och analyscookies?
				</h2>
				<p class="mt-2 text-slate-700">
					Öppna <a
						href={resolve('/installningar')}
						class="font-semibold underline underline-offset-4">Inställningar</a
					>
					för att välja ljust eller mörkt tema och ändra ditt val för analyscookies. Ändringar sparas
					automatiskt i den här webbläsaren och kräver inget konto. Om du avböjer analyscookies görs
					fortfarande en begränsad mätning utan analyscookies. Din position skickas aldrig.
				</p>
			</section>

			<section>
				<h2 class="text-2xl font-semibold text-slate-900">Hur fungerar kartan och integriteten?</h2>
				<p class="mt-2 text-slate-700">
					Kartan visar bara adresser från publicerade recensioner. För att visa kartan hämtar din
					webbläsare kartdata från OpenFreeMap. När vi behöver hitta koordinater för en publicerad
					adress skickar vår server adressen till Nominatim, en tjänst från OpenStreetMap. Anropen
					begränsas och resultaten sparas så att samma adress inte behöver hämtas igen.
				</p>
				<p class="mt-2 text-slate-700">
					När en inloggad recensent söker efter en bar skickar vår server söktexten till Photon för
					att föreslå adresser från OpenStreetMap. Om recensenten väljer ett förslag kan adressen
					placeras på kartan direkt vid publicering.
				</p>
				<p class="mt-2 text-slate-700">
					Om du tillåter platsåtkomst visar kartan en blå punkt med din aktuella position och en
					cirkel för positionens noggrannhet. Vi skickar inte positionen till vår server eller
					Nominatim och sparar den inte.
				</p>
				<p class="mt-2 text-slate-700">
					Precis som vid andra externa webbförfrågningar kan OpenFreeMap behandla teknisk
					anslutningsdata och vilket kartområde som visas, till exempel IP-adress.
				</p>
			</section>
		</div>
	</div>

	<section
		id="onska-bar"
		class="glass-panel mt-6 scroll-mt-24 p-6 sm:p-10"
		aria-labelledby="review-request-heading"
	>
		<h2
			id="review-request-heading"
			class="text-balance text-2xl font-semibold text-slate-900 sm:text-3xl"
		>
			Vilken bar borde vi recensera?
		</h2>
		<p class="mt-3 max-w-prose text-slate-700">
			Tipsa oss om ett ställe och berätta gärna varför det borde stå näst på tur. Formuläret frågar
			inte efter några kontaktuppgifter.
		</p>
		<p class="mt-3 max-w-prose text-slate-700">
			Du kan också mejla ditt tips till
			<a
				href="mailto:tipsa@enstorstark.se"
				class="font-semibold text-slate-900 underline underline-offset-4 hover:text-slate-600 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-600 active:text-slate-950"
				>tipsa@enstorstark.se</a
			>.
		</p>

		{#if form?.message}
			<div
				class="mt-6 max-w-2xl rounded-2xl border p-4 text-sm {form.success
					? 'border-emerald-300/70 bg-emerald-50 text-emerald-800'
					: 'border-red-300/70 bg-red-50 text-red-700'}"
				role={form.success ? 'status' : 'alert'}
				aria-live="polite"
				data-testid="review-request-status"
			>
				{form.message}
			</div>
		{/if}

		<form
			action="?/requestReview"
			method="post"
			class="relative mt-6 flex max-w-2xl flex-col gap-5"
			aria-busy={submitting}
			use:enhance={enhanceReviewRequest}
			data-testid="review-request-form"
		>
			<div class="absolute -left-[10000px] top-auto h-px w-px overflow-hidden" aria-hidden="true">
				<label for="review-request-website">Webbplats</label>
				<input
					type="text"
					id="review-request-website"
					name="website"
					tabindex="-1"
					autocomplete="off"
				/>
			</div>

			<div>
				<label for="review-request-bar-name" class="field-label"> Barens namn </label>
				<input
					type="text"
					id="review-request-bar-name"
					name="barName"
					value={form?.values?.barName ?? ''}
					required
					minlength="2"
					maxlength="100"
					autocomplete="organization"
					aria-invalid={form?.fieldErrors?.barName ? 'true' : undefined}
					aria-describedby={form?.fieldErrors?.barName
						? 'review-request-bar-name-error'
						: undefined}
					class="field mt-2"
				/>
				{#if form?.fieldErrors?.barName}
					<p id="review-request-bar-name-error" class="field-error mt-2">
						{form.fieldErrors.barName}
					</p>
				{/if}
			</div>

			<div>
				<label for="review-request-location" class="field-label"> Ort eller adress </label>
				<input
					type="text"
					id="review-request-location"
					name="location"
					value={form?.values?.location ?? ''}
					required
					minlength="2"
					maxlength="160"
					autocomplete="street-address"
					aria-invalid={form?.fieldErrors?.location ? 'true' : undefined}
					aria-describedby={form?.fieldErrors?.location
						? 'review-request-location-error'
						: undefined}
					class="field mt-2"
				/>
				{#if form?.fieldErrors?.location}
					<p id="review-request-location-error" class="field-error mt-2">
						{form.fieldErrors.location}
					</p>
				{/if}
			</div>

			<div>
				<div class="flex flex-wrap items-baseline justify-between gap-2">
					<label for="review-request-motivation" class="field-label">
						Varför borde vi recensera stället?
					</label>
					<span class="field-help">Valfritt</span>
				</div>
				<textarea
					id="review-request-motivation"
					name="motivation"
					rows="5"
					maxlength="1000"
					aria-invalid={form?.fieldErrors?.motivation ? 'true' : undefined}
					aria-describedby={form?.fieldErrors?.motivation
						? 'review-request-motivation-error'
						: 'review-request-motivation-help'}
					class="field mt-2 resize-y">{form?.values?.motivation ?? ''}</textarea
				>
				{#if form?.fieldErrors?.motivation}
					<p id="review-request-motivation-error" class="field-error mt-2">
						{form.fieldErrors.motivation}
					</p>
				{:else}
					<p id="review-request-motivation-help" class="field-help mt-2">Högst 1 000 tecken.</p>
				{/if}
			</div>

			<button
				type="submit"
				disabled={submitting}
				class="btn btn-primary w-full touch-manipulation disabled:cursor-wait sm:w-auto sm:self-start"
			>
				{submitting ? 'Skickar…' : 'Skicka önskemål'}
			</button>
		</form>
	</section>
</div>
