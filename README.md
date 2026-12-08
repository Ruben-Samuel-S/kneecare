# KNEECARE · Smart Knee Orthosis

KNEECARE is the web dashboard for the Smart Knee Orthosis: real-time gait monitoring and
rehabilitation feedback over Web Bluetooth. BM4V37 Assistive Technology, CIT.

> Work in progress. The full README (screenshots, features, architecture) arrives with the v1.0
> release. The spec is [docs/SOFTWARE_PLAN.md](docs/SOFTWARE_PLAN.md).

## Quick start

Requires Node.js 20.19+ (22 recommended) and Chrome or Edge for Bluetooth.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit + component tests
npm run build      # production build in dist/
```

E2E tests need a browser once: `npx playwright install chromium`, then `npm run test:e2e`.
