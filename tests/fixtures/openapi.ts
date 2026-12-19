import { readFileSync } from 'node:fs';

export const openApiDocument = Bun.YAML.parse(readFileSync('openapi/v1.yaml', 'utf8')) as Record<
	string,
	unknown
>;
