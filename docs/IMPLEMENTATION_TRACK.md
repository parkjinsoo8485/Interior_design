# Implementation Track

## Phase 1: Stability (done / in-progress)
- [x] Inline jQuery value expression normalization on server
- [x] Session store TTL cleanup
- [x] Contract/Vendor mutation 401 re-login retry
- [x] `window.open('/page/...')` to `subpage.html` patching on list pages
- [x] Contract new/copy -> open created detail page
- [ ] Manual E2E smoke with real account (estimate/material/vendor/schedule)

## Phase 2: Shared Frontend Core (next)
- [x] Extract duplicated auth/api/sidebar helpers into `common.js` (initial)
- [ ] Migrate all page scripts to shared helpers (app.js 완료, 나머지 진행 필요)
- [ ] Add unified loading/error toast pattern

## Phase 3: Business Completeness
- [ ] Add Change Order page skeleton and local state flow
- [ ] Connect Change Order to estimate/contract totals
- [ ] Add project-centric summary (cost, schedule, margin, risk)

## Phase 4: Settlement Completion
- [ ] Estimate/Contract/Material/Vendor linkage for financial view
- [ ] Invoice + payment status UI
- [ ] Margin dashboard by project/month

## Phase 5: QA & Operations
- [ ] Playwright smoke tests for core user flows
- [ ] Regression checklist for 401/502/empty list/delete conflict
- [ ] Deployment checklist and release note template
