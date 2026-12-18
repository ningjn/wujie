/**
 * 重复渲染后渲染根一致性回归测试（OpenSpec change: fix-rerender-patch-order-and-root-consistency）
 *
 * 触发路径：非保活且已执行过脚本（execFlag=true）的子应用再次渲染 —— 对应「做了生命周期改造、
 * 非保活」的单例模式再次进入。此时 head/body 被复用，其子节点以克隆体的形式进入新 html，
 * 逐元素补丁必须落在这些克隆体上，而不是随后被丢弃的原始节点上。
 *
 * 本文件覆盖真实的渲染链路（renderTemplateToShadowRoot / renderTemplateToIframe），
 * 断言对象是最终留在 DOM 里的元素，而不是渲染过程中的中间节点。
 */

export {};

const { renderTemplateToShadowRoot, renderTemplateToIframe } = require("../../src/shadow");
const { patchRelativeUrlEffect } = require("../../src/iframe");
const { addSandboxCacheWithWujie, deleteWujieById } = require("../../src/common");

const CHILD_URL = "http://child.example.com/index.html";
const FIRST_TEMPLATE =
  "<head><title>t1</title></head><body><div id='first'><img id='img1' src='./a.png' onerror='handle1()'></div></body>";
const SECOND_TEMPLATE =
  "<head><title>t2</title></head><body><div id='second'><img id='img2' src='./b.png' onerror='handle2()'></div></body>";

const registeredIds: string[] = [];
let caseNo = 0;

/**
 * 构造真实可用的渲染环境：
 * - 真实 iframe → 其 contentWindow 作为 iframeWindow（提供真实的 document / createTreeWalker）
 * - 渲染根 html/head/body 由 sandbox iframe 的文档创建，与运行时的 realm 关系一致
 * - sandbox 挂在 iframeWindow.__WUJIE 上，供 renderTemplateToHtml / processCssLoaderForTemplate 消费
 * - 通过插件的 patchElementHook 记录补丁到达的元素
 */
function createRenderEnv() {
  const iframe = document.createElement("iframe");
  document.body.appendChild(iframe);
  const iframeWindow: any = iframe.contentWindow;

  const host = document.createElement("div");
  document.body.appendChild(host);
  const shadowRoot: any = host.attachShadow({ mode: "open" });

  const id = `rerender-patch-app-${++caseNo}`;
  const hooked: Element[] = [];
  const sandbox: any = {
    id,
    url: CHILD_URL,
    alive: false,
    execFlag: false,
    head: undefined,
    body: undefined,
    styleSheetElements: [],
    plugins: [{ patchElementHook: (element: Element) => hooked.push(element) }],
    replace: (html: string) => html,
    proxyLocation: new URL(CHILD_URL),
    iframe,
    fetch: () => Promise.resolve(new Response("")),
    lifecycles: { loadError: () => undefined },
    inject: {},
    degrade: false,
    shadowRoot,
  };
  iframeWindow.__WUJIE = sandbox;
  // 与运行时对齐：initIframeDom 在沙箱创建时安装相对地址补全（setAttribute、属性 setter、innerHTML 劫持），
  // 早于任何渲染。上游 #1162 起，模板里资源的相对地址由这里的 innerHTML 劫持补全，
  // 不再由 renderTemplateToHtml 自己处理，夹具必须装上它才能复刻运行时行为
  patchRelativeUrlEffect(iframeWindow);
  // 被劫持的 appendChild 按 id 查 sandbox，必须注册
  addSandboxCacheWithWujie(id, sandbox);
  registeredIds.push(id);

  return { id, iframeWindow, sandbox, shadowRoot, hooked };
}

/** 断言元素既收到了插件的 patchElementHook，也带上了实例补丁提供的 ownerDocument 语义 */
function expectElementPatched(hooked: Element[], iframeWindow: any, ...elements: Element[]): void {
  elements.forEach((element) => {
    expect(hooked).toContain(element);
    expect((element as any)._hasPatch).toBe(true);
    expect(element.ownerDocument).toBe(iframeWindow.document);
    expect(element.baseURI).toBe(CHILD_URL);
  });
}

afterEach(() => {
  document.body.innerHTML = "";
  while (registeredIds.length) deleteWujieById(registeredIds.pop());
});

