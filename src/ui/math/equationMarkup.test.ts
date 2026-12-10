import fc from "fast-check";
import { convertLatexToMarkup } from "mathlive";
import { describe, expect, it, vi } from "vitest";
import { safeMarkup, sanitizeMathMarkup } from "./equationMarkup";

// MathLive's element class isn't defined under jsdom; static markup doesn't need it.
vi.mock("../../math/mathlive-setup", () => ({}));

// The two property tests below run 400 random inputs each: about 2 s when idle, several times that under load.
const PROPERTY_RUNS = 400;
vi.setConfig({ testTimeout: Math.max(15_000, PROPERTY_RUNS * 50) });

const ALLOWED_TAGS = new Set(["span", "svg", "path", "line", "polygon"]);

/** Every element and attribute in some markup, parsed the way the page would. */
function parse(html: string): Element[] {
  const template = document.createElement("template");
  template.innerHTML = html;
  return [...template.content.querySelectorAll("*")];
}

/** The markup as the browser would serialize it, so only real differences show. */
function normalize(html: string): string {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template.innerHTML;
}

function expectHarmless(html: string) {
  // Text such as "javascript:" may be shown as text (escaped); it can't be markup or a value.
  expect(html).not.toMatch(/<script/i);
  for (const el of parse(html)) {
    expect(ALLOWED_TAGS).toContain(el.localName);
    for (const attr of el.attributes) {
      expect(attr.name).not.toMatch(/^on/i);
      expect(["id", "href", "xlink:href", "src", "srcdoc", "action", "formaction"]).not.toContain(attr.name);
      expect(attr.name).not.toMatch(/^data-/);
      expect(attr.value).not.toMatch(/javascript:|data:|url\s*\(/i);
    }
  }
}

const REAL_EQUATIONS = [
  "y = 2x + 3",
  "\\frac{a}{b} + \\dfrac{1}{2}",
  "x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}",
  "\\sqrt[3]{x^2 + 1}",
  "\\begin{pmatrix}1 & 2\\\\3 & 4\\end{pmatrix}",
  "\\begin{array}{cc|c}1 & 2 & 3\\\\4 & 5 & 6\\end{array}",
  "f(x) = \\begin{cases}x & x > 0\\\\-x & \\text{otherwise}\\end{cases}",
  "\\color{red}{x} + \\textcolor{#0000ff}{y} + \\colorbox{yellow}{z}",
  "\\text{area} = \\pi r^2",
  "\\hat{x} \\bar{y} \\vec{v} \\overline{AB} \\widehat{xyz}",
  "\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}",
  "\\int_0^1 x^2\\,dx \\quad \\lim_{x \\to 0} \\frac{\\sin x}{x}",
  "\\left(\\frac{a}{b}\\right)^2 \\left\\{x \\middle| x > 0\\right\\}",
  "\\overbrace{a+b}^{n} \\xrightarrow{f} \\overrightarrow{AB}",
  "\\boxed{x = 1} \\cancel{x} \\enclose{circle}{y} \\enclose{updiagonalarrow}{z}",
  "\\mathbb{R} \\binom{n}{k} \\angle ABC = 90^\\circ",
  "0.\\overline{3} \\le \\frac{1}{3} \\ne \\infty",
];

describe("normal equations", () => {
  it.each(REAL_EQUATIONS)("render as MathLive made them: %s", (latex) => {
    const raw = convertLatexToMarkup(latex);
    expect(safeMarkup(latex)).toBe(normalize(raw));
    expect(safeMarkup(latex)).toContain("ML__latex");
  });

  it("keep SVG for stretchy arrows and \\enclose", () => {
    const html = safeMarkup("\\xrightarrow{f} \\enclose{updiagonalarrow updiagonalstrike}{z}");
    expect(html).toMatch(/<svg[^>]*viewBox=/);
    expect(html).toContain("<path");
    expect(html).toContain("<line");
    expect(html).toContain("<polygon");
  });

  it("keep inline styles, which MathLive lays math out with", () => {
    expect(safeMarkup("\\frac{1}{2}")).toMatch(/style="[^"]*height:/);
    expect(safeMarkup("\\color{red}{x}")).toMatch(/style="[^"]*color:/);
  });
});

