declare global {
  interface Window { __revealOn?: boolean }
}

/**
 * Reveals elements marked with data-reveal as they scroll into view. One observer serves the whole
 * website, and elements that arrive later (new search results, another page) are picked up automatically.
 */
export function startReveal() {
  if (!document.documentElement.classList.contains("motion-ready")) return () => {};
  window.__revealOn = true;
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        // Very tall blocks never reach 15% visibility on a phone, so a quarter of the screen also counts.
        if (!entry.isIntersecting || (entry.intersectionRatio < 0.15 && entry.intersectionRect.height < window.innerHeight * 0.25)) continue;
        entry.target.setAttribute("data-shown", "");
        io.unobserve(entry.target);
      }
    },
    { threshold: [0, 0.15, 0.3], rootMargin: "0px 0px -6% 0px" },
  );
  const scan = (root: ParentNode) => root.querySelectorAll("[data-reveal]:not([data-shown])").forEach((element) => io.observe(element));
  scan(document);
  const mo = new MutationObserver((records) => {
    for (const record of records) {
      record.addedNodes.forEach((node) => {
        if (!(node instanceof Element)) return;
        if (node.matches("[data-reveal]:not([data-shown])")) io.observe(node);
        scan(node);
      });
    }
  });
  mo.observe(document.body, { childList: true, subtree: true });
  return () => { io.disconnect(); mo.disconnect(); };
}

/** Runs before the page is interactive: hides reveal content only when motion is wanted, and undoes that if the page's code never starts. */
export const motionBootScript = `(function(){var d=document.documentElement;if(!window.matchMedia||!('IntersectionObserver' in window)||matchMedia('(prefers-reduced-motion: reduce)').matches)return;d.classList.add('motion-ready');setTimeout(function(){if(!window.__revealOn)d.classList.remove('motion-ready')},5000)})()`;
