const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

/** Mounts the dock with just enough React and DOM to run its document listeners. */
function mountDock() {
  const slots = [];
  const listeners = new Map();
  let cursor = 0;
  let effects = [];
  let tree;

  class Element {
    constructor(inDock) {
      this.inDock = inDock;
      this.scrollTop = 0;
      this.scrollHeight = 5000;
      this.clientHeight = 800;
    }
    closest(selector) {
      return (selector === "[data-mobile-dock]") === this.inDock ? this : null;
    }
    contains(node) {
      return node.inDock;
    }
    querySelector() {
      return null;
    }
  }

  const React = {
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], (value) => (slots[index] = value)];
    },
    useRef(initial) {
      const index = cursor++;
      return (slots[index] ??= { current: initial });
    },
    useEffect(run, deps) {
      const index = cursor++;
      const previous = slots[index];
      if (previous && deps?.every((dep, i) => dep === previous.deps[i])) return;
      effects.push(() => {
        previous?.cleanup?.();
        slots[index] = { deps, cleanup: run() };
      });
    },
  };
  const SegmentedControl = () => null;
  const jsx = (type, props) => ({ type, props });
  const Icon = () => null;
  const modules = {
    react: React,
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "fragment" },
    "react-dom": { flushSync: (run) => run() },
    "next/link": () => null,
    "next/navigation": { usePathname: () => "/dashboard", useRouter: () => ({ push() {} }) },
    "lucide-react": { Globe2: Icon, Menu: Icon, Search: Icon, Settings: Icon },
    "@/components/decision/shared": { useCopy: () => (en) => en },
    "@/lib/i18n": { useTranslation: () => ({ t: (key) => key }) },
    "@/lib/productFeatures": { isProductFeatureEnabled: () => true },
    "@/lib/utils": { cn: () => "" },
    "@/components/ui/segmented-control": { SegmentedControl },
    "@/components/ui/floating-bar": { floatingSurfaceClass: "" },
    "./navItems": {
      MAIN_NAV_ITEMS: [],
      SEARCH_HREF: "/dashboard/search",
      isMainNavItemActive: () => false,
      isNavItemActive: () => false,
    },
  };
  const module = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(
      fs.readFileSync(path.join(__dirname, "../components/layout/MobileTabBar.tsx"), "utf8"),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          jsx: ts.JsxEmit.ReactJSX,
          target: ts.ScriptTarget.ES2020,
          esModuleInterop: true,
        },
      },
    ).outputText,
    {
      module,
      exports: module.exports,
      require: (name) => modules[name],
      Element,
      Node: Element,
      document: {
        documentElement: { dataset: {} },
        addEventListener(type, handler) {
          if (!listeners.has(type)) listeners.set(type, new Set());
          listeners.get(type).add(handler);
        },
        removeEventListener: (type, handler) => listeners.get(type)?.delete(handler),
      },
    },
  );

  const find = (node, match) => {
    if (Array.isArray(node)) return node.map((child) => find(child, match)).find(Boolean);
    if (!node?.props) return undefined;
    return match(node) ? node : find(node.props.children, match);
  };
  const render = () => {
    cursor = 0;
    effects = [];
    tree = module.exports.default({});
    find(tree, (node) => "data-mobile-dock" in node.props).props.ref.current = new Element(true);
    effects.forEach((run) => run());
  };
  const control = () => find(tree, (node) => node.type === SegmentedControl).props;

  render();
  return {
    page: new Element(false),
    insideDock: new Element(true),
    isMenuOpen: () => control().value === "__menu",
    pressMenu() {
      control().onChange("__menu");
      render();
    },
    dispatch(type, target) {
      [...(listeners.get(type) ?? [])].forEach((handler) => handler({ type, target }));
      render();
    },
  };
}

test("the dock menu stays open while the page is still coasting from an earlier swipe", () => {
  const dock = mountDock();
  dock.page.scrollTop = 400;
  dock.dispatch("scroll", dock.page);
  dock.pressMenu();
  assert.equal(dock.isMenuOpen(), true);

  dock.page.scrollTop = 460;
  dock.dispatch("scroll", dock.page);
  assert.equal(dock.isMenuOpen(), true);
});

for (const type of ["pointerdown", "wheel"]) {
  test(`a ${type} on the page closes the dock menu, one inside the dock does not`, () => {
    const dock = mountDock();
    dock.pressMenu();
    dock.dispatch(type, dock.insideDock);
    assert.equal(dock.isMenuOpen(), true);
    dock.dispatch(type, dock.page);
    assert.equal(dock.isMenuOpen(), false);
  });
}
