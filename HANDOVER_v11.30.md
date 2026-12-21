# St. Gregorios Orthodox Syrian Church Accounting Portal
## Release Handover Documentation — Version: v11.30

**Release Version:** `v11.30` (Android `versionCode 93` / Supabase Cloud / GitHub Pages / cPanel / Offline PC)  
**Release Date:** December 21, 2026  
**Git Remote Origin:** `https://github.com/sajubeml/Church_account.git` (Main Codebase Backup)  
**Git Remote Church-App:** `https://github.com/sajubeml/church-app.git` (GitHub Pages Live Deployment)  
**Live GitHub Pages URL:** `https://sajubeml.github.io/church-app/`  
**Live cPanel Web URL:** `https://orthodoxchurchmysore.in/accounting/`  
**Fallback Tag:** `v11.29`  

---

## 1. Release Highlights — Reprint Audit Fix, Range Printing, CD Auto-Contra Sync & Major Speedup

### A. Fixed Mobile Browser Reprint Mismatch (Cash Book = Single Source of Truth)
- **Root Cause:** `reprintTxnDocument()` previously returned cached HTML from `localStorage["CHURCH_SAVED_RECEIPTS"]` before checking `state.cashbook`. On mobile browsers where a voucher/receipt was previously cached (or later edited/re-entered on another device), reprinting showed stale member names, wrong codes, and wrong amounts (e.g., Voucher `#328` showing old `₹ 2,000` / `Koshy T. T.` instead of actual Cash Book `₹ 9,000` / `Breakfast Expenses`).
- **Fix:** `reprintTxnDocument()` now **always rebuilds directly from `state.cashbook`** via shared `buildDualReceiptCardHtml()`, strictly matching column `B` (`RECEIPT`) or column `L` (`PAYMENT`), escaping all text with `escapeHtml()`, and displaying accurate Payment Voucher metadata (`Type: Payment Voucher` / `Paid To / Ref:`). Preserves the exact proven v11.29 A5 proportional fit (`182mm`), inline text wrapping, density auto-scaling, base64 logo, and signature.

### B. Batch / Range Receipt & Voucher Printing + ZIP Export
- Added a compact **Batch / Range Print** toolbar inside **Admin → Transactions Manager** (`#adminTransactions`) across Web, cPanel, GitHub Pages, Desktop, and Android APK (`index_supabase.html`, `index.html`, `index_offline.html`):
  - Select **Receipts** or **Vouchers**, enter `From #` and `To #`.
  - **🖨️ Print Range (`printDocRange()`):** Groups multi-line entries per document number (excluding `Vr...` contra mirror rows from Receipt ranges), builds dual-copy A5 cards with proper inter-document page breaks (`page-break-after: always`), and opens the preview modal for single-click printing/PDF saving.
  - **📦 Download ZIP (`downloadDocRangeZip()`):** Renders each document to a 2-page A5 PDF via `html2pdf()` with embedded base64 logo/signature (no tainted canvas) and bundles them into a single ZIP via `JSZip` (native `AndroidBridge.shareBase64File` on Android APK).

### C. Fixed Cash Deposit (`CD`) Auto-Contra Entry
- **Guidance:** Cash Deposits (`CD` — *Excess Cash Deposited to Bank*) must be entered as a **Payment Voucher** under **Cash** mode.
- **Root Causes Fixed in `commitCartToLedgers()`:**
  1. **Double Voucher # Increment:** Previously incremented `state.currentVoucherNo++` both inside `if (isContraParticular)` and again in the post-loop sequence block, skipping a voucher number. Fixed to increment **once** per document.
  2. **Dropped Mirror Row on Cloud / SQLite Sync:** Previously synced only a single row (`newRow`) to Supabase / Android SQLite, dropping the mirror `Vr<No>` Bank-Receipt side (`I`) or Cash-Payment side (`P`) on reload. Now tracks `syncEntries` and syncs **both `rRow` (Bank Receipt `Vr<No>`) and `pRow` (Cash Payment `<No>`)** to Supabase and Android SQLite. Also updated `save_transaction` ID matching to scan recent unsynced rows rather than only `lastRow`.

### D. Major Initial Load & Cash Book Rendering Speedup
1. **Cached `getAllAccountHeads()` & O(1) Lookup Map:** Previously `renderCashbook()` called `getNormalizedAccountHeadTitle()` twice per row, rebuilding `getAllAccountHeads("ALL")` (which scans the entire `state.cashbook` again) on every cell — millions of iterations per render. Now cached with explicit `invalidateAccountHeadsCache()` and warmed once per render as a `Map`.
2. **Fast-Path `getColVal()`:** Checks direct property access (`rowObj[colLetter]`) before falling back to regex key scanning, eliminating tens of thousands of regex calls per render.
3. **Eliminated Duplicate Startup Render + Lazy Tabs:** Removed duplicate `renderAllViews(true)` on startup in `DOMContentLoaded` and switched `loadCloudData()` to lazy `renderAllViews(false)` so hidden tabs render on demand when opened.
4. **Single-Pass Subscription Remarks Index:** `renderIndividualLedgers()` now indexes `RP-3.82` / `RP-3.83` remarks in one pass over `state.cashbook` (`O(N)`) instead of calling `getLatestSubscriptionRemark()` per member (`O(members × cashbook)`).
5. **Parallel Cloud Startup & Instant Cached Paint:** `loadAllData()` fetches `./data_export/*.json` and `get_app_state` in parallel while seeding cached `localStorage` cashbook for immediate first paint.
6. **Cached Sorted Cash Book & Batched DOM Write:** `renderCashbook()` caches sorted `receiptRows` / `paymentRows` (invalidated automatically via `invalidateCashbookViewCache()` in `renderAllViews()`) for instant page navigation, and builds rows as a single HTML string (`tbody.innerHTML = ...`).

