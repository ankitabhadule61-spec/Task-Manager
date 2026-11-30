# TaskFlow — Task Management Application

A full-stack task manager built on **Node.js · Express 5 · MongoDB (Mongoose) · Socket.IO** with a framework-free, ES-module frontend. Same stack as the original project, rebuilt into a complete product.

## Features

| Area | What you get |
| --- | --- |
| **Views** | Overview dashboard, drag-and-drop Kanban board, grouped/sortable list, month calendar |
| **Tasks** | Status (to do / in progress / review / done), priority, due date, reminders, tags, subtasks with progress, notes, estimates |
| **Smart lists** | All, Today, Upcoming, Overdue, Completed, Archive |
| **Projects** | Colours & icons, share with teammates by email, assign tasks to members |
| **Collaboration** | Comments, activity log, in-app notifications, **real-time updates** (Socket.IO, per-user rooms) |
| **Automation** | Recurring tasks (daily / weekdays / weekly / monthly / yearly) spawn their next occurrence when completed; background scheduler sends reminder + overdue notifications |
| **Time tracking** | Start/stop timer per task (one running timer per user), totals on the dashboard |
| **Productivity** | Command palette (`Ctrl/⌘ K`), keyboard shortcuts, bulk actions, duplicate, archive, search & filters, CSV/JSON export, JSON import |
| **Analytics** | Completion rate, 14-day chart, streak, workload by priority/project, top tags |
| **Accounts** | Register / login, account lock-out after repeated failures, password reset, change password (invalidates old tokens), profile & preferences |
| **UI** | Light / dark / auto theme, responsive layout, accessible controls, toasts, undo-friendly optimistic updates |
| **Security** | JWT auth on REST *and* sockets, bcrypt, validation, NoSQL-operator stripping, security headers + CSP, rate limiting, CORS allow-list |

## Quick start

```bash
npm install
# MongoDB must be running. Easiest: docker compose up -d   (or use MongoDB Atlas, see .env)
npm run seed     # optional demo data: demo@taskflow.dev / Demo@1234  (+ teammate@taskflow.dev, same password)
npm start        # http://localhost:5000
```

Use `npm run dev` for auto-restart while developing and `npm test` to run the test-suite.

## Configuration (`.env`)

A ready-to-run `.env` is included; `.env.example` documents every variable. **Generate a new `JWT_SECRET` before deploying** (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`).

| Variable | Purpose |
| --- | --- |
| `PORT`, `APP_URL` | Port and public URL (used in reset links) |
| `MONGO_URI` | Local MongoDB or Atlas connection string |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | Token signing |
| `BCRYPT_ROUNDS`, `MAX_LOGIN_ATTEMPTS`, `LOCK_TIME_MINUTES` | Password hashing & lock-out |
| `CLIENT_ORIGIN` | Comma-separated CORS allow-list (empty = same-origin only) |
| `TRUST_PROXY` | Set `1` behind Nginx / Render / Railway |
| `RATE_LIMIT_*`, `AUTH_RATE_LIMIT_MAX` | API and login throttling |
| `SCHEDULER_INTERVAL_MS` | How often reminders / overdue checks run |
| `EXPOSE_RESET_LINK` | Dev only: show the password-reset link on screen & in the console (no email service is wired up) |

## Project layout

```
server.js            starts HTTP + Socket.IO + scheduler
app.js               Express app (middleware, routes, static frontend)
config/              env parsing, DB connection + legacy-data migration
models/              User, Task, Project, Notification
routes/              auth, tasks, projects, notifications, stats
services/            access control, recurrence, stats, notify, realtime, scheduler
middleware/          auth, validation, errors, rate-limit, security
public/              index.html (app), login/register/reset pages, css/, js/ (views, components, store)
scripts/seed.js      demo data
tests/               node:test suite
```

## API (all under `/api`, JWT `Authorization: Bearer …`)

- `POST /auth/register · /auth/login · /auth/forgot-password · /auth/reset-password · /auth/change-password`, `GET|PATCH /auth/me`
- `GET /tasks` (filters: `status, priority, tag, project, assignee, due, dueFrom, dueTo, search, sort, order, page, limit, archived`), `POST /tasks`, `GET|PUT|PATCH|DELETE /tasks/:id`
- `POST /tasks/:id/duplicate · /comments · /timer/start · /timer/stop`, `DELETE /tasks/:id/comments/:cid`
- `POST /tasks/bulk`, `GET /tasks/export?format=csv|json`, `POST /tasks/import`
- `GET|POST /projects`, `PUT|DELETE /projects/:id`, `POST|DELETE /projects/:id/members`
- `GET /notifications`, `POST /notifications/read-all`, `POST /notifications/:id/read`, `DELETE /notifications`
- `GET /stats`, `GET /health`

Tasks created by the original version (only `completed`) are migrated automatically on first start.

## Shortcuts

`N` new task · `/` search · `Ctrl/⌘ K` palette · `1–4` Overview/Board/List/Calendar · `Esc` close.
