export const BAR_AWARD_CATEGORIES = [
	{ key: 'bast-sunkhak', label: 'Bäst sunkhak' },
	{ key: 'bast-pris', label: 'Bäst pris' },
	{ key: 'bast-lage', label: 'Bäst läge' },
	{ key: 'bast-vibe', label: 'Bäst vibe' },
	{ key: 'basta-uteservering', label: 'Bästa uteservering' },
	{ key: 'basta-kvarterskrog', label: 'Bästa kvarterskrog' },
	{ key: 'basta-pubquiz', label: 'Bästa pubquiz' },
	{ key: 'bast-for-en-barrunda', label: 'Bäst för en barrunda' },
	{ key: 'bast-olutbud', label: 'Bäst ölutbud' },
	{ key: 'basta-fatolen', label: 'Bästa fatölen' },
	{ key: 'basta-personal', label: 'Bästa personal' }
] as const;

export type BarAwardKey = (typeof BAR_AWARD_CATEGORIES)[number]['key'];

export const isBarAwardKey = (value: unknown): value is BarAwardKey =>
	BAR_AWARD_CATEGORIES.some(({ key }) => key === value);

export const barAwardPickerHref = (category: BarAwardKey, search = '', page = 1) => {
	const params = new URLSearchParams({ redigera: category });
	if (search) params.set('search', search);
	if (page > 1) params.set('page', String(page));
	return `/barfavoriter?${params}#${category}` as const;
};
