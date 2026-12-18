/**
 * CSS 去重查找域回归测试（OpenSpec change: fix-css-dedupe-render-scope）
 *
 * 背景：上游 PR #1109 的「按 href 去重外链 CSS」依赖 findStyleByCssHref 在入口内联样式所在的树内查找。
 * 实现查的是 sandbox iframe 的 contentDocument，而入口 HTML 内联出来的
 * <style data-wujie-css-href> 落在渲染根上：
 *   - 非降级（shadow-root 模式）：shadowRoot.head
 *   - 降级模式：渲染 iframe 的 document
 * 两者能对上，靠的是运行时的文档查询路由：patchDocumentEffect 在 iframe 的 Document.prototype 上
 * 安装 getter，返回 proxyDocument 上的查询方法，iframe 文档上的查询因此落在渲染根。
 *
 * 本分支曾把查找域改成直接取 sandbox 持有的渲染根，2026-12-17 的真实浏览器并排实测证明那是
 * 运行时等价的冗余写法，已收敛回上游写法。本夹具安装与运行时相同的真实补丁
 * （proxyGenerator + patchDocumentEffect），所以「只查 iframe 文档」在这里同样能命中；
 * 文件头的元断言守住了这个夹具前提，补丁没装上时用例会先在那里失败，而不是悄悄退回假阳性。
 *
 * 本文件覆盖的是**真实劫持链路**（patchRenderEffect + 动态插入 <link>），
 * 而不只是 findStyleByCssHref 这个纯函数——纯函数测试无法发现查找域写错。
 */

export {};

const { patchRenderEffect, findStylesByCssHref } = require("../../src/effect");
const { patchGetRootNode, patchDocumentEffect } = require("../../src/iframe");
const { proxyGenerator, localGenerator } = require("../../src/proxy");
const { EventCleanupTracker } = require("../../src/tracker");
const { addSandboxCacheWithWujie, deleteWujieById } = require("../../src/common");
const { processCssLoader, clearAssetsCache } = require("../../src/entry");
const { genLinkReplaceSymbol } = require("../../src/template");
const { appRouteParse } = require("../../src/utils");

const CHILD_URL = "http://child.example.com/index.html";

/** 模块级 sandbox 缓存里的 id，测试结束后统一清理 */
const usedIds: string[] = [];

afterEach(() => {
  document.body.innerHTML = "";
  // 断言中途失败时也能清理，避免污染同 worker 的其它用例
  usedIds.forEach((id) => deleteWujieById(id));
  usedIds.length = 0;
  // 模块级 styleCache/scriptCache 共享，清掉避免用例之间串味
  clearAssetsCache();
  jest.restoreAllMocks();
});

/** 等待劫持链路中的样式内容 promise 落定 */
function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function createSandbox(id: string, iframe: HTMLIFrameElement, fetchImpl?: () => Promise<any>): any {
  return {
    id,
    styleSheetElements: [],
    replace: (html: string) => html,
    fetch: fetchImpl || (() => Promise.resolve(new Response(".dedupe{color:red}"))),
    plugins: [],
    iframe,
    lifecycles: { loadError: () => undefined },
    proxyLocation: new URL(CHILD_URL) as any,
    fiber: false,
    degrade: false,
    // 非去重路径会走到 handleStylesheetElementPatch，需要这两个字段存在
    inject: {},
    deferredStyleObservers: [],
  };
}

/**
 * 按运行时的方式给 sandbox iframe 装上文档查询路由（Wujie 构造函数 + initIframeDom）：
 * 1. 按模式用真实的生成器造出 proxyDocument——非降级用 proxyGenerator（查询落在 shadowRoot），
 *    降级用 localGenerator（查询落在渲染 iframe 的文档）
 * 2. 装补丁之前先把原生方法存到 __WUJIE_RAW_*__，文档代理内部靠它们调用原生实现
 * 3. 安装真实的 patchDocumentEffect：iframe 文档上的查询从此被路由到渲染根
 *
 * 调用前须已设置 iframeWindow.__WUJIE（运行时语义：它与 sandbox 缓存里的对象是同一个）。
 * 去重查找只查 sandbox iframe 文档，能否命中渲染根里的样式全靠这条路由。
 */
