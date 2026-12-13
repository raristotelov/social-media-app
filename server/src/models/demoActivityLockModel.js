const mongoose = require('mongoose');

const DemoActivityLockSchema = new mongoose.Schema({
	_id: {
		type: String,
		required: true,
	},
	lockedUntil: {
		type: Date,
		required: true,
	},
});

const model = mongoose.model('DemoActivityLock', DemoActivityLockSchema);
module.exports = model;