describe("重复渲染后最终元素获得元素补丁", () => {
  it("首次渲染：最终元素被 patchElementHook 收到并带实例补丁（夹具基线）", async () => {
    const { iframeWindow, shadowRoot, hooked } = createRenderEnv();

    await renderTemplateToShadowRoot(shadowRoot, iframeWindow, FIRST_TEMPLATE);

    const container = shadowRoot.querySelector("#first");
    const img = shadowRoot.querySelector("#img1");
    expectElementPatched(hooked, iframeWindow, container, img);
    // 渲染时 innerHTML 劫持已把模板里的相对地址补全：这是「再次渲染保留相对地址绝对化」用例的夹具前提
    expect(img.getAttribute("src")).toBe("http://child.example.com/a.png");
  });

  it("shadow-root 模式再次渲染：最终元素被 patchElementHook 收到并带实例补丁", async () => {
    const { iframeWindow, sandbox, shadowRoot, hooked } = createRenderEnv();
    await renderTemplateToShadowRoot(shadowRoot, iframeWindow, FIRST_TEMPLATE);
    sandbox.execFlag = true;
    hooked.length = 0;

    await renderTemplateToShadowRoot(shadowRoot, iframeWindow, SECOND_TEMPLATE);

    const container = shadowRoot.querySelector("#second");
    const img = shadowRoot.querySelector("#img2");
    expectElementPatched(hooked, iframeWindow, container, img);
  });

  it("降级模式再次渲染：最终元素被 patchElementHook 收到并带实例补丁", async () => {
    const { iframeWindow, sandbox, hooked } = createRenderEnv();
    const renderIframe = document.createElement("iframe");
    document.body.appendChild(renderIframe);
    const renderDocument = renderIframe.contentDocument as Document;
    await renderTemplateToIframe(renderDocument, iframeWindow, FIRST_TEMPLATE);
    sandbox.execFlag = true;
    hooked.length = 0;

    await renderTemplateToIframe(renderDocument, iframeWindow, SECOND_TEMPLATE);

    const container = renderDocument.querySelector("#second");
    const img = renderDocument.querySelector("#img2");
    expectElementPatched(hooked, iframeWindow, container, img);
  });

  it("再次渲染不对复用的 head/body 重复触发 patchElementHook", async () => {
    const { iframeWindow, sandbox, shadowRoot, hooked } = createRenderEnv();
    await renderTemplateToShadowRoot(shadowRoot, iframeWindow, FIRST_TEMPLATE);
    const head = shadowRoot.head;
    const body = shadowRoot.body;
    // 首次渲染时 head/body 收到过钩子
    expect(hooked).toContain(head);
    expect(hooked).toContain(body);
    sandbox.execFlag = true;
    hooked.length = 0;

    await renderTemplateToShadowRoot(shadowRoot, iframeWindow, SECOND_TEMPLATE);

    // head/body 被复用：补丁沿用，但不重复通知插件
    expect(shadowRoot.head).toBe(head);
    expect(shadowRoot.body).toBe(body);
    expect((head as any)._hasPatch).toBe(true);
    expect((body as any)._hasPatch).toBe(true);
    expect(hooked).not.toContain(head);
    expect(hooked).not.toContain(body);
  });
});

describe("重复渲染后的渲染根结构", () => {
  function renderTwiceInShadowRoot() {
    const env = createRenderEnv();
    return (async () => {
      await renderTemplateToShadowRoot(env.shadowRoot, env.iframeWindow, FIRST_TEMPLATE);
      env.sandbox.execFlag = true;
      await renderTemplateToShadowRoot(env.shadowRoot, env.iframeWindow, SECOND_TEMPLATE);
      return env;
    })();
  }

  it("再次渲染保留内联事件编译与相对地址绝对化", async () => {
    const { id, shadowRoot } = await renderTwiceInShadowRoot();

    const img = shadowRoot.querySelector("#img2");
    const onerror = img.getAttribute("onerror");
    const src = img.getAttribute("src");
    // 已编译为子应用作用域执行：不再是原始处理器，而是经沙箱桥接、带应用 id 的包裹形式
    expect(onerror).not.toBe("handle2()");
    expect(onerror).toContain("__getWujieWindow__");
    expect(onerror).toContain(`"${id}"`);
    expect(onerror).toContain("handle2()");
    expect(src).toMatch(/^https?:\/\//);
    expect(src).toContain("/b.png");
  });

  it("再次渲染后渲染根内只有一个 html", async () => {
    const { shadowRoot } = await renderTwiceInShadowRoot();

    const htmls = shadowRoot.querySelectorAll("html");
    expect(htmls).toHaveLength(1);
    expect(htmls[0].querySelector("#second")).not.toBeNull();
    expect(shadowRoot.firstElementChild).toBe(htmls[0]);
  });

  it("再次渲染后内容承载 html 带 html 补丁", async () => {
    const { iframeWindow, shadowRoot } = await renderTwiceInShadowRoot();

    const html = shadowRoot.querySelector("html");
    expect(html.querySelector("head")).toBe(shadowRoot.head);
    expect(html.querySelector("body")).toBe(shadowRoot.body);
    // parentNode 补丁：子应用侧看到的父节点是 sandbox iframe 文档，而不是 shadowRoot
    expect(html.parentNode).toBe(iframeWindow.document);
    expect(Object.getOwnPropertyDescriptor(html, "getBoundingClientRect")?.value).toBeInstanceOf(Function);
  });
});
