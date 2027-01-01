/**
 * HydroGuard B16 — Hash Router & Smooth Page-to-Page Transition Controller
 * Two-audience 8-page navigation (all original hash routes preserved unchanged):
 *   COMMUNITY & RESIDENTS (body.route-resident):
 *     01 #/water-guide (default & QR target)
 *     02 #/testing-guide
 *     03 #/pg-portal
 *     04 #/survey-insights
 *   ENGINEERING LAB (body.route-engineering):
 *     05 #/overview (numeric water-reading submit redirect)
 *     06 #/hardware-twin
 *     07 #/filtration-sim
 *     08 #/maintenance
 */

export const ROUTES = {
  "water-guide": {
    viewId: "view-water-guide",
    label: "01 Water & Nutrients Guide",
    audience: "resident",
  },
  "testing-guide": {
    viewId: "view-testing-guide",
    label: "02 Water Testing & Authority Guide",
    audience: "resident",
  },
  "pg-portal": {
    viewId: "view-pg-portal",
    label: "03 PG Transparency & Log",
    audience: "resident",
  },
  "survey-insights": {
    viewId: "view-survey-insights",
    label: "04 Field Survey Insights",
    audience: "resident",
  },
  overview: {
    viewId: "view-overview",
    label: "05 Water Quality Diagnostics",
    audience: "engineering",
  },
  "hardware-twin": {
    viewId: "view-hardware-twin",
    label: "06 Hardware Digital Twin",
    audience: "engineering",
  },
  "filtration-sim": {
    viewId: "view-filtration-sim",
    label: "07 Filtration Simulator",
    audience: "engineering",
  },
  maintenance: {
    viewId: "view-maintenance",
    label: "08 Maintenance Tracker",
    audience: "engineering",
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

    const isResident = meta.audience === "resident";
    document.body.classList.toggle("route-resident", isResident);
    document.body.classList.toggle("route-engineering", !isResident);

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
