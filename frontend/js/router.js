/**
 * HydroGuard B16 — Hash Router & Smooth Page-to-Page Transition Controller
 * Routes: #/water-guide (default), #/overview, #/hardware-twin, #/filtration-sim, #/maintenance, #/pg-portal
 */

export const ROUTES = {
  "water-guide": {
    viewId: "view-water-guide",
    label: "01 Water & Nutrients Guide",
  },
  overview: {
    viewId: "view-overview",
    label: "02 Water Quality Overview",
  },
  "hardware-twin": {
    viewId: "view-hardware-twin",
    label: "03 Hardware Digital Twin",
  },
  "filtration-sim": {
    viewId: "view-filtration-sim",
    label: "04 Filtration Simulator",
  },
  maintenance: {
    viewId: "view-maintenance",
    label: "05 Maintenance Tracker",
  },
  "pg-portal": {
    viewId: "view-pg-portal",
    label: "06 PG Portal & Field Log",
  },
};

export function createRouter({ onRouteChange }) {
  const pill = document.getElementById("nav-active-pill");
  const breadcrumb = document.getElementById("breadcrumb-current");
  const navLinks = Array.from(document.querySelectorAll(".nav-link"));
  const views = Array.from(document.querySelectorAll(".page-view"));
  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("sidebar-backdrop");

  let activeRoute = null;
  let activeTimer = null;

  function resolveRouteFromHash() {
    const raw = (window.location.hash || "").replace(/^#\/?/, "").split("?")[0].trim();
    return Object.prototype.hasOwnProperty.call(ROUTES, raw) ? raw : "water-guide";
  }

  function updatePill(routeKey) {
    if (!pill) return;
    const link = navLinks.find((el) => el.dataset.route === routeKey);
    if (!link) return;
    pill.style.opacity = "1";
    pill.style.height = `${link.offsetHeight}px`;
    pill.style.transform = `translateY(${link.offsetTop}px)`;
  }

  function closeMobileSidebar() {
    if (sidebar) sidebar.classList.remove("is-open");
    if (backdrop) backdrop.classList.remove("is-open");
  }

  function scrollToTop() {
    try {
      window.scrollTo({ top: 0, behavior: "instant" });
    } catch {
      window.scrollTo(0, 0);
    }
  }

  function activate(routeKey) {
    const meta = ROUTES[routeKey];
    if (!meta) return;

    // Cancel any pending timer from a prior navigation immediately (prevents race pop-back).
    if (activeTimer !== null) {
      window.clearTimeout(activeTimer);
      activeTimer = null;
    }

    navLinks.forEach((link) => {
      const isMatch = link.dataset.route === routeKey;
      link.classList.toggle("is-active", isMatch);
      if (isMatch) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });

    updatePill(routeKey);
    if (breadcrumb) breadcrumb.textContent = meta.label;

    // Deterministic single-class view toggle paired with CSS @keyframes viewEnter.
    views.forEach((view) => {
      view.classList.remove("active");
    });
    const targetView = document.getElementById(meta.viewId);
    if (targetView) {
      targetView.classList.add("active");
    }

    closeMobileSidebar();
    activeRoute = routeKey;
    scrollToTop();

    if (onRouteChange) {
      activeTimer = window.setTimeout(() => {
        activeTimer = null;
        if (activeRoute === routeKey) {
          onRouteChange(routeKey);
        }
      }, 0);
    }
  }

  // window.location.hash is the single source of truth for route changes.
  window.addEventListener("hashchange", () => {
    const next = resolveRouteFromHash();
    if (next !== activeRoute) {
      activate(next);
    }
  });

  window.addEventListener("resize", () => {
    if (activeRoute) updatePill(activeRoute);
  });

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      if (activeRoute) updatePill(activeRoute);
    });
  }

  return {
    start() {
      const initial = resolveRouteFromHash();
      if (!window.location.hash) {
        window.history.replaceState(null, "", `#/${initial}`);
      }
      activate(initial);
    },
    getActiveRoute: () => activeRoute,
    navigate: (routeKey) => {
      if (!Object.prototype.hasOwnProperty.call(ROUTES, routeKey)) return;
      if (resolveRouteFromHash() !== routeKey) {
        window.location.hash = `#/${routeKey}`;
      } else if (activeRoute !== routeKey) {
        activate(routeKey);
      }
    },
  };
}
