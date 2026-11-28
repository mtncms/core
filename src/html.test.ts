import { describe, expect, it } from "vitest";

import { safeHtml } from "./data/html.ts";

// As MtnManager renders news (markdown-rs, GFM).
const link = `rel="nofollow noopener noreferrer" target="_blank"`;

describe("safeHtml", () => {
    it("keeps strikethrough", () => {
        expect(safeHtml("<p><del>closed</del> open</p>")).toBe(
            "<p><del>closed</del> open</p>"
        );
    });

    it("keeps where an ordered list starts", () => {
        expect(safeHtml(`<ol start="3"><li>third</li></ol>`)).toBe(
            `<ol start="3"><li>third</li></ol>`
        );
    });

    it("keeps table column alignment", () => {
        expect(
            safeHtml(
                `<table><tr><th align="left">Lift</th><td align="right">Open</td></tr></table>`
            )
        ).toContain(`<th align="left">Lift</th><td align="right">Open</td>`);
    });

    it("keeps a code block's language and no other class", () => {
        expect(
            safeHtml(`<pre><code class="language-js evil">x</code></pre>`)
        ).toBe(`<pre><code class="language-js">x</code></pre>`);
    });

    it("keeps nofollow on a link that opens a new tab", () => {
        expect(safeHtml(`<a ${link} href="https://example.com">x</a>`)).toBe(
            `<a rel="nofollow noopener noreferrer" target="_blank" href="https://example.com">x</a>`
        );
    });

    it("adds noopener to a new-tab link without it", () => {
        expect(
            safeHtml(`<a target="_blank" href="https://example.com">x</a>`)
        ).toBe(
            `<a target="_blank" href="https://example.com" rel="noopener noreferrer">x</a>`
        );
    });

    it("keeps footnote links working, on the page", () => {
        const html = safeHtml(
            `<p>Note<sup><a ${link} href="#user-content-fn-1" id="user-content-fnref-1" data-footnote-ref="">1</a></sup>.</p>` +
                `<ol><li id="user-content-fn-1"><p>The footnote. <a ${link} href="#user-content-fnref-1">↩</a></p></li></ol>`
        );
        expect(html).toContain(
            `<a rel="nofollow noopener noreferrer" href="#user-content-fn-1" id="user-content-fnref-1">1</a>`
        );
        expect(html).toContain(`<li id="user-content-fn-1">`);
        expect(html).toContain(
            `<a rel="nofollow noopener noreferrer" href="#user-content-fnref-1">↩</a>`
        );
        expect(html).not.toContain("data-footnote-ref");
    });

    it("drops ids that could clash with the site's own", () => {
        expect(
            safeHtml(
                `<a id="main" href="https://x.com">x</a><li id="nav">y</li>`
            )
        ).toBe(`<a href="https://x.com">x</a><li>y</li>`);
    });

    it("keeps our images and drops the rest", () => {
        expect(
            safeHtml(
                `<img src="https://summit-peak.example/asset/news/n/i.webp" alt="Summit" />` +
                    `<img src="http://evil.example/i.png" onerror="x()" />`
            )
        ).toBe(
            `<img src="https://summit-peak.example/asset/news/n/i.webp" alt="Summit" /><img />`
        );
    });

    it("drops scripts, styles and javascript: links", () => {
        expect(
            safeHtml(
                `<script>x()</script><style>p{}</style><a href="javascript:x()">y</a>`
            )
        ).toBe(`<a>y</a>`);
    });
});
