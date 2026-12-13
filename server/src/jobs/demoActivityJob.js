const constants = require('../config/constants');
const { runDemoActivity } = require('../demo/demoActivity');
const { acquireDemoActivityLock, releaseDemoActivityLock } = require('../demo/demoActivityLock');

let isRunning = false;
let retryNotBefore = 0;

const triggerDemoActivity = async () => {
	if (isRunning) {
		return;
	}

	isRunning = true;

	let lockedUntil = null;

	try {
		lockedUntil = await acquireDemoActivityLock();

		if (!lockedUntil) {
			return;
		}

		const { hoursRun } = await runDemoActivity();

		retryNotBefore = 0;

		if (hoursRun > 0) {
			console.log(`Demo activity caught up ${hoursRun} hours.`);
		}
	} catch (error) {
		retryNotBefore = Date.now() + constants.DEMO_ACTIVITY_RETRY_DELAY_MS;
		console.error('Could not run demo activity', error);
	} finally {
		if (lockedUntil) {
			await releaseDemoActivityLock(lockedUntil).catch((error) => console.error('Could not release the demo activity lock', error));
		}

		isRunning = false;
	}
};

const runScheduledDemoActivity = () => {
	if (Date.now() < retryNotBefore) {
		return undefined;
	}

	return triggerDemoActivity();
};

const startDemoActivityJob = () => {
	triggerDemoActivity();

	const timer = setInterval(runScheduledDemoActivity, constants.DEMO_ACTIVITY_JOB_INTERVAL_MS);

	timer.unref();

	return timer;
};

module.exports = {
	triggerDemoActivity,
	startDemoActivityJob,
};
