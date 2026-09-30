/**
 * Invariants on the message tables themselves.
 *
 * These exist because of a bug they would have caught: seven `nav.*`
 * keys had an English value and no Vietnamese one, so the sidebar
 * rendered "Pallets", "Expiry", "Billing" and four others in English on
 * a Vietnamese screen. Nothing failed. `t()` falls back through
 * `messages.vi[key] ?? messages.en[key]` before it reaches the caller's
 * fallback, so a missing translation is indistinguishable from a
 * deliberate one, and the sidebar sits outside the DOM sweep that
 * rescues the rest of the app.
 *
 * Read as text rather than imported: the tables are plain object
 * literals, there is nothing to execute, and this keeps the suite out of
 * jsdom for a check that is pure string work.
 */

import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

const SRC = `${globalThis.process.cwd()}/src`;
const source = readFileSync(`${SRC}/i18n/messages.js`, 'utf8');

/** Pull one locale's table out of messages.js as a plain object. */
function table(locale) {
  const start = source.indexOf(`  ${locale}: {`);
  if (start === -1) throw new Error(`no ${locale} table in messages.js`);
  const block = source.slice(start, source.indexOf('\n  },', start));
  const out = {};
  for (const [, key, value] of block.matchAll(/^\s*'([^']+)':\s*'((?:[^'\\]|\\.)*)',/gm)) {
    out[key] = value;
  }
  return out;
}

const en = table('en');
const vi = table('vi');

describe('message tables', () => {
  it('reads both tables', () => {
    // Guards the parser above: if the regex stops matching, every
    // assertion below would pass by comparing two empty objects.
    expect(Object.keys(en).length).toBeGreaterThan(300);
    expect(Object.keys(vi).length).toBeGreaterThan(300);
  });

  it('defines every key in both languages', () => {
    const enOnly = Object.keys(en).filter((k) => !(k in vi));
    const viOnly = Object.keys(vi).filter((k) => !(k in en));
    expect({ enOnly, viOnly }).toEqual({ enOnly: [], viOnly: [] });
  });

  it('leaves no value empty', () => {
    const blank = [
      ...Object.entries(en).filter(([, v]) => !v.trim()).map(([k]) => `en ${k}`),
      ...Object.entries(vi).filter(([, v]) => !v.trim()).map(([k]) => `vi ${k}`),
    ];
    expect(blank).toEqual([]);
  });

  it('keeps the same interpolation placeholders in both languages', () => {
    // A translator dropping `{so}` from a modal title renders a sentence
    // with a hole in it, and no type or lint catches that.
    const names = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    const mismatched = Object.keys(en)
      .filter((k) => k in vi)
      .filter((k) => names(en[k]).join() !== names(vi[k]).join())
      .map((k) => `${k}: en{${names(en[k])}} vi{${names(vi[k])}}`);
    expect(mismatched).toEqual([]);
  });

  it('translates the Vietnamese value away from the English one', () => {
    // A vi value identical to its en value is almost always a key that
    // was copied and never translated. The exceptions are the handful of
    // strings that genuinely do not change.
    const SAME_ON_PURPOSE = new Set([
      'lang.en', 'lang.vi', 'settings.section.pos',
    ]);
    const untranslated = Object.keys(en)
      .filter((k) => k in vi && !SAME_ON_PURPOSE.has(k))
      .filter((k) => en[k] === vi[k] && /[a-z]{3}/.test(en[k]))
      .map((k) => `${k}: ${en[k]}`);
    expect(untranslated).toEqual([]);
  });
});
