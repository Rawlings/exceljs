# @office-core/exceljs — a modern ExcelJS alternative

[![npm version](https://img.shields.io/npm/v/@office-core/exceljs.svg?style=flat-square&color=cb3837&logo=npm)](https://www.npmjs.com/package/@office-core/exceljs)
[![npm downloads](https://img.shields.io/npm/dm/@office-core/exceljs.svg?style=flat-square)](https://www.npmjs.com/package/@office-core/exceljs)
[![CI](https://img.shields.io/github/actions/workflow/status/Rawlings/exceljs/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/Rawlings/exceljs/actions/workflows/ci.yml)
[![Node Version](https://img.shields.io/badge/node-%3E%3D24.0.0-339933.svg?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)

**The TypeScript-first ExcelJS alternative.** `@office-core/exceljs` is a modernized, actively maintained continuation of [ExcelJS](https://github.com/exceljs/exceljs) for reading, writing, styling and streaming Excel (`.xlsx`) and CSV files in Node.js. It keeps the ExcelJS public API, so existing ExcelJS code keeps working while you get strict types, native ES modules and a leaner dependency tree.

- **Same API as ExcelJS.** `Workbook`, `Worksheet`, `Row`, `Column`, `Cell`, `WorkbookWriter`, `WorkbookReader`, the enums and every public type follow the original ExcelJS contract, verified against the original library's own integration tests.
- **Strict TypeScript, shipped in the box.** Written in strict TypeScript (ES2024) with bundled type declarations; no `@types/*` package needed.
- **Native ES modules, CommonJS-friendly.** Published as ESM; `require()` also works on Node.js 24+.
- **Lean dependencies.** Two runtime dependencies ([`fast-xml-parser`](https://www.npmjs.com/package/fast-xml-parser) and [`fflate`](https://www.npmjs.com/package/fflate)).
- **Streaming reader and writer** for large workbooks (`ExcelJS.stream.xlsx.WorkbookWriter` / `WorkbookReader`).

## Migrating from `exceljs`

Swap the package; your code stays the same:

```shell
npm uninstall exceljs
npm install @office-core/exceljs
```

```javascript
// before
const ExcelJS = require('exceljs');
import ExcelJS from 'exceljs';

// after
const ExcelJS = require('@office-core/exceljs'); // Node.js 24+
import ExcelJS from '@office-core/exceljs';
import { Workbook, WorkbookWriter, WorkbookReader } from '@office-core/exceljs';
```

```javascript
const workbook = new ExcelJS.Workbook();
const sheet = workbook.addWorksheet('My Sheet');
sheet.addRow(['Name', 'Score']);
sheet.addRow(['Ada', 42]);
await workbook.xlsx.writeFile('report.xlsx');
```

Requires Node.js 24 or newer.

# Documentation Index

Detailed documentation for `@office-core/exceljs` is organized into separate guides in the [`docs`](docs/) directory:

| Guide | Description |
|---|---|
| **[Getting Started & Importing](docs/getting-started.md)** | Importing syntax, ES Module usage, and browser/bundler integration. |
| **[Workbook Operations](docs/workbook.md)** | Creating workbooks, setting workbook properties, calculation properties, and workbook window views. |
| **[Worksheet Operations](docs/worksheet.md)** | Adding/removing worksheets, accessing sheets, worksheet states, properties & metrics, page setup options, headers/footers, frozen & split views, and auto-filters. |
| **[Rows, Columns & Cells](docs/rows-columns-cells.md)** | Columns setup & iteration, row getters & setters, adding/inserting/splicing/duplicating rows, cell manipulation, merged cells, defined names, data validations, cell comments, and table definitions. |
| **[Styles & Formatting](docs/styling.md)** | Number formats, font specifications, alignment settings, borders, pattern & gradient fills, rich text formatting, cell protection, conditional formatting rules, outline levels, and image insertion. |
| **[File I/O & Streaming](docs/file-io.md)** | Reading/writing XLSX and CSV files with options, plus streaming `WorkbookWriter` and `WorkbookReader`. |
| **[Value Types](docs/value-types.md)** | Null, Merge, Number, String, Date, Hyperlink, Formula (Master/Shared/Array), Rich Text, Boolean, and Error value types. |
| **[Config, Caveats & Known Issues](docs/config.md)** | Dependency injection config, build artifacts caveats, and known issues. |

For a complete table of contents with all section links, see the [Documentation Table of Contents](docs/README.md).

# Installation

Install via [npm](https://www.npmjs.com/package/@office-core/exceljs):

```shell
npm install @office-core/exceljs
```

# Contributions

Contributions are very welcome! It helps to know what features are desired or what bugs are causing pain.

If you submit a pull request for a bugfix, please add a unit test or integration test that catches the problem.

Please try to avoid modifying the package version in a PR. Versions are updated on release.

All contributions added to this library will be included in the library's MIT license.
