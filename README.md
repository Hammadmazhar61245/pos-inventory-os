# POS & Inventory OS

A full-stack Point of Sale, Serialized Inventory, Accounting, and Retail Operations Management System built with **React 19**, **TypeScript**, **Tailwind CSS v4**, **Express**, and **Node.js built-in SQLite (`node:sqlite`)**.

---

## Core Modules

- **POS Checkout & Split Payments:** Barcode scanner-ready checkout supporting Cash, Online/Bank, Credit, and atomic Split Payments with live stock & serial verification and instant Sale Returns.
- **Serialized & Standard Inventory:** Track individual unit serial barcodes (`IN_STOCK` / `SOLD` / `RETURNED` / `RMA`), prevent duplicate serials, generate printable barcode & QR label sheets (`jsbarcode`, `qrcode`), and compute secret costing ciphers.
- **Purchasing & Supplier Ledgers:** Purchase orders, supplier balances, payment vouchers, and stock-in workflows.
- **Quotations, Repairs & Warranty / RMA:** Customer quotations with validity windows, repair job ticket tracking, warranty claim management, and security register logs.
- **Accounts, Banking & P&L Telemetry:** Multi-bank ledger tracking, expense categories/vouchers, customer credit payments, interactive Recharts dashboards, and per-product Profit & Loss analytics.
- **Staff, Attendance & Payroll:** Employee records, daily attendance tracking, salary advances, and automated monthly salary slips.
- **Role-Based Access Control (RBAC) & Backup Engine:** Granular per-module permissions, HTTP-only JWT cookie authentication (`bcryptjs` + `jsonwebtoken`), and full JSON snapshot export/restore.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend (`client/`)** | React 19, TypeScript, Vite 6, Tailwind CSS v4, React Router 7, Zustand, TanStack Query, Recharts, jsPDF, SheetJS (`xlsx`), JsBarcode, QRCode |
| **Backend (`server/`)** | Node.js 22+ (`node:sqlite` in WAL mode), Express, TypeScript, JWT + bcryptjs, Vitest + Supertest |
| **Monorepo** | npm Workspaces (`server` + `client`) |

---

## Prerequisites

- **Node.js v22.13+** (Node 24 LTS recommended) — required for Node's built-in `node:sqlite` module.

---

## Getting Started

### 1. Install Dependencies

```bash
npm install
```

### 2. Run in Development Mode

```bash
npm run dev
```

Starts both servers concurrently:
- **POS Web App:** `http://localhost:5173`
- **Backend API:** `http://localhost:4000`

### 3. Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Run backend API (`:4000`) and frontend (`:5173`) concurrently |
| `npm run build` | Compile TypeScript server and Vite production frontend |
| `npm run typecheck` | Run TypeScript type checks across `server` and `client` |
| `npm test` | Run backend integration & core engine test suite (Vitest) |
| `npm run import:backup -- <path-to-backup.json>` | Atomically import a JSON backup snapshot into SQLite |

### Environment Variables (Optional)

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `PORT` | `4000` | Backend API port |
| `JWT_SECRET` | *(local fallback)* | Secret key used to sign session JWTs (always set in production) |
| `POS_DB_PATH` | `server/data/pos.db` | Custom SQLite database file path |
