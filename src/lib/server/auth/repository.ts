import db from '#lib/db/db.js';
import { users, type User } from '#lib/db/users.js';

export interface SessionDocument {
	_id: string;
	user_id: User['_id'];
	created_at?: Date;
	expires_at: Date;
}

type SessionWithUser = SessionDocument & { user: Pick<User, '_id' | 'username'> };
const sessions = db.collection<SessionDocument>('sessions');

export const insertSession = (row: Required<SessionDocument>) => sessions.insertOne(row);

export const deleteSession = (key: string) => sessions.deleteOne({ _id: key });

export const findSession = (key: string) =>
	sessions
		.aggregate<SessionWithUser>([
			{ $match: { _id: key } },
			{
				$lookup: {
					from: users.collectionName,
					localField: 'user_id',
					foreignField: '_id',
					pipeline: [{ $project: { username: 1 } }],
					as: 'user'
				}
			},
			{ $unwind: '$user' }
		])
		.next();

// A logout or expiry can win the race. Never recreate the row or move its deadline backward.
export const extendSession = (key: string, createdAt: Date, now: Date, expiresAt: Date) =>
	sessions.findOneAndUpdate(
		{ _id: key, created_at: createdAt, expires_at: { $gt: now } },
		{ $max: { expires_at: expiresAt } },
		{ projection: { expires_at: 1 }, returnDocument: 'after' }
	);
