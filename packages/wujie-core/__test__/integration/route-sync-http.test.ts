import { appInfoMap } from "./common";
import { awaitConsoleLogMessage } from "./utils";

type HostSnapshot = {
  appCount: number;
  rendered: boolean;
  iframeCount: number;
  appRoute: string | null;
};

/**
 * 主应用文档里 vite 容器、iframe 数量与同步参数的当前状态
 */
function snapshotHost(): Promise<HostSnapshot> {
  return page.evaluate(() => {
    const apps = document.querySelectorAll('wujie-app[data-wujie-id="vite"]');
    return {
      appCount: apps.length,
      rendered: !!apps[0]?.shadowRoot?.querySelector("html"),
      iframeCount: document.querySelectorAll("iframe").length,
      appRoute: new URL(window.location.href).searchParams.get("vite"),
    };
  });
}

/**
 * 子应用路由只是含有 http 子串时，主应用回退历史记录不得把它当成整页跳转。
 *
 * processAppForHrefJump 以主应用地址上的子应用路由判断是否发生了 location.href 跳转。
 * 未锚定的 /http/ 会把 /http-cache 这类普通路由误判为跳转：浏览器回退时清空 wujie-app 容器、
 * 换成一个 iframe，子应用随之消失。jsdom 用例只验证没有调用替换渲染函数，这里检查真实浏览器里
 * 回退之后的最终 DOM。
 *
 * 子应用自己切换路由只在沙箱 iframe 上推历史记录，主窗口靠 replaceState 同步地址，不触发主窗口的
 * popstate；所以必须由主应用先推入一条历史记录，再回退。
 */
describe("Vue3 host goes back in history with an http substring in the app route", () => {
  beforeAll(async () => {
    await page.evaluateOnNewDocument(() => {
      localStorage.clear();
      localStorage.setItem("preload", "false");
      localStorage.setItem("degrade", "false");
    });
    await page.goto("http://localhost:8000/");
  });

  // 每条用例结束都清掉本用例注册的 console 监听
  afterEach(async () => {
    page.removeAllListeners("console");
  });

  it("keeps the vite app in place after the host goes back", async () => {
    const entry = appInfoMap.vite.entryLifecycles.map((message) => awaitConsoleLogMessage(page, message));
    await page.click(appInfoMap.vite.linkSelector);
    await Promise.all(entry);

    // 子应用把路由同步为含 http 子串的普通路径
    await page.evaluate(() => {
      const sandbox = Array.from(window.frames).find((frame) => frame.name === "vite") as any;
      sandbox.__WUJIE.proxy.history.pushState(null, "", "/http-cache");
    });
    await page.waitForFunction(() => new URL(window.location.href).searchParams.get("vite") === "/http-cache", {
      polling: 100,
    });
    const before = await snapshotHost();

    // 主应用推入一条历史记录后回退。用页面内的 history.back()，它与用户按浏览器后退是同一条路径
    // （puppeteer 14.4.1 的 page.goBack() 在这个页面上同样能驱动 popstate，实施时实测过）。
    // 这个监听器最后注册，轮到它时此前的 popstate 监听都已同步执行完。
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          window.addEventListener("popstate", () => setTimeout(resolve, 0), { once: true });
          window.history.pushState(window.history.state, "", window.location.href);
          window.history.back();
        })
    );
    const after = await snapshotHost();

    // 元断言：回退前主应用地址上确实是这条子应用路由、容器已渲染，用例不是空过
    expect(before.appRoute).toBe("/http-cache");
    expect(before.appCount).toBe(1);
    expect(before.rendered).toBe(true);

    // 回退之后：容器里仍是已渲染的 wujie-app、没有多出 iframe、地址上的子应用路由不变
    expect(after.appCount).toBe(1);
    expect(after.rendered).toBe(true);
    expect(after.iframeCount).toBe(before.iframeCount);
    expect(after.appRoute).toBe("/http-cache");
  });
});
