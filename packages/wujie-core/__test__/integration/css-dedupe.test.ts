import { appInfoMap } from "./common";
import { awaitConsoleLogMessage } from "./utils";

/** vite 的 dev server 对 `?direct` 请求返回原始 CSS（不带时返回包装成 JS 模块的版本） */
const SHARED_CSS = "http://localhost:7500/src/index.css?direct";

/**
 * 子应用运行期动态插入同地址外链样式时，无界只生成一份 <style>、只请求一次。
 *
 * 去重查找只查 sandbox iframe 的文档，靠运行时的文档查询路由命中渲染根里的样式。
 * 这条路由在 jsdom 里只能靠夹具模拟，所以放到真实浏览器里再验一遍。
 */
describe("Vue3 host css dedupe", () => {
  beforeAll(async () => {
    await page.evaluateOnNewDocument(() => {
      localStorage.clear();
      localStorage.setItem("preload", "false");
      localStorage.setItem("degrade", "false");
    });
    await page.goto("http://localhost:8000/");
  });

  afterEach(async () => {
    // 用例中途失败时，注册在 page 上的监听器也要清掉
    page.removeAllListeners("console");
    page.removeAllListeners("request");
  });

  it("同一地址的外链样式动态插入两次，只生成一份 style、只请求一次", async () => {
    const mounted = awaitConsoleLogMessage(page, appInfoMap.vite.mountedMessage);
    await page.click(appInfoMap.vite.linkSelector);
    await mounted;
    await page.waitForSelector('wujie-app[data-wujie-id="vite"]');

    const requests: string[] = [];
    const onRequest = (request: { url: () => string }) => {
      if (request.url() === SHARED_CSS) requests.push(request.url());
    };
    page.on("request", onRequest);

    // 回调会被序列化到浏览器里执行，不能用 async/await（编译产物依赖的辅助函数在页面里不存在）
    const result = await page.evaluate(
      (args: { childName: string; href: string; appName: string }) => {
        const childWindow = Array.from(window.frames).find((frame) => frame.name === args.childName) as any;
        const childDocument = childWindow.__WUJIE.proxy.document;
        // 插入一个外链样式，等无界派发 load（先 appendChild 后注册监听，与 Vite preload 的顺序一致）
        const insertLink = () =>
          new Promise<void>((resolve, reject) => {
            const link = childDocument.createElement("link");
            link.setAttribute("rel", "stylesheet");
            link.setAttribute("href", args.href);
            const timer = setTimeout(() => reject(new Error("link load timeout")), 5000);
            link.addEventListener("load", () => {
              clearTimeout(timer);
              resolve();
            });
            childDocument.head.appendChild(link);
          });
        return insertLink()
          .then(insertLink)
          .then(() => {
            const app = document.querySelector(`wujie-app[data-wujie-id="${args.appName}"]`) as any;
            const styles = Array.from(
              app.shadowRoot.querySelectorAll(`style[data-wujie-css-href="${args.href}"]`)
            ) as any[];
            return { styleCount: styles.length, contentLengths: styles.map((style) => style.textContent.length) };
          });
      },
      { childName: appInfoMap.vite.name, href: SHARED_CSS, appName: appInfoMap.vite.name }
    );
    page.removeListener("request", onRequest);

    // 夹具前提：该地址返回的是非空 CSS。内容为空会走失败重试路径，那不是去重路径
    expect(result.contentLengths[0]).toBeGreaterThan(0);
    expect(result.styleCount).toBe(1);
    expect(requests).toHaveLength(1);
  });
});
