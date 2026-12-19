import { ObjectId } from 'mongodb';
import { describe, expect, it, vi } from 'vitest';
import { verifyLoginCredentials } from './credentials';
import { ARGON2_OPTIONS } from './policy.js';

const dependencies = () => ({
	findUser: vi.fn(),
	hash: vi.fn(),
	verify: vi.fn()
});
const user = { _id: new ObjectId(), username: 'editor', password: 'stored-hash' };
const validPassword = 'a'.repeat(15);

describe('login credentials', () => {
	it.each([
		['Editor', validPassword, 'invalid_username_format'],
		['editor', 'short', 'invalid_password_format'],
		[null, validPassword, 'invalid_username_format']
	])('rejects invalid input before lookup: %s', async (username, password, reason) => {
		const deps = dependencies();
		expect(await verifyLoginCredentials(username, password, deps)).toEqual({
			ok: false,
			reason,
			message: 'Ogiltigt användarnamn eller lösenord'
		});
		expect(deps.findUser).not.toHaveBeenCalled();
	});
	it.each(['a', '🍺'])(
		'rejects 14 password characters before credential work (%#)',
		async (character) => {
			const deps = dependencies();
			expect(await verifyLoginCredentials('editor', character.repeat(14), deps)).toMatchObject({
				ok: false,
				reason: 'invalid_password_format'
			});
			expect(deps.findUser).not.toHaveBeenCalled();
			expect(deps.hash).not.toHaveBeenCalled();
			expect(deps.verify).not.toHaveBeenCalled();
		}
	);
	it.each(['🍺'.repeat(64), `${'🍺'.repeat(127)}a`])(
		'verifies passwords within the UTF-16 limit exactly as received (%#)',
		async (password) => {
			const deps = dependencies();
			deps.findUser.mockResolvedValue(user);
			deps.verify.mockResolvedValue(true);

			expect(await verifyLoginCredentials('editor', password, deps)).toEqual({ ok: true, user });
			expect(deps.verify).toHaveBeenCalledExactlyOnceWith(password, user.password);
		}
	);
	it('rejects a password above the UTF-16 limit before lookup', async () => {
		const deps = dependencies();
		expect(await verifyLoginCredentials('editor', '🍺'.repeat(128), deps)).toMatchObject({
			ok: false,
			reason: 'invalid_password_format'
		});
		expect(deps.findUser).not.toHaveBeenCalled();
	});
	it('hashes unknown-user passwords with the same policy as user creation', async () => {
		const deps = dependencies();
		deps.findUser.mockResolvedValue(null);
		expect(await verifyLoginCredentials('editor', validPassword, deps)).toMatchObject({
			ok: false,
			reason: 'unknown_username',
			message: 'Fel användarnamn eller lösenord'
		});
		expect(deps.hash).toHaveBeenCalledWith(validPassword, ARGON2_OPTIONS);
		expect(deps.verify).not.toHaveBeenCalled();
	});
	it.each([false, true])('uses verification for existing users: %s', async (valid) => {
		const deps = dependencies();
		deps.findUser.mockResolvedValue(user);
		deps.verify.mockResolvedValue(valid);
		const result = await verifyLoginCredentials('editor', validPassword, deps);
		expect(result).toEqual(
			valid
				? { ok: true, user }
				: { ok: false, reason: 'password_mismatch', message: 'Fel användarnamn eller lösenord' }
		);
		expect(deps.verify).toHaveBeenCalledWith(validPassword, 'stored-hash');
		expect(deps.hash).not.toHaveBeenCalled();
	});
	it('accepts existing Argon2id hashes and rejects a changed password', async () => {
		// Generated with the previous argon2 0.41.1 implementation for this synthetic credential.
		const password = 'existing sample pass 🍺';
		const stored = {
			...user,
			password:
				'$argon2id$v=19$m=19456,t=2,p=1$+0DQJuX6//bohPFEjXMzIw$KE+8K/bKh/GorTGVRq8P2PGEoIa1x0ReijTV6yuT3z0'
		};
		const deps = {
			findUser: async () => stored,
			hash: Bun.password.hash,
			verify: Bun.password.verify
		};
		expect(await verifyLoginCredentials('editor', password, deps)).toEqual({
			ok: true,
			user: stored
		});
		expect(await verifyLoginCredentials('editor', password + ' ', deps)).toMatchObject({
			ok: false,
			reason: 'password_mismatch'
		});
	});

	it('preserves Argon2id costs, output size and independent salts for new passwords', async () => {
		const first = await Bun.password.hash(validPassword, ARGON2_OPTIONS);
		const second = await Bun.password.hash(validPassword, ARGON2_OPTIONS);
		expect(first).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]{43}$/);
		expect(second).not.toEqual(first);
		expect(await Bun.password.verify(validPassword, first)).toBe(true);
	});
	it('propagates infrastructure failures without misreporting invalid credentials', async () => {
		const deps = dependencies();
		deps.findUser.mockRejectedValue(new Error('database unavailable'));
		await expect(verifyLoginCredentials('editor', validPassword, deps)).rejects.toThrow(
			'database unavailable'
		);
	});
});
