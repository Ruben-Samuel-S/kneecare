import type { Page } from '@playwright/test';

/**
 * Accessibility checks on the page as it is now (WCAG 2.2 AA, the parts a script can judge):
 * text contrast, accessible names, heading order, ids, hidden focus stops, target size and
 * sideways overflow. Returns one line per problem.
 */
export async function auditPage(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    type RGBA = [number, number, number, number];
    const problems: string[] = [];
    const describe = (el: Element) =>
      `<${el.tagName.toLowerCase()}> "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 50)}"`;

    // --- Colours: let the browser convert oklab(), color() … to sRGB.
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const cache = new Map<string, RGBA>();
    const rgba = (css: string): RGBA => {
      const hit = cache.get(css);
      if (hit) return hit;
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = 'rgba(0,0,0,0)';
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      const out: RGBA = [r!, g!, b!, a! / 255];
      cache.set(css, out);
      return out;
    };
    const over = (top: RGBA, under: RGBA): RGBA => {
      const a = top[3];
      return [0, 1, 2].map((i) => top[i]! * a + under[i]! * (1 - a)).concat(1) as RGBA;
    };
    const luminance = (c: RGBA) => {
      const [r, g, b] = c.slice(0, 3).map((v) => {
        const s = v / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const contrast = (a: RGBA, b: RGBA) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi! + 0.05) / (lo! + 0.05);
    };
    /** Every colour that can be behind an element (a gradient counts with all its stops). */
    const backgrounds = (el: Element): RGBA[] => {
      const layers: RGBA[][] = [];
      for (let e: Element | null = el; e; e = e.parentElement) {
        const cs = getComputedStyle(e);
        const stops = cs.backgroundImage.includes('gradient')
          ? (cs.backgroundImage.match(/(rgba?|oklab|oklch|color|lab|hsla?)\([^()]*\)/g) ?? [])
          : [];
        if (stops.length) layers.push(stops.map(rgba));
        const flat = rgba(cs.backgroundColor);
        if (flat[3] > 0) layers.push([flat]);
        if (flat[3] === 1 || (stops.length && stops.every((s) => rgba(s)[3] === 1))) break;
      }
      let result: RGBA[] = [rgba('white')];
      for (const layer of layers.reverse()) {
        result = layer.flatMap((top) => result.map((under) => over(top, under)));
      }
      return result;
    };
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) return false; // sr-only
      return el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    };
    const disabled = (el: Element) => !!el.closest(':disabled, [aria-disabled="true"], [inert]');
    // Behind an open dialog everything else is out of reach.
    const dialog = document.querySelector('[role="dialog"], [role="alertdialog"]');
    const scope: Element = dialog ?? document.body;

    const seen = new Set<string>();
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const el = walker.currentNode.parentElement;
      const text = walker.currentNode.textContent?.trim();
      if (!el || !text || !visible(el) || disabled(el) || el.closest('option, script, style')) {
        continue;
      }
      const cs = getComputedStyle(el);
      const size = parseFloat(cs.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
      const ink = rgba(el instanceof SVGElement ? cs.fill : cs.color);
      const worst = Math.min(...backgrounds(el).map((bg) => contrast(over(ink, bg), bg)));
      if (worst < (large ? 3 : 4.5) - 0.005) {
        const key = `contrast ${worst.toFixed(2)}:1 "${text.slice(0, 40)}" (${cs.color}, ${size}px)`;
        if (!seen.has(key)) problems.push(key);
        seen.add(key);
      }
    }

    // --- Names
    const byId = (ids: string | null) =>
      (ids ?? '')
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent ?? '')
        .join(' ');
    const name = (el: Element): string =>
      [
        el.getAttribute('aria-label'),
        byId(el.getAttribute('aria-labelledby')),
        ...[...((el as HTMLInputElement).labels ?? [])].map((l) => l.textContent),
        el.matches('input, select, textarea') ? '' : el.textContent,
        el.getAttribute('title'),
        ...[...el.querySelectorAll('img[alt]')].map((i) => i.getAttribute('alt')),
      ]
        .join(' ')
        .trim();
    const controls = [
      ...scope.querySelectorAll(
        'a[href], button, input, select, textarea, [tabindex], [role="img"], [role="meter"], [role="dialog"]',
      ),
    ];
    for (const el of controls) {
      const tab = Number(el.getAttribute('tabindex') ?? 0);
      if (tab > 0) problems.push(`positive tabindex ${describe(el)}`);
      const focusable = tab >= 0 && !disabled(el);
      if (focusable && el.closest('[aria-hidden="true"]') && visible(el)) {
        problems.push(`focus stop inside aria-hidden ${describe(el)}`);
      }
      const image = el.parentElement?.closest('[role="img"]');
      if (focusable && image) problems.push(`focus stop inside an image ${describe(image)}`);
      if (tab >= 0 && !el.closest('[aria-hidden="true"]') && !name(el)) {
        problems.push(`no accessible name <${el.tagName.toLowerCase()} class="${el.className}">`);
      }
      // Target size (2.5.8): 24 px, text links excepted.
      const r = el.getBoundingClientRect();
      if (el.matches('button, input, select') && visible(el) && Math.min(r.width, r.height) < 24) {
        const label = (el as HTMLInputElement).labels?.[0]?.getBoundingClientRect();
        const spaced = label && label.height + r.height >= 24;
        if (!spaced) {
          problems.push(`target ${Math.round(r.width)}x${Math.round(r.height)} px ${describe(el)}`);
        }
      }
    }

    // --- Structure
    if (!dialog) {
      const h1 = document.querySelectorAll('h1').length;
      if (h1 !== 1) problems.push(`${h1} h1 headings`);
      let level = 0;
      for (const h of document.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
        const n = Number(h.tagName[1]);
        if (level && n > level + 1)
          problems.push(`heading jumps h${level} -> h${n} ${describe(h)}`);
        level = n;
      }
      if (document.querySelectorAll('main').length !== 1) problems.push('not exactly one <main>');
      if (!document.title) problems.push('no document title');
    }
    const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
    for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) {
      problems.push(`duplicate id "${id}"`);
    }
    for (const attr of ['aria-labelledby', 'aria-describedby']) {
      for (const el of scope.querySelectorAll(`[${attr}]`)) {
        for (const id of el.getAttribute(attr)!.split(/\s+/)) {
          if (!document.getElementById(id)) problems.push(`${attr} points to nothing: ${id}`);
        }
      }
    }
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) {
      problems.push(`page is ${root.scrollWidth - root.clientWidth} px too wide`);
    }
    return problems;
  });
}
