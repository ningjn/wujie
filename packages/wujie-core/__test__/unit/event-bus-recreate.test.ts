/**
 * 同名应用重建时，旧实例「迟到的销毁」不得清掉新实例的监听器。
 *
 * 上游 PR #1185 修好了「旧实例先销毁 → 重建 → 旧清理又跑一次」；但它的构造函数仍然复用全局表里
 * 已有的对象，「新实例先创建、旧实例的销毁后才完成」时两张监听表是同一个对象，新监听照样丢。
 * 后者才是无界实际会产生的情况：`destroy()` 要等 `await unmount()` 之后才调用 `bus.$destroy()`，
 * 新实例完全可能在这个 await 期间创建。
 *
 * 与上游测试分开存放：这是本分支对 #1185 的补全，上游合并时需要单独保留。
 */

export {};

const warnFn = jest.fn();

// $emit 在事件没有监听器时会 warn、监听器抛错时会 error，这里只关心监听器有没有被调用
jest.mock("../../src/utils", () => ({ warn: warnFn, error: jest.fn() }));

const { EventBus } = require("../../src/event");

const createdBuses: Array<{ $destroy: () => void }> = [];

function createBus(id: string) {
  const bus = new EventBus(id);
  createdBuses.push(bus);
  return bus;
}

function emitFromOtherApp(event: string): void {
  createBus(`emitter-for-${event}`).$emit(event);
}

describe("同名应用重建与旧实例迟到的销毁", () => {
  // 用例里建的总线在用例结束后统一销毁，不给后续用例留下全局记录
  afterEach(() => {
    createdBuses.splice(0).forEach((bus) => bus.$destroy());
  });

  it("旧实例先销毁，再创建新实例，旧实例的清理又跑了一次", () => {
    const oldBus = createBus("recreate-after-destroy");
    oldBus.$on("stale", () => {});
    oldBus.$destroy();

    const newBus = createBus("recreate-after-destroy");
    const listener = jest.fn();
    newBus.$on("ping", listener);

    oldBus.$clear();
    oldBus.$destroy();

    emitFromOtherApp("ping");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("新实例先创建，旧实例的销毁后才完成", () => {
    const oldBus = createBus("recreate-before-destroy");
    oldBus.$on("stale", () => {});

    const newBus = createBus("recreate-before-destroy");
    const listener = jest.fn();
    newBus.$on("ping", listener);

    oldBus.$destroy();

    emitFromOtherApp("ping");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("新实例不继承旧实例的监听", () => {
    const oldBus = createBus("recreate-no-inherit");
    const stale = jest.fn();
    oldBus.$on("ping", stale);

    const newBus = createBus("recreate-no-inherit");
    const fresh = jest.fn();
    newBus.$on("ping", fresh);
    emitFromOtherApp("ping");
    expect(stale).not.toHaveBeenCalled();
    expect(fresh).toHaveBeenCalledTimes(1);
  });
});