function installRuntimeDocumentRouting(iframeWindow: any, sandbox: any, iframe: HTMLIFrameElement): void {
  const { urlElement, appHostPath } = appRouteParse(CHILD_URL);
  const mainHostPath = window.location.protocol + "//" + window.location.host;
  const generator = sandbox.degrade ? localGenerator : proxyGenerator;
  const { proxyDocument } = generator(iframe, urlElement, mainHostPath, appHostPath);
  sandbox.proxyDocument = proxyDocument;
  sandbox.eventCleanupTracker = new EventCleanupTracker();
  iframeWindow.__WUJIE_RAW_DOCUMENT_QUERY_SELECTOR__ = iframeWindow.Document.prototype.querySelector;
  iframeWindow.__WUJIE_RAW_DOCUMENT_QUERY_SELECTOR_ALL__ = iframeWindow.Document.prototype.querySelectorAll;
  iframeWindow.__WUJIE_RAW_DOCUMENT_CREATE_ELEMENT__ = iframeWindow.Document.prototype.createElement;
  iframeWindow.__WUJIE_RAW_DOCUMENT_CREATE_TEXT_NODE__ = iframeWindow.Document.prototype.createTextNode;
  iframeWindow.__WUJIE_RAW_DOCUMENT_HEAD__ = iframeWindow.document.head;
  patchDocumentEffect(iframeWindow);
}

/**
 * 构造 shadow-root 模式的渲染根，并按需在 head 内放入入口 HTML 内联出来的 style。
 *
 * 按运行时真实契约构造（shadow.ts renderTemplateToHtml + iframe.ts patchNodeEffect）：
 * 1. 渲染根 html/head/body 由 sandbox iframe 的 document 创建（iframe realm 节点）
 * 2. iframeWindow.__WUJIE.shadowRoot 指向渲染根
 * 3. iframe realm 的 Node.prototype.getRootNode 装上真实补丁（patchGetRootNode），
 *    渲染根内节点的根查询被改写为返回 sandbox iframe 文档
 *
 * 曾用主 realm document.createElement("head") 构造渲染根，原型链不受补丁影响，
 * 导致去重查找域 bug 在单测中假阳性。
 */
function createShadowRender(href: string, id: string, fetchImpl?: () => Promise<any>, withEntryStyle = true) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const shadowRoot: any = host.attachShadow({ mode: "open" });

  const iframe = document.createElement("iframe");
  document.body.appendChild(iframe);
  const iframeWindow = iframe.contentWindow;
  const iframeDocument = iframeWindow.document;
  // 装补丁之前取到的 iframe 文档自己的根元素，供元断言判断节点是否在这棵树里
  const nativeDocumentElement = iframeDocument.documentElement;

  const html = iframeDocument.createElement("html");
  html.innerHTML = "<head></head><body></body>";
  const head = html.querySelector("head");
  const body = html.querySelector("body");
  if (withEntryStyle) {
    const entryStyle = iframeDocument.createElement("style");
    entryStyle.setAttribute("data-wujie-css-href", href);
    entryStyle.textContent = `/* ${href} */.entry{color:blue}`;
    head.appendChild(entryStyle);
  }
  shadowRoot.appendChild(html);
  shadowRoot.head = head;
  shadowRoot.body = body;

  // 运行时语义：__WUJIE 与 sandbox 缓存里的对象是同一个，且持有渲染根引用
  const sandbox = createSandbox(id, iframe, fetchImpl);
  sandbox.shadowRoot = shadowRoot;
  (iframeWindow as any).__WUJIE = sandbox;
  installRuntimeDocumentRouting(iframeWindow, sandbox, iframe);
  patchGetRootNode(iframeWindow);
  addSandboxCacheWithWujie(id, sandbox);
  usedIds.push(id);
  patchRenderEffect(shadowRoot, id, false);
  return {
    shadowRoot,
    sandbox,
    host,
    iframe,
    iframeWindow,
    iframeDocument,
    nativeDocumentElement,
    renderHead: head,
  };
}

