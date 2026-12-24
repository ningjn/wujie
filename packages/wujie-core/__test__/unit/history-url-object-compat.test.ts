import { patchIframeHistory } from "../../src/iframe";

const appHostPath = "http://localhost:7600";

/**
 * 守护子应用 history 方法的既有入参行为：省略地址或传入 null 时只写入历史记录状态，地址不变。
 *
 * 上游 PR #1190 让这两个方法接受 URL 对象，这里锁定的是它不该改变的部分；
 * 修复前后都应通过，属于特征测试。与上游用例分开存放（见 history-url-object.test.ts）。
 */
describe("子应用 history 的既有入参保持原行为", () => {
  const mainHostPath = window.location.origin;

  beforeEach(() => {
    window.history.replaceState(null, "", "/app/home");
    (window as any).__WUJIE = { sync: false, id: "app" };
    patchIframeHistory(window, appHostPath, mainHostPath);
  });

  afterEach(() => {
    delete (window.history as any).pushState;
    delete (window.history as any).replaceState;
    delete (window as any).__WUJIE;
    window.history.replaceState(null, "", "/");
  });

  (["pushState", "replaceState"] as const).forEach((method) => {
    it(`${method} 省略地址时只写入状态`, () => {
      window.history[method]({ from: "omitted" }, "");

      expect(window.history.state).toEqual({ from: "omitted" });
      expect(window.location.href).toBe(`${mainHostPath}/app/home`);
    });

    it(`${method} 传入 null 时只写入状态`, () => {
      window.history[method]({ from: "null" }, "", null);

      expect(window.history.state).toEqual({ from: "null" });
      expect(window.location.href).toBe(`${mainHostPath}/app/home`);
    });
  });
});
