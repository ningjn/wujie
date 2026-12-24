import { appInfoMap } from "./common";
import { awaitConsoleLogMessage } from "./utils";

type Method = "pushState" | "replaceState";

/**
 * 主应用地址上 vite 子应用的同步参数与主应用的原始查询串
 */
function readHostSearch(): Promise<{ route: string | null; search: string }> {
  return page.evaluate(() => ({
    route: new URL(window.location.href).searchParams.get("vite"),
    search: window.location.search,
  }));
}

/**
 * 子应用代码看到的自身地址（经代理的 location）
 */
function readSubAppPath(): Promise<string> {
  return page.evaluate(() => {
    const sandbox = Array.from(window.frames).find((frame) => frame.name === "vite") as any;
    const location = sandbox.__WUJIE.proxy.location;
    return location.pathname + location.search + location.hash;
  });
}

/**
 * 在子应用的 realm 里调用它的 history 方法，与 SvelteKit 这类路由库的用法一致：
 * URL 对象用子应用自己的构造器、以子应用代码看到的 location.href 为基准创建，
 * 因此地址带子应用的 host 前缀，与传入相对路径字符串时落在同一个取址结果上。
 */
function callInSubApp(method: Method, path: string, as: "string" | "url"): Promise<void> {
  return page.evaluate(
    (appName, methodArg, pathArg, asArg) => {
      const sandbox = Array.from(window.frames).find((frame) => frame.name === appName) as any;
      const base = sandbox.__WUJIE.proxy.location.href;
      const url = asArg === "url" ? new sandbox.URL(pathArg, base) : pathArg;
      sandbox.history[methodArg]({ from: asArg }, "", url);
    },
    "vite",
    method,
    path,
    as
  );
}

/**
 * 等主应用地址上的子应用路由变成期望值，返回此时主应用的原始查询串
 */
async function waitHostRoute(expected: string): Promise<string> {
  await page.waitForFunction(
    (route) => new URL(window.location.href).searchParams.get("vite") === route,
    { polling: 100 },
    expected
  );
  const state = await readHostSearch();
  expect(state.route).toBe(expected);
  return state.search;
}

/**
 * 子应用以 URL 对象调用 history 方法时，主应用的路由同步与传入等价字符串完全一致。
 *
 * 被接管的 pushState / replaceState 原先按字符串处理地址入参，传入 URL 对象会抛出
 * TypeError，导航不发生。jsdom 用例只验证地址本身；这里在真实浏览器里确认沙箱里的调用
 * 确实同步到了主应用地址上。
 */
describe("Vue3 host syncs sub-app history calls made with URL objects", () => {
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

  it("treats URL objects like the equivalent string for pushState and replaceState", async () => {
    const entry = appInfoMap.vite.entryLifecycles.map((message) => awaitConsoleLogMessage(page, message));
    await page.click(appInfoMap.vite.linkSelector);
    await Promise.all(entry);

    // 先以字符串调用：确认同步通道本身可用，后面的等待不是空过
    await callInSubApp("pushState", "/url-object/string", "string");
    await waitHostRoute("/url-object/string");

    // 以 URL 对象调用 pushState：主应用同步参数与子应用自身地址都更新
    await callInSubApp("pushState", "/url-object/from-url#top", "url");
    await waitHostRoute("/url-object/from-url#top");
    expect(await readSubAppPath()).toBe("/url-object/from-url#top");

    // 同一地址先后以 URL 对象和等价字符串到达，主应用查询串与子应用地址应完全相同。
    // 每次调用前地址都停在别处，调用生效才会等到期望值。
    await callInSubApp("pushState", "/url-object/same", "url");
    const searchByUrlObject = await waitHostRoute("/url-object/same");
    const subAppPathByUrlObject = await readSubAppPath();
    await callInSubApp("pushState", "/url-object/other", "string");
    await waitHostRoute("/url-object/other");
    await callInSubApp("replaceState", "/url-object/same", "string");
    const searchByString = await waitHostRoute("/url-object/same");
    expect(searchByString).toBe(searchByUrlObject);
    expect(await readSubAppPath()).toBe(subAppPathByUrlObject);

    // 以 URL 对象调用 replaceState
    await callInSubApp("replaceState", "/url-object/replaced", "url");
    await waitHostRoute("/url-object/replaced");

    // 子应用容器仍然挂载
    const mounted = await page.evaluate(() => {
      const app = document.querySelector('wujie-app[data-wujie-id="vite"]');
      return !!(app && app.shadowRoot && app.shadowRoot.querySelector("html"));
    });
    expect(mounted).toBe(true);
  });
});
