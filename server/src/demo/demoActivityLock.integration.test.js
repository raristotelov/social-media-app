const constants = require('../config/constants');
const DemoActivityLockModel = require('../models/demoActivityLockModel');
const { acquireDemoActivityLock, releaseDemoActivityLock } = require('./demoActivityLock');
const { startDatabase, stopDatabase } = require('./demoTestSupport');

const SERVER_START_TIMEOUT_MS = 10 * 60 * 1000;
const TEST_TIMEOUT_MS = 60 * 1000;
const NOW = new Date('2026-11-03T12:00:00.000Z');
const LOCK_ID = 'demo-activity';

jest.setTimeout(TEST_TIMEOUT_MS);

const afterLease = (date) => new Date(date.getTime() + constants.DEMO_ACTIVITY_LOCK_LEASE_MS);

describe('demoActivityLock', () => {
	let mongoServer;

	beforeAll(async () => {
		mongoServer = await startDatabase();
		await DemoActivityLockModel.init();
	}, SERVER_START_TIMEOUT_MS);

	afterAll(async () => {
		await stopDatabase(mongoServer);
	});

	beforeEach(async () => {
		await DemoActivityLockModel.deleteMany({});
	});

	describe('acquireDemoActivityLock', () => {
		it('returns the end of the lease and creates the lock when none exists', async () => {
			const lockedUntil = await acquireDemoActivityLock(NOW);

			expect(lockedUntil).toEqual(afterLease(NOW));
			expect(await DemoActivityLockModel.countDocuments({})).toBe(1);
			expect((await DemoActivityLockModel.findById(LOCK_ID)).lockedUntil).toEqual(lockedUntil);
		});

		it('returns null while another holder has a live lease', async () => {
			await acquireDemoActivityLock(NOW);

			const second = await acquireDemoActivityLock(new Date(NOW.getTime() + 1000));

			expect(second).toBeNull();
		});

		it('leaves the first holder lease untouched when it refuses a second', async () => {
			const first = await acquireDemoActivityLock(NOW);

			await acquireDemoActivityLock(new Date(NOW.getTime() + 1000));

			expect((await DemoActivityLockModel.findById(LOCK_ID)).lockedUntil).toEqual(first);
		});

		it('refuses just before the lease runs out', async () => {
			const first = await acquireDemoActivityLock(NOW);

			const second = await acquireDemoActivityLock(new Date(first.getTime() - 1));

			expect(second).toBeNull();
		});

		it('acquires once the lease time has been reached', async () => {
			const first = await acquireDemoActivityLock(NOW);

			const second = await acquireDemoActivityLock(first);

			expect(second).toEqual(afterLease(first));
			expect(await DemoActivityLockModel.countDocuments({})).toBe(1);
		});

		it('acquires after the lease time has passed', async () => {
			await acquireDemoActivityLock(NOW);

			const later = new Date(NOW.getTime() + constants.DEMO_ACTIVITY_LOCK_LEASE_MS + 1000);
			const second = await acquireDemoActivityLock(later);

			expect(second).toEqual(afterLease(later));
		});

		it('lets exactly one of two concurrent acquires win when no lock exists', async () => {
			const results = await Promise.all([acquireDemoActivityLock(NOW), acquireDemoActivityLock(NOW)]);

			expect(results.filter(Boolean)).toHaveLength(1);
			expect(results.filter((result) => result === null)).toHaveLength(1);
		});

		it('lets exactly one of several concurrent acquires win when the lease has expired', async () => {
			await DemoActivityLockModel.create({ _id: LOCK_ID, lockedUntil: new Date(0) });

			const results = await Promise.all(Array.from({ length: 5 }, () => acquireDemoActivityLock(NOW)));

			expect(results.filter(Boolean)).toHaveLength(1);
			expect(results.filter((result) => result === null)).toHaveLength(4);
		});

		it('defaults to the current time when none is passed', async () => {
			const before = Date.now();
			const lockedUntil = await acquireDemoActivityLock();

			expect(lockedUntil.getTime()).toBeGreaterThanOrEqual(before + constants.DEMO_ACTIVITY_LOCK_LEASE_MS);
		});
	});

	describe('releaseDemoActivityLock', () => {
		it('frees the lock so the next acquire succeeds', async () => {
			const lockedUntil = await acquireDemoActivityLock(NOW);

			await releaseDemoActivityLock(lockedUntil);

			expect(await acquireDemoActivityLock(new Date(NOW.getTime() + 1000))).not.toBeNull();
		});

		it('does not free a newer holder when given a stale lease', async () => {
			const staleLease = await acquireDemoActivityLock(NOW);
			const later = new Date(NOW.getTime() + constants.DEMO_ACTIVITY_LOCK_LEASE_MS + 1000);
			const newerLease = await acquireDemoActivityLock(later);

			await releaseDemoActivityLock(staleLease);

			expect((await DemoActivityLockModel.findById(LOCK_ID)).lockedUntil).toEqual(newerLease);
			expect(await acquireDemoActivityLock(new Date(later.getTime() + 1000))).toBeNull();
		});

		it('does nothing when there is no lock', async () => {
			await releaseDemoActivityLock(afterLease(NOW));

			expect(await DemoActivityLockModel.countDocuments({})).toBe(0);
		});
	});
});
