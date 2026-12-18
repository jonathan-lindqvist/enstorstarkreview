import { apiHandler, readJsonBody } from '#lib/server/api/http.js';
import { pushDeviceResponse } from '#lib/server/api/push-devices.js';
import { admitPushDeviceIp, unregisterPushDevice } from '#lib/server/push/devices.js';
import { pushDeviceDependencies } from '#lib/server/push/production.js';
import { getRequestIp } from '#lib/server/request.js';

export const POST = apiHandler(async (event) => {
	const admission = await admitPushDeviceIp(getRequestIp(event), pushDeviceDependencies);
	if (!admission.ok) return pushDeviceResponse(admission);

	const body = await readJsonBody(event.request, 'PushDeviceRemoval');
	if (!body.ok) return body.response;

	return pushDeviceResponse(await unregisterPushDevice(body.value.token, pushDeviceDependencies));
});