---

## 2. Verification & Audit Summary

### A. Playwright E2E Verification (1,409 Cash Book Rows)
- **Web (`index_supabase.html`) & Offline/APK (`index_offline.html`):** `0` page/syntax errors.
- **Poisoned `localStorage` Reprint Test (`#328`):** Ignored stale cache (`Koshy T. T. / ₹2,000`) and printed `Breakfast Expenses / Sannas 1/11/26 / ₹9,000.00` (2 A5 cards).
- **Batch Range Print (`4100–4102`):** Excluded `Vr405`, grouped multi-line `#4100`, generated 4 cards (2 docs × 2 copies).
- **`CD` Cash Deposit (`#405`, ₹60,000 Cash):** Pushed & synced both `Vr405` (Bank Receipt) and `#405` (Cash Payment), incremented Voucher # once (`405` → `406`), left Receipt # unchanged.
- **Cash Book Render Benchmark (1,409 rows):** **19–20 ms cold render**, **5 ms cached page turn**.

### B. Cash Book Audit Findings (`St_Gregorios_Church_Backup_2026-12-16.json`, 1,775 rows)
- **Zero live database changes** and **zero numerical edits** made anywhere.
- **Voucher `#328` (`id: 1199`):** Verified clean (`2026-11-02 | Breakfast Expenses | RP-16.08 | Sannas 1/11/26 | Cash ₹9,000`).
- **Receipt/Payment code swaps:** `0` found.
- **Historical `CD` items flagged for manual review (untouched):**
  - Rows `1695`/`1696` (`2026-12-08`, ₹56,500): Payment Voucher `#399` paired with mirror receipt `Vr400` (caused by the old double-increment bug — fixed going forward).
  - Row `46` (`2026-04-27`, `L: 47`, Cash ₹25,000): Cash deposit description with blank `N` code and no `Vr47` Bank-Receipt mirror.
- **Live DB confirmation:** `#405` (Cash Payment ₹60,000) and `#Vr405` (Bank Receipt ₹60,000) on `17-12-2026` are both present and paired properly.

---

## 3. Drive Cleanup Summary (2026-12-21)
- Freed **8.48 GB** on `C:` (`380.12 GB` → `388.60 GB` free) by removing 6 obsolete top-level duplicate folders (`anti_gravity`, `anti_gravity_backup`, `anti_gravity_trial`, `final working version-9`, `Backups`, `GitHub_Deployment`), 6 old backup ZIPs/installer, 63 superseded APKs (`v9.2`–`v11.29`), and temporary `dist/`, `scratch/`, `__pycache__/`.
- Kept `anti_gravity_v9.2` (`889 MB` incl. `.git`, keystore, `android-app/`, `data_export/`, `deployment_files/`), the 3 latest `v11.30` APKs, `cpanel_update_v11.30.zip`, `Receipts/`, `Individual_Member_PDF_Statements/`, and all `.xlsm`/`.xlsx` accounting files.
- *Reminder:* Do not run `git add -A` unless intentionally removing old APKs from Git tracking.

---

## 4. Deliverables & Deployment Status in v11.30

| Target Platform / Location | File Name / Deliverable | Status & Verification |
| :--- | :--- | :--- |
| **GitHub Commit & Tag** | `4ac8310` (`v11.30`) | Pushed to both `origin` (`Church_account`) and `church-app` |
| **GitHub Pages Live Site** | `https://sajubeml.github.io/church-app/` | **LIVE on v11.30** (Actions deploy succeeded) |
| **Android APK (Full)** | `St_Gregorios_Church_Accounting_v11.30.apk` / `St_Gregorios_Church_Accounting.apk` | `versionCode 93`, `versionName 11.30` (9.27 MB, includes `jszip.min.js`) |
| **Android APK (Fresh)** | `St_Gregorios_Church_Accounting_Fresh_v11.30.apk` | `versionCode 93`, `versionName 11.30` (9.18 MB, empty dataset) |
| **cPanel 1-Click Update** | `cpanel_update_v11.30.zip` | Packaged (1005.7 KB) — upload/extract to `orthodoxchurchmysore.in/accounting/` |
| **Desktop Executable** | `St_Gregorios_Church_Accounting.exe` | Rebuilt and verified (13.00 KB) |