describe("CSS 按 href 去重 / 查找域必须是渲染根", () => {
  it("测试环境元断言：渲染根 head 的 getRootNode 被真实补丁改写为 sandbox iframe 文档", () => {
    // 防环境失真的哨兵：若 jsdom realm 行为变化导致补丁不生效（本断言失败），
    // 其余「去重」用例可能退回假阳性，须先修测试环境再信任结果
    const href = "http://child.example.com/assets/meta.css";
    const { renderHead, iframeDocument } = createShadowRender(href, "css-dedupe-meta", undefined, false);
    expect(renderHead.getRootNode()).toBe(iframeDocument);
  });

  it("测试环境元断言：sandbox iframe 文档上的查询被路由到渲染根（与运行时同一机制）", () => {
    // 防环境失真的哨兵：去重查找只查 sandbox iframe 文档，能否命中渲染根里的样式全靠这条路由。
    // 补丁没装上时本用例先失败，其余「去重」用例随之失败，而不是空过
    const href = "http://child.example.com/assets/meta-route.css";
    const { shadowRoot, iframeWindow, iframeDocument, nativeDocumentElement, renderHead } = createShadowRender(
      href,
      "css-dedupe-meta-route"
    );
    const entryStyle = renderHead.querySelector("style");

    // 入口样式挂在渲染根（主文档的 shadow tree）里，并不在 sandbox iframe 文档自己的树里。
    // （不能用 getRootNode 判断：它已被 patchGetRootNode 改写，见上一条元断言）
    expect(shadowRoot.contains(entryStyle)).toBe(true);
    expect(nativeDocumentElement.contains(entryStyle)).toBe(false);
    // 经 iframe 文档的查询能找到它
    expect(iframeDocument.querySelectorAll("style")).toHaveLength(1);
    expect(iframeDocument.querySelector(`style[data-wujie-css-href="${href}"]`)).toBe(entryStyle);
    // 路由由 patchDocumentEffect 安装在原型上的访问器提供，不是原生方法
    const querySelectorAllDescriptor = Object.getOwnPropertyDescriptor(
      (iframeWindow as any).Document.prototype,
      "querySelectorAll"
    );
    expect(typeof querySelectorAllDescriptor?.get).toBe("function");
  });

  it("shadow-root 模式：入口 HTML 已内联同 href 样式时不再重复生成 style", async () => {
    const href = "http://child.example.com/assets/index.css";
    const id = "css-dedupe-shadow";
    const { shadowRoot } = createShadowRender(href, id);

    const link = document.createElement("link");
    link.setAttribute("rel", "stylesheet");
    link.setAttribute("href", href);

    // 命中去重后应向原 link 补发 load，且消费方是在 appendChild 返回之后才注册监听
    // （Vite preload 的真实顺序），因此必须是异步派发
    let loaded = 0;
    shadowRoot.head.appendChild(link);
    link.addEventListener("load", () => {
      loaded += 1;
    });

    expect(loaded).toBe(0);
    await flush();

    expect(shadowRoot.querySelectorAll("style[data-wujie-css-href]")).toHaveLength(1);
    expect(loaded).toBe(1);
  });

  it("降级模式：入口 HTML 已内联同 href 样式时不再重复生成 style", async () => {
    const href = "http://child.example.com/assets/degrade.css";
    const id = "css-dedupe-degrade";

    // 降级模式有两个 iframe：跑 JS 的 sandbox iframe 与承载 DOM 的渲染 iframe
    const sandboxIframe = document.createElement("iframe");
    document.body.appendChild(sandboxIframe);
    const renderIframe = document.createElement("iframe");
    document.body.appendChild(renderIframe);

    const renderDocument = renderIframe.contentDocument as Document;
    renderDocument.open();
    renderDocument.write(
      `<html><head><style data-wujie-css-href="${href}">/* ${href} */.entry{color:blue}</style></head><body></body></html>`
    );
    renderDocument.close();

    const sandbox = createSandbox(id, sandboxIframe);
    sandbox.degrade = true;
    // 降级模式：sandbox.document 即渲染 iframe 的文档（sandbox.ts initRenderIframeAndContainer）
    sandbox.document = renderDocument;
    // 运行时语义：__WUJIE 与 sandbox 缓存里的对象是同一个
    const sandboxWindow = sandboxIframe.contentWindow as any;
    sandboxWindow.__WUJIE = sandbox;
    // 降级模式的查询路由落在渲染 iframe 的文档上（localGenerator），与运行时一致
    installRuntimeDocumentRouting(sandboxWindow, sandbox, sandboxIframe);
    addSandboxCacheWithWujie(id, sandbox);
    usedIds.push(id);
    patchRenderEffect(renderDocument as any, id, true);

    const link = document.createElement("link");
    link.setAttribute("rel", "stylesheet");
    link.setAttribute("href", href);
    (renderDocument.head as any).appendChild(link);
    await flush();

    expect(renderDocument.querySelectorAll("style[data-wujie-css-href]")).toHaveLength(1);
  });

  it("href 含非法选择器字符时去重查询不抛异常且不误命中", () => {
    const badHref = "http://child.example.com/assets/a\nb.css";
    const doc = document.implementation.createHTMLDocument("");
    // 文档内存在另一个同样含非法字符的 href，但与待查询的 badHref 不同
    doc.head.innerHTML = `<style data-wujie-css-href="http://child.example.com/assets/other\n.css"></style>`;

    expect(() => findStylesByCssHref(doc, badHref)).not.toThrow();
    expect(findStylesByCssHref(doc, badHref)).toHaveLength(0);
  });

  it("渲染根内已有 X 时插入 Y，应为 Y 生成独立的 style", async () => {
    const hrefX = "http://child.example.com/assets/x.css";
    const hrefY = "http://child.example.com/assets/y.css";
    const id = "css-dedupe-multi";

    const { shadowRoot } = createShadowRender(hrefX, id);

    const linkY = document.createElement("link");
    linkY.setAttribute("rel", "stylesheet");
    linkY.setAttribute("href", hrefY);
    shadowRoot.head.appendChild(linkY);
    await flush();

    const styles = Array.from(shadowRoot.querySelectorAll("style[data-wujie-css-href]")) as HTMLStyleElement[];
    // 入口的 X + 动态生成的 Y
    expect(styles).toHaveLength(2);
    expect(styles.some((style) => style.getAttribute("data-wujie-css-href") === hrefX)).toBe(true);
    expect(styles.some((style) => style.getAttribute("data-wujie-css-href") === hrefY)).toBe(true);
  });
});

