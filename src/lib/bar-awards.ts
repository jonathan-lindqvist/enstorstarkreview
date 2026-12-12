export const BAR_AWARD_CATEGORIES = [
	{
		key: 'bast-sunkhak',
		label: 'Bäst sunkhak',
		description: 'Sliten inredning, enkel öl och gott om karaktär.'
	},
	{
		key: 'bast-pris',
		label: 'Bäst pris',
		description: 'En stor stark som är ovanligt billig.'
	},
	{
		key: 'bast-lage',
		label: 'Bäst läge',
		description: 'Ett läge som gör det lätt att träffas eller svänga förbi.'
	},
	{
		key: 'bast-vibe',
		label: 'Bäst vibe',
		description: 'Stämningen som får oss att vilja stanna en öl till.'
	},
	{
		key: 'basta-uteservering',
		label: 'Bästa uteservering',
		description: 'Sköna platser utomhus där man gärna sitter kvar.'
	},
	{
		key: 'basta-kvarterskrog',
		label: 'Bästa kvarterskrog',
		description: 'En naturlig mötesplats för folk i kvarteret.'
	},
	{
		key: 'basta-pubquiz',
		label: 'Bästa pubquiz',
		description: 'Bra frågor och en quizledare som får med hela rummet.'
	},
	{
		key: 'bast-for-en-barrunda',
		label: 'Bäst för en barrunda',
		description: 'Ett bra stopp med flera krogar inom gångavstånd.'
	},
	{
		key: 'bast-olutbud',
		label: 'Bäst ölutbud',
		description: 'Ett varierat ölutbud där det finns något nytt att prova.'
	},
	{
		key: 'basta-fatolen',
		label: 'Bästa fatölen',
		description: 'En riktigt god fatöl, välskänkt och serverad vid rätt temperatur.'
	},
	{
		key: 'basta-personal',
		label: 'Bästa personal',
		description: 'Personal som får en att känna sig välkommen, även när det är fullt.'
	}
] as const;

export type BarAwardKey = (typeof BAR_AWARD_CATEGORIES)[number]['key'];

export const isBarAwardKey = (value: unknown): value is BarAwardKey =>
	BAR_AWARD_CATEGORIES.some(({ key }) => key === value);

export const barAwardPickerHref = (
	category: BarAwardKey,
	search = '',
	cursor: string | null = null,
	action?: 'winner'
) => {
	const params = new URLSearchParams({ redigera: category });
	if (search) params.set('search', search);
	if (cursor !== null) params.set('cursor', cursor);
	if (action) params.set(`/${action}`, '');
	return `/utmarkelser?${params}#${category}` as const;
};
