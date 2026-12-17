/**
 * CSS 去重查找域回归测试（OpenSpec change: fix-css-dedupe-render-scope）
 *
 * 背景：上游 PR #1109 的「按 href 去重外链 CSS」依赖 findStyleByCssHref 在入口内联样式所在的树内查找。
 * 上游实现查的是 sandbox iframe 的 contentDocument，而入口 HTML 内联出来的
 * <style data-wujie-css-href> 落在渲染根上：
 *   - 非降级（shadow-root 模式）：shadowRoot.head
 *   - 降级模式：渲染 iframe 的 document
 * 本地实现改为直接取 sandbox 持有的渲染根，不依赖 getRootNode() 推断，也不依赖
 * patchDocumentEffect 的原型补丁。真实运行时该补丁会把 iframe 文档上的查询路由到 shadowRoot，
 * 上游写法同样能命中；本夹具没有安装它，所以「只查 iframe 文档」在这里会落空——
 * 用例证明的是查找域不依赖这层补丁，而不是上游写法在运行时失效。
 *
 * 本文件覆盖的是**真实劫持链路**（patchRenderEffect + 动态插入 <link>），
 * 而不只是 findStyleByCssHref 这个纯函数——纯函数测试无法发现查找域写错。
 */

export {};

const { patchRenderEffect, findStylesByCssHref } = require("../../src/effect");
const { patchGetRootNode } = require("../../src/iframe");
const { addSandboxCacheWithWujie, deleteWujieById } = require("../../src/common");
const { processCssLoader, clearAssetsCache } = require("../../src/entry");
const { genLinkReplaceSymbol } = require("../../src/template");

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
  patchGetRootNode(iframeWindow);
  addSandboxCacheWithWujie(id, sandbox);
  usedIds.push(id);
  patchRenderEffect(shadowRoot, id, false);
  return { shadowRoot, sandbox, host, iframe, renderHead: head, iframeDocument };
}

describe("CSS 按 href 去重 / 查找域必须是渲染根", () => {
  it("测试环境元断言：渲染根 head 的 getRootNode 被真实补丁改写为 sandbox iframe 文档", () => {
    // 防环境失真的哨兵：若 jsdom realm 行为变化导致补丁不生效（本断言失败），
    // 其余「去重」用例可能退回假阳性，须先修测试环境再信任结果
    const href = "http://child.example.com/assets/meta.css";
    const { renderHead, iframeDocument } = createShadowRender(href, "css-dedupe-meta", undefined, false);
    expect(renderHead.getRootNode()).toBe(iframeDocument);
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