describe("LaTeX commands that set HTML", () => {
  it("drop links but keep what they say", () => {
    for (const latex of [
      "\\href{https://example.com}{x}",
      "\\href{javascript:alert(1)}{x}",
      "\\url{javascript:alert(1)}",
    ]) {
      const html = safeMarkup(latex);
      expectHarmless(html);
      expect(html).not.toContain("href");
      expect(html).not.toContain("<a");
    }
    expect(safeMarkup("\\href{https://example.com}{x}")).toContain(">x<");
  });

  it("drop \\cssId, \\htmlData and \\class's own classes", () => {
    expect(safeMarkup("\\cssId{app}{x}")).not.toContain("id=");
    expect(safeMarkup("\\htmlData{a=b}{x}")).not.toContain("data-");
    const html = safeMarkup("\\class{fixed inset-0 ML__mathit}{x}");
    expect(html).not.toMatch(/fixed|inset-0/);
  });

  it("keep only layout styles from \\htmlStyle and \\style", () => {
    for (const command of ["htmlStyle", "style"]) {
      const html = safeMarkup(`\\${command}{position:fixed;inset:0;background:url(https://x.test/a.png);color:red}{x}`);
      expect(html).not.toMatch(/fixed|inset|url\(/);
      expect(html).toContain("color:red");
    }
  });

  it("show HTML typed as text as text", () => {
    const html = safeMarkup("\\text{<img src=x onerror=alert(1)><script>alert(1)</script>}");
    expectHarmless(html);
    expect(html).toContain("&lt;img");
  });
});

describe("sanitizeMathMarkup", () => {
  const attacks: [string, string][] = [
    ["script", "<span>a</span><script>alert(1)</script>"],
    ["onerror", '<img src=x onerror="alert(1)">'],
    ["onload", '<svg onload="alert(1)"><path d="M0 0"></path></svg>'],
    ["onmouseover", '<span onmouseover="alert(1)" class="ML__base">x</span>'],
    ["onfocus", '<span tabindex="0" onfocus="alert(1)" autofocus>x</span>'],
    ["javascript: link", '<a href="javascript:alert(1)">x</a>'],
    ["data: link", '<a href="data:text/html,<script>alert(1)</script>">x</a>'],
    ["svg script", "<svg><script>alert(1)</script></svg>"],
    ["svg xlink", '<svg><a xlink:href="javascript:alert(1)"><path d="M0 0"></path></a></svg>'],
    ["svg use", '<svg><use href="data:image/svg+xml,<svg onload=alert(1)>"></use></svg>'],
    ["svg animate", '<svg><animate attributeName="href" values="javascript:alert(1)"></animate></svg>'],
    ["iframe", '<iframe src="javascript:alert(1)"></iframe>'],
    ["iframe srcdoc", '<iframe srcdoc="<script>alert(1)</script>"></iframe>'],
    ["object", '<object data="javascript:alert(1)"></object>'],
    ["embed", '<embed src="data:text/html,<script>alert(1)</script>">'],
    ["style element", "<style>body{background:url(javascript:alert(1))}</style><span>x</span>"],
    ["style attribute url", '<span style="background-image:url(javascript:alert(1))">x</span>'],
    ["style attribute position", '<span style="position:fixed;top:0;left:0;width:100%;height:100%">x</span>'],
    ["form", '<form action="javascript:alert(1)"><button>x</button></form>'],
    ["math", "<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>"],
    ["noscript mXSS", '<noscript><p title="</noscript><img src=x onerror=alert(1)>">'],
    ["svg style mXSS", '<svg></p><style><a id="</style><img src=1 onerror=alert(1)>">'],
    ["template", "<template><img src=x onerror=alert(1)></template>"],
    ["comment break-out", "<!--><img src=x onerror=alert(1)>-->"],
    ["meta refresh", '<meta http-equiv="refresh" content="0;url=javascript:alert(1)">'],
    ["base", '<base href="javascript:alert(1)//">'],
    ["id clobbering", '<span id="root" name="root">x</span>'],
  ];

  it.each(attacks)("removes %s", (_name, html) => {
    const clean = sanitizeMathMarkup(html);
    expectHarmless(clean);
    expect(clean).not.toMatch(/alert|position:fixed|<img|<style|<iframe|<object|<embed|<form|<a[\s>]/i);
  });

  it("is stable: sanitizing twice changes nothing", () => {
    for (const [, html] of attacks) {
      const once = sanitizeMathMarkup(html);
      expect(sanitizeMathMarkup(once)).toBe(once);
    }
  });
});

describe("property", () => {
  const pieces = [
    "\\frac{",
    "\\sqrt{",
    "\\text{",
    "\\href{",
    "\\url{",
    "\\class{",
    "\\cssId{",
    "\\htmlData{",
    "\\htmlStyle{",
    "\\style{",
    "\\color{",
    "\\begin{pmatrix}",
    "\\end{pmatrix}",
    "}",
    "{",
    "^",
    "_",
    "&",
    "\\\\",
    "<script>",
    "</script>",
    "<img src=x onerror=alert(1)>",
    "javascript:alert(1)",
    "data:text/html,",
    "onload=",
    "position:fixed",
    "url(",
    '"',
    "'",
    "x",
    "1",
    " ",
  ];
  const latexish = fc.oneof(
    fc.array(fc.constantFrom(...pieces), { maxLength: 24 }).map((p) => p.join("")),
    fc.string({ maxLength: 60 }),
  );

  it("never lets scripts, handlers, script URLs or other tags through", () => {
    fc.assert(
      fc.property(latexish, (latex) => {
        expectHarmless(safeMarkup(latex));
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  it("never lets them through from arbitrary HTML either", () => {
    const tag = fc.constantFrom(
      "span",
      "svg",
      "path",
      "script",
      "img",
      "iframe",
      "a",
      "style",
      "noscript",
      "math",
      "object",
    );
    const attr = fc.constantFrom(
      "onerror=alert(1)",
      'href="javascript:alert(1)"',
      "src=data:x",
      'style="position:fixed"',
      "class=ML__base",
      'id="x"',
    );
    const html = fc
      .array(fc.tuple(tag, attr, fc.string({ maxLength: 8 })), { maxLength: 8 })
      .map((parts) => parts.map(([t, a, text]) => `<${t} ${a}>${text}`).join(""));
    fc.assert(
      fc.property(html, (dirty) => {
        expectHarmless(sanitizeMathMarkup(dirty));
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