describe("CSS 按 href 去重 / 加载失败不得阻断后续重试", () => {
  it("CSS 请求失败后再次插入同一地址，应重新请求并注入内容", async () => {
    const href = "http://child.example.com/assets/fail-then-retry.css";
    const id = "css-dedupe-retry";

    // 首次请求 404（fetchAssets 对 cssFlag 会 resolve 成 ""），第二次成功
    let fetchCount = 0;
    const fetchImpl = () => {
      fetchCount += 1;
      if (fetchCount === 1) {
        return Promise.resolve({ status: 404, text: () => Promise.resolve("") });
      }
      return Promise.resolve(new Response(".retry{color:green}"));
    };
    jest.spyOn(console, "error").mockImplementation(() => undefined);

    // 渲染根内没有入口 style，才能走到真实的「加载 → 失败 → 重试」链路
    const { shadowRoot } = createShadowRender(href, id, fetchImpl, false);

    const insertLink = () => {
      const link = document.createElement("link");
      link.setAttribute("rel", "stylesheet");
      link.setAttribute("href", href);
      shadowRoot.head.appendChild(link);
    };

    // 第一次：加载失败
    insertLink();
    await flush();
    expect(fetchCount).toBe(1);

    // 第二次：应重新请求，而不是被首次失败留下的空占位 style 去重掉
    insertLink();
    await flush();
    expect(fetchCount).toBe(2);

    const styles = Array.from(shadowRoot.querySelectorAll("style[data-wujie-css-href]")) as HTMLStyleElement[];
    expect(styles.some((style) => style.textContent.indexOf(".retry{color:green}") !== -1)).toBe(true);
  });
});

describe("CSS 按 href 去重 / 失败留下的空占位不阻断重试（上游语义）", () => {
  it("内容为空时占位保留但清 pending，后续插入重新请求", async () => {
    const href = "http://child.example.com/assets/empty-content.css";
    const id = "css-dedupe-empty-placeholder";

    let fetchCount = 0;
    const fetchImpl = () => {
      fetchCount += 1;
      return Promise.resolve({ status: 404, text: () => Promise.resolve("") });
    };
    jest.spyOn(console, "error").mockImplementation(() => undefined);

    const { shadowRoot } = createShadowRender(href, id, fetchImpl, false);

    const insertLink = () => {
      const link = document.createElement("link");
      link.setAttribute("rel", "stylesheet");
      link.setAttribute("href", href);
      shadowRoot.head.appendChild(link);
    };

    insertLink();
    await flush();
    expect(fetchCount).toBe(1);
    // 上游语义：失败时空占位保留在渲染根（标记在、pending 已清），
    // 后续插入靠「空样式不复用」重新请求
    const styles = Array.from(shadowRoot.querySelectorAll("style[data-wujie-css-href]")) as HTMLStyleElement[];
    expect(styles).toHaveLength(1);
    expect(styles[0].hasAttribute("data-wujie-css-pending")).toBe(false);

    insertLink();
    await flush();
    expect(fetchCount).toBe(2);
  });

  it("contentPromise reject 时（loadError 回调抛错）同样保留空占位且不阻断重试", async () => {
    const href = "http://child.example.com/assets/reject.css";
    const id = "css-dedupe-reject";

    const fetchImpl = () => Promise.resolve({ status: 404, text: () => Promise.resolve("") });
    jest.spyOn(console, "error").mockImplementation(() => undefined);

    const { shadowRoot, sandbox } = createShadowRender(href, id, fetchImpl, false);
    // 用户 loadError 回调抛错 → fetchAssets 的 catch 分支再次抛出 → contentPromise reject
    sandbox.lifecycles.loadError = () => {
      throw new Error("loadError boom");
    };

    let errored = 0;
    const link = document.createElement("link");
    link.setAttribute("rel", "stylesheet");
    link.setAttribute("href", href);
    shadowRoot.head.appendChild(link);
    link.addEventListener("error", () => {
      errored += 1;
    });
    await flush();

    expect(errored).toBe(1);
    const styles = Array.from(shadowRoot.querySelectorAll("style[data-wujie-css-href]")) as HTMLStyleElement[];
    expect(styles).toHaveLength(1);
    expect(styles[0].hasAttribute("data-wujie-css-pending")).toBe(false);
  });
});

