import { buildTestUser } from '../../support/testUser';
import { createUserViaApi, loginViaApi, updateProfileViaApi, visitAsUser, userIdFromSession } from '../../support/api';

const SHORT_BIO = 'Short bio';
const LONG_BIO = 'Long bio text '.repeat(10).trim();

const HEADER_VIEWPORTS = [
	{ name: 'desktop', width: 1440, height: 900 },
	{ name: 'tablet', width: 768, height: 1024 },
];

const getTopOffset = (selector) => cy.get(selector).then(($element) => $element[0].getBoundingClientRect().top);

const getHeaderOffsets = () =>
	getTopOffset('.profile-header .username').then((username) =>
		getTopOffset('.profile-action').then((action) => getTopOffset('.followers-data-wrapper').then((stats) => ({ username, action, stats }))),
	);

describe('profile view', () => {
	const user = buildTestUser();
	const otherUser = buildTestUser();

	let session;
	let ownProfilePath;
	let otherProfilePath;

	before(() => {
		createUserViaApi(user);

		createUserViaApi(otherUser).then((response) => {
			otherProfilePath = `/user/${response.body._id}`;
		});

		loginViaApi(user).then((loggedInSession) => {
			session = loggedInSession;
			ownProfilePath = `/user/${userIdFromSession(loggedInSession)}`;
		});
	});

	after(() => {
		cy.task('deleteTestUser', user.email);
		cy.task('deleteTestUser', otherUser.email);
	});

	it('shows Edit Profile and the add-post tile on your own profile', () => {
		visitAsUser(ownProfilePath, session);

		cy.contains('.profile-header .username', user.username).should('be.visible');
		cy.contains('.profile-action button', 'Edit Profile').should('be.visible');
		cy.get('.add-post-button').should('exist');
	});

	it('shows Follow and no add-post tile on another user profile', () => {
		visitAsUser(otherProfilePath, session);

		cy.contains('.profile-header .username', otherUser.username).should('be.visible');
		cy.contains('.profile-action button', 'Follow').should('be.visible');
		cy.get('.add-post-button').should('not.exist');
	});

	it('shows the desktop header and hides the tab bar above the mobile breakpoint', () => {
		cy.viewport(1440, 900);
		visitAsUser(ownProfilePath, session);

		cy.get('.header-wrapper').should('be.visible');
		cy.get('.mobile-top-bar').should('not.be.visible');
		cy.get('.tab-bar').should('not.be.visible');
	});

	it('shows the mobile top bar and tab bar at 390', () => {
		cy.viewport(390, 844);
		visitAsUser(ownProfilePath, session);

		cy.get('.mobile-top-bar').should('be.visible');
		cy.get('.tab-bar').should('be.visible');
		cy.get('.header-wrapper').should('not.be.visible');
	});

	HEADER_VIEWPORTS.forEach(({ name, width, height }) => {
		it(`keeps the username, action and stats in place whatever the bio length on ${name}`, () => {
			cy.viewport(width, height);

			updateProfileViaApi(session, userIdFromSession(session), { bio: '' });
			visitAsUser(ownProfilePath, session);
			cy.get('.profile-header').should('be.visible');
			cy.get('.profile-header .bio').should('not.exist');

			getHeaderOffsets().then((offsetsWithoutBio) => {
				[SHORT_BIO, LONG_BIO].forEach((bio) => {
					updateProfileViaApi(session, userIdFromSession(session), { bio });
					visitAsUser(ownProfilePath, session);
					cy.contains('.profile-header .bio', bio).should('be.visible');

					getHeaderOffsets().should('deep.equal', offsetsWithoutBio);
				});
			});
		});
	});
});
