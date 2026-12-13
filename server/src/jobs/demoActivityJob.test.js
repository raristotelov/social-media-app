jest.mock('../demo/demoActivity', () => ({
	runDemoActivity: jest.fn(),
}));

jest.mock('../demo/demoActivityLock', () => ({
	acquireDemoActivityLock: jest.fn(),
	releaseDemoActivityLock: jest.fn(),
}));

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const SIXTY_MINUTES_MS = 60 * 60 * 1000;
const LOCKED_UNTIL = new Date('2026-11-03T13:00:00.000Z');

const flushPromises = async () => {
	for (let turn = 0; turn < 5; turn += 1) {
		await Promise.resolve();
	}
};

describe('demoActivityJob', () => {
	let consoleLogSpy;
	let consoleErrorSpy;
	let runDemoActivity;
	let acquireDemoActivityLock;
	let releaseDemoActivityLock;
	let constants;
	let triggerDemoActivity;
	let startDemoActivityJob;

	beforeEach(() => {
		jest.isolateModules(() => {
			({ runDemoActivity } = require('../demo/demoActivity'));
			({ acquireDemoActivityLock, releaseDemoActivityLock } = require('../demo/demoActivityLock'));
			constants = require('../config/constants');
			({ triggerDemoActivity, startDemoActivityJob } = require('./demoActivityJob'));
		});

		consoleLogSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
		consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
		runDemoActivity.mockResolvedValue({ hoursRun: 0 });
		acquireDemoActivityLock.mockResolvedValue(LOCKED_UNTIL);
		releaseDemoActivityLock.mockResolvedValue(undefined);
	});

	afterEach(() => {
		consoleLogSpy.mockRestore();
		consoleErrorSpy.mockRestore();
	});

	it('runs the demo activity once per trigger', async () => {
		await triggerDemoActivity();

		expect(runDemoActivity).toHaveBeenCalledTimes(1);
	});

	it('logs how many hours it caught up when it ran any', async () => {
		runDemoActivity.mockResolvedValue({ hoursRun: 3 });

		await triggerDemoActivity();

		expect(consoleLogSpy).toHaveBeenCalledWith('Demo activity caught up 3 hours.');
	});

	it('stays quiet when no hour was due', async () => {
		await triggerDemoActivity();

		expect(consoleLogSpy).not.toHaveBeenCalled();
	});

	it('does not start a second run while one is still in progress', async () => {
		let finishRun;

		runDemoActivity.mockReturnValueOnce(
			new Promise((resolve) => {
				finishRun = resolve;
			}),
		);

		const firstRun = triggerDemoActivity();

		await triggerDemoActivity();
		await triggerDemoActivity();

		expect(runDemoActivity).toHaveBeenCalledTimes(1);

		finishRun({ hoursRun: 0 });
		await firstRun;
	});

	it('runs again once the previous run has finished', async () => {
		await triggerDemoActivity();
		await triggerDemoActivity();

		expect(runDemoActivity).toHaveBeenCalledTimes(2);
	});

	it('catches an error, logs it and does not throw', async () => {
		const error = new Error('db down');

		runDemoActivity.mockRejectedValue(error);

		await expect(triggerDemoActivity()).resolves.toBeUndefined();
		expect(consoleErrorSpy).toHaveBeenCalledWith('Could not run demo activity', error);
	});

	it('can run again after a run that failed', async () => {
		runDemoActivity.mockRejectedValueOnce(new Error('db down')).mockResolvedValueOnce({ hoursRun: 1 });

		await triggerDemoActivity();
		await triggerDemoActivity();

		expect(runDemoActivity).toHaveBeenCalledTimes(2);
		expect(consoleLogSpy).toHaveBeenCalledWith('Demo activity caught up 1 hours.');
	});

	it('answers a trigger made during a failing run without starting another', async () => {
		let failRun;

		runDemoActivity.mockReturnValueOnce(
			new Promise((resolve, reject) => {
				failRun = reject;
			}),
		);

		const firstRun = triggerDemoActivity();

		await triggerDemoActivity();
		failRun(new Error('boom'));
		await firstRun;

		expect(runDemoActivity).toHaveBeenCalledTimes(1);
		expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
	});

	describe('startDemoActivityJob', () => {
		let timer;

		beforeEach(() => {
			jest.useFakeTimers();
		});

		afterEach(() => {
			clearInterval(timer);
			jest.useRealTimers();
		});

		it('runs the demo activity straight away on start', async () => {
			timer = startDemoActivityJob();
			await flushPromises();

			expect(runDemoActivity).toHaveBeenCalledTimes(1);
		});

		it('runs again after each 15-minute interval', async () => {
			timer = startDemoActivityJob();
			await flushPromises();

			jest.advanceTimersByTime(FIFTEEN_MINUTES_MS);
			await flushPromises();
			jest.advanceTimersByTime(FIFTEEN_MINUTES_MS);
			await flushPromises();

			expect(runDemoActivity).toHaveBeenCalledTimes(3);
		});

		it('does not run again before the interval is up', async () => {
			timer = startDemoActivityJob();
			await flushPromises();

			jest.advanceTimersByTime(FIFTEEN_MINUTES_MS - 1);
			await flushPromises();

			expect(runDemoActivity).toHaveBeenCalledTimes(1);
		});

		it('takes its interval from the configured constant', () => {
			const setIntervalSpy = jest.spyOn(global, 'setInterval');

			timer = startDemoActivityJob();

			expect(setIntervalSpy).toHaveBeenCalledWith(expect.any(Function), constants.DEMO_ACTIVITY_JOB_INTERVAL_MS);

			setIntervalSpy.mockRestore();
		});

		it('configures the interval as 15 minutes', () => {
			expect(constants.DEMO_ACTIVITY_JOB_INTERVAL_MS).toBe(FIFTEEN_MINUTES_MS);
		});

		it('does not keep the process alive just for the timer', () => {
			timer = startDemoActivityJob();

			expect(timer.hasRef()).toBe(false);
		});

		it('stops running once the returned timer is cleared', async () => {
			timer = startDemoActivityJob();
			await flushPromises();

			clearInterval(timer);
			jest.advanceTimersByTime(FIFTEEN_MINUTES_MS * 3);
			await flushPromises();

			expect(runDemoActivity).toHaveBeenCalledTimes(1);
		});

		it('skips a tick while the previous run is still in progress', async () => {
			let finishRun;

			runDemoActivity.mockReturnValueOnce(
				new Promise((resolve) => {
					finishRun = resolve;
				}),
			);

			timer = startDemoActivityJob();
			await flushPromises();

			jest.advanceTimersByTime(FIFTEEN_MINUTES_MS);
			await flushPromises();

			expect(runDemoActivity).toHaveBeenCalledTimes(1);

			finishRun({ hoursRun: 0 });
			await flushPromises();
		});

		it('runs again on the next tick once the slow run has finished', async () => {
			let finishRun;

			runDemoActivity.mockReturnValueOnce(
				new Promise((resolve) => {
					finishRun = resolve;
				}),
			);

			timer = startDemoActivityJob();
			await flushPromises();
			finishRun({ hoursRun: 0 });
			await flushPromises();

			jest.advanceTimersByTime(FIFTEEN_MINUTES_MS);
			await flushPromises();

			expect(runDemoActivity).toHaveBeenCalledTimes(2);
		});

		it('keeps ticking after a run that failed, once the back-off is over', async () => {
			runDemoActivity.mockRejectedValueOnce(new Error('db down')).mockResolvedValue({ hoursRun: 2 });

			timer = startDemoActivityJob();
			await flushPromises();

			jest.advanceTimersByTime(SIXTY_MINUTES_MS);
			await flushPromises();
			jest.advanceTimersByTime(FIFTEEN_MINUTES_MS);
			await flushPromises();

			expect(runDemoActivity).toHaveBeenCalledTimes(3);
			expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
			expect(consoleLogSpy).toHaveBeenCalledWith('Demo activity caught up 2 hours.');
		});

		it('does not throw when the first run fails', async () => {
			runDemoActivity.mockRejectedValue(new Error('db down'));

			expect(() => {
				timer = startDemoActivityJob();
			}).not.toThrow();
			await flushPromises();

			expect(consoleErrorSpy).toHaveBeenCalledWith('Could not run demo activity', expect.any(Error));
		});
	});

	describe('lock', () => {
		it('does not run the demo activity when another holder has the lock', async () => {
			acquireDemoActivityLock.mockResolvedValue(null);

			await triggerDemoActivity();

			expect(runDemoActivity).not.toHaveBeenCalled();
		});

		it('does not release or log anything when it did not get the lock', async () => {
			acquireDemoActivityLock.mockResolvedValue(null);

			await triggerDemoActivity();

			expect(releaseDemoActivityLock).not.toHaveBeenCalled();
			expect(consoleErrorSpy).not.toHaveBeenCalled();
		});

		it('can run again after a trigger that did not get the lock', async () => {
			acquireDemoActivityLock.mockResolvedValueOnce(null);

			await triggerDemoActivity();
			await triggerDemoActivity();

			expect(runDemoActivity).toHaveBeenCalledTimes(1);
		});

		it('acquires the lock before running', async () => {
			await triggerDemoActivity();

			expect(acquireDemoActivityLock.mock.invocationCallOrder[0]).toBeLessThan(runDemoActivity.mock.invocationCallOrder[0]);
		});

		it('releases the acquired lease after a successful run', async () => {
			await triggerDemoActivity();

			expect(releaseDemoActivityLock).toHaveBeenCalledTimes(1);
			expect(releaseDemoActivityLock).toHaveBeenCalledWith(LOCKED_UNTIL);
		});

		it('releases the acquired lease after a failed run', async () => {
			runDemoActivity.mockRejectedValue(new Error('db down'));

			await triggerDemoActivity();

			expect(releaseDemoActivityLock).toHaveBeenCalledTimes(1);
			expect(releaseDemoActivityLock).toHaveBeenCalledWith(LOCKED_UNTIL);
		});

		it('releases only after the run has finished', async () => {
			await triggerDemoActivity();

			expect(runDemoActivity.mock.invocationCallOrder[0]).toBeLessThan(releaseDemoActivityLock.mock.invocationCallOrder[0]);
		});

		it('logs a failed release without throwing', async () => {
			const error = new Error('release failed');

			releaseDemoActivityLock.mockRejectedValue(error);

			await expect(triggerDemoActivity()).resolves.toBeUndefined();
			expect(consoleErrorSpy).toHaveBeenCalledWith('Could not release the demo activity lock', error);
		});

		it('does not treat a failed release as a failed run', async () => {
			releaseDemoActivityLock.mockRejectedValue(new Error('release failed'));

			await triggerDemoActivity();

			expect(consoleErrorSpy).not.toHaveBeenCalledWith('Could not run demo activity', expect.anything());
		});

		it('runs again after a failed release', async () => {
			releaseDemoActivityLock.mockRejectedValueOnce(new Error('release failed'));

			await triggerDemoActivity();
			await triggerDemoActivity();

			expect(runDemoActivity).toHaveBeenCalledTimes(2);
		});

		it('logs an acquire failure as a failed run and does not run or release', async () => {
			const error = new Error('db down');

			acquireDemoActivityLock.mockRejectedValue(error);

			await expect(triggerDemoActivity()).resolves.toBeUndefined();

			expect(consoleErrorSpy).toHaveBeenCalledWith('Could not run demo activity', error);
			expect(runDemoActivity).not.toHaveBeenCalled();
			expect(releaseDemoActivityLock).not.toHaveBeenCalled();
		});

		it('can run again after an acquire failure', async () => {
			acquireDemoActivityLock.mockRejectedValueOnce(new Error('db down'));

			await triggerDemoActivity();
			await triggerDemoActivity();

			expect(runDemoActivity).toHaveBeenCalledTimes(1);
		});
	});

	describe('back-off after a failed run', () => {
		let timer;

		beforeEach(() => {
			jest.useFakeTimers();
		});

		afterEach(() => {
			clearInterval(timer);
			jest.useRealTimers();
		});

		const advanceBy = async (milliseconds) => {
			jest.advanceTimersByTime(milliseconds);
			await flushPromises();
		};

		it('configures the retry delay as 60 minutes', () => {
			expect(constants.DEMO_ACTIVITY_RETRY_DELAY_MS).toBe(SIXTY_MINUTES_MS);
		});

		it('skips the timer ticks for the next 60 minutes after a failed run', async () => {
			runDemoActivity.mockRejectedValueOnce(new Error('db down'));

			timer = startDemoActivityJob();
			await flushPromises();
			await advanceBy(FIFTEEN_MINUTES_MS);
			await advanceBy(FIFTEEN_MINUTES_MS);
			await advanceBy(FIFTEEN_MINUTES_MS);

			expect(runDemoActivity).toHaveBeenCalledTimes(1);
		});

		it('runs on the tick 60 minutes after the failed run', async () => {
			runDemoActivity.mockRejectedValueOnce(new Error('db down'));

			timer = startDemoActivityJob();
			await flushPromises();
			await advanceBy(SIXTY_MINUTES_MS);

			expect(runDemoActivity).toHaveBeenCalledTimes(2);
		});

		it('keeps ticking every 15 minutes after the back-off has ended', async () => {
			runDemoActivity.mockRejectedValueOnce(new Error('db down'));

			timer = startDemoActivityJob();
			await flushPromises();
			await advanceBy(SIXTY_MINUTES_MS);
			await advanceBy(FIFTEEN_MINUTES_MS);

			expect(runDemoActivity).toHaveBeenCalledTimes(3);
		});

		it('backs off after a failed acquire as well', async () => {
			acquireDemoActivityLock.mockRejectedValueOnce(new Error('db down'));

			timer = startDemoActivityJob();
			await flushPromises();
			await advanceBy(FIFTEEN_MINUTES_MS * 3);

			expect(acquireDemoActivityLock).toHaveBeenCalledTimes(1);
		});

		it('does not back off when another holder has the lock', async () => {
			acquireDemoActivityLock.mockResolvedValueOnce(null);

			timer = startDemoActivityJob();
			await flushPromises();
			await advanceBy(FIFTEEN_MINUTES_MS);

			expect(runDemoActivity).toHaveBeenCalledTimes(1);
		});

		it('does not back off after a failed lock release', async () => {
			releaseDemoActivityLock.mockRejectedValueOnce(new Error('release failed'));

			timer = startDemoActivityJob();
			await flushPromises();
			await advanceBy(FIFTEEN_MINUTES_MS);

			expect(runDemoActivity).toHaveBeenCalledTimes(2);
		});

		it('still runs a direct trigger during the back-off', async () => {
			runDemoActivity.mockRejectedValueOnce(new Error('db down'));

			timer = startDemoActivityJob();
			await flushPromises();
			await triggerDemoActivity();

			expect(runDemoActivity).toHaveBeenCalledTimes(2);
		});

		it('clears the back-off when a direct trigger succeeds', async () => {
			runDemoActivity.mockRejectedValueOnce(new Error('db down'));

			timer = startDemoActivityJob();
			await flushPromises();
			await triggerDemoActivity();
			await advanceBy(FIFTEEN_MINUTES_MS);

			expect(runDemoActivity).toHaveBeenCalledTimes(3);
		});

		it('keeps the back-off when a direct trigger fails too', async () => {
			runDemoActivity.mockRejectedValue(new Error('db down'));

			timer = startDemoActivityJob();
			await flushPromises();
			await advanceBy(FIFTEEN_MINUTES_MS);
			await triggerDemoActivity();
			await advanceBy(FIFTEEN_MINUTES_MS);

			expect(runDemoActivity).toHaveBeenCalledTimes(2);
		});

		it('extends the back-off from a later failure', async () => {
			runDemoActivity.mockRejectedValue(new Error('db down'));

			timer = startDemoActivityJob();
			await flushPromises();
			await advanceBy(SIXTY_MINUTES_MS);
			await advanceBy(FIFTEEN_MINUTES_MS * 3);

			expect(runDemoActivity).toHaveBeenCalledTimes(2);
		});
	});
});
