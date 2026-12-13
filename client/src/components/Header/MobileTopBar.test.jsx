import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter } from 'react-router';

import LoggedInUserContext from '../../contexts/LoggedInUserContext';
import NotFoundContext from '../../contexts/NotFoundContext';
import ToastContext from '../../contexts/ToastContext';
import { dragDown, fireTransitionEnd, installBottomSheetEnvironment, restoreBottomSheetEnvironment } from '../../testUtils/bottomSheet';

import { getUsersProfileData } from '../../services/userService';

import MobileTopBar from './MobileTopBar';

vi.mock('../../services/userService');

const loggedInUser = { _id: 'user1', username: 'johndoe', following: [] };

const renderTopBarAt = (path, user = loggedInUser, isNotFound = false) =>
	render(
		<LoggedInUserContext.Provider value={{ loggedInUser: user }}>
			<NotFoundContext.Provider value={{ isNotFound, setIsNotFound: vi.fn() }}>
				<MemoryRouter initialEntries={[path]}>
					<MobileTopBar logoutHandler={vi.fn()} />
				</MemoryRouter>
			</NotFoundContext.Provider>
		</LoggedInUserContext.Provider>,
	);

let user;

describe('MobileTopBar', () => {
	beforeEach(() => {
		user = userEvent.setup();
	});

	describe('on the profile posts view', () => {
		it.each([['/user/user2/posts'], ['/user/user2/posts/'], ['/user/user1/posts']])(
			'renders nothing at %s, because the Posts bar replaces it',
			(path) => {
				const { container } = renderTopBarAt(path);

				expect(container).toBeEmptyDOMElement();
			},
		);

		it('renders nothing for a guest either', () => {
			const { container } = renderTopBarAt('/user/user2/posts', null);

			expect(container).toBeEmptyDOMElement();
		});

		it('hides the logo', () => {
			renderTopBarAt('/user/user2/posts');

			expect(screen.queryByRole('link')).not.toBeInTheDocument();
		});
	});

	describe('on the popular posts view', () => {
		it.each([['/popular-posts/posts'], ['/popular-posts/posts/']])('renders nothing at %s, because the Posts bar replaces it', (path) => {
			const { container } = renderTopBarAt(path);

			expect(container).toBeEmptyDOMElement();
		});

		it('renders nothing for a guest either', () => {
			const { container } = renderTopBarAt('/popular-posts/posts', null);

			expect(container).toBeEmptyDOMElement();
		});

		it('still renders the top bar on the popular grid', () => {
			renderTopBarAt('/popular-posts', null);

			expect(screen.getByRole('link')).toHaveAttribute('href', '/');
		});

		it.each([['/popular-posts/postsx'], ['/popular-posts/posts/extra'], ['/other/posts']])('still renders the top bar at %s', (path) => {
			renderTopBarAt(path);

			expect(screen.getByRole('link')).toHaveAttribute('href', '/');
		});
	});

	describe('elsewhere', () => {
		it.each([['/user-feed'], ['/popular-posts'], ['/user/user2'], ['/user/user1']])('renders the top bar at %s', (path) => {
			renderTopBarAt(path);

			expect(screen.getByRole('link')).toHaveAttribute('href', '/');
		});

		it('offers search on the feed', () => {
			renderTopBarAt('/user-feed');

			expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument();
		});

		it('offers the account menu on your own profile grid', () => {
			renderTopBarAt('/user/user1');

			expect(screen.getByRole('button', { name: 'Account menu' })).toBeInTheDocument();
		});
	});

	describe('while mobile search is open', () => {
		const createVisualViewport = ({ height = 500, offsetTop = 0 } = {}) => {
			const target = new EventTarget();

			return {
				height,
				offsetTop,
				addEventListener: vi.fn((...args) => target.addEventListener(...args)),
				removeEventListener: vi.fn((...args) => target.removeEventListener(...args)),
				dispatch: (type) => target.dispatchEvent(new Event(type)),
			};
		};

		const setVisualViewport = (value) => {
			Object.defineProperty(window, 'visualViewport', { configurable: true, writable: true, value });
		};

		const installMatchMedia = (initialMatches) => {
			const listeners = new Set();
			const mediaQueryList = {
				matches: initialMatches,
				addEventListener: vi.fn((type, listener) => listeners.add(listener)),
				removeEventListener: vi.fn((type, listener) => listeners.delete(listener)),
			};

			window.matchMedia = vi.fn().mockReturnValue(mediaQueryList);

			return {
				setMatches: (matches) => {
					mediaQueryList.matches = matches;
					act(() => listeners.forEach((listener) => listener()));
				},
			};
		};

		const setPageScrollTop = (value) => {
			Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value });
		};

		const setLayoutHeight = (value) => {
			Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value });
		};

		const renderTopBarWithLinks = (path) =>
			render(
				<LoggedInUserContext.Provider value={{ loggedInUser }}>
					<NotFoundContext.Provider value={{ isNotFound: false, setIsNotFound: vi.fn() }}>
						<MemoryRouter initialEntries={[path]}>
							<MobileTopBar logoutHandler={vi.fn()} />

							<Link to='/log-in'>Go to log in</Link>

							<Link to='/popular-posts/posts'>Go to posts view</Link>
						</MemoryRouter>
					</NotFoundContext.Provider>
				</LoggedInUserContext.Provider>,
			);

		const openSearch = async () => {
			const rendered = renderTopBarAt('/user-feed');

			await user.click(screen.getByRole('button', { name: 'Search' }));

			return { ...rendered, searchLayer: rendered.container.querySelector('.mobile-top-bar-searching') };
		};

		const originalMatchMedia = window.matchMedia;
		const originalScrollTo = window.scrollTo;
		const originalScrollY = Object.getOwnPropertyDescriptor(window, 'scrollY');

		beforeEach(() => {
			window.scrollTo = vi.fn();
			setPageScrollTop(120);
			setLayoutHeight(800);
		});

		afterEach(() => {
			document.body.removeAttribute('style');
			delete window.visualViewport;
			delete document.documentElement.clientHeight;
			window.matchMedia = originalMatchMedia;
			window.scrollTo = originalScrollTo;
			Object.defineProperty(window, 'scrollY', originalScrollY);
		});

		describe('page scroll lock', () => {
			const presetBodyStyle = () => {
				document.body.style.position = 'relative';
				document.body.style.top = '5px';
				document.body.style.width = '50%';
			};

			const expectPresetBodyStyle = () => {
				expect(document.body.style.position).toBe('relative');
				expect(document.body.style.top).toBe('5px');
				expect(document.body.style.width).toBe('50%');
			};

			it('pins the body in place at the current scroll position', async () => {
				await openSearch();

				expect(document.body.style.position).toBe('fixed');
				expect(document.body.style.top).toBe('-120px');
				expect(document.body.style.width).toBe('100%');
			});

			it('does not touch the page root overflow', async () => {
				await openSearch();

				expect(document.documentElement.style.overflow).toBe('');
			});

			it('does not lock the page before search is opened', () => {
				renderTopBarAt('/user-feed');

				expect(document.body.style.position).toBe('');
			});

			it('does not scroll the window before search is opened', () => {
				renderTopBarAt('/user-feed');

				expect(window.scrollTo).not.toHaveBeenCalled();
			});

			it('puts the previous inline body styles back when Cancel is pressed', async () => {
				presetBodyStyle();
				await openSearch();

				await user.click(screen.getByRole('button', { name: 'Cancel' }));

				expectPresetBodyStyle();
			});

			it('leaves the body inline styles unset again when there were none before', async () => {
				await openSearch();

				await user.click(screen.getByRole('button', { name: 'Cancel' }));

				expect(document.body.style.position).toBe('');
				expect(document.body.style.top).toBe('');
				expect(document.body.style.width).toBe('');
			});

			it('puts the previous inline body styles back when unmounted while searching', async () => {
				presetBodyStyle();
				const { unmount } = await openSearch();

				unmount();

				expectPresetBodyStyle();
			});

			it('scrolls the window back to the saved position when Cancel is pressed', async () => {
				await openSearch();

				await user.click(screen.getByRole('button', { name: 'Cancel' }));

				expect(window.scrollTo).toHaveBeenCalledWith(0, 120);
			});

			it('scrolls the window back to the saved position when unmounted while searching', async () => {
				const { unmount } = await openSearch();

				unmount();

				expect(window.scrollTo).toHaveBeenCalledWith(0, 120);
			});

			it('saves the scroll position at the moment search opens, not at render time', async () => {
				renderTopBarAt('/user-feed');
				setPageScrollTop(340);

				await user.click(screen.getByRole('button', { name: 'Search' }));
				await user.click(screen.getByRole('button', { name: 'Cancel' }));

				expect(window.scrollTo).toHaveBeenCalledWith(0, 340);
			});

			it('pins the body again when search is reopened', async () => {
				await openSearch();
				await user.click(screen.getByRole('button', { name: 'Cancel' }));

				await user.click(screen.getByRole('button', { name: 'Search' }));

				expect(document.body.style.position).toBe('fixed');
			});
		});

		describe('field focus', () => {
			it('focuses the search field when it opens', async () => {
				await openSearch();

				expect(screen.getByPlaceholderText('Search')).toHaveFocus();
			});
		});

		describe('with a visual viewport', () => {
			it('sets the visible area top on the search layer', async () => {
				setVisualViewport(createVisualViewport({ height: 480, offsetTop: 36 }));

				const { searchLayer } = await openSearch();

				expect(searchLayer.style.getPropertyValue('--visible-area-top')).toBe('36px');
			});

			it('sets how much of the layout is hidden below the visible area', async () => {
				setVisualViewport(createVisualViewport({ height: 480, offsetTop: 36 }));

				const { searchLayer } = await openSearch();

				expect(searchLayer.style.getPropertyValue('--hidden-below-visible-area')).toBe('284px');
			});

			it('no longer sets a visible area height variable', async () => {
				setVisualViewport(createVisualViewport({ height: 480, offsetTop: 36 }));

				const { searchLayer } = await openSearch();

				expect(searchLayer.style.getPropertyValue('--visible-area-height')).toBe('');
			});

			it('never reports a negative hidden-below value', async () => {
				setVisualViewport(createVisualViewport({ height: 900, offsetTop: 0 }));

				const { searchLayer } = await openSearch();

				expect(searchLayer.style.getPropertyValue('--hidden-below-visible-area')).toBe('0px');
			});

			it('marks the keyboard as open when the visible area is shorter than the layout', async () => {
				setVisualViewport(createVisualViewport({ height: 480 }));

				const { searchLayer } = await openSearch();

				expect(searchLayer).toHaveAttribute('data-keyboard-open', 'true');
			});

			it('marks the keyboard as closed when the visible area is as tall as the layout', async () => {
				setVisualViewport(createVisualViewport({ height: 800 }));

				const { searchLayer } = await openSearch();

				expect(searchLayer).toHaveAttribute('data-keyboard-open', 'false');
			});

			it('listens for resize and scroll while search is open', async () => {
				const visualViewport = createVisualViewport();
				setVisualViewport(visualViewport);

				await openSearch();

				expect(visualViewport.addEventListener).toHaveBeenCalledWith('resize', expect.any(Function));
				expect(visualViewport.addEventListener).toHaveBeenCalledWith('scroll', expect.any(Function));
			});

			it('does not listen before search is opened', () => {
				const visualViewport = createVisualViewport();
				setVisualViewport(visualViewport);

				renderTopBarAt('/user-feed');

				expect(visualViewport.addEventListener).not.toHaveBeenCalled();
			});

			it('follows the visible area when the keyboard opens', async () => {
				const visualViewport = createVisualViewport({ height: 800 });
				setVisualViewport(visualViewport);
				const { searchLayer } = await openSearch();

				visualViewport.height = 320;
				act(() => visualViewport.dispatch('resize'));

				expect(searchLayer.style.getPropertyValue('--hidden-below-visible-area')).toBe('480px');
				expect(searchLayer).toHaveAttribute('data-keyboard-open', 'true');
			});

			it('follows the visible area when the keyboard closes', async () => {
				const visualViewport = createVisualViewport({ height: 320 });
				setVisualViewport(visualViewport);
				const { searchLayer } = await openSearch();

				visualViewport.height = 800;
				act(() => visualViewport.dispatch('resize'));

				expect(searchLayer.style.getPropertyValue('--hidden-below-visible-area')).toBe('0px');
				expect(searchLayer).toHaveAttribute('data-keyboard-open', 'false');
			});

			it('follows the visible area when the browser bar moves the viewport', async () => {
				const visualViewport = createVisualViewport({ offsetTop: 0 });
				setVisualViewport(visualViewport);
				const { searchLayer } = await openSearch();

				visualViewport.offsetTop = 64;
				act(() => visualViewport.dispatch('scroll'));

				expect(searchLayer.style.getPropertyValue('--visible-area-top')).toBe('64px');
				expect(searchLayer.style.getPropertyValue('--hidden-below-visible-area')).toBe('236px');
			});

			it('removes the same listeners it added when Cancel is pressed', async () => {
				const visualViewport = createVisualViewport();
				setVisualViewport(visualViewport);
				await openSearch();

				await user.click(screen.getByRole('button', { name: 'Cancel' }));

				const [, addedResizeListener] = visualViewport.addEventListener.mock.calls.find(([type]) => type === 'resize');
				const [, addedScrollListener] = visualViewport.addEventListener.mock.calls.find(([type]) => type === 'scroll');

				expect(visualViewport.removeEventListener).toHaveBeenCalledWith('resize', addedResizeListener);
				expect(visualViewport.removeEventListener).toHaveBeenCalledWith('scroll', addedScrollListener);
			});

			it('removes the listeners when unmounted while searching', async () => {
				const visualViewport = createVisualViewport();
				setVisualViewport(visualViewport);
				const { unmount } = await openSearch();

				unmount();

				expect(visualViewport.removeEventListener).toHaveBeenCalledTimes(2);
			});
		});

		describe('without a visual viewport', () => {
			beforeEach(() => {
				setVisualViewport(undefined);
			});

			it('still opens the search field and pins the body', async () => {
				await openSearch();

				expect(screen.getByPlaceholderText('Search')).toBeInTheDocument();
				expect(document.body.style.position).toBe('fixed');
			});

			it('sets no visible area variables or keyboard flag', async () => {
				const { searchLayer } = await openSearch();

				expect(searchLayer.style.getPropertyValue('--visible-area-top')).toBe('');
				expect(searchLayer.style.getPropertyValue('--hidden-below-visible-area')).toBe('');
				expect(searchLayer).not.toHaveAttribute('data-keyboard-open');
			});

			it('closes with Cancel and restores the page', async () => {
				await openSearch();

				await user.click(screen.getByRole('button', { name: 'Cancel' }));

				expect(screen.queryByPlaceholderText('Search')).not.toBeInTheDocument();
				expect(document.body.style.position).toBe('');
				expect(window.scrollTo).toHaveBeenCalledWith(0, 120);
			});

			it('unmounts while searching without throwing', async () => {
				const { unmount } = await openSearch();

				expect(() => unmount()).not.toThrow();
			});
		});

		describe('when the viewport grows to tablet width', () => {
			it('stays open while the tablet media query does not match', async () => {
				installMatchMedia(false);

				await openSearch();

				expect(screen.getByPlaceholderText('Search')).toBeInTheDocument();
			});

			it('asks about the min-width 600px media query', async () => {
				installMatchMedia(false);

				await openSearch();

				expect(window.matchMedia).toHaveBeenCalledWith('(min-width: 600px)');
			});

			it('closes when the media query starts matching', async () => {
				const mediaQuery = installMatchMedia(false);
				await openSearch();

				mediaQuery.setMatches(true);

				expect(screen.queryByPlaceholderText('Search')).not.toBeInTheDocument();
			});

			it('releases the body lock when the media query starts matching', async () => {
				const mediaQuery = installMatchMedia(false);
				await openSearch();

				mediaQuery.setMatches(true);

				expect(document.body.style.position).toBe('');
				expect(document.body.style.top).toBe('');
				expect(document.body.style.width).toBe('');
			});

			it('scrolls back to the saved position when the media query starts matching', async () => {
				const mediaQuery = installMatchMedia(false);
				await openSearch();

				mediaQuery.setMatches(true);

				expect(window.scrollTo).toHaveBeenCalledWith(0, 120);
			});

			it('clears the typed search word when it closes', async () => {
				getUsersProfileData.mockResolvedValue([]);
				const mediaQuery = installMatchMedia(false);
				await openSearch();
				await user.type(screen.getByPlaceholderText('Search'), 'jo');

				mediaQuery.setMatches(true);
				mediaQuery.setMatches(false);
				await user.click(screen.getByRole('button', { name: 'Search' }));

				expect(screen.getByPlaceholderText('Search')).toHaveValue('');
			});
		});

		describe('when the route changes while searching', () => {
			const startSearchingOnFeed = async () => {
				const rendered = renderTopBarWithLinks('/user-feed');

				await user.click(screen.getByRole('button', { name: 'Search' }));

				return rendered;
			};

			it('stays open while the route does not change', async () => {
				await startSearchingOnFeed();

				expect(screen.getByPlaceholderText('Search')).toBeInTheDocument();
			});

			it('closes when navigating to another page that has a top bar', async () => {
				await startSearchingOnFeed();

				await user.click(screen.getByRole('link', { name: 'Go to log in' }));

				expect(screen.queryByPlaceholderText('Search')).not.toBeInTheDocument();
				expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument();
			});

			it('releases the body lock when navigating to another page that has a top bar', async () => {
				await startSearchingOnFeed();

				await user.click(screen.getByRole('link', { name: 'Go to log in' }));

				expect(document.body.style.position).toBe('');
				expect(window.scrollTo).toHaveBeenCalledWith(0, 120);
			});

			it('releases the body lock when navigating to a posts view where the bar renders nothing', async () => {
				const { container } = await startSearchingOnFeed();

				await user.click(screen.getByRole('link', { name: 'Go to posts view' }));

				expect(container.querySelector('.mobile-top-bar-slot')).not.toBeInTheDocument();
				expect(document.body.style.position).toBe('');
				expect(document.body.style.top).toBe('');
				expect(document.body.style.width).toBe('');
				expect(window.scrollTo).toHaveBeenCalledWith(0, 120);
			});

			it('stays open when search is opened on the new route', async () => {
				renderTopBarWithLinks('/user-feed');
				await user.click(screen.getByRole('link', { name: 'Go to log in' }));

				await user.click(screen.getByRole('button', { name: 'Search' }));

				expect(screen.getByPlaceholderText('Search')).toBeInTheDocument();
			});
		});
	});

	describe('while a 404 page is showing', () => {
		it.each([['/some/unknown/path'], ['/user/missing'], ['/user/missing/posts'], ['/user/missing/posts/']])('offers search at %s', (path) => {
			renderTopBarAt(path, loggedInUser, true);

			expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument();
		});

		it('offers search to a guest too', () => {
			renderTopBarAt('/user/missing', null, true);

			expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument();
		});

		it('is not hidden on a profile posts path', () => {
			renderTopBarAt('/user/missing/posts', loggedInUser, true);

			expect(screen.getByRole('link')).toHaveAttribute('href', '/');
		});

		it('offers no search on someone else profile when no 404 is showing', () => {
			renderTopBarAt('/user/user2', loggedInUser, false);

			expect(screen.queryByRole('button', { name: 'Search' })).not.toBeInTheDocument();
		});

		it('opens the search field from the Search action', async () => {
			renderTopBarAt('/some/unknown/path', loggedInUser, true);

			await user.click(screen.getByRole('button', { name: 'Search' }));

			expect(screen.getByPlaceholderText('Search')).toBeInTheDocument();
		});
	});

	describe('Change password', () => {
		const renderOwnProfileTopBar = () =>
			render(
				<LoggedInUserContext.Provider value={{ loggedInUser }}>
					<NotFoundContext.Provider value={{ isNotFound: false, setIsNotFound: vi.fn() }}>
						<ToastContext.Provider value={{ showToast: vi.fn(), dismissToast: vi.fn() }}>
							<MemoryRouter initialEntries={['/user/user1']}>
								<MobileTopBar logoutHandler={vi.fn()} />
							</MemoryRouter>
						</ToastContext.Provider>
					</NotFoundContext.Provider>
				</LoggedInUserContext.Provider>,
			);

		it('opens the Change Password popup from the account menu sheet and closes the sheet', async () => {
			renderOwnProfileTopBar();

			await user.click(screen.getByRole('button', { name: 'Account menu' }));
			await user.click(screen.getByRole('button', { name: 'Change password' }));

			expect(screen.getByRole('heading', { name: 'Change Password' })).toBeInTheDocument();
			expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument();
		});

		it('closes the popup again with Cancel', async () => {
			renderOwnProfileTopBar();

			await user.click(screen.getByRole('button', { name: 'Account menu' }));
			await user.click(screen.getByRole('button', { name: 'Change password' }));
			await user.click(screen.getByRole('button', { name: 'Cancel' }));

			expect(screen.queryByRole('heading', { name: 'Change Password' })).not.toBeInTheDocument();
		});
	});

	describe('the account menu sheet', () => {
		const openMenu = async () => {
			const rendered = renderTopBarAt('/user/user1');

			await user.click(screen.getByRole('button', { name: 'Account menu' }));

			return {
				...rendered,
				sheet: rendered.container.querySelector('.account-menu'),
				handle: rendered.container.querySelector('.bottom-sheet-handle'),
			};
		};

		beforeEach(() => {
			installBottomSheetEnvironment();
		});

		afterEach(() => {
			restoreBottomSheetEnvironment();
		});

		it('shows the drag handle when opened', async () => {
			const { sheet, handle } = await openMenu();

			expect(sheet).toContainElement(handle);
		});

		it('shows no handle while the menu is closed', () => {
			const { container } = renderTopBarAt('/user/user1');

			expect(container.querySelector('.bottom-sheet-handle')).not.toBeInTheDocument();
		});

		it('closes after the handle is dragged down past 25% and the sheet has slid out', async () => {
			const { sheet, handle } = await openMenu();

			dragDown(handle, 120);

			expect(sheet).toBeInTheDocument();
			expect(screen.getByRole('button', { name: 'Account menu' })).toHaveAttribute('aria-expanded', 'true');

			fireTransitionEnd(sheet);

			expect(sheet).not.toBeInTheDocument();
			expect(screen.getByRole('button', { name: 'Account menu' })).toHaveAttribute('aria-expanded', 'false');
		});

		it('stays open when released short of 25%', async () => {
			const { sheet, handle } = await openMenu();

			dragDown(handle, 40);
			fireTransitionEnd(sheet);

			expect(sheet).toBeInTheDocument();
			expect(screen.getByRole('button', { name: 'Account menu' })).toHaveAttribute('aria-expanded', 'true');
		});

		it('stays open when the drag starts on a row', async () => {
			const { sheet } = await openMenu();

			dragDown(screen.getByRole('button', { name: 'Log out' }), 300);
			fireTransitionEnd(sheet);

			expect(sheet).toBeInTheDocument();
		});

		it('closes when the Account menu button is clicked while the sheet is open', async () => {
			const { sheet } = await openMenu();

			await user.click(screen.getByRole('button', { name: 'Account menu' }));

			expect(screen.getByRole('button', { name: 'Account menu' })).toHaveAttribute('aria-expanded', 'false');
			expect(sheet).not.toBeInTheDocument();
		});

		it('opens again when the Account menu button is clicked a second time after closing', async () => {
			await openMenu();

			await user.click(screen.getByRole('button', { name: 'Account menu' }));
			await user.click(screen.getByRole('button', { name: 'Account menu' }));

			expect(screen.getByRole('button', { name: 'Account menu' })).toHaveAttribute('aria-expanded', 'true');
			expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument();
		});

		it('still closes when something outside the button and the sheet is pressed', async () => {
			await openMenu();

			await user.click(document.body);

			expect(screen.getByRole('button', { name: 'Account menu' })).toHaveAttribute('aria-expanded', 'false');
		});

		it('can be opened again after being swiped closed', async () => {
			const { sheet, handle } = await openMenu();

			dragDown(handle, 120);
			fireTransitionEnd(sheet);
			await user.click(screen.getByRole('button', { name: 'Account menu' }));

			expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument();
		});
	});
});
