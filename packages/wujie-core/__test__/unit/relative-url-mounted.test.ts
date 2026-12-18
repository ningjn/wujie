/**
 * 已挂载节点写 innerHTML 时，相对地址必须在写入之前补全，而不是写入之后再回头改。
 *
 * object 的 data、iframe 的 src 这类资源在节点插入文档的瞬间就按当时的属性值发出请求，
 * 事后补全来不及：请求已经按主应用地址发出去了（Chromium 实测；img 的 src、video 的 poster
 * 请求是异步的，事后补全来得及，见集成用例 relative-url.test.ts）。
 *
 * jsdom 不发请求，无法直接观测，改用 MutationObserver 区分两条路径：
 * - 先补全再写入：已挂载的子树只出现一条 childList 变更，没有任何 attributes 变更
 * - 写入后补全：子树插入之后还能观察到 src / poster 等属性被改写
 *
 * 上游 relative-url-attrs.test.ts 里对应用例只观察 childList，两条路径都能通过；
 * 本文件补上能区分它们的断言。与上游测试分开存放，同步上游时需要单独保留。
 */

export {};

import { initBase, patchRelativeUrlEffect } from "../../src/iframe";

const APP_BASE = "http://localhost:7600/app/";

function createAppWindow(): { iframe: HTMLIFrameElement; win: Window } {
  const iframe = document.createElement("iframe");
  document.body.appendChild(iframe);
  const win = iframe.contentWindow as Window;
  win.document.open();
  win.document.write("<!DOCTYPE html><html><head></head><body></body></html>");
  win.document.close();
  initBase(win, "http://localhost:7600/", "/app/");
  patchRelativeUrlEffect(win);
  return { iframe, win };
}

describe("已挂载节点的 innerHTML 先补全再写入", () => {
  let created: HTMLIFrameElement[] = [];

  afterEach(() => {
    created.forEach((iframe) => iframe.remove());
    created = [];
  });

  it("子树插入后不出现任何属性改写记录", async () => {
    const { iframe, win } = createAppWindow();
    created.push(iframe);
    const div = win.document.createElement("div");
    win.document.body.appendChild(div);

    const records: MutationRecord[] = [];
    const observer = new MutationObserver((list) => records.push(...list));
    observer.observe(div, { childList: true, attributes: true, subtree: true });

    div.innerHTML = '<video poster="cover.png"></video><iframe src="a.html"></iframe><img src="a.png">';
    // 先等记录派发再断开：disconnect 会清空尚未派发的记录
    await Promise.resolve();
    observer.disconnect();

    // 地址都已补全
    expect(div.querySelector("video")?.getAttribute("poster")).toBe(`${APP_BASE}cover.png`);
    expect(div.querySelector("iframe")?.getAttribute("src")).toBe(`${APP_BASE}a.html`);
    expect(div.querySelector("img")?.getAttribute("src")).toBe(`${APP_BASE}a.png`);
    // 但补全发生在写入之前：除了插入子树这一条记录，没有任何属性被回头改写
    expect(records.map((record) => record.type)).toEqual(["childList"]);
  });

  it("没有需要补全的地址时不触发预解析，也不产生多余变更", async () => {
    const { iframe, win } = createAppWindow();
    created.push(iframe);
    const div = win.document.createElement("div");
    win.document.body.appendChild(div);

    const records: MutationRecord[] = [];
    const observer = new MutationObserver((list) => records.push(...list));
    observer.observe(div, { childList: true, attributes: true, subtree: true });

    div.innerHTML = "<span>text</span>";
    // 先等记录派发再断开：disconnect 会清空尚未派发的记录
    await Promise.resolve();
    observer.disconnect();

    expect(div.textContent).toBe("text");
    expect(records.map((record) => record.type)).toEqual(["childList"]);
  });
});
