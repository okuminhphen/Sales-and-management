// jest-dom adds custom jest matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => {
  cleanup();
});

class ResizeObserverMock implements ResizeObserver {
  disconnect() {}
  observe() {}
  unobserve() {}
}

globalThis.ResizeObserver ??= ResizeObserverMock;

// jsdom's selector engine (nwsapi 2.2.27) resolves ":modal" by calling
// element.matches(":modal"), which in jsdom is nwsapi again. It recurses until
// the stack overflows, over and over, and blocks the worker for seconds each
// time floating-ui positions an overlay. jsdom has no top layer, so nothing is
// ever modal. Fixed upstream in nwsapi 2.2.28: remove this once it is installed.
const nativeMatches = Element.prototype.matches;
Element.prototype.matches = function matches(this: Element, selectors: string) {
  return selectors === ":modal" ? false : nativeMatches.call(this, selectors);
};
