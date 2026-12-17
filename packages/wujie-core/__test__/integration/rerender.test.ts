import { appInfoMap } from "./common";
import { awaitConsoleLogMessage } from "./utils";

/**
 * 等某个子应用的启动队列落定，即 vue3 封装发起的 startApp 已经返回。
 *
 * 必须等它落定再离开子应用：封装在 startApp 返回时会检查组件是否已卸载，已卸载则销毁 sandbox
 * （孤儿清理）。在那之前离开，再次进入走的是销毁重建而不是复用，下面的断言就会落在首次渲染路径上。
 */
function waitStartQueueSettled(appName: string): Promise<string> {
  return page.evaluate((name) => {
    const queue = (window as any).__WUJIE_QUEUE;
    return queue && queue[name] ? queue[name].then(() => "settled") : Promise.resolve("missing");
  }, appName);
}

/**
 * 单例模式子应用再次进入后，渲染根里的元素必须与首次渲染一样带元素补丁。
 *
 * vite 子应用非保活且带生命周期钩子：离开后再次进入时，无界复用 sandbox 并重新渲染模板，
 * head/body 的子节点以克隆体的形式进入新 html。本用例在真实浏览器里检查这些最终元素，
 * 而不是只依赖 jsdom 单测 —— jsdom 夹具与运行时的 realm 关系存在差异，出过假阳性。
 */
describe("Vue3 host rerender consistency", () => {
  beforeAll(async () => {
    await page.evaluateOnNewDocument(() => {
      localStorage.clear();
      localStorage.setItem("preload", "false");
      localStorage.setItem("degrade", "false");
    });
    await page.goto("http://localhost:8000/");
  });

  // 每条用例结束都清掉本用例注册的 console 监听，避免同文件后续用例叠加收集
  afterEach(async () => {
    page.removeAllListeners("console");
  });

  it("vite 子应用再次进入后渲染根只有一个 html 且静态元素带补丁", async () => {
    const logs: string[] = [];
    page.on("console", (msg) => logs.push(msg.text()));

    // 首次进入 vite
    const firstEntry = appInfoMap.vite.entryLifecycles.map((message) => awaitConsoleLogMessage(page, message));
    await page.click(appInfoMap.vite.linkSelector);
    await Promise.all(firstEntry);
    expect(await waitStartQueueSettled("vite")).toBe("settled");

    // 离开 vite 回到首页
    const lastLeaveMessage = appInfoMap.vite.leaveLifecycles[appInfoMap.vite.leaveLifecycles.length - 1];
    const leave = appInfoMap.vite.leaveLifecycles.map((message) => awaitConsoleLogMessage(page, message));
    await page.click("a[href='/home']");
    await Promise.all(leave);
    const leaveEndIndex = logs.lastIndexOf(lastLeaveMessage);

    // 再次进入 vite：单例模式复用 sandbox 并重新渲染模板，不再触发 beforeLoad
    const reenter = appInfoMap.vite.entryLifecycles.slice(1).map((message) => awaitConsoleLogMessage(page, message));
    await page.click(appInfoMap.vite.linkSelector);
    await Promise.all(reenter);
    expect(await waitStartQueueSettled("vite")).toBe("settled");

    // 元断言：再次进入必须复用 sandbox。若出现 beforeLoad 说明 sandbox 被销毁重建，
    // 下面检查的就是首次渲染路径，用例会空过。
    const reenterLogs = logs.slice(leaveEndIndex + 1);
    expect(reenterLogs).toContain(appInfoMap.vite.mountedMessage);
    expect(reenterLogs).not.toContain(appInfoMap.vite.entryLifecycles[0]);

    const result = await page.evaluate(() => {
      const app = document.querySelector('wujie-app[data-wujie-id="vite"]');
      const root = app && app.shadowRoot;
      if (!root) return { rendered: false, htmlCount: 0, staticCount: 0, patchedCount: 0 };
      // 入口 HTML 里的静态元素：head 的 meta/title/link 与 Vue 的挂载容器
      const staticElements = Array.from(root.querySelectorAll("head > meta, head > title, head > link, body > #app"));
      return {
        rendered: true,
        htmlCount: root.querySelectorAll("html").length,
        staticCount: staticElements.length,
        patchedCount: staticElements.filter((element) => (element as any)._hasPatch === true).length,
      };
    });

    expect(result.rendered).toBe(true);
    expect(result.htmlCount).toBe(1);
    expect(result.staticCount).toBeGreaterThan(0);
    expect(result.patchedCount).toBe(result.staticCount);
  });
});
