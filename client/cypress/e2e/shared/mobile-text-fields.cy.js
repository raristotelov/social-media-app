import { buildTestUser } from '../../support/testUser';
import { createUserViaApi, loginViaApi, visitAsUser, userIdFromSession, uploadPostViaApi } from '../../support/api';

const MOBILE_WIDTH = 390;
const MOBILE_HEIGHT = 844;
const MIN_FONT_SIZE = 16;

const TEXT_FIELD_SELECTOR =
	'input:not([type="file"]):not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]), textarea';

const expectFieldsAtLeastMinimumFontSize = () => {
	cy.get(TEXT_FIELD_SELECTOR)
		.filter(':visible')
		.should('have.length.at.least', 1)
		.each(($field) => {
			const label = $field.attr('id') || $field.attr('placeholder') || $field.attr('class');

			expect(parseFloat($field.css('font-size')), `font size of ${label}`).to.be.at.least(MIN_FONT_SIZE);
		});
};

describe('text fields at the mobile width', () => {
	const user = buildTestUser();

	let session;
	let profilePath;

	before(() => {
		createUserViaApi(user);

		loginViaApi(user).then((loggedInSession) => {
			session = loggedInSession;
			profilePath = `/user/${userIdFromSession(loggedInSession)}`;
		});

		cy.then(() => uploadPostViaApi(session, 'text field size post'));
	});

	after(() => {
		cy.task('deleteTestUser', user.email);
	});

	beforeEach(() => {
		cy.viewport(MOBILE_WIDTH, MOBILE_HEIGHT);
	});

	describe('font size of at least 16px, so iPhone Safari never zooms in on focus', () => {
		it('on the log-in fields', () => {
			cy.visit('/log-in');

			expectFieldsAtLeastMinimumFontSize();
		});

		it('on the sign-up fields', () => {
			cy.visit('/sign-up');

			expectFieldsAtLeastMinimumFontSize();
		});

		it('on the mobile search field', () => {
			visitAsUser('/user-feed', session);

			cy.get('.mobile-top-bar-action[aria-label="Search"]').click();

			cy.get('.mobile-search-field')
				.should('be.visible')
				.and(($field) => {
					expect(parseFloat($field.css('font-size'))).to.be.at.least(MIN_FONT_SIZE);
				});
		});

		it('on the mobile search field for a guest', () => {
			cy.visit('/log-in');

			cy.get('.mobile-top-bar-action[aria-label="Search"]').click();

			cy.get('.mobile-search-field')
				.should('be.visible')
				.and(($field) => {
					expect(parseFloat($field.css('font-size'))).to.be.at.least(MIN_FONT_SIZE);
				});
		});

		it('on the change password fields', () => {
			visitAsUser(profilePath, session);

			cy.get('.mobile-top-bar-action[aria-label="Account menu"]').click();
			cy.contains('.account-menu-sheet .account-menu-row', 'Change password').click();
			cy.contains('.popup-title', 'Change Password').should('be.visible');

			expectFieldsAtLeastMinimumFontSize();
		});

		it('on the edit profile fields', () => {
			visitAsUser(profilePath, session);

			cy.contains('.profile-action button', 'Edit Profile').click();
			cy.contains('.popup-title', 'Edit Profile').should('be.visible');

			expectFieldsAtLeastMinimumFontSize();
		});

		it('on the new post caption field', () => {
			visitAsUser(profilePath, session);

			cy.get('.add-post-button').click();
			cy.contains('.create-popup [role="tab"][aria-selected="true"]', 'Post').should('be.visible');

			cy.get('#add-image-post-form textarea.caption-input')
				.should('be.visible')
				.and(($field) => {
					expect(parseFloat($field.css('font-size'))).to.be.at.least(MIN_FONT_SIZE);
				});
		});

		it('on the edit caption field', () => {
			visitAsUser(profilePath, session);

			cy.get('.profile-post').first().find('.post-actions-button').click();
			cy.contains('.post-actions-menu button', 'Edit').click();
			cy.contains('.popup-title', 'Edit Picture').should('be.visible');

			cy.get('.popup-body textarea.caption-input')
				.should('be.visible')
				.and(($field) => {
					expect(parseFloat($field.css('font-size'))).to.be.at.least(MIN_FONT_SIZE);
				});
		});

		it('on the add comment field', () => {
			visitAsUser(`${profilePath}/posts`, session);

			cy.get('.user-post .add-comment-form-input')
				.should('be.visible')
				.and(($field) => {
					expect(parseFloat($field.css('font-size'))).to.be.at.least(MIN_FONT_SIZE);
				});
		});
	});

	describe('mobile search layer', () => {
		beforeEach(() => {
			visitAsUser('/user-feed', session);
		});

		const openSearch = () => cy.get('.mobile-top-bar-action[aria-label="Search"]').click({ scrollBehavior: false });

		const makePageScrollable = () => cy.get('body').invoke('css', 'min-height', '3000px');

		it('leaves the body unpinned before search is opened', () => {
			cy.get('body').should('not.have.css', 'position', 'fixed');
		});

		it('becomes a fixed layer and pins the body while open', () => {
			openSearch();

			cy.get('.mobile-top-bar-searching').should('have.css', 'position', 'fixed');
			cy.get('body').should('have.css', 'position', 'fixed');
		});

		it('pins the body at the scrolled position, so the page does not jump', () => {
			makePageScrollable();
			cy.scrollTo(0, 400);
			cy.window().its('scrollY').should('eq', 400);

			openSearch();

			cy.get('body').should('have.css', 'top', '-400px');
		});

		it('unpins the body when Cancel is pressed', () => {
			openSearch();
			cy.get('body').should('have.css', 'position', 'fixed');

			cy.get('.mobile-search-cancel').click();

			cy.get('.mobile-top-bar-searching').should('not.exist');
			cy.get('body').should('not.have.css', 'position', 'fixed');
		});

		it('returns to the same scroll position when Cancel is pressed', () => {
			makePageScrollable();
			cy.scrollTo(0, 400);
			cy.window().its('scrollY').should('eq', 400);
			openSearch();

			cy.get('.mobile-search-cancel').click();

			cy.window().its('scrollY').should('eq', 400);
		});

		it('closes search and unpins the body when the window grows to tablet width', () => {
			openSearch();
			cy.get('.mobile-top-bar-searching').should('exist');

			cy.viewport(800, MOBILE_HEIGHT);

			cy.get('.mobile-top-bar-searching').should('not.exist');
			cy.get('.mobile-search-field').should('not.exist');
			cy.get('body').should('not.have.css', 'position', 'fixed');
		});
	});
});
