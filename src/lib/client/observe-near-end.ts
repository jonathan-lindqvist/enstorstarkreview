/** Start loading just before a visitor reaches the end of the current list. */
export const observeNearEnd = (node: HTMLElement, loadMore: () => void) => {
	if (typeof IntersectionObserver === 'undefined') return;
	const observer = new IntersectionObserver(
		(entries) => {
			if (entries.some((entry) => entry.isIntersecting)) loadMore();
		},
		{ rootMargin: '600px' }
	);
	observer.observe(node);
	return { destroy: () => observer.disconnect() };
};
