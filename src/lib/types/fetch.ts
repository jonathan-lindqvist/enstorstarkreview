// Inject only the request function. Bun also exposes preconnect on its global fetch.
export type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
