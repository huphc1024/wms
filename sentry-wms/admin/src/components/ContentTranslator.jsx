import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useLocale } from '../i18n/locale.jsx';
import { UNCONVERTED } from '../i18n/migrationStatus.js';

const ATTRS = ['placeholder', 'title', 'aria-label'];

/**
 * Keep Vietnamese labels in `.content` by translating exact dictionary
 * phrases whenever React rewrites the DOM.
 *
 * Scaffolding, on its way out. It matches on the English phrase, which
 * means it cannot tell a label from a value: a zone genuinely named
 * "Test" in the database renders as "Thử", and an operator reading that
 * code off the screen types the wrong thing into the handheld. The fix
 * is keyed lookups on every page, and this only has to survive until
 * the last one lands.
 *
 * Until then it runs on a page only while that page is still listed in
 * migrationStatus. A converted page therefore stands on its own the
 * moment its entry is removed -- anything missed during the conversion
 * shows up on that page immediately, rather than staying hidden until
 * this file is deleted and every remaining page breaks at once.
 */

/** Does `pathname` match a route pattern, treating `:params` as wildcards? */
function matches(pattern, pathname) {
  const a = pattern.split('/');
  const b = pathname.split('/');
  if (a.length !== b.length) return false;
  return a.every((seg, i) => seg.startsWith(':') || seg === b[i]);
}

function stillSwept(pathname) {
  return UNCONVERTED.some((page) => page.routes.some((r) => matches(r, pathname)));
}

export default function ContentTranslator({ rootSelector = '.content' }) {
  const { locale, tx } = useLocale();
  const location = useLocation();
  const busy = useRef(false);

  useEffect(() => {
    if (locale !== 'vi') return undefined;
    if (!stillSwept(location.pathname)) return undefined;

    function translateNode(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        const raw = node.nodeValue;
        if (!raw || !raw.trim()) return;
        const trimmed = raw.trim();
        const translated = tx(trimmed);
        if (translated !== trimmed) {
          node.nodeValue = raw.replace(trimmed, translated);
        }
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const el = node;
      if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') return;
      for (const attr of ATTRS) {
        if (!el.hasAttribute(attr)) continue;
        const v = el.getAttribute(attr);
        if (!v) continue;
        const tv = tx(v);
        if (tv !== v) el.setAttribute(attr, tv);
      }
      for (const child of [...el.childNodes]) {
        translateNode(child);
      }
    }

    function run() {
      if (busy.current) return;
      const root = document.querySelector(rootSelector);
      if (!root) return;
      busy.current = true;
      try {
        translateNode(root);
      } finally {
        // Allow React paint to finish before accepting more mutations
        requestAnimationFrame(() => {
          busy.current = false;
        });
      }
    }

    run();
    const root = document.querySelector(rootSelector);
    if (!root) return undefined;

    let scheduled = null;
    const obs = new MutationObserver(() => {
      if (busy.current) return;
      if (scheduled) return;
      scheduled = requestAnimationFrame(() => {
        scheduled = null;
        run();
      });
    });
    obs.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ATTRS,
    });

    return () => {
      obs.disconnect();
      if (scheduled) cancelAnimationFrame(scheduled);
    };
  }, [locale, tx, location.pathname, location.search, rootSelector]);

  return null;
}
