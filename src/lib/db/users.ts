import type { ObjectId } from 'mongodb';
import db from './db';

export interface User {
	_id: ObjectId;
	username: string;
	password: string;
}

export const users = db.collection<User>('users');
