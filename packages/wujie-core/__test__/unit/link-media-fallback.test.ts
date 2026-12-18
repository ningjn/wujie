/**
 * 入口外链样式因加载失败或被配置为忽略而回退为 `<link>` 时，必须带上原 `<link>` 的 media。
 *
 * 上游 #1159 只在成功内联的 `<style>` 上写 media，回退分支不带。回退的 `<link>` 是无界按 href
 * 重建的（不是原节点），不显式带上的话 media 就丢了：打印样式、响应式样式在回退后会无条件生效。
 *
 * 与上游测试分开存放：这是本分支在 #1159 之上的增强，同步上游时需要单独保留。
 */

export {};

import processTpl from "../../src/template";
import { getExternalStyleSheets, getEmbedHTML } from "../../src/entry";

const BASE = "https://sub.example.com/app/";
const HREF = "https://sub.example.com/app/a.css";
const fetchOk = (() => Promise.resolve({ text: () => Promise.resolve("") })) as any;

function build(html: string, overrides: Record<string, unknown>) {
  const { template, styles } = processTpl(html, BASE, undefined);
  const styleResults = getExternalStyleSheets(styles, fetchOk, () => {});
  return { template, styleResults: styleResults.map((style) => ({ ...style, ...overrides })) };
}

describe("回退 link 保留 media", () => {
  it("加载失败时回退的 link 带上原 link 的 media", async () => {
    const { template, styleResults } = build(`<link rel="stylesheet" href="a.css" media="print">`, {
      contentPromise: Promise.resolve(""),
    });

    const html = await getEmbedHTML(template, styleResults);

    expect(html).toContain(`<link href="${HREF}" rel="stylesheet" type="text/css" media="print">`);
    expect(html).not.toContain("data-wujie-css-href");
  });

  it("被配置为忽略时回退的 link 带上原 link 的 media", async () => {
    const { template, styleResults } = build(`<link rel="stylesheet" href="a.css" media="print">`, {
      ignore: true,
    });

    const html = await getEmbedHTML(template, styleResults);

    expect(html).toContain(`<link href="${HREF}" rel="stylesheet" type="text/css" media="print">`);
  });

  it("media 带空格与括号时完整保留", async () => {
    const { template, styleResults } = build(`<link rel="stylesheet" href="a.css" media="(min-width: 600px)">`, {
      contentPromise: Promise.resolve(""),
    });

    const html = await getEmbedHTML(template, styleResults);

    expect(html).toContain(`media="(min-width: 600px)"`);
  });

  it("media 含引号时做属性转义，不得截断属性", async () => {
    const { template, styleResults } = build(`<link rel="stylesheet" href="a.css">`, {
      contentPromise: Promise.resolve(""),
      media: 'print" onload="alert(1)',
    });

    const html = await getEmbedHTML(template, styleResults);

    expect(html).toContain(`media="print&quot; onload=&quot;alert(1)"`);
    expect(html).not.toContain('media="print" onload="');
  });

  it("没有 media 时回退的 link 不输出 media 属性", async () => {
    const { template, styleResults } = build(`<link rel="stylesheet" href="a.css">`, {
      contentPromise: Promise.resolve(""),
    });

    const html = await getEmbedHTML(template, styleResults);

    expect(html).toContain(`<link href="${HREF}" rel="stylesheet" type="text/css">`);
    expect(html).not.toContain("media=");
  });
});
