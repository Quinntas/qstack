// Runs inside the page. It sees what class names cannot show: where things are after layout. A finding is a lead: look
// at the page before you change code.
export function layoutFindings({ touch }) {
  const width = document.documentElement.clientWidth;
  const height = window.innerHeight;
  const found = [];
  const label = (element) => {
    const test = element.getAttribute('data-testid');
    if (test) return `[data-testid="${test}"]`;
    const text = (element.getAttribute('aria-label') || element.innerText || element.getAttribute('name') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}${text ? ` "${text}"` : ''}`;
  };
  const add = (kind, element, detail) => { if (found.length < 60) found.push({ kind, element: label(element), detail }); };
  const shown = (element) => {
    const style = getComputedStyle(element);
    const box = element.getBoundingClientRect();
    return box.width > 1 && box.height > 1 && style.visibility !== 'hidden' && Number(style.opacity) > 0.05;
  };
  const ancestor = (element, test) => {
    for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) if (test(getComputedStyle(node), node)) return node;
    return null;
  };
  const scrollsSideways = (element) => ancestor(element, (style, node) => /auto|scroll/.test(style.overflowX) && node.scrollWidth > node.clientWidth);

  const body = document.body;
  if (!body.innerText.trim() && !body.querySelector('canvas,img,svg,video')) found.push({ kind: 'blank', element: 'body', detail: 'nothing is on the page' });

  const everything = [...body.querySelectorAll('*')].filter(shown);
  const scroller = document.scrollingElement;
  if (scroller.scrollWidth > width + 1) {
    const widest = everything.filter((element) => !scrollsSideways(element))
      .sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0] ?? body;
    add('page-overflow', widest, `the page is ${scroller.scrollWidth}px wide on a ${width}px screen`);
  }
  for (const element of everything) {
    const ownText = [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim());
    if (!ownText) continue;
    const style = getComputedStyle(element);
    if (/hidden|clip/.test(style.overflowX) && style.textOverflow !== 'ellipsis' && element.scrollWidth > element.clientWidth + 2) {
      add('clipped', element, `${element.scrollWidth - element.clientWidth}px of text is cut off`);
    }
  }
  const controls = everything.filter((element) =>
    element.matches('a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=menuitem],[role=switch],[role=checkbox]'));
  for (const element of controls) {
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    if (!scrollsSideways(element) && ((box.left < -1 && box.right > 1) || (box.right > width + 1 && box.left < width - 1))) {
      add('offscreen', element, `it runs past the ${box.left < -1 ? 'left' : 'right'} edge`);
    }
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    if (x > 0 && y > 0 && x < width && y < height) {
      const hit = document.elementFromPoint(x, y);
      const own = hit && (element.contains(hit) || hit.contains(element) || hit.closest('label')?.contains(element) || hit.closest('label')?.htmlFor === element.id);
      const bar = (node) => node && (/fixed|sticky/.test(getComputedStyle(node).position) ? node : ancestor(node, (s) => /fixed|sticky/.test(s.position)));
      // Content scrolls out from under a bar that stays on the screen.
      if (hit && !own && style.pointerEvents !== 'none' && !(bar(hit) && !bar(element))) add('covered', element, `a press would hit ${label(hit)}`);
    }
    const area = element.closest('label')?.getBoundingClientRect() ?? box;
    const inText = element.tagName === 'A' && style.display === 'inline';
    if (touch && !inText && (area.width < 43.5 || area.height < 43.5)) add('touch-target', element, `${Math.round(area.width)}x${Math.round(area.height)}px, and a finger needs 44x44`);
  }
  return found;
}

/** Draws the pointer and its presses: a recording of a headless browser has none. */
export function showPointer() {
  const start = () => {
    const dot = document.createElement('div');
    dot.style.cssText = 'position:fixed;z-index:2147483647;left:-40px;top:-40px;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:#0009;border:2px solid #fff;box-shadow:0 1px 4px #0006;pointer-events:none;transition:left .18s,top .18s,transform .12s';
    document.documentElement.append(dot);
    const move = (event) => { dot.style.left = `${event.clientX}px`; dot.style.top = `${event.clientY}px`; };
    addEventListener('pointermove', move, true);
    addEventListener('pointerdown', (event) => { move(event); dot.style.transform = 'scale(1.7)'; }, true);
    addEventListener('pointerup', () => { dot.style.transform = ''; }, true);
  };
  if (document.documentElement) start(); else addEventListener('DOMContentLoaded', start);
}
