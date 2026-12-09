#!/usr/bin/env node

/**
 * Script to create users in the database
 *
 * Usage:
 *   node scripts/create-user.js username password
 */

import {
	ARGON2_OPTIONS,
	USERNAME_MIN_LENGTH,
	USERNAME_MAX_LENGTH,
	PASSWORD_MIN_LENGTH,
	PASSWORD_MAX_LENGTH
} from '../src/lib/server/login/policy.js';
import { MongoClient } from 'mongodb';
import { hash } from 'argon2';
import { ObjectId } from 'mongodb';

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017';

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

/** @param {string} password */
const validatePassword = (password) => {
	if (password.length > PASSWORD_MAX_LENGTH) {
		return `Password must be at most ${PASSWORD_MAX_LENGTH} UTF-16 code units`;
	}
	if ([...password].length < PASSWORD_MIN_LENGTH) {
		return `Password must be at least ${PASSWORD_MIN_LENGTH} characters`;
	}
	return null;
};

/**
 * @param {string} username
 * @param {string} password
 */
async function createUser(username, password, { ifMissing = false } = {}) {
	// Validate input
	const usernameError = validateUsername(username);
	if (usernameError) {
		console.error('❌ Invalid username:', usernameError);
		process.exit(1);
	}

	const passwordError = validatePassword(password);
	if (passwordError) {
		console.error('❌ Invalid password:', passwordError);
		process.exitCode = 1;
		return;
	}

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
			process.exit(1);
		}

		// Hash password
		console.log('🔐 Hashing password...');
		const hashedPassword = await hash(password, ARGON2_OPTIONS);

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
		process.exit(1);
	} finally {
		if (client) {
			await client.close();
			console.log('✓ Database connection closed');
		}
	}
}

// Get username and password from command line arguments
const args = process.argv.slice(2);
const ifMissing = args.includes('--if-missing');
const positionalArgs = args.filter((arg) => arg !== '--if-missing');

if (positionalArgs.length < 2) {
	console.log('Usage: node scripts/create-user.js [--if-missing] <username> <password>');
	console.log('');
	console.log('Set review_password to a generated password before running this example.');
	console.log('  node scripts/create-user.js johan_2024 "$review_password"');
	console.log('');
	console.log('Username requirements:');
	console.log(`  - Length: ${USERNAME_MIN_LENGTH}-${USERNAME_MAX_LENGTH} characters`);
	console.log('  - Allowed characters: lowercase letters, numbers, hyphens (-), underscores (_)');
	console.log('');
	console.log('Password requirements:');
	console.log(`  - Minimum: ${PASSWORD_MIN_LENGTH} characters`);
	console.log(`  - Maximum: ${PASSWORD_MAX_LENGTH} UTF-16 code units`);
	process.exit(1);
}

const username = positionalArgs[0];
const password = positionalArgs[1];

console.log('Creating user...');
console.log('');
await createUser(username, password, { ifMissing });
