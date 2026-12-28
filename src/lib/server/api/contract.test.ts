import { readFile, readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { API_TYPES_PATH, renderApiTypes } from '../../../../scripts/generate-api-types.js';
import { getSchemaValidator, openApiDocument, type ApiSchemaName } from './openapi';
import { MAX_REVIEW_IMAGE_PIXELS } from '#lib/constants.js';
import { REVIEW_IMAGE_PRESETS } from '#lib/review-image-previews.js';
import { BAR_AWARD_CATEGORIES } from '#lib/bar-awards.js';

const API_ROUTES_DIRECTORY = join(process.cwd(), 'src', 'routes', 'api', 'v1');
const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

const findServerFiles = async (directory: string): Promise<string[]> => {
	const entries = await readdir(directory, { withFileTypes: true });
	const nested = await Promise.all(
		entries.map((entry) => {
			const path = join(directory, entry.name);
			if (entry.isDirectory()) return findServerFiles(path);
			return Promise.resolve(entry.name === '+server.ts' ? [path] : []);
		})
	);
	return nested.flat();
};

const toContractPath = (file: string) =>
	'/' +
	relative(API_ROUTES_DIRECTORY, file)
		.split(sep)
		.slice(0, -1)
		.map((segment) => segment.replace(/^\[(\w+)\]$/, '{$1}'))
		.join('/');

const getImplementedOperations = async () => {
	const operations: string[] = [];
	for (const file of await findServerFiles(API_ROUTES_DIRECTORY)) {
		const source = await readFile(file, 'utf8');
		for (const method of HTTP_METHODS) {
			if (new RegExp(`export const ${method}\\b`).test(source)) {
				operations.push(`${method} ${toContractPath(file)}`);
			}
		}
	}
	return operations.sort();
};

const getDocumentedOperations = () =>
	Object.entries(openApiDocument.paths as Record<string, Record<string, unknown>>)
		.flatMap(([path, item]) =>
			HTTP_METHODS.filter((method) => method.toLowerCase() in item).map(
				(method) => `${method} ${path}`
			)
		)
		.sort();

describe('API contract', () => {
	it('documents every award category and its empty state', () => {
		const validate = getSchemaValidator('BarAwardList');
		const categories = BAR_AWARD_CATEGORIES.map(({ key, label }) => ({
			key,
			label,
			version: 0,
			winner: null
		}));
		expect(validate({ categories }), JSON.stringify(validate.errors)).toBe(true);
		const components = openApiDocument.components as {
			schemas: { BarAwardKey: { enum: string[] } };
		};
		expect(components.schemas.BarAwardKey.enum).toEqual(categories.map(({ key }) => key));
	});

	it('exposes exactly the configured image presets through OpenAPI', () => {
		const paths = openApiDocument.paths as Record<
			string,
			{ get: { parameters: Array<{ name: string; schema: { enum?: string[] } }> } }
		>;
		const preview = paths['/images/{filename}'].get.parameters.find(
			(parameter) => parameter.name === 'preview'
		);
		expect(preview?.schema.enum?.toSorted()).toEqual(Object.keys(REVIEW_IMAGE_PRESETS).toSorted());
	});
	it('has an implementation for every documented operation, and nothing undocumented', async () => {
		expect(await getImplementedOperations()).toEqual(getDocumentedOperations());
	});

	it('keeps the generated TypeScript types in sync with openapi/v1.yaml', async () => {
		const expected = await renderApiTypes();
		const actual = await readFile(API_TYPES_PATH, 'utf8');
		expect(actual, 'Run `bun run api:types` after changing openapi/v1.yaml').toBe(expected);
	});

	it.each([
		['statistics', 'ReviewStatistics'],
		['review-metadata', 'ReviewMetadata']
	] as const)(
		'keeps the shared native %s fixture compatible with the contract',
		async (name, schema) => {
			const fixture = await readFile(
				`mobile/ios/Tests/EnStorStarkModelTests/Fixtures/${name}.json`,
				'utf8'
			);
			const validate = getSchemaValidator(schema);
			const data = JSON.parse(fixture);
			expect(validate(data), JSON.stringify(validate.errors)).toBe(true);
			if (name === 'review-metadata') {
				expect(data.limits.imageMaxPixels).toBe(MAX_REVIEW_IMAGE_PIXELS);
			}
		}
	);

	it('compiles every component schema', () => {
		const schemas = (openApiDocument.components as { schemas: Record<string, unknown> }).schemas;
		for (const name of Object.keys(schemas)) {
			expect(() => getSchemaValidator(name as ApiSchemaName), name).not.toThrow();
		}
	});
});
