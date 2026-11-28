import { ComputeEngine, compile, isFunction, isNumber, type Expression } from "@cortex-js/compute-engine";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { evaluator, OPERATORS, type Values } from "./evaluate";
import { compileNumber, parseFunction, readMath } from "./functions";

// The same engine setup as src/math/functions.ts: every letter but e and i a real number.
const ce = new ComputeEngine();
for (const letter of "abcdfghjklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ") ce.declare(letter, "real");

type Json = unknown;
const box = (json: Json): Expression => ce.box(json as never);

/** The Compute Engine's own compiled code (generates code: fine in Node, not in the page), as the app read it. */
function viaCompile(expr: Expression): ((values: Values) => number) | undefined {
  const result = compile(expr);
  if (!result.success || typeof result.run !== "function") return undefined;
  const run = result.run as (values: Values) => unknown;
  return (values) => {
    try {
      const value = run(values);
      return typeof value === "number" ? value : Number.NaN;
    } catch {
      return Number.NaN;
    }
  };
}

function evaluate(json: Json, values: Values = {}): number {
  const f = evaluator(box(json));
  if (!f) throw new Error(`can't evaluate ${JSON.stringify(json)}`);
  return f(values);
}

/** Equal, both NaN, or within a relative tolerance (with a little absolute room near 0). */
function same(a: number, b: number): boolean {
  if (Number.isNaN(a) || Number.isNaN(b)) return Number.isNaN(a) && Number.isNaN(b);
  if (a === b) return true;
  return Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b)) + 1e-12;
}

function expectSame(actual: number, expected: number, what: string) {
  if (!same(actual, expected)) throw new Error(`${what}: evaluate gave ${actual}, expected ${expected}`);
}

const POINTS = [
  -1e6,
  -10,
  -3,
  -2.5,
  -2,
  -1.5,
  -1,
  -0.5,
  -1e-9,
  0,
  1e-9,
  0.25,
  0.5,
  1,
  Math.PI / 2,
  2,
  2.5,
  3,
  7.25,
  10,
  1e6,
];

/** Compares evaluate with compile at many points, for x and y and a parameter. */
function expectMatchesCompile(expr: Expression, label: string) {
  const ours = evaluator(expr);
  const theirs = viaCompile(expr);
  if (!theirs) return; // compile can't either: nothing to compare.
  if (!ours) throw new Error(`${label}: compile works but evaluate doesn't`);
  for (const x of POINTS) {
    for (const y of [-2, 0.5, 3]) {
      const values = { x, y, a: 2, b: -1.5, c: 0.75, d: 1, h: -1, k: 3, m: 0.5, n: 3, r: 5 };
      expectSame(ours(values), theirs(values), `${label} at x = ${x}, y = ${y}`);
    }
  }
}