describe("入口 HTML 内联失败时不得留下已加载标记", () => {
  function createEntrySandbox(): any {
    return {
      proxyLocation: new URL(CHILD_URL),
      plugins: [],
      replace: (html: string) => html,
    };
  }

  it("内容为空的样式应回退输出同地址的 link，且不产生 data-wujie-css-href", async () => {
    const src = "http://child.example.com/assets/entry-fail.css";
    const template = `<html><head>${genLinkReplaceSymbol(src)}</head><body></body></html>`;

    const html = await processCssLoader(createEntrySandbox(), template, () => [
      { src, contentPromise: Promise.resolve("") },
    ]);

    expect(html.indexOf("data-wujie-css-href")).toBe(-1);
    expect(html.indexOf(`<link href="${src}"`)).not.toBe(-1);
  });

  it("回退 link 的 href 做属性转义，含引号的地址不截断属性", async () => {
    // src 由子应用自身 HTML 派生，含双引号时未转义的 href 会截断属性；
    // hrefAttr 走 getAbsolutePath（与 style 分支同款）：URL 规范化将引号百分号编码为 %22，
    // 再叠加 escapeHtmlAttr 属性转义，属性不会被引号截断
    const src = 'http://child.example.com/assets/a"b.css';
    const template = `<html><head>${genLinkReplaceSymbol(src)}</head><body></body></html>`;

    const html = await processCssLoader(createEntrySandbox(), template, () => [
      { src, contentPromise: Promise.resolve("") },
    ]);

    expect(html).toContain(`<link href="http://child.example.com/assets/a%22b.css" rel="stylesheet" type="text/css">`);
  });

  it("回退 link 的相对地址保持相对形态，仅做属性转义", async () => {
    // getAbsolutePath(src, src) 以 src 自身为 base，相对地址是非法 base，
    // URL 构造抛错后 catch 返回原值——相对 src 不被绝对化，仅做属性转义。
    // 主链路 src 已在 processTpl 经 getEntirePath 绝对化（template.ts），
    // 相对形态仅可能来自第三方直调 processCssLoader；锁死该边界，
    // 防止未来改 base 传参时无感知地改变回退 href 形态。
    const src = 'assets/b"c.css';
    const template = `<html><head>${genLinkReplaceSymbol(src)}</head><body></body></html>`;

    const html = await processCssLoader(createEntrySandbox(), template, () => [
      { src, contentPromise: Promise.resolve("") },
    ]);

    expect(html).toContain(`<link href="assets/b&quot;c.css" rel="stylesheet" type="text/css">`);
  });

  it("内容非空时仍然输出带标记的 style", async () => {
    const src = "http://child.example.com/assets/entry-ok.css";
    const template = `<html><head>${genLinkReplaceSymbol(src)}</head><body></body></html>`;

    const html = await processCssLoader(createEntrySandbox(), template, () => [
      { src, contentPromise: Promise.resolve(".entry{color:blue}") },
    ]);

    expect(html.indexOf(`data-wujie-css-href="${src}"`)).not.toBe(-1);
  });
});

describe("动态插入的 link 属性透传", () => {
  it("link 上的 media 被复制到占位 style", async () => {
    // 占位 <style> 由 parseTagAttributes(link.outerHTML) + setAttrsToElement 生成，
    // 原 link 的属性（含 media）整体带过去，打印样式、响应式样式不会变成无条件生效。
    // 这条路径与入口 HTML 的 media 透传（#1159 / PR #1168）相互独立，单独锁住
    const href = "http://child.example.com/assets/print.css";
    const { shadowRoot } = createShadowRender(href, "css-dedupe-link-media", undefined, false);

    const link = document.createElement("link");
    link.setAttribute("rel", "stylesheet");
    link.setAttribute("href", href);
    link.setAttribute("media", "print");
    shadowRoot.head.appendChild(link);
    await flush();

    const placeholder = shadowRoot.querySelector(`style[data-wujie-css-href="${href}"]`);
    expect(placeholder).not.toBeNull();
    expect(placeholder.getAttribute("media")).toBe("print");
  });
});
