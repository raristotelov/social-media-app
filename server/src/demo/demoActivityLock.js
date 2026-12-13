const constants = require('../config/constants');
const DemoActivityLockModel = require('../models/demoActivityLockModel');

const LOCK_ID = 'demo-activity';

const acquireDemoActivityLock = async (now = new Date()) => {
	const lockedUntil = new Date(now.getTime() + constants.DEMO_ACTIVITY_LOCK_LEASE_MS);

	try {
		await DemoActivityLockModel.findOneAndUpdate({ _id: LOCK_ID, lockedUntil: { $lte: now } }, { $set: { lockedUntil } }, { upsert: true });

		return lockedUntil;
	} catch (error) {
		if (error.code === constants.DUPLICATE_KEY_ERROR_CODE) {
			return null;
		}

		throw error;
	}
};

const releaseDemoActivityLock = (lockedUntil) =>
	DemoActivityLockModel.updateOne({ _id: LOCK_ID, lockedUntil }, { $set: { lockedUntil: new Date(0) } });

module.exports = {
	acquireDemoActivityLock,
	releaseDemoActivityLock,
};
