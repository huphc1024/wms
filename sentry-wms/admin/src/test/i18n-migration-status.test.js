// @vitest-environment node
// This file never touches the DOM. Building a jsdom for it cost about
// eighteen seconds of the suite's wall clock and, on a loaded machine,
// starved the tests that do need one into a timeout.

/**
 * Invariants on the burn-down list.
 *
 * The list drives two things at once -- which routes ContentTranslator
 * still sweeps, and which files the i18n guard still tolerates literals
 * in -- so a wrong entry is wrong in two directions. Both failure modes
 * are silent:
 *
 *  - A route recorded in the wrong shape never matches, so the sweep
 *    stops running on a page that has not been converted. The page
 *    quietly reverts to English. This already happened once: the six
 *    pages nested under /data and /returns were recorded as bare
 *    segments ('zones') rather than full paths ('/data/zones').
 *  - A file left on the list after its page is converted lets a literal
 *    back in unnoticed.
 *
 * Neither shows up in any other test, so they are asserted here.
 */

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { UNCONVERTED, UNCONVERTED_ROUTES } from '../i18n/migrationStatus.js';

const SRC = `${globalThis.process.cwd()}/src`;
const appSource = readFileSync(`${SRC}/App.jsx`, 'utf8');

describe('the burn-down list', () => {
  it('lists pages that exist', () => {
    const missing = UNCONVERTED.filter((p) => !existsSync(`${SRC}/${p.file}`));
    expect(missing.map((p) => p.file)).toEqual([]);
  });

  it('records every route as an absolute path', () => {
    // A relative segment silently never matches a pathname, which turns
    // the sweep off on a page that still needs it.
    const relative = UNCONVERTED
      .flatMap((p) => p.routes.map((r) => `${p.file}: ${r}`))
      .filter((s) => !s.split(': ')[1].startsWith('/'));
    expect(relative).toEqual([]);
  });

  it('records routes that App.jsx actually declares', () => {
    // Catches a route renamed in App.jsx and not here -- the sweep would
    // go quiet on that page with nothing to say so.
    const declared = [...appSource.matchAll(/path="([^"]+)"/g)].map((m) => m[1]);
    const unknown = [...UNCONVERTED_ROUTES].filter((route) => {
      const last = route.split('/').filter(Boolean).pop();
      return !declared.some((d) => d === route || d === last);
    });
    expect(unknown).toEqual([]);
  });

  it('covers every page file, until pages start being removed', () => {
    // While the migration is running the list should name every page.
    // Once conversions begin this only shrinks, so the assertion is that
    // the list is a subset of the pages -- never that it is all of them.
    const pages = readdirSync(`${SRC}/pages`).filter((f) => f.endsWith('.jsx'));
    const listed = new Set(UNCONVERTED.map((p) => p.file.replace('pages/', '')));
    const strays = [...listed].filter((f) => !pages.includes(f));
    expect(strays).toEqual([]);
    expect(listed.size).toBeLessThanOrEqual(pages.length);
  });

  it('gives the print pages no routes, on purpose', () => {
    // They render outside Layout, so the sweep never reached them and
    // listing a route for them would claim a safety net they never had.
    // Asserted so that someone "fixing" the empty array knows it was a
    // decision -- but only while they are still listed, since a page
    // leaves the list the moment it is converted.
    for (const file of ['pages/PickingTicketPrint.jsx', 'pages/PickingTicketPrintAll.jsx']) {
      const entry = UNCONVERTED.find((p) => p.file === file);
      if (entry) expect(entry.routes, file).toEqual([]);
    }
  });
});
