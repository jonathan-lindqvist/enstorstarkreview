import db from '#lib/db/db.js';
import type { PushDevice } from '#lib/types/push-device.js';

export const pushDevices = db.collection<PushDevice>('push_devices');
