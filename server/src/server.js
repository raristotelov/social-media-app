require('dotenv').config({ quiet: true });
const config = require('./config/config');
const connectDb = require('./config/database');
const { getMissingSettings: getMissingCloudinarySettings } = require('./config/cloudinary');

const missingCloudinarySettings = getMissingCloudinarySettings();

if (missingCloudinarySettings.length) {
	console.error(`Server not started: missing Cloudinary settings ${missingCloudinarySettings.join(', ')}`);
	process.exit(1);
}

const app = require('./app');
const { startExpiredStoriesJob } = require('./jobs/expiredStoriesJob');
const { startDemoActivityJob } = require('./jobs/demoActivityJob');

connectDb()
	.then(() => {
		startExpiredStoriesJob();
		startDemoActivityJob();
	})
	.catch((error) => {
		console.error('Server stopped: could not connect to the database', error);
		process.exit(1);
	});

app.listen(config.port, console.log(`Server is running on port ${config.port}`));
