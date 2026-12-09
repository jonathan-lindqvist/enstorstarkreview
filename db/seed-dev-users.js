/* global db:writable, ObjectId */

db = db.getSiblingDB('enstorstark');

db.users.insertMany([
	{
		_id: new ObjectId(),
		username: 'dj',
		password:
			'$argon2id$v=19$m=19456,t=2,p=1$F6kyorig7tLx1HcRwfodAg$vCY4+kzGu5L3jBeQKQJmvlKPbQbLxKABrV4OsoLSRMg'
	},
	{
		_id: new ObjectId(),
		username: 'test',
		password:
			'$argon2id$v=19$m=19456,t=2,p=1$M2Y5K9Q7MnpJA5OaGbb08A$cS+psEvDsg0ZN8CUcKX4EJNFqDnVcHO1Xz39Rh+5J6U'
	}
]);
