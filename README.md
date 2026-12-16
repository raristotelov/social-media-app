# ShareSnap

A photo-sharing social app where you post photos, follow people, share 24-hour stories and see what's trending.

**Live demo:** [sharesnap.app](https://sharesnap.app), kept active around the clock by 500 simulated accounts. Click "Try the demo" for a ready-made account, no sign-up needed.

**Design:** every screen was designed in [Figma](https://www.figma.com/design/bDyuGKpRh2vP1DlElilDaw/Social-Media-App-Design) first: desktop, tablet and mobile, each in light and dark, built on shared components and colour tokens.

> The accounts and activity on the demo are simulated. Demo accounts are deleted after 24 hours, together with everything they created.

![ShareSnap on a tablet, laptop and phone: the Popular page, the feed and a story](docs/screenshots/hero.png)

## Features

- Feed of posts from people you follow, with infinite scroll
- Stories: 24-hour posts with a tray, viewer and seen state
- Likes and comments with replies, plus a list of who liked
- Popular page ranking posts by likes, comments and age
- Follow suggestions (mutual follows, popular, new), user search, notifications
- Profiles with post grid, edit profile, password change; responsive from 300px up, light and dark mode

## Tech stack

A React client talks to an Express API backed by MongoDB, with images stored on Cloudinary.

- **Client:** React 19, Vite, React Router, plain CSS; deployed on Vercel
- **Server:** Node.js, Express 5, Mongoose; deployed on Render
- **Database:** MongoDB Atlas
- **Images:** Cloudinary, uploaded through the server
- **Auth:** JWT in an httpOnly cookie, bcrypt
- **Tests:** Vitest + Testing Library, Jest (server), Cypress (end-to-end)

## Technical decisions

**Image uploads go through the server.** The first version uploaded straight from the browser to Cloudinary with an unsigned preset. That exposed the preset in the client bundle, left orphaned images when the post failed to save, and never checked the file. Now the browser resizes anything over 2048px, and the server checks the real file type from its first bytes (JPEG, PNG, WebP), enforces a 10 MB limit, uploads signed, and deletes the image if the save fails.

**Feed and Popular paginate differently.** The feed is ordered by time, so it uses a keyset cursor (`createdAt` + `_id`) that stays stable when new posts arrive. Popular ranks posts by likes plus double-weighted comments, divided by a power of their age, so scores change by the minute and a cursor would shift between pages. Instead, the first request fixes a snapshot time and later pages send it back along with the ids already shown.

**The demo stays alive.** A job runs every 15 minutes and posts, likes, comments and follows on behalf of 500 seeded accounts, backfilling missed hours after downtime and deleting posts older than 90 days. A lease lock in MongoDB stops two instances running it at once. "Try the demo" creates a real, temporary account, so every read hides visitors from everyone but themselves: search, feeds, Popular, follower lists, and counts. More in [docs/demo-content/overview.md](docs/demo-content/overview.md).

## Known limitations

- Notifications aren't pushed: the client polls every 60 seconds (paused while the tab is hidden), so one can arrive up to a minute late.
- CSRF protection relies on `sameSite: 'lax'` cookies with no CSRF tokens, which holds only while the client and the API share a site.

## Running locally

Requires Node 22.22+ or 24.15+, a MongoDB instance and a Cloudinary account.

```sh
# server
cd server
npm install
cp .env.example .env      # fill in MongoDB, JWT and Cloudinary settings
npm run migrate:up
npm run dev               # http://localhost:5000

# client
cd ../client
npm install
cp .env.example .env      # VITE_API_URL, defaults to http://localhost:5000
npm start                 # http://localhost:3000
```

A local install starts with an empty database.

Tests: `npm test` in `client/` or `server/`. Cypress (`npm run cypress:run` in `client/`) needs both the client and the server running.
