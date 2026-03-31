# Gaming Club System

Production-focused gaming club management system for PlayStation cafes and PC clubs.

## Workspace

- `apps/api`: Express API with PostgreSQL, JWT auth, activity logs, POS flows, and WebSocket broadcasts
- `apps/web`: React + Tailwind dashboard optimized for desktop operators and touchscreen POS usage
- `apps/desktop`: Tauri shell for packaging the web app as a desktop client
- `packages/shared`: Shared types and pricing helpers

## Project structure

- `apps/api/src/index.ts`: API bootstrap + WebSocket attachment
- `apps/api/src/router.ts`: route composition
- `apps/api/src/authRoutes.ts`: JWT login
- `apps/api/src/deviceRoutes.ts`: device list and create
- `apps/api/src/sessionRoutes.ts`: session timer lifecycle and completed-session POS feed
- `apps/api/src/posRoutes.ts`: products and checkout
- `apps/api/src/analyticsRoutes.ts`: dashboard summary and staff logs
- `apps/api/db/schema.sql`: PostgreSQL schema
- `apps/web/src/App.tsx`: login, dashboard shell, device board, POS panel, activity view
- `packages/shared/src/pricing.ts`: rate resolution and timer billing helpers
- `apps/desktop/src-tauri`: desktop wrapper

## Database schema summary

Primary tables:

- `users`: admin and staff accounts
- `pricing_profiles`: default day, night, and weekend pricing
- `devices`: PS4, PS5, and PC stations with status
- `sessions`: timer records with pause accounting, final charge, and paid flag
- `products`: POS inventory
- `sales` and `sale_items`: receipts and line items
- `activity_logs`: staff action tracking
- `memberships`: prepaid-hours foundation
- `tournaments`: tournament foundation

Apply the schema:

```sql
CREATE DATABASE gaming_club;
\c gaming_club
\i apps/api/db/schema.sql
```

The API seeds:

- `admin / admin123`
- `staff / staff123`
- starter devices and products
- a default pricing profile

## API routes

- `POST /api/auth/login`
- `GET /api/devices`
- `POST /api/devices`
- `GET /api/sessions/active`
- `GET /api/sessions/recent-completed`
- `POST /api/sessions/start`
- `POST /api/sessions/:id/pause`
- `POST /api/sessions/:id/resume`
- `POST /api/sessions/:id/stop`
- `GET /api/pos/products`
- `POST /api/pos/checkout`
- `GET /api/analytics/summary`
- `GET /api/analytics/logs`

## Frontend modules

- Login screen with seeded operator credentials
- Live metrics strip for revenue, active sessions, stock, and peak hour
- Device floor cards with session start, pause, resume, and stop actions
- POS desk for unpaid completed sessions plus product checkout
- Admin-only staff activity feed
- WebSocket-triggered query invalidation for live refresh

## Run locally

```bash
npm install
cp .env.example .env
npm run dev:api
npm run dev:web
```

Optional desktop wrapper:

```bash
npm --workspace @gaming-club/desktop run tauri:dev
```
