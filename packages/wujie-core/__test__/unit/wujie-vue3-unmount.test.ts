/**
 * wujie-vue3 组件卸载时需执行清理：移除 bus 监听、清理 startApp 队列、销毁卸载后才创建完成的 sandbox。
 * Vue 3 卸载只调用 beforeUnmount（beforeDestroy 仅在 @vue/compat 中生效）。
 * 本 fork 的清理逻辑为自研加强版：isUnmounted 双重守卫、clearStartAppQueue 的「链尾才删」判断、
 * await 跨卸载点的孤儿 sandbox 销毁，在此一并覆盖。
 */

export {};

const fs = require("fs");
const path = require("path");
const ts = require("typescript");

const WUJIE_VUE3_DIR = path.resolve(__dirname, "../../../wujie-vue3");
const Vue = require(require.resolve("vue", { paths: [WUJIE_VUE3_DIR] }));

/** 以 CommonJS 加载 wujie-vue3 源码，vue 使用其自身依赖，wujie 替换为 mock */
function loadWujieVue(wujieMock: Record<string, any>) {
  const source = fs.readFileSync(path.join(WUJIE_VUE3_DIR, "index.js"), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017 },
  });
  const module = { exports: {} as Record<string, any> };
  const localRequire = (name: string) => (name === "vue" ? Vue : name === "wujie" ? wujieMock : require(name));
  new Function("require", "module", "exports", outputText)(localRequire, module, module.exports);
  return module.exports.default;
}

describe("wujie-vue3 卸载清理", () => {
  let wujieMock: Record<string, any>;
  let resolveStartApp: (destroy: () => void) => void;
  let WujieVue: any;

  beforeEach(() => {
    delete (window as any).__WUJIE_QUEUE;
    wujieMock = {
      bus: { $onAll: jest.fn(), $offAll: jest.fn() },
      startApp: jest.fn(() => new Promise((resolve) => (resolveStartApp = resolve))),
      destroyApp: jest.fn(),
      preloadApp: jest.fn(),
      setupApp: jest.fn(),
      refreshApp: jest.fn(),
      clearAssetsCache: jest.fn(),
    };
    WujieVue = loadWujieVue(wujieMock);
  });

  function mountApp(props: Record<string, any> = { name: "sub", url: "https://sub.example.com/" }) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const app = Vue.createApp({ render: () => Vue.h(WujieVue, props) });
    app.mount(host);
    return { app, host };
  }

  async function mountThenUnmount() {
    const { app } = mountApp();
    await new Promise((resolve) => setTimeout(resolve, 0));
    app.unmount();
  }

  it("卸载时移除 bus 监听", async () => {
    await mountThenUnmount();
    expect(wujieMock.bus.$onAll).toHaveBeenCalledTimes(1);
    expect(wujieMock.bus.$offAll).toHaveBeenCalledWith(wujieMock.bus.$onAll.mock.calls[0][0]);
  });

  it("卸载时清理 startApp 队列", async () => {
    await mountThenUnmount();
    expect((window as any).__WUJIE_QUEUE.sub).toBeUndefined();
  });

  it("startApp 在卸载后才完成时销毁该 sandbox", async () => {
    await mountThenUnmount();
    const destroy = jest.fn();
    resolveStartApp(destroy);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it("同名新实例接管队列后，旧实例卸载不清理队列", async () => {
    const first = mountApp();
    await new Promise((resolve) => setTimeout(resolve, 0));
    // 第二个同名实例 mount 后接管队列并把链尾更新为自己的 startAppQueue
    const second = mountApp();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect((window as any).__WUJIE_QUEUE.sub).toBeTruthy();

    first.app.unmount();
    // clearStartAppQueue 只在全局队列仍指向当前实例的链尾时删除
    expect((window as any).__WUJIE_QUEUE.sub).toBeTruthy();

    second.app.unmount();
    expect((window as any).__WUJIE_QUEUE.sub).toBeUndefined();
    first.host.remove();
    second.host.remove();
  });

  it("refresh 销毁子应用后复用 props 重建并重新入队", async () => {
    const instanceRef = Vue.ref(null);
    const host = document.createElement("div");
    document.body.appendChild(host);
    const app = Vue.createApp({
      render: () => Vue.h(WujieVue, { ref: instanceRef, name: "sub", url: "https://sub.example.com/" }),
    });
    app.mount(host);
    await new Promise((resolve) => setTimeout(resolve, 0));
    resolveStartApp(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 0));

    const refreshPromise = instanceRef.value.refresh();
    // refresh 重建时第二次 startApp 会重新占用 mock 的 resolver，解开它让队列 settle
    await new Promise((resolve) => setTimeout(resolve, 0));
    resolveStartApp(() => undefined);
    await refreshPromise;
    expect(wujieMock.destroyApp).toHaveBeenCalledWith("sub");
    expect(wujieMock.startApp).toHaveBeenCalledTimes(2);
    expect((window as any).__WUJIE_QUEUE.sub).toBeTruthy();
    app.unmount();
    host.remove();
  });
});