describe("evaluator, operator by operator", () => {
  const x = (value: number) => ({ x: value });

  it.each<[string, Json, Values, number]>([
    ["numbers", 2.5, {}, 2.5],
    ["fractions", ["Rational", 1, 3], {}, 1 / 3],
    ["letters", "x", x(4), 4],
    ["π", "Pi", {}, Math.PI],
    ["e", "ExponentialE", {}, Math.E],
    ["infinity", "PositiveInfinity", {}, Infinity],
    ["minus infinity", "NegativeInfinity", {}, -Infinity],
    ["Add", ["Add", "x", 1, "y"], { x: 2, y: 3 }, 6],
    ["Subtract", ["Subtract", "x", "y"], { x: 2, y: 5 }, -3],
    ["Negate", ["Negate", "x"], x(2), -2],
    ["Multiply", ["Multiply", 2, "x", "y"], { x: 3, y: 4 }, 24],
    ["Multiply by a third", ["Multiply", ["Rational", 1, 3], "x"], x(6), 2],
    ["Multiply by two thirds", ["Multiply", ["Rational", 2, 3], "x"], x(6), 4],
    ["Divide", ["Divide", "x", "y"], { x: 1, y: 4 }, 0.25],
    ["Power", ["Power", "x", 2], x(-3), 9],
    ["Power, cube", ["Power", "x", 3], x(-2), -8],
    ["Power, fourth", ["Power", "x", 4], x(-2), 16],
    ["Power, fifth", ["Power", "x", 5], x(-2), -32],
    ["Power, negative", ["Power", "x", -2], x(2), 0.25],
    ["Power, half", ["Power", "x", 0.5], x(9), 3],
    ["Power, letter exponent", ["Power", 2, "x"], x(10), 1024],
    ["Power of e", ["Power", "ExponentialE", "x"], x(1), Math.E],
    ["Power, odd root of a negative", ["Power", "x", ["Rational", 2, 3]], x(-8), 4],
    ["Power, odd root of a negative, as a decimal", ["Power", "x", 0.6], x(-32), -8],
    ["Power, even root of a negative", ["Power", "x", 1.5], x(-4), Number.NaN],
    ["Power, 0^0", ["Power", "x", "y"], { x: 0, y: 0 }, Number.NaN],
    [
      "Power, 0^0 with a worked-out 0",
      ["Power", "x", ["Cos", ["Multiply", ["Rational", 1, 2], "Pi"]]],
      x(0),
      Number.NaN,
    ],
    ["Sqrt", ["Sqrt", "x"], x(16), 4],
    ["Sqrt of a negative", ["Sqrt", "x"], x(-1), Number.NaN],
    ["Root, cube", ["Root", "x", 3], x(-27), -3],
    ["Root, fifth", ["Root", "x", 5], x(-32), -2],
    ["Root, fourth of a negative", ["Root", "x", 4], x(-16), Number.NaN],
    ["Root, letter index", ["Root", "x", "y"], { x: 81, y: 4 }, 3],
    ["Exp", ["Exp", "x"], x(0), 1],
    ["Ln", ["Ln", "x"], x(Math.E), 1],
    ["Ln of 0", ["Ln", "x"], x(0), -Infinity],
    ["Ln of a negative", ["Ln", "x"], x(-1), Number.NaN],
    ["Log", ["Log", "x"], x(1000), 3],
    ["Log, base 2", ["Log", "x", 2], x(8), 3],
    ["Log, any base", ["Log", "x", "y"], { x: 81, y: 3 }, 4],
    ["Lb", ["Lb", "x"], x(16), 4],
    ["Lg", ["Lg", "x"], x(100), 2],
    ["Abs", ["Abs", "x"], x(-3), 3],
    ["Sign", ["Sign", "x"], x(-3), -1],
    ["Floor", ["Floor", "x"], x(-2.5), -3],
    ["Ceil", ["Ceil", "x"], x(-2.5), -2],
    ["Round, halves away from 0", ["Round", "x"], x(-2.5), -3],
    ["Truncate", ["Truncate", "x"], x(-2.5), -2],
    ["Fract", ["Fract", "x"], x(-2.25), 0.75],
    ["Min", ["Min", "x", 1, "y"], { x: 3, y: -1 }, -1],
    ["Max", ["Max", "x", 1, "y"], { x: 3, y: -1 }, 3],
    ["Mod, with the sign of the divisor", ["Mod", "x", 3], x(-1), 2],
    ["Mod beyond exact integers", ["Mod", "x", 3], x(1e17), Number.NaN],
    ["Mod beyond exact integers, inside", ["Boole", ["Less", ["Mod", "x", 3], 5]], x(1e17), Number.NaN],
    ["Remainder", ["Remainder", "x", 3], x(5), -1],
    ["Factorial", ["Factorial", "x"], x(5), 120],
    ["Factorial of a half", ["Factorial", "x"], x(0.5), Math.sqrt(Math.PI) / 2],
    ["Factorial of a negative whole number", ["Factorial", "x"], x(-1), Infinity],
    ["Gamma", ["Gamma", "x"], x(5), 24],
    ["Gamma at 0", ["Gamma", "x"], x(0), Infinity],
    ["Hypot", ["Hypot", "x", "y"], { x: 3, y: 4 }, 5],
    ["Degrees", ["Sin", ["Degrees", "x"]], x(30), 0.5],
    ["Sin", ["Sin", "x"], x(Math.PI / 6), 0.5],
    ["Sin of πx, exactly 0", ["Sin", ["Multiply", "Pi", "x"]], x(3), 0],
    ["Cos", ["Cos", "x"], x(0), 1],
    ["Cos of πx/3", ["Cos", ["Multiply", ["Rational", 1, 3], "Pi", "x"]], x(1), 0.5],
    ["Tan", ["Tan", "x"], x(Math.PI / 4), 1],
    ["Tan at its pole", ["Tan", "x"], x(Math.PI / 2), Infinity],
    ["Tan of πx at its pole", ["Tan", ["Multiply", "Pi", "x"]], x(0.5), Infinity],
    ["Cot", ["Cot", "x"], x(Math.PI / 4), 1],
    ["Cot at 0", ["Cot", "x"], x(0), Infinity],
    ["Sec", ["Sec", "x"], x(0), 1],
    ["Sec at its pole", ["Sec", "x"], x(Math.PI / 2), Infinity],
    ["Csc", ["Csc", "x"], x(Math.PI / 2), 1],
    ["Arcsin", ["Arcsin", "x"], x(1), Math.PI / 2],
    ["Arcsin beyond 1", ["Arcsin", "x"], x(2), Number.NaN],
    ["Arccos", ["Arccos", "x"], x(-1), Math.PI],
    ["Arctan", ["Arctan", "x"], x(1), Math.PI / 4],
    ["Arccot", ["Arccot", "x"], x(-1), (3 * Math.PI) / 4],
    ["Arcsec", ["Arcsec", "x"], x(2), Math.PI / 3],
    ["Arcsec inside (−1, 1)", ["Arcsec", "x"], x(0.5), Number.NaN],
    ["Arccsc", ["Arccsc", "x"], x(2), Math.PI / 6],
    ["Arctan2", ["Arctan2", "y", "x"], { x: -1, y: 0 }, Math.PI],
    ["Sinh", ["Sinh", "x"], x(0), 0],
    ["Cosh", ["Cosh", "x"], x(0), 1],
    ["Tanh", ["Tanh", "x"], x(Infinity), 1],
    ["Coth", ["Coth", "x"], x(0), Infinity],
    ["Sech", ["Sech", "x"], x(0), 1],
    ["Csch", ["Csch", "x"], x(0), Infinity],
    ["over Sech, which compile gets wrong", ["Divide", "x", ["Sech", "x"]], x(1), Math.cosh(1)],
    ["Degrees of a sum, which compile gets wrong", ["Degrees", ["Add", "x", 1]], x(179), Math.PI],
    ["Arsinh", ["Arsinh", "x"], x(0), 0],
    ["Arcosh", ["Arcosh", "x"], x(1), 0],
    ["Arcosh below 1", ["Arcosh", "x"], x(0), Number.NaN],
    ["Artanh", ["Artanh", "x"], x(1), Infinity],
    ["Arcoth", ["Arcoth", "x"], x(-1), -Infinity],
    ["Arcoth inside (−1, 1)", ["Arcoth", "x"], x(0.5), Number.NaN],
    ["Arcoth of a value that is infinite", ["Arcoth", ["Divide", 1, "x"]], x(0), 0],
    ["Arsech", ["Arsech", "x"], x(1), 0],
    ["Arcsch", ["Arcsch", "x"], x(0), Infinity],
    ["Boole", ["Boole", ["Less", "x", 0]], x(-1), 1],
    ["If", ["If", ["Less", "x", 0], ["Negate", "x"], "x"], x(-4), 4],
    ["Which", ["Which", ["Less", "x", 0], "x", ["LessEqual", 0, "x"], ["Power", "x", 2]], x(3), 9],
    ["Which with no arm that holds", ["Which", ["Less", "x", 0], 1], x(3), Number.NaN],
    ["Less, chained", ["Boole", ["Less", -1, "x", 1]], x(0), 1],
    ["LessEqual", ["Boole", ["LessEqual", "x", 1]], x(1), 1],
    ["Greater", ["Boole", ["Greater", "x", 1]], x(1), 0],
    ["GreaterEqual", ["Boole", ["GreaterEqual", "x", 1]], x(1), 1],
    ["Equal", ["Boole", ["Equal", "x", 0.5]], x(0.5), 1],
    ["NotEqual", ["Boole", ["NotEqual", "x", 0.5]], x(0.5), 0],
    ["And", ["Boole", ["And", ["Less", "x", 1], ["Less", -1, "x"]]], x(2), 0],
    ["Or", ["Boole", ["Or", ["Less", "x", -1], ["Less", 1, "x"]]], x(2), 1],
    ["Not", ["Boole", ["Not", ["Less", "x", 0]]], x(2), 1],
    ["Division by 0", ["Divide", 1, "x"], x(0), Infinity],
    ["0 over 0", ["Divide", "x", "x"], x(0), 1], // The engine simplifies x/x to 1, as compile did.
    ["a letter without a value", ["Add", "x", "q"], x(1), Number.NaN],
    ["a true-or-false expression, as a number", ["Less", "x", 0], x(-1), Number.NaN],
    ["a part with no letters, worked out once", ["Add", "x", ["Sin", "Pi"]], x(1), 1],
    ["a part that isn't a real number", ["Add", "x", ["Ln", -1]], x(1), Number.NaN],
    ["a complex number", ["Add", "x", ["Complex", 0, 1]], x(1), Number.NaN],
    ["a comparison with 1/0", ["Boole", ["Less", "x", ["Divide", 1, 0]]], x(1), 0],
  ])("%s", (name, json, values, expected) => {
    expectSame(evaluate(json, values), expected, JSON.stringify(json));
    const theirs = viaCompile(box(json));
    if (theirs && !name.includes("compile gets wrong"))
      expectSame(evaluate(json, values), theirs(values), `${JSON.stringify(json)} against compile`);
  });

  it("knows every operator it lists", () => {
    for (const operator of OPERATORS) {
      const arity = ["Which"].includes(operator)
        ? [["Less", "x", 0], "x"]
        : ["Boole", "Not"].includes(operator)
          ? [["Less", "x", 0]]
          : ["If"].includes(operator)
            ? [["Less", "x", 0], "x", 1]
            : ["And", "Or"].includes(operator)
              ? [
                  ["Less", "x", 0],
                  ["Less", "y", 0],
                ]
              : [
                    "Add",
                    "Subtract",
                    "Multiply",
                    "Divide",
                    "Power",
                    "Root",
                    "Mod",
                    "Remainder",
                    "Min",
                    "Max",
                    "Hypot",
                    "Arctan2",
                  ].includes(operator) ||
                  ["Less", "LessEqual", "Greater", "GreaterEqual", "Equal", "NotEqual"].includes(operator)
                ? ["x", "y"]
                : ["x"];
      expect(evaluator(ce.function(operator, arity.map(box))), operator).toBeDefined();
    }
  });
});

