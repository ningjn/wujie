import { appInfoMap } from "./common";
import { awaitConsoleLogMessage } from "./utils";

/** vite 子应用的地址：相对地址应按它补全，而不是按主应用的 8000 端口 */
const CHILD_HOST = "http://localhost:7500";

/** 主应用的地址：子应用的资源不应该按它发出请求 */
const MAIN_HOST = "http://localhost:8000";

type RequestLike = { url: () => string };

/**
 * 子应用相对资源地址在真实浏览器里的补全结果。
 *
 * jsdom 不实现 srcset 的候选解析，也不发资源请求，所以下面几件事只能在 Chromium 里核对：
 * 1. a.png,b.png 原生就是单个 URL，经无界补全后仍是单个 URL，并按子应用地址解析——
 *    这是本分支不吸收 PR #1170（按逗号无条件拆分）的依据；
 * 2. innerHTML 写入的相对地址按子应用地址补全；
 * 3. 已挂载节点写 innerHTML 时地址在插入前就已补全（object data、iframe src 这类资源在插入文档的
 *    瞬间就按当时的属性值发请求，写入后再改地址就来不及了）。
 */
describe("Vue3 host relative resource urls", () => {
  /** 本用例注册的 request 监听器，结束时统一移除（断言中途失败时也不留在 page 上） */
  const requestListeners: Array<(request: RequestLike) => void> = [];

  /** 开始记录满足条件的请求，返回持续累积的地址数组 */
  function trackRequests(match: (url: string) => boolean): string[] {
    const urls: string[] = [];
    const listener = (request: RequestLike) => {
      const url = request.url();
      if (match(url)) urls.push(url);
    };
    requestListeners.push(listener);
    page.on("request", listener);
    return urls;
  }

  beforeAll(async () => {
    await page.evaluateOnNewDocument(() => {
      localStorage.clear();
      localStorage.setItem("preload", "false");
      localStorage.setItem("degrade", "false");
    });
    await page.goto("http://localhost:8000/");
  });

  afterEach(async () => {
    page.removeAllListeners("console");
    requestListeners.forEach((listener) => page.removeListener("request", listener));
    requestListeners.length = 0;
  });

  it("a.png,b.png 是单个 URL：浏览器原生如此，经无界补全后仍然如此", async () => {
    // 先进入 vite 子应用，避免把子应用自身的资源请求混进下面的统计
    const mounted = awaitConsoleLogMessage(page, appInfoMap.vite.mountedMessage);
    await page.click(appInfoMap.vite.linkSelector);
    await mounted;
    await page.waitForSelector('wujie-app[data-wujie-id="vite"]');

    // 每次带一个唯一的查询串，排除缓存与历史请求的干扰
    const token = Date.now();
    const childValue = `a.png,b.png?t=${token}`;
    const childExpected = `${CHILD_HOST}/${childValue}`;

    const requests = trackRequests(() => true);

    // 原生行为：主文档里直接写 srcset，浏览器把它当作一个候选地址去请求。
    // 请求在元素插入文档后立即发出，等待必须在求值之前注册
    const nativeExpected = `${MAIN_HOST}/probe/${childValue}`;
    const nativeRequest = page.waitForRequest((request) => request.url() === nativeExpected, { timeout: 5000 });
    await page.evaluate((value) => {
      const img = document.createElement("img");
      img.srcset = `probe/${value}`;
      document.body.appendChild(img);
      img.remove();
    }, childValue);
    await nativeRequest;

    // 经无界补全：在子应用 realm 里创建图片并写入 srcset，再挂进渲染根
    const childRequest = page.waitForRequest((request) => request.url() === childExpected, { timeout: 5000 });
    const childAttribute = await page.evaluate(
      (args: { childName: string; value: string; appName: string }) => {
        const childWindow = Array.from(window.frames).find((frame) => frame.name === args.childName) as any;
        const img = childWindow.document.createElement("img");
        img.setAttribute("srcset", args.value);
        const app = document.querySelector(`wujie-app[data-wujie-id="${args.appName}"]`) as any;
        app.shadowRoot.body.appendChild(img);
        return img.getAttribute("srcset");
      },
      { childName: appInfoMap.vite.name, value: childValue, appName: appInfoMap.vite.name }
    );
    expect(childAttribute).toBe(childExpected);
    await childRequest;

    // 子应用源上请求的是整体这一个地址，没有被拆成 a.png 与 b.png 两个请求
    const childImageRequests = requests.filter(
      (url) => url.startsWith(`${CHILD_HOST}/a.png`) || url.startsWith(`${CHILD_HOST}/b.png`)
    );
    expect(childImageRequests).toContain(childExpected);
    expect(childImageRequests.filter((url) => url !== childExpected)).toEqual([]);
  });

  it("innerHTML 写入的相对地址按子应用地址补全", async () => {
    const token = Date.now();
    const result = await page.evaluate(
      (args: { childName: string; token: number; appName: string }) => {
        const childWindow = Array.from(window.frames).find((frame) => frame.name === args.childName) as any;
        const app = document.querySelector(`wujie-app[data-wujie-id="${args.appName}"]`) as any;
        const holder = childWindow.document.createElement("div");
        holder.innerHTML = `<img src="./relative.png?t=${args.token}"><a href="./page?t=${args.token}">link</a>`;
        app.shadowRoot.body.appendChild(holder);
        return {
          imgSrc: holder.querySelector("img").getAttribute("src"),
          linkHref: holder.querySelector("a").getAttribute("href"),
        };
      },
      { childName: appInfoMap.vite.name, token, appName: appInfoMap.vite.name }
    );

    expect(result.imgSrc).toBe(`${CHILD_HOST}/relative.png?t=${token}`);
    expect(result.linkHref).toBe(`${CHILD_HOST}/page?t=${token}`);
  });

  it("已挂载节点写 innerHTML：资源地址在插入前就已补全，不按主应用地址发请求", async () => {
    // object 的 data、iframe 的 src 这类资源在元素插入文档的瞬间就按当时的属性值发请求
    // （Chromium 实测：插入后即使在同一同步段里改掉属性，旧地址的请求也已经发出）。
    // 所以无界对已挂载节点先在惰性文档里解析并补全，再整段写入。
    // img 的 src、video 的 poster 请求是异步的，用来验证这条路径区分不出对错，故不用。
    const token = Date.now();
    const expected = `${CHILD_HOST}/object-data.png?t=${token}`;
    const dataRequests = trackRequests((url) => url.includes("/object-data.png"));
    const requestPromise = page.waitForRequest((request) => request.url() === expected, { timeout: 5000 });

    await page.evaluate(
      (args: { childName: string; token: number; appName: string }) => {
        const childWindow = Array.from(window.frames).find((frame) => frame.name === args.childName) as any;
        const app = document.querySelector(`wujie-app[data-wujie-id="${args.appName}"]`) as any;
        // 先把容器挂进渲染根，再对这个已挂载的容器写 innerHTML
        const container = childWindow.document.createElement("div");
        app.shadowRoot.body.appendChild(container);
        container.innerHTML = `<object data="./object-data.png?t=${args.token}"></object>`;
      },
      { childName: appInfoMap.vite.name, token, appName: appInfoMap.vite.name }
    );

    await requestPromise;

    // 按子应用地址发出了请求，且没有先按主应用地址发出
    expect(dataRequests).toContain(expected);
    expect(dataRequests.filter((url) => url.startsWith(`${MAIN_HOST}/`))).toEqual([]);
  });
});
