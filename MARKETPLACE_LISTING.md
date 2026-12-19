# ClearApprove — Atlassian Marketplace Listing

## Basic Metadata
- **App Name:** ClearApprove
- **Tagline (Short Summary):** Zero-JSON visual document approvals, one-click multi-space workflows, read confirmations & ISO 27001 / SOC 2 audit trails — 100% Runs on Atlassian.
- **Vendor Name:** Pedro Carvalho Apps (`Pedro Carvalho`, Vendor ID `452923759`, https://marketplace.atlassian.com/manage/vendors/452923759)
- **Host Product:** Confluence Cloud
- **Architecture:** 100% Atlassian Forge ("Runs on Atlassian" — zero external servers, zero data egress)
- **Categories:** Document Management, Compliance, Admin Tools, Workflows
- **Public URLs (GitHub Pages on `dayinportugal-coder/clearapprove`):**
  - Landing / Vendor URL: `https://dayinportugal-coder.github.io/clearapprove/`
  - Documentation: `https://dayinportugal-coder.github.io/clearapprove/docs.html`
  - Privacy Policy: `https://dayinportugal-coder.github.io/clearapprove/privacy.html`
  - Terms of Service: `https://dayinportugal-coder.github.io/clearapprove/terms.html`
  - Security & Data Residency: `https://dayinportugal-coder.github.io/clearapprove/security.html`
  - Support: `https://dayinportugal-coder.github.io/clearapprove/support.html` (written-only support)
  - Issue Tracker: `https://github.com/dayinportugal-coder/clearapprove/issues`

---

## Marketplace Highlights (3 Key Value Props)

### 1. Zero-JSON Visual Workflow Builder
Stop debugging brittle JSON workflow markup. Build multi-stage approval workflows (`Draft → In Review → Approved / Rejected / Outdated`) using native Confluence UI controls in under 60 seconds — complete with 3 preloaded templates for ISO 27001, SOPs, and lightweight team sign-offs.

### 2. One-Click Multi-Space Assignment
Deploy a global workflow template across **all Confluence spaces** or any selected subset in a single click, while still allowing space admins to inspect or override workflows per space.

### 3. ISO 27001 & SOC 2 Compliance Ready — 100% Runs on Atlassian
Track versioned read confirmations ("I have read and understood this version"), auto-reset approvals on page edit, automatically expire policies after 90/180/365 days, and export immutable audit logs to CSV or JSON in one click. All data stays inside Atlassian Forge storage with zero external servers.

---

## Full Marketplace Description

**ClearApprove** gives Confluence Cloud teams enterprise-grade document control and compliance sign-offs without the legacy complexity or enterprise price tag.

### Why teams switch to ClearApprove
- **No JSON editing, ever:** Create and edit multi-stage approval workflows visually.
- **Global governance in one click:** Assign workflows across all spaces or selected spaces from one screen.
- **Automatic compliance hygiene:** Pages edited after approval automatically transition to `OUTDATED` (when enabled), and a daily Forge scheduled trigger flags expired policies automatically.
- **Versioned read confirmations:** Prove employees read the exact approved version of critical SOPs and security policies.
- **Auditor-ready exports:** 1-click CSV (Audit Log & Compliance Report) and ISO 27001 / SOC 2 JSON export.
- **100% Runs on Atlassian:** Built natively on Atlassian Forge (`nodejs24.x` + `@forge/kvs`). Zero external servers, zero third-party subprocessors, zero data egress.

---

## Pricing Strategy (Atlassian Marketplace Fixed Cloud Tiers — ~40% Below Comala)

Aligned with Atlassian Marketplace's fixed Cloud user tiers, targeting **~40% lower pricing** than Comala Document Management ($237/mo at 100 users up to $1,098/mo at 1,000 users), 100% self-serve via Atlassian Marketplace billing.

| Atlassian Cloud Tier | ClearApprove Price | Example Monthly Total | Comala Cloud Reference | Savings |
| :--- | :--- | :--- | :--- | :--- |
| Up to 10 users | Free ($0) *(or $10 flat if Marketplace requires non-zero Paid minimum)* | $0 / mo *(or $10 flat)* | ~$15–$25 / mo | Up to 100% (~40%+ if $10 flat) |
| 1–100 users | **$1.40 / user / month** | $140 / mo (100 users) | $237 / mo | ~41% |
| 101–250 users | **$1.05 / user / month** | ~$297.50 / mo (250 users, tiered) | ~$460 / mo | ~35–40% |
| 251–1,000 users | **$0.65 / user / month** | ~$650 / mo (1,000 users) | $1,098 / mo | ~41% |
| 1,001+ users | **$0.40 / user / month** | Volume tiered | $1,500+ / mo | ~40%+ |

*Annual billing discount: 10 months for 12 (standard Atlassian Marketplace annual option). All billing is self-serve with a 30-day free trial and zero sales calls.*

---

## Marketplace Visual Assets (`marketplace/assets/`)
1. `marketplace/assets/logo-144.png` — 144×144 app logo.
2. `marketplace/assets/highlight-1-workflow-builder.png` — 1840×900: Zero-JSON Visual Workflow Builder + One-Click Multi-Space Assignment.
3. `marketplace/assets/highlight-2-page-approval.png` — 1840×900: Confluence Page Approval Byline + Versioned Read Confirmations.
4. `marketplace/assets/highlight-3-compliance-audit.png` — 1840×900: Cross-Space Compliance Dashboard + 1-Click ISO 27001 / SOC 2 CSV & JSON Export.

---

## Pre-Publish Fiscal & Privacy Checklist (Contabilista 🧾)
Before clicking **Make public** on Atlassian Marketplace or issuing the first payout invoice:
- [ ] **CAE 58290 (Free):** Add **CAE 58290** (*Edição de outros programas informáticos*, CAE-Rev.4 / DL 9/2025) in Portal das Finanças before the 1st invoice (0 €). Do not add a CIRS art. 151 code.
- [ ] **Form W-8BEN:** Submit **Form W-8BEN** (individual, Line 6a = PT NIF) in the Vendor `452923759` Payment tab to avoid 30% US withholding tax, and confirm Line 10 (Art. 7 Business Profits 0% vs. Art. 13 Royalties 10% under the PT–US treaty) in writing with Atlassian.
- [ ] **Address Privacy Check (Atlassian bug `MP-628`):** Before clicking **Make public**, open the public vendor profile, app listing, EULA, and Privacy Policy in an **incognito browser window** and verify that **no residential address** is exposed anywhere publicly.
