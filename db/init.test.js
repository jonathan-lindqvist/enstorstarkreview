import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'bun:test';
import { runInNewContext } from 'node:vm';
import { password as passwords } from 'bun';
import { ObjectId } from 'mongodb';
import { parse } from 'yaml';
import { PASSWORD_MIN_LENGTH } from '../src/lib/server/login/policy.js';

const initialize = (scripts, initialUsers = []) => {
	const indexes = [];
	const users = [...initialUsers];
	const database = {
		getSiblingDB(name) {
			assert.equal(name, 'enstorstark');
			return database;
		},
		bars: {
			createIndex(key, options) {
				indexes.push({ collection: 'bars', key, options });
			}
		},
		map_geocodes: {
			createIndex(key, options) {
				indexes.push({ collection: 'map_geocodes', key, options });
			}
		},
		users: {
			insertMany(documents) {
				users.push(...documents);
			}
		}
	};
	const context = { db: database, ObjectId };
	for (const script of scripts) {
		runInNewContext(readFileSync(new URL(script, import.meta.url), 'utf8'), context);
	}
	return JSON.parse(JSON.stringify({ indexes, users }));
};

test('shared initialization creates indexes without inserting application users', () => {
	const { indexes, users } = initialize(['./init.js']);
	assert.deepEqual(users, []);
	assert.deepEqual(indexes, [
		{
			collection: 'bars',
			key: { slug: 1 },
			options: { unique: true, name: 'unique_bar_slug' }
		},
		{
			collection: 'bars',
			key: { image: 1 },
			options: { name: 'bar_image_lookup' }
		},
		{
			collection: 'map_geocodes',
			key: { addressKey: 1 },
			options: { unique: true, name: 'unique_map_geocode_address' }
		}
	]);
});

test('shared initialization preserves existing application users when repeated', () => {
	const existingUsers = [{ _id: 'existing-user', username: 'reviewer', password: 'existing-hash' }];
	const { users } = initialize(['./init.js', './init.js'], existingUsers);
	assert.deepEqual(users, existingUsers);
});

test('development initialization retains both demo logins', async () => {
	const { users } = initialize(['./init.js', './seed-dev-users.js']);
	assert.deepEqual(
		users.map((user) => user.username),
		['dj', 'test']
	);
	for (const [username, password] of [
		['dj', 'dj-demo-password'],
		['test', 'test-dev-password']
	]) {
		const user = users.find((user) => user.username === username);
		assert.ok(ObjectId.isValid(user._id));
		assert.ok([...password].length >= PASSWORD_MIN_LENGTH, username);
		assert.equal(await passwords.verify(password, user.password), true, username);
	}
});

test('Compose selects user-free production and seeded development/CI database images', () => {
	for (const [filename, target, services] of [
		['docker-compose.yml', 'production', ['mongo']],
		['docker-compose.dev.yml', 'development', ['mongo']],
		// One database per Playwright shard.
		['docker-compose.ci.yml', 'development', ['mongo-1', 'mongo-2', 'mongo-3']]
	]) {
		const compose = parse(readFileSync(new URL(`../${filename}`, import.meta.url), 'utf8'));
		for (const service of services) {
			assert.equal(compose.services[service].build.context, './db', `${filename} ${service}`);
			assert.equal(compose.services[service].build.target, target, `${filename} ${service}`);
		}
	}
});

test('development account creation overrides inherited MongoDB settings', () => {
	const recipe = readFileSync(new URL('./Makefile', import.meta.url), 'utf8').match(
		/^prepare:\n\t(.+)/m
	)[1];
	const result = spawnSync('bash', ['-ec', 'bun() { printf "%s" "$MONGO_URI"; }\n' + recipe], {
		encoding: 'utf8',
		env: { ...process.env, MONGO_URI: 'mongodb://unintended.invalid/enstorstark' }
	});
	assert.equal(result.status, 0);
	assert.equal(result.stdout, 'mongodb://127.0.0.1:27017/enstorstark?directConnection=true');
});
