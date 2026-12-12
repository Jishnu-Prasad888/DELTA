# Accounts and hosting

Accounts are optional. Signed out, circuits and tutor chats are stored in your browser. Signed in, they're stored by the DELTA server in a SQLite file.

## Running it

| Command | What it does |
| --- | --- |
| `npm run dev` | Development: app on 5173, account server on 8788, AI proxy on 8787 |
| `npm run build && npm start` | Production: one server on 8788 serving the built app and the accounts API |

After signing in for the first time, DELTA offers to move the work saved in your browser into the account.

## Settings

| Env var | Default | Meaning |
| --- | --- | --- |
| `DELTA_PORT` | `8788` | Port. If you change it for development, update the `/api` proxy in `vite.config.ts`. |
| `DELTA_HOST` | `127.0.0.1` | Address to listen on. |
| `DELTA_DB` | `data/delta.db` | Database file. **Back this up.** |
| `DELTA_ALLOW_SIGNUP` | on | Set to `0` to stop new accounts being created. |
| `DELTA_SECURE_COOKIES` | off | Set to `1` when served over HTTPS. |

## Putting it on a network

- Put it behind a reverse proxy that provides HTTPS, set `DELTA_SECURE_COOKIES=1`, and make sure the proxy passes the original `Host` header (the server compares it with `Origin`).
- The sign-in rate limit is per connecting address, so behind a reverse proxy all users share it. Add rate limiting at the proxy for a public site.
- There is no password reset or email verification. To reset someone's access, delete their row from `users`; this also deletes their saved work.
- The AI tutor always uses the CLI proxy on **the visitor's own computer**. Each person runs it with the site allowed: `npm run ai-proxy -- --origins https://your.site`. Build with `VITE_AI_PROXY_URL` if the proxy lives elsewhere. Browsers may ask permission before a public site can reach a local address.

## How data is protected

- Passwords are hashed with scrypt and a per-user salt.
- Sessions are random tokens in `HttpOnly`, `SameSite=Strict` cookies, stored hashed, valid for 30 days.
- Every document query is scoped to the signed-in user, and changing requests from other origins are refused.

## Limits to know about

- Opening the same circuit in two tabs: the last save wins.
- Up to 500 circuits and 500 chats per account; 2 MB per save.
