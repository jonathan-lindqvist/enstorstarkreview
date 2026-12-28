import { createServer } from 'node:http';

const port = Number(process.env.PLAYWRIGHT_WEBHOOK_PORT ?? 4174);
const server = createServer((request, response) => {
	const url = new URL(request.url ?? '/', 'http://localhost');
	if (url.pathname === '/photon') {
		const query = url.searchParams.get('q')?.toLowerCase() ?? '-';
		const matches = 'sökbaren'.startsWith(query);
		const latitude = query === 'sökbare' ? 57.701 : 57.699;
		response.writeHead(200, { 'content-type': 'application/json' });
		response.end(
			JSON.stringify({
				type: 'FeatureCollection',
				features: matches
					? [
							{
								type: 'Feature',
								properties: {
									name: 'Sökbaren',
									street: 'Söktorget',
									housenumber: '28',
									postcode: '41330',
									city: 'Göteborg',
									countrycode: 'SE',
									osm_key: 'amenity',
									osm_value: 'bar'
								},
								geometry: { type: 'Point', coordinates: [11.953, latitude] }
							}
						]
					: []
			})
		);
		return;
	}
	if (url.pathname === '/nominatim') {
		const address = url.searchParams.get('q') ?? '';
		const municipality = 'Härjedalens kommun';
		if (address === 'Grytan kök & bar, Bergarvägen' || address === 'Bruksvallarna') {
			const result =
				address === 'Bruksvallarna'
					? {
							name: 'Bruksvallarna',
							category: 'place',
							type: 'village',
							lat: '62.6403098',
							lon: '12.4422158',
							address: {
								village: 'Bruksvallarna',
								municipality,
								country_code: 'se',
								postcode: '846 97'
							}
						}
					: {
							name: 'Grytan Kök & Bar',
							category: 'amenity',
							type: 'restaurant',
							lat: '62.7009573',
							lon: '12.3879204',
							address: {
								road: 'Bergarvägen',
								village: 'Ramundberget',
								municipality,
								country_code: 'se'
							}
						};
			response.writeHead(200, { 'content-type': 'application/json' });
			response.end(JSON.stringify([result]));
			return;
		}
		const unavailable = address.startsWith('Markörvägen 4,');
		response.writeHead(unavailable ? 503 : 200, { 'content-type': 'application/json' });
		response.end(
			JSON.stringify(address.startsWith('Markörvägen 3,') ? [{ lat: '57.701', lon: '11.957' }] : [])
		);
		return;
	}
	if (request.method === 'POST' && request.url === '/webhook') {
		request.resume();
		request.on('end', () => {
			setTimeout(() => {
				response.writeHead(204);
				response.end();
			}, 750);
		});
		return;
	}

	response.writeHead(200, { 'content-type': 'text/plain' });
	response.end('ready');
});

server.listen(port, '127.0.0.1');

const closeServer = () => {
	server.close(() => process.exit(0));
};

process.on('SIGINT', closeServer);
process.on('SIGTERM', closeServer);
