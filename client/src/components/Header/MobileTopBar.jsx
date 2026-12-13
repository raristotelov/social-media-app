import { useContext, useState, useRef, useEffect } from 'react';
import { Link, useLocation } from 'react-router';

import LoggedInUserContext from '../../contexts/LoggedInUserContext';
import NotFoundContext from '../../contexts/NotFoundContext';
import NotificationsContext from '../../contexts/NotificationsContext';
import { TABLET_AND_UP_MEDIA_QUERY } from '../../constants/layout';
import useMediaQuery from '../../hooks/useMediaQuery';
import useUserSearch from '../../hooks/useUserSearch';

import Logo from '../Logo/Logo';
import AccountMenu from '../AccountMenu/AccountMenu';
import ChangePasswordPopup from '../ChangePasswordPopup/ChangePasswordPopup';
import NotificationsPopup from '../NotificationsPopup/NotificationsPopup';
import SearchResults from '../SearchResults/SearchResults';
import UnreadDot from '../UnreadDot/UnreadDot';
import MenuIcon from '../icons/Menu';
import SearchIcon from '../icons/Search';

import './MobileTopBar.css';

// Which trailing icon each screen gets, taken from the mobile frames: search on
// the feed, Popular and the auth pages, the account menu on your own profile, and
// nothing on someone else's profile.
const getTrailingAction = (pathname, loggedInUser) => {
	if (['/user-feed', '/popular-posts', '/log-in', '/sign-up'].includes(pathname)) {
		return 'search';
	}

	if (loggedInUser && pathname === `/user/${loggedInUser._id}`) {
		return 'menu';
	}

	return 'none';
};

const POSTS_VIEW_PATH_PATTERN = /^\/(?:user\/[^/]+|popular-posts)\/posts\/?$/;

const MobileTopBar = ({ logoutHandler }) => {
	const { loggedInUser } = useContext(LoggedInUserContext);
	const { isNotFound } = useContext(NotFoundContext);
	const { unreadCount } = useContext(NotificationsContext);
	const { pathname } = useLocation();
	const [isMenuOpen, setIsMenuOpen] = useState(false);
	const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
	const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
	const [isSearching, setIsSearching] = useState(false);
	const [searchOpenedOnPathname, setSearchOpenedOnPathname] = useState(null);
	const isTabletAndUp = useMediaQuery(TABLET_AND_UP_MEDIA_QUERY);

	const searchFieldRef = useRef(null);
	const searchLayerRef = useRef(null);
	const menuTriggerRef = useRef(null);

	useEffect(() => {
		if (!isSearching) {
			return undefined;
		}

		searchFieldRef.current?.focus();

		const bodyStyle = document.body.style;
		const pageScrollTop = window.scrollY;
		const previousBodyStyle = { position: bodyStyle.position, top: bodyStyle.top, width: bodyStyle.width };

		bodyStyle.position = 'fixed';
		bodyStyle.top = `-${pageScrollTop}px`;
		bodyStyle.width = '100%';

		const visualViewport = window.visualViewport;

		const fitSearchLayerToVisibleArea = () => {
			const layoutHeight = document.documentElement.clientHeight;
			const hiddenBelowVisibleArea = Math.max(0, layoutHeight - visualViewport.offsetTop - visualViewport.height);

			if (!searchLayerRef.current) {
				return;
			}

			searchLayerRef.current.style.setProperty('--visible-area-top', `${visualViewport.offsetTop}px`);
			searchLayerRef.current.style.setProperty('--hidden-below-visible-area', `${hiddenBelowVisibleArea}px`);
			searchLayerRef.current.dataset.keyboardOpen = String(visualViewport.height < layoutHeight);
		};

		if (visualViewport) {
			fitSearchLayerToVisibleArea();
			visualViewport.addEventListener('resize', fitSearchLayerToVisibleArea);
			visualViewport.addEventListener('scroll', fitSearchLayerToVisibleArea);
		}

		return () => {
			Object.assign(bodyStyle, previousBodyStyle);
			window.scrollTo(0, pageScrollTop);

			if (visualViewport) {
				visualViewport.removeEventListener('resize', fitSearchLayerToVisibleArea);
				visualViewport.removeEventListener('scroll', fitSearchLayerToVisibleArea);
			}
		};
	}, [isSearching]);

	const { searchWord, setSearchWord, results, isLoading, clearSearch } = useUserSearch();

	const trailingAction = isNotFound ? 'search' : getTrailingAction(pathname, loggedInUser);

	const openSearch = () => {
		setSearchOpenedOnPathname(pathname);
		setIsSearching(true);
	};

	const closeSearch = () => {
		setIsSearching(false);
		clearSearch();
	};

	if (isSearching && (isTabletAndUp || pathname !== searchOpenedOnPathname)) {
		closeSearch();
	}

	if (!isNotFound && POSTS_VIEW_PATH_PATTERN.test(pathname)) {
		return null;
	}

	if (isSearching) {
		return (
			<div className='mobile-top-bar-slot'>
				<div className='mobile-top-bar mobile-top-bar-searching' ref={searchLayerRef}>
					<div className='mobile-top-bar-row'>
						<input
							type='text'
							className='mobile-search-field'
							placeholder='Search'
							value={searchWord}
							onChange={(event) => setSearchWord(event.target.value)}
							ref={searchFieldRef}
						/>

						<button type='button' className='mobile-search-cancel' onClick={closeSearch}>
							Cancel
						</button>
					</div>

					{searchWord.trim().length >= 2 ? <SearchResults results={results} isLoading={isLoading} onResultClick={closeSearch} /> : null}
				</div>
			</div>
		);
	}

	return (
		<div className='mobile-top-bar-slot'>
			<div className='mobile-top-bar'>
				<div className='mobile-top-bar-row'>
					<Link to='/' className='mobile-top-bar-logo'>
						<Logo />
					</Link>

					{trailingAction === 'search' ? (
						<button type='button' className='mobile-top-bar-action' aria-label='Search' onClick={openSearch}>
							<SearchIcon iconColorProp='currentColor' />
						</button>
					) : null}

					{trailingAction === 'menu' ? (
						<button
							type='button'
							className='mobile-top-bar-action'
							aria-label='Account menu'
							aria-expanded={isMenuOpen}
							ref={menuTriggerRef}
							onClick={() => setIsMenuOpen((state) => !state)}
						>
							<MenuIcon iconColorProp='currentColor' />

							{unreadCount > 0 ? <UnreadDot className='mobile-top-bar-unread-dot' /> : null}
						</button>
					) : null}
				</div>

				<AccountMenu
					isOpen={isMenuOpen}
					onClose={() => setIsMenuOpen(false)}
					triggerRef={menuTriggerRef}
					logoutHandler={logoutHandler}
					onChangePasswordClick={() => setIsChangePasswordOpen(true)}
					onNotificationsClick={() => setIsNotificationsOpen(true)}
					className='account-menu-sheet'
					isBottomSheet
				/>

				{isChangePasswordOpen ? <ChangePasswordPopup onClose={() => setIsChangePasswordOpen(false)} /> : null}

				{isNotificationsOpen ? <NotificationsPopup onClose={() => setIsNotificationsOpen(false)} /> : null}
			</div>
		</div>
	);
};

export default MobileTopBar;