describe("evaluator, what it can't evaluate", () => {
  it.each<[string, Json]>([
    ["a list", ["List", "x", 1]],
    ["a pair of numbers", ["Tuple", "x", 1]],
    ["an integral", ["Integrate", ["Power", "x", 2], "x"]],
    ["a sum with a letter as its bound", ["Sum", "k", ["Tuple", "k", 1, "x"]]],
    ["a binomial coefficient", ["Binomial", "x", 2]],
  ])("gives nothing for %s", (_name, json) => {
    expect(evaluator(box(json))).toBeUndefined();
  });

  it("is something the app can't graph, as when compile failed", () => {
    const parsed = parseFunction("y=\\binom{x}{2}");
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toMatch(/can't graph this yet/);
    expect(compileNumber(["Binomial", "x", 2])).toBeUndefined();
  });

  it("still works out a part with no letters, whatever it uses", () => {
    expect(evaluate(["Add", "x", ["Binomial", 5, 2]], { x: 1 })).toBe(11);
  });
});

/** Every function typed in the app's unit and end-to-end tests (gathered from them on 24 November 2026). */
const TESTED_FUNCTIONS = [
  "2x+3=7",
  "y=2x+1",
  "y=0.5x+1.25",
  "y=-.5x+.25",
  "y=x^2-2.25",
  "x>2.5",
  "-1.5\\le x<2.5",
  "y=mx+b",
  "x^2+y^2=25",
  "-2\\le x<5",
  "x<-1\\lor x>3",
  "|x-a|\\ge 3",
  "y<2x+1",
  "x\\ge 20",
  "f(x)=x^2-4",
  "2x+1=y",
  "\\sqrt{x}",
  "\\frac{1}{x}",
  "y=a\\left(x-d\\right)^2+k",
  "y=ax+d",
  "y=dx",
  "y=\\differentialD x",
  "f\\left(x\\right)=x^2",
  "y=e^x",
  "x\\ne 2",
  "1<x<3",
  "y^2=x",
  "2y=4x+2",
  "xy=1",
  "y=y^2+x",
  "x=y^2-1",
  "x^2+y^2=r^2",
  "x=-(y-1)^2+4",
  "(x-1)^2+(y+2)^2=9",
  "\\frac{x^2}{9}+\\frac{y^2}{4}=1",
  "x^2-y^2=1",
  "y^2-x^2=4",
  "2x+3y=6",
  "(x+y)^2=1",
  "x^2+xy+y^2=3",
  "x=y^3+y",
  "x^3+y^3=8",
  "x^4+y^4=100000",
  "y\\ge x^2",
  "x^2+y^2\\le 25",
  "x^2-y^2<1",
  "y=-(x-1)^2",
  "y=\\sin(x)",
  "y=\\frac{1}{x}",
  "y=\\sqrt{x}",
  "|x-2|\\le 1",
  "3-x\\ge1",
  "5>x\\ge1",
  "x>-1\\land x\\le3",
  "\\left|x-2\\right|<3",
  "2|x+1|-4\\le0",
  "(x-2)^2>0",
  "\\frac{1}{x}>0",
  "\\sqrt{x}<2",
  "x\\le1\\lor x=3",
  "a<x<b",
  "x\\ge0\\land x<x+1",
  "y=-\\frac{1}{2}x+3",
  "y=\\frac{1}{2}x+\\frac{1}{2}",
  "\\frac{x}{3}=4",
  "5x+3=2x+9",
  "2(x+3)=10",
  "3x+2x-4=11",
  "-2x<6",
  "\\frac{2}{3}x=4",
  "x^2-5x+6=0",
  "(x-2)(x-3)=0",
  "|x-2|=3",
  "-2<x+1\\le5",
  "2(x+1)=2x+2",
  "ax+b=c",
  "\\frac{x+1}{2}=3",
  "\\frac{x}{2}+\\frac{x}{3}=5",
  "2x+3-3=7-3",
  "4-3x>10",
  "3(x-1)+2=2x+7",
  "x^3+x=2",
  "x=-\\frac{7}{3}",
  "x=\\sqrt{5}",
  "x=\\frac{c-b}{a}",
  "-x-3",
  "\\frac{2}{3}x+1",
  "\\sqrt[3]{x^2 + 1}",
  "y=\\sin x",
  "x^2+3x=10",
  "f\\left(x\\right)=\\sin\\left(x\\right)",
  "x^n",
  "x^{-2}",
  "2^x",
  "x^5",
  "\\left(x-2\\right)^2",
  "y=a\\cdot \\left(x-h\\right)^2+k",
  "\\frac{3}{4}x",
  "\\frac{2x}{3}",
  "\\frac{1}{x-1}",
  "1/x",
  "\\sqrt{x+1}",
  "\\sqrt{2x}",
  "\\sqrt[4]{x}",
  "\\left|x-3\\right|",
  "y=\\cos\\left(2x\\right)",
  "\\tan\\left(x+\\pi\\right)",
  "\\ln\\left(x\\right)",
  "\\log\\left(x\\right)",
  "\\log_{2}\\left(x\\right)",
  "g\\left(x+1\\right)",
  "y\\ne 0",
  "x_{1}+x_{2}",
  "2 x y",
  "y=ax^2+bx+c",
  "0<y<x",
  "-2<=x<5",
  "\\sqrt{x}+\\frac{1}{2}",
  // And the kinds of function students type that the tests above don't.
  "y=\\tan x",
  "y=\\sin(\\pi x)",
  "y=\\cos(\\frac{\\pi}{2}x)",
  "y=\\tan(\\pi x)",
  "y=\\sec x+\\csc x+\\cot x",
  "y=\\arcsin x",
  "y=\\arccos(2x)",
  "y=\\arctan(x)",
  "y=e^{-x^2}",
  "y=\\ln|x|",
  "y=x^{2/3}",
  "y=x^{\\frac{1}{3}}",
  "y=(-8)^{x}",
  "y=x^x",
  "y=2^{-x}",
  "y=\\lfloor x\\rfloor",
  "y=\\lceil x\\rceil",
  "y=x\\bmod 3",
  "y=x!",
  "y=\\Gamma(x)",
  "y=\\sinh x+\\cosh x-\\tanh x",
  "y=\\max(x,1)+\\min(x,-1)",
  "y=\\operatorname{sgn}(x)",
  "y=\\sqrt[n]{x}",
  "y=\\log_a x",
  "y=\\frac{x^2-1}{x-1}",
  "y=\\sin(x\\degree)",
  "y=\\begin{cases} x & x<0 \\\\ x^2 & x\\ge 0\\end{cases}",
  "y=\\begin{cases} -x & x<0 \\\\ 1 & \\text{otherwise}\\end{cases}",
  "y=\\pi x+e",
];

describe("evaluator against the Compute Engine's compile", () => {
  it.each(TESTED_FUNCTIONS)("matches compile for %s", (latex) => {
    const json = readMath(latex) as Json[] | null;
    expect(json, latex).not.toBeNull();
    expectMatchesCompile(box(json), latex);
    // Each side of an equation or inequality, and their difference (what the graphs plot).
    if (Array.isArray(json) && json.length >= 3 && typeof json[0] === "string") {
      const sides = json.slice(1);
      for (const side of sides) expectMatchesCompile(box(side), `${latex}, one side`);
      expectMatchesCompile(box(["Subtract", sides[0], sides[1]]), `${latex}, left − right`);
    }
  });

  // Random expressions from the operators graphs use. Two things are left out
  // where compile works in complex numbers and carries a complex value on, so
  // that a value a real graph doesn't have comes out real (|arcsin 2| is 2.2,
  // 0 · ln(−1) is 0 there; here they're NaN): the inverse functions that are
  // complex outside their real domain, inside an expression, and parts with no
  // letters that aren't real numbers. Degrees is left out because compile
  // drops its brackets ((x + 1)° is x + π/180 there), and so are Sech and Csch
  // (x / sech x is x / cosh x there): their unit tests check them. Where
  // compile gets something wrong like that, this is right.
  const leaf = fc.oneof(
    fc.constantFrom("x", "y", "a", "x", "y", "Pi", "ExponentialE"),
    fc.integer({ min: -5, max: 5 }),
    fc.constantFrom(0.5, -0.5, 1.5, 0.1, 2.25, ["Rational", 1, 3], ["Rational", 2, 3], ["Rational", -1, 3]),
  );
  const UNARY = [
    "Negate",
    "Sqrt",
    "Abs",
    "Sin",
    "Cos",
    "Tan",
    "Cot",
    "Sec",
    "Csc",
    "Ln",
    "Log",
    "Lb",
    "Exp",
    "Floor",
    "Ceil",
    "Round",
    "Truncate",
    "Fract",
    "Sign",
    "Arctan",
    "Arccot",
    "Sinh",
    "Cosh",
    "Tanh",
    "Coth",
    "Arsinh",
    "Arcsch",
    "Factorial",
    "Gamma",
  ];
  const BINARY = [
    "Add",
    "Subtract",
    "Multiply",
    "Divide",
    "Power",
    "Root",
    "Log",
    "Mod",
    "Remainder",
    "Min",
    "Max",
    "Hypot",
    "Arctan2",
  ];
  const COMPARE = ["Less", "LessEqual", "Greater", "GreaterEqual"];
  const { expr } = fc.letrec<{ expr: Json }>((tie) => ({
    expr: fc.oneof(
      { depthSize: "small", withCrossShrink: true },
      leaf,
      fc.tuple(fc.constantFrom(...UNARY), tie("expr")),
      fc.tuple(fc.constantFrom(...BINARY), tie("expr"), tie("expr")),
      fc.tuple(fc.constantFrom("Multiply", "Add"), tie("expr"), tie("expr"), tie("expr")),
      fc.tuple(fc.constantFrom("Sin", "Cos", "Tan"), fc.tuple(fc.constant("Multiply"), fc.constant("Pi"), tie("expr"))),
      fc.tuple(
        fc.constant("Power"),
        tie("expr"),
        fc.constantFrom(2, 3, 4, 5, -1, -2, -3, 0.5, -0.5, 1.5, 0.6, ["Rational", 2, 3]),
      ),
      // A condition with x + y in it: compile drops the brackets of an If it
      // settles before running (0 · (x + 1) becomes 0 · x + 1 there).
      fc
        .tuple(fc.constantFrom(...COMPARE), tie("expr"), tie("expr"), tie("expr"))
        .map(([relation, a, then, otherwise]) => ["If", [relation, a, ["Add", "x", "y"]], then, otherwise]),
      fc
        .tuple(fc.constantFrom(...COMPARE), tie("expr"), tie("expr"))
        .map(([relation, a, b]) => ["Boole", [relation, a, b]]),
    ),
  }));
  // Numbers a graph's points would have: tiny ones make huge powers whose cosine is noise.
  const input = fc.oneof(
    fc.integer({ min: -10000, max: 10000 }).map((n) => n / 1000),
    fc.integer({ min: -4, max: 4 }),
    fc.constantFrom(0.5, -0.5, 1.5, 0.25, Math.PI / 2),
  );

  /** Whether a part with no letters is a complex number, not a real one. */
  function complexPart(expr: Expression): boolean {
    if (expr.unknowns.length === 0) {
      try {
        const value = expr.N();
        if (isNumber(value) && value.im !== 0 && Number.isFinite(value.im)) return true;
      } catch {
        return false;
      }
    }
    return isFunction(expr) && expr.ops.some(complexPart);
  }

  it("matches compile on random expressions and inputs", () => {
    fc.assert(
      fc.property(expr, fc.array(fc.tuple(input, input, input), { minLength: 1, maxLength: 8 }), (json, inputs) => {
        const boxed = box(json);
        if (!boxed.isValid || complexPart(boxed)) return;
        const theirs = viaCompile(boxed);
        if (!theirs) return;
        const ours = evaluator(boxed);
        expect(ours, JSON.stringify(json)).toBeDefined();
        for (const [x, y, a] of inputs) {
          const values = { x, y, a };
          expectSame(ours!(values), theirs(values), `${JSON.stringify(boxed.json)} at ${JSON.stringify(values)}`);
        }
      }),
      { seed: 20261124, numRuns: 600 },
    );
  }, 60_000);

  it("matches compile for the inverse functions, each across its edges", () => {
    const inverse = fc.constantFrom("Arcsin", "Arccos", "Arcsec", "Arccsc", "Arcosh", "Artanh", "Arcoth", "Arsech");
    fc.assert(
      fc.property(
        inverse,
        expr,
        fc.array(fc.tuple(input, input, input), { minLength: 1, maxLength: 8 }),
        (op, inner, inputs) => {
          const boxed = box([op, inner]);
          if (!boxed.isValid || complexPart(boxed) || !isFunction(boxed)) return;
          const theirs = viaCompile(boxed);
          if (!theirs) return;
          const ours = evaluator(boxed);
          const argument = evaluator(boxed.ops[0]!);
          expect(ours).toBeDefined();
          for (const [x, y, a] of inputs) {
            const values = { x, y, a };
            // At ±∞, NaN and −0 compile disagrees with itself, depending on what
            // it knows of the argument: arcoth ∞ is 0 or NaN, arsech −0 is ∞ or
            // NaN; and arcsec NaN is π/2. Here they're 0, ∞ and NaN.
            const at = argument?.(values) ?? Number.NaN;
            if (!Number.isFinite(at) || at === 0) continue;
            // Right next to ±1 these lose most of their digits (arsech(1 − 10⁻¹⁵) is
            // about 4·10⁻⁸ give or take 5%), whichever way they're worked out.
            if (Math.abs(Math.abs(at) - 1) < 1e-6) continue;
            expectSame(ours!(values), theirs(values), `${JSON.stringify(boxed.json)} at ${JSON.stringify(values)}`);
          }
        },
      ),
      { seed: 20261124, numRuns: 300 },
    );
  }, 60_000);
});
