#!/usr/bin/env bun

/**
 * Script to create users in the database
 *
 * Usage:
 *   bun run create-user username
 */

import { createInterface } from 'node:readline';
import { password as passwords } from 'bun';
import { MongoClient, ObjectId } from 'mongodb';
import {
	ARGON2_OPTIONS,
	USERNAME_MIN_LENGTH,
	USERNAME_MAX_LENGTH,
	PASSWORD_MIN_LENGTH,
	PASSWORD_MAX_LENGTH,
	getPasswordLengthError
} from '../src/lib/server/login/policy.js';

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017';

const passwordLengthMessages = {
	too_short: `Password must be at least ${PASSWORD_MIN_LENGTH} characters`,
	too_long: `Password must be at most ${PASSWORD_MAX_LENGTH} UTF-16 code units`
};

/** @param {string} username */
const validateUsername = (username) => {
	if (username.length < USERNAME_MIN_LENGTH || username.length > USERNAME_MAX_LENGTH) {
		return `Username must be between ${USERNAME_MIN_LENGTH} and ${USERNAME_MAX_LENGTH} characters`;
	}
	if (!/^[a-z0-9_-]+$/.test(username)) {
		return 'Username can only contain lowercase letters, numbers, hyphens, and underscores';
	}
	return null;
};

/** @param {boolean} fromStdin */
const readPassword = async (fromStdin) => {
	const { stdin, stderr } = process;
	if (fromStdin && stdin.isTTY) {
		console.error('--password-stdin kräver omdirigerad standardinmatning.');
		return null;
	}
	if (!fromStdin && (!stdin.isTTY || !stderr.isTTY)) {
		console.error('Använd en terminal eller ange --password-stdin.');
		return null;
	}

	// Terminal mode disables echo at the TTY. Leave output unset so readline cannot echo input.
	const reader = createInterface({
		input: stdin,
		terminal: !fromStdin,
		historySize: 0,
		crlfDelay: Infinity
	});
	try {
		/** @type {Promise<string | null>} */
		const password = new Promise((resolve, reject) => {
			reader.once('line', (line) => resolve(!fromStdin && stdin.readableEnded ? null : line));
			reader.once('close', () => resolve(null));
			reader.once('SIGINT', () => reader.close());
			reader.once('error', reject);
		});
		if (!fromStdin) stderr.write('Lösenord: ');
		return await password;
	} catch {
		console.error('Kunde inte läsa lösenordet.');
		return null;
	} finally {
		reader.close();
		if (!fromStdin) stderr.write('\n');
	}
};

/**
 * @param {string} username
 * @param {string} password
 */
async function createUser(username, password, { ifMissing = false } = {}) {
	let client;
	try {
		client = new MongoClient(MONGO_URI);
		await client.connect();
		console.log('✓ Connected to MongoDB');

		const db = client.db('enstorstark');
		const usersCollection = db.collection('users');

		// Check if user already exists
		const existingUser = await usersCollection.findOne({ username: username.toLowerCase() });
		if (existingUser) {
			if (ifMissing) {
				console.log('✓ User already exists:', username);
				return;
			}
			console.error('❌ User already exists:', username);
			process.exitCode = 1;
			return;
		}

		// Hash password
		console.log('🔐 Hashing password...');
		const hashedPassword = await passwords.hash(password, ARGON2_OPTIONS);

		// Create user
		const result = await usersCollection.insertOne({
			_id: new ObjectId(),
			username: username.toLowerCase(),
			password: hashedPassword
		});

		console.log('✓ User created successfully!');
		console.log('');
		console.log('User details:');
		console.log(`  Username: ${username.toLowerCase()}`);
		console.log(`  User ID: ${result.insertedId}`);
		console.log('');
		console.log('The user can now log in at /login');
	} catch (error) {
		console.error(
			'❌ Error creating user:',
			error instanceof Error ? error.message : 'Unknown error'
		);
		process.exitCode = 1;
	} finally {
		if (client) {
			await client.close();
			console.log('✓ Database connection closed');
		}
	}
}

const main = async () => {
	const args = process.argv.slice(2);
	const ifMissing = args.includes('--if-missing');
	const fromStdin = args.includes('--password-stdin');
	const positionalArgs = args.filter((arg) => arg !== '--if-missing' && arg !== '--password-stdin');
	const [username] = positionalArgs;

	if (positionalArgs.length !== 1) {
		console.error('Användning: bun run create-user [--if-missing] [--password-stdin] <username>');
		console.error('Exempel med dold inmatning: bun run create-user johan_2024');
		console.error(
			`Lösenord: minst ${PASSWORD_MIN_LENGTH} tecken och högst ${PASSWORD_MAX_LENGTH} UTF-16-kodenheter.`
		);
		process.exitCode = 1;
		return;
	}

	const usernameError = validateUsername(username);
	if (usernameError) {
		console.error('❌ Invalid username:', usernameError);
		process.exitCode = 1;
		return;
	}

	const password = await readPassword(fromStdin);
	if (password === null) {
		process.exitCode = 1;
		return;
	}

	const passwordError = getPasswordLengthError(password);
	if (passwordError) {
		console.error('❌ Invalid password:', passwordLengthMessages[passwordError]);
		process.exitCode = 1;
		return;
	}

	console.log('Creating user...');
	await createUser(username, password, { ifMissing });
};

await main();
