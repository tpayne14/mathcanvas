import { describe, expect, it } from "vitest";
import { boardCommand, cleanUtterance, fieldCommand, spokenNumber, toolNamed, withoutMathVerb } from "./commands";

const board = (...alternatives: string[]) => {
  const result = boardCommand(alternatives);
  return result?.kind === "command" ? result.command : result;
};

describe("the removed background commands", () => {
  it.each([
    "put this on the background",
    "put it on the background",
    "move it to the background",
    "send to the background",
    "take this off the background",
    "take it off the background",
    "use this picture as the background",
  ])("%s is not a command", (said) => {
    expect(boardCommand([said])).toBeNull();
  });
});

describe("voice commands on the board", () => {
  it.each([
    // Undo and redo
    ["undo", { kind: "undo" }],
    ["Undo.", { kind: "undo" }],
    ["okay, undo that", { kind: "undo" }],
    ["scratch that", { kind: "undo" }],
    ["redo", { kind: "redo" }],
    // Reading
    ["read this", { kind: "read", what: "selection" }],
    ["Read it aloud please", { kind: "read", what: "selection" }],
    ["read the board", { kind: "read", what: "board" }],
    ["read everything", { kind: "read", what: "board" }],
    ["color the terms", { kind: "colorTerms", on: true }],
    ["plain terms", { kind: "colorTerms", on: false }],
    ["snap to grid on", { kind: "snapToGrid", on: true }],
    ["snap to grid off", { kind: "snapToGrid", on: false }],
    ["show the equations", { kind: "showEquations", on: true }],
    ["hide the equations", { kind: "showEquations", on: false }],
    ["move label to the top", { kind: "moveLabel", side: "top" }],
    ["put the label on the left", { kind: "moveLabel", side: "left" }],
    ["connect equation 1 to graph 1", { kind: "connect", from: "equation 1", to: "graph 1" }],
    ["connect grid math 1 row 2 to graph 1", { kind: "connect", from: "grid math 1 row 2", to: "graph 1" }],
    [
      "connect graph 1 function 2 to table 1 column y",
      { kind: "connect", from: "graph 1 function 2", to: "table 1 column y" },
    ],
    ["plot table 1 column y on graph 1", { kind: "connect", from: "table 1 column y", to: "graph 1" }],
    ["disconnect table 1 column y", { kind: "disconnect", what: "table 1 column y" }],
    ["color the terms", { kind: "colorTerms", on: true }],
    ["plain terms", { kind: "colorTerms", on: false }],
    ["focus", { kind: "focus", what: "start" }],
    ["next problem", { kind: "focus", what: "next" }],
    ["exit focus", { kind: "focus", what: "end" }],
    ["read in parts", { kind: "parts", what: "start" }],
    ["next part", { kind: "parts", what: "next" }],
    ["say that again", { kind: "parts", what: "again" }],
    ["read it in braille", { kind: "braille" }],
    ["show braille", { kind: "braille" }],
    ["next special point", { kind: "specialPoint", dir: "next" }],
    ["go to the next special point", { kind: "specialPoint", dir: "next" }],
    ["previous special point", { kind: "specialPoint", dir: "previous" }],
    ["go back a special point", { kind: "specialPoint", dir: "previous" }],
    ["glossary", { kind: "glossary", word: "" }],
    ["open the glossary", { kind: "glossary", word: "" }],
    ["what is a coefficient", { kind: "glossary", word: "coefficient" }],
    ["What's slope?", { kind: "glossary", word: "slope" }],
    ["what does vertex mean", { kind: "glossary", word: "vertex" }],
    ["define like terms", { kind: "glossary", word: "like terms" }],
    ["what are factors", { kind: "glossary", word: "factor" }],
    ["look up y intercept", { kind: "glossary", word: "y-intercept" }],
    ["stop reading", { kind: "stopReading" }],
    ["stop", { kind: "stopReading" }],
    // Adding math: the field opens holding what was said
    ["add equation", { kind: "addEquation", latex: "" }],
    ["new formula", { kind: "addEquation", latex: "" }],
    ["add an equation x squared plus 1", { kind: "addEquation", latex: "x^2+1" }],
    ["Add equation, y equals 2x + 1", { kind: "addEquation", latex: "y=2x+1" }],
    ["write the equation a squared plus b squared equals c squared", { kind: "addEquation", latex: "a^2+b^2=c^2" }],
    ["add a system of equations", { kind: "addSystem" }],
    ["new system", { kind: "addSystem" }],
    ["add a system of functions", { kind: "addSystem" }],
    ["add a function system", { kind: "addSystem" }],
    ["new function system", { kind: "addSystem" }],
    ["add a function to the system", { kind: "systemFunction", what: "add" }],
    ["delete a function from the system", { kind: "systemFunction", what: "remove" }],
    ["add graph", { kind: "addGraph", latex: "" }],
    ["add a graph of y equals x", { kind: "addGraph", latex: "y=x" }],
    ["plot", { kind: "addGraph", latex: "" }],
    ["plot y equals x squared", { kind: "plot", latex: "y=x^2" }],
    ["Plot y = x².", { kind: "plot", latex: "y=x^2" }],
    ["graph y equals one half x minus 4", { kind: "plot", latex: "y=\\frac{1}{2}x-4" }],
    ["graph the line y equals 3x", { kind: "plot", latex: "y=3x" }],
    ["plot the function f of x equals sine of x", { kind: "plot", latex: "f\\left(x\\right)=\\sin\\left(x\\right)" }],
    // Absolute value and not equal to, said and graphed (a graph's absolute value is told to end with "end absolute value")
    ["graph y equals absolute value of x minus 2 end absolute value", { kind: "plot", latex: "y=\\left|x-2\\right|" }],
    ["plot y equals the absolute value of x", { kind: "plot", latex: "y=\\left|x\\right|" }],
    ["graph y is not equal to 2 x plus 1", { kind: "plot", latex: "y\\ne 2x+1" }],
    ["graph y = |x - 2|", { kind: "plot", latex: "y=\\left|x-2\\right|" }],
    ["plot y ≠ 2x + 1", { kind: "plot", latex: "y\\ne 2x+1" }],
    // Compound inequalities, said or typed: and, or, between and a chain
    ["graph y is greater than 1 and y is less than 3", { kind: "plot", latex: "y>1\\land y<3" }],
    ["graph y is greater than 1 and less than 3", { kind: "plot", latex: "y>1\\land y<3" }],
    ["graph y is between 1 and 3", { kind: "plot", latex: "1<y<3" }],
    ["graph x is less than negative 1 or x is greater than 3", { kind: "plot", latex: "x<-1\\lor x>3" }],
    ["graph negative 2 is less than y is less than or equal to 3", { kind: "plot", latex: "-2<y\\le 3" }],
    ["plot y > x and y < -x", { kind: "plot", latex: "y>x\\land y<-x" }],
    [
      "graph y equals x for x is less than 0 and 2 for x is at least 0",
      { kind: "plot", latex: "y=\\begin{cases}x&x<0\\\\2&x\\ge 0\\end{cases}" },
    ],
    ["graph x does not equal 3", { kind: "plot", latex: "x\\ne 3" }],
    ["add a graph of y is not equal to x squared", { kind: "addGraph", latex: "y\\ne x^2" }],
    // Geometry
    ["add geometry", { kind: "addGeometry" }],
    ["new geometry", { kind: "addGeometry" }],
    ["geometry mode", { kind: "geometryMode" }],
    ["Open geometry mode.", { kind: "geometryMode" }],
    // Shapes and text
    ["add a rectangle", { kind: "addShape", shape: "rectangle" }],
    ["draw a circle", { kind: "addShape", shape: "ellipse" }],
    ["new diamond", { kind: "addShape", shape: "diamond" }],
    ["add text the slope is 2", { kind: "addText", words: "the slope is 2" }],
    // A note is a sticky note now (P9): a text box is "text" or "text box".
    ["new note: check my work", { kind: "addNote", words: "check my work" }],
    ["add a note", { kind: "addNote", words: "" }],
    ["add a yellow note", { kind: "addNote", words: "", color: "yellow" }],
    ["new pink sticky note", { kind: "addNote", words: "", color: "pink" }],
    ["add a blue note: check the slope", { kind: "addNote", words: "check the slope", color: "blue" }],
    ["add a text box the slope is 2", { kind: "addText", words: "the slope is 2" }],
    ["make the note pink", { kind: "noteColor", color: "pink" }],
    ["make this sticky note green", { kind: "noteColor", color: "green" }],
    ["note color orange", { kind: "noteColor", color: "orange" }],
    ["change the note color to purple", { kind: "noteColor", color: "purple" }],
    // Color of the selection (owner follow-up, 17 December 2026): any palette color, not only a note's.
    ["make it blue", { kind: "color", name: "blue" }],
    ["Make it red.", { kind: "color", name: "red" }],
    ["make this dark green", { kind: "color", name: "dark green" }],
    ["color it purple", { kind: "color", name: "purple" }],
    ["colour it light blue", { kind: "color", name: "light blue" }],
    ["color it banana", { kind: "color", name: "banana" }],
    ["change the color to black", { kind: "color", name: "black" }],
    ["change color to orange", { kind: "color", name: "orange" }],
    ["note tool", { kind: "tool", tool: "note" }],
    // Selecting
    ["select graph 1", { kind: "select", target: { by: "name", name: "graph 1" } }],
    ["select the equation", { kind: "select", target: { by: "name", name: "the equation" } }],
    ["go to rectangle two", { kind: "select", target: { by: "name", name: "rectangle two" } }],
    ["graph 2", { kind: "select", target: { by: "name", name: "graph 2" } }],
    ["next", { kind: "select", target: { by: "next" } }],
    ["previous one", { kind: "select", target: { by: "previous" } }],
    ["select all", { kind: "select", target: { by: "all" } }],
    ["deselect", { kind: "select", target: { by: "none" } }],
    ["clear the selection", { kind: "select", target: { by: "none" } }],
    // Editing and deleting
    ["edit", { kind: "edit", target: null }],
    ["edit this", { kind: "edit", target: null }],
    ["edit graph 1", { kind: "edit", target: { by: "name", name: "graph 1" } }],
    ["delete this", { kind: "delete" }],
    ["remove that", { kind: "delete" }],
    // Sliders
    ["set m to 2", { kind: "setParameter", name: "m", value: 2 }],
    ["set a to negative three", { kind: "setParameter", name: "a", value: -3 }],
    ["set bee to one half", { kind: "setParameter", name: "b", value: 0.5 }],
    ["make k equal to 2.5", { kind: "setParameter", name: "k", value: 2.5 }],
    ["set the slider h to -1", { kind: "setParameter", name: "h", value: -1 }],
    ["make it square", { kind: "square" }],
    ["Square the graph.", { kind: "square" }],
    ["link to graph", { kind: "linkGraph" }],
    ["Link function to graph.", { kind: "linkGraph" }],
    ["link to graph 2", { kind: "linkGraph", graph: "graph 2" }],
    ["Link it to the second graph.", { kind: "linkGraph", graph: "second graph" }],
    ["link the equation to graph one", { kind: "linkGraph", graph: "graph one" }],
    ["unlink it from the graph", { kind: "unlinkGraph" }],
    ["swap rows and columns", { kind: "swapTable" }],
    ["Flip the table.", { kind: "swapTable" }],
    ["make it a number line", { kind: "showAs", display: "numberLine" }],
    ["Show it on the coordinate plane.", { kind: "showAs", display: "plane" }],
    // The view, help, dialogs
    ["zoom in", { kind: "zoom", how: "in" }],
    ["Zoom out.", { kind: "zoom", how: "out" }],
    ["zoom to fit", { kind: "zoom", how: "fit" }],
    ["reset zoom", { kind: "zoom", how: "reset" }],
    ["what can I say?", { kind: "help" }],
    ["voice commands", { kind: "help" }],
    ["done", { kind: "done" }],
    ["I’m done", { kind: "done" }],
    ["close", { kind: "close" }],
    // Graph sounds
    ["play the graph", { kind: "play", target: null }],
    ["Listen to it.", { kind: "play", target: null }],
    ["play graph 2", { kind: "play", target: { by: "name", name: "graph 2" } }],
    // Solving step by step
    ["solve this", { kind: "solve", target: null }],
    ["Solve it step by step.", { kind: "solve", target: null }],
    ["solve for x", { kind: "solve", target: null }],
    ["solve equation 2", { kind: "solve", target: { by: "name", name: "equation 2" } }],
    ["solve the second equation step by step", { kind: "solve", target: { by: "name", name: "the second equation" } }],
    ["listen to the second graph", { kind: "play", target: { by: "name", name: "the second graph" } }],
  ])("“%s”", (heard, command) => {
    expect(board(heard)).toEqual(command);
  });

  it.each([
    "the slope is 2",
    "x squared plus 3x",
    "and more",
    "my answer is 12",
    "undo the knot",
    "set the table",
    "please help me with this one",
    "next time I will check",
    "deleted",
    "what is a circle",
    "what is the intercept question mark new line it is 3 comma I think",
    "what is the main idea",
    "what is the answer",
    "the next special occasion",
    "what is the value of x",
    "define the problem",
    "what does it mean for the class",
    "the glossary was long",
  ])("“%s” is dictation, not a command", (heard) => {
    expect(boardCommand([heard])).toBeNull();
  });

  it("uses the first of the recognizer's guesses that is a command", () => {
    expect(board("undue", "undo")).toEqual({ kind: "undo" });
  });

  it("reads the math from the first guess that makes sense as math", () => {
    expect(board("plot y equals x squared plus elephant", "plot y equals x squared plus 11")).toEqual({
      kind: "plot",
      latex: "y=x^2+11",
    });
  });

  it("says why when the math in a command can't be read", () => {
    const result = boardCommand(["plot y equals elephant"]);
    expect(result?.kind).toBe("error");
    expect(result?.kind === "error" && result.message).toContain("Couldn't read “y equals elephant” as math");
  });

  it("says why when a slider value isn't a number", () => {
    const result = boardCommand(["set m to banana"]);
    expect(result?.kind === "error" && result.message).toBe("“banana” isn't a number, so m wasn't changed.");
  });

  it("asks for the words when “add text” has none", () => {
    const result = boardCommand(["add text"]);
    expect(result?.kind === "error" && result.message).toContain("like “add text the slope is 2”");
  });
});

describe("voice commands in fields", () => {
  it.each([
    ["done", "done"],
    ["That's it.", "done"],
    ["scratch that", "undo"],
    ["undo", "undo"],
    ["redo", "redo"],
    ["clear", "clear"],
    ["start over", "clear"],
    ["backspace", "backspace"],
    ["read it back", "read"],
    ["stop reading", "stopReading"],
  ])("math field: “%s”", (heard, kind) => {
    expect(fieldCommand([heard], "math")).toEqual({ kind: "command", command: { kind }, heard });
  });

  it.each(["x squared", "y equals 2x plus 1", "add equation", "next", "delete this"])(
    "math field: “%s” is math or nothing, not a command",
    (heard) => {
      expect(fieldCommand([heard], "math")).toBeNull();
    },
  );

  it("text boxes only take back words and stop reading", () => {
    expect(fieldCommand(["scratch that"], "text")?.kind).toBe("command");
    expect(fieldCommand(["stop reading"], "text")?.kind).toBe("command");
    for (const words of ["done", "clear", "read it back", "stop", "the slope is 2"]) {
      expect(fieldCommand([words], "text")).toBeNull();
    }
  });

  it("takes the command word off math said into a math field", () => {
    expect(withoutMathVerb("plot y equals x squared")).toBe("y equals x squared");
    expect(withoutMathVerb("y equals x squared")).toBeNull();
  });
});

describe("helpers", () => {
  it("cleans an utterance without losing its math", () => {
    expect(cleanUtterance("  Okay, plot y = 2.5x.  ")).toBe("plot y = 2.5x");
    expect(cleanUtterance("zoom in, please")).toBe("zoom in");
  });

  it.each([
    ["2", 2],
    ["negative 3.5", -3.5],
    ["one half", 0.5],
    ["minus three quarters", -0.75],
    ["x", null],
    ["banana", null],
  ])("spokenNumber(“%s”)", (words, value) => {
    expect(spokenNumber(words)).toBe(value);
  });
});

describe("choosing a tool by name", () => {
  it.each([
    ["pen tool", "freehand"],
    ["Pen tool.", "freehand"],
    ["the pencil tool", "freehand"],
    ["use the pen", "freehand"],
    ["highlighter tool", "highlighter"],
    ["use the highlighter", "highlighter"],
    ["switch to the eraser", "eraser"],
    ["eraser tool", "eraser"],
    ["select tool", "select"],
    ["choose the select tool", "select"],
    ["pointer tool", "select"],
    ["move tool", "hand"],
    ["hand tool", "hand"],
    ["rectangle tool", "rectangle"],
    ["select the oval tool", "ellipse"],
    ["circle tool", "ellipse"],
    ["diamond tool", "diamond"],
    ["arrow tool", "arrow"],
    ["line tool", "line"],
    ["text tool", "text"],
    ["formula tool", "formula"],
    ["math tool", "formula"],
    ["graph tool", "graph"],
    ["use the graph", "graph"],
    ["number line tool", "numberLine"],
    ["geometry tool", "geometry"],
    ["table tool", "table"],
    ["pick the table tool", "table"],
    ["please use the marker", "highlighter"],
  ])("“%s” chooses the %s tool", (heard, tool) => {
    expect(board(heard)).toEqual({ kind: "tool", tool });
  });

  it.each([
    "select graph 1",
    "select the equation",
    "play the line",
    "edit the table",
    "the pen is mightier",
    "use the elevator",
    "spaghetti tool",
    "graph 2",
  ])("“%s” is not a tool", (heard) => {
    const result = board(heard);
    expect(result && "kind" in result && result.kind).not.toBe("tool");
  });

  it("knows each name", () => {
    expect(toolNamed("the Pen")).toBe("freehand");
    expect(toolNamed("number  line")).toBe("numberLine");
    expect(toolNamed("banana")).toBeNull();
  });
});

describe("pressing a button by its name", () => {
  it.each([
    ["press undo", "undo"],
    ["Press delete.", "delete"],
    ["press the delete button", "delete"],
    ["click more", "more"],
    ["tap the move and resize button", "move and resize"],
    ["press make bigger", "make bigger"],
    ["push edit", "edit"],
  ])("“%s” presses %s", (heard, name) => {
    expect(board(heard)).toEqual({ kind: "press", name });
  });

  it("says nothing of pressing in ordinary words", () => {
    expect(boardCommand(["the press release"])).toBeNull();
    expect(boardCommand(["pressure is force over area"])).toBeNull();
  });
});

describe("moving the cursor in a math field", () => {
  it.each([
    ["left", "left"],
    ["Move left.", "left"],
    ["go left", "left"],
    ["right", "right"],
    ["move right", "right"],
    ["cursor right", "right"],
    ["next term", "nextTerm"],
    ["go to the next term", "nextTerm"],
    ["previous term", "previousTerm"],
    ["last term", "previousTerm"],
    ["out of the fraction", "outOfParent"],
    ["Leave the fraction", "outOfParent"],
    ["out of the exponent", "outOfParent"],
    ["out of the square root", "outOfParent"],
    ["step out", "outOfParent"],
    ["go to the start", "start"],
    ["go to the end", "end"],
  ])("“%s” moves %s", (heard, how) => {
    expect(fieldCommand([heard], "math")).toEqual({ kind: "command", command: { kind: "move", how }, heard });
  });

  it("is not a command in a text box, where the words are the student's", () => {
    for (const words of ["left", "right", "next term", "out of the fraction"]) {
      expect(fieldCommand([words], "text")).toBeNull();
    }
  });

  it.each(["x left", "left of x", "right triangle"])("“%s” is not a move", (heard) => {
    expect(fieldCommand([heard], "math")).toBeNull();
  });
});

describe("asking where the cursor is in a math field (2.16)", () => {
  it.each(["where am I", "Where am I?", "which part am I in", "where is the cursor"])("“%s”", (heard) => {
    expect(fieldCommand([heard], "math")).toEqual({ kind: "command", command: { kind: "whereAmI" }, heard });
  });
  it("is not a command in a text box", () => {
    expect(fieldCommand(["where am I"], "text")).toBeNull();
  });
});

describe("choosing a suggestion by voice (Step M8)", () => {
  it.each([
    ["choose one", 1],
    ["Choose two.", 2],
    ["choose 3", 3],
    ["choose four", 4],
    ["choose five", 5],
    ["choose to", 2],
    ["choose for", 4],
    ["choose won", 1],
    ["choose suggestion two", 2],
    ["pick three", 3],
    ["suggestion one", 1],
    ["take suggestion 5", 5],
  ])("“%s” chooses suggestion %i", (heard, n) => {
    expect(fieldCommand([heard], "math")).toEqual({ kind: "command", command: { kind: "choose", n }, heard });
  });

  it("is not a command in a text box, and plain numbers are still math", () => {
    expect(fieldCommand(["choose one"], "text")).toBeNull();
    for (const words of ["one", "two", "choose six", "choose", "choose x"]) {
      expect(fieldCommand([words], "math")).toBeNull();
    }
  });

  it("is in the list of what you can say", async () => {
    const { VOICE_COMMANDS } = await import("./commands");
    const rows = VOICE_COMMANDS.flatMap((g) => g.rows.map((r) => r[0]));
    expect(rows.some((r) => r.includes("choose two"))).toBe(true);
  });
});

describe("voice commands for algebra tiles", () => {
  const add = (count: number, tile: "one" | "x" | "xx", sign: "positive" | "negative" = "positive") => ({
    kind: "changeTiles",
    change: "add",
    tile,
    sign,
    count,
  });
  it.each([
    ["add two x tiles", add(2, "x")],
    ["Add 3 x tiles.", add(3, "x")],
    ["add an x squared tile", add(1, "xx")],
    ["add a negative x squared tile", add(1, "xx", "negative")],
    ["add one x tile", add(1, "x")],
    ["add one tile", add(1, "one")],
    ["add four one tiles", add(4, "one")],
    ["add three negative ones", add(3, "one", "negative")],
    ["add negative 1 tile", add(1, "one", "negative")],
    ["put two negative x tiles", add(2, "x", "negative")],
    ["please add x tile", add(1, "x")],
    ["remove an x tile", { ...add(1, "x"), change: "remove" }],
    ["take away two negative ones", { ...add(2, "one", "negative"), change: "remove" }],
    ["add a calculator", { kind: "addCalculator" }],
    ["scientific calculator", { kind: "addCalculator" }],
    ["calculate 3 times 4", { kind: "calculate", expr: "3 × 4" }],
    ["compute the sine of 30 degrees", { kind: "calculate", expr: "sin(30)", angle: "degrees" }],
    ["what is 5 factorial", { kind: "calculate", expr: "5 !" }],
    ["work out square root of 16 plus 2", { kind: "calculate", expr: "√(16) + 2" }],
    ["clear the calculator", { kind: "calculatorClear" }],
    ["switch to radians", { kind: "calculatorAngle" }],
    ["add tiles", { kind: "addTilesSet" }],
    ["new algebra tiles", { kind: "addTilesSet" }],
    ["remove zero pairs", { kind: "tilesZeroPairs" }],
    ["cancel the zero pairs", { kind: "tilesZeroPairs" }],
  ])("“%s”", (said, command) => {
    expect(board(said)).toEqual(command);
  });

  it("tells a student who forgot which tile to take away, and leaves other commands alone", () => {
    expect(board("remove a tile")).toMatchObject({ kind: "error" });
    expect(board("add x squared")).not.toMatchObject({ kind: "changeTiles" });
    expect(board("add rectangle")).toEqual({ kind: "addShape", shape: "rectangle" });
    expect(board("plot y equals x squared")).toEqual({ kind: "plot", latex: "y=x^2" });
    expect(board("delete")).toEqual({ kind: "delete" });
  });
});

describe("voice commands for the equation mat", () => {
  it.each([
    [
      "add two x tiles to both sides",
      { kind: "changeTiles", change: "add", tile: "x", sign: "positive", count: 2, side: "both" },
    ],
    [
      "remove a negative one tile from both sides",
      { kind: "changeTiles", change: "remove", tile: "one", sign: "negative", count: 1, side: "both" },
    ],
    [
      "add three one tiles to the left side",
      { kind: "changeTiles", change: "add", tile: "one", sign: "positive", count: 3, side: "left" },
    ],
    [
      "add an x tile on the right",
      { kind: "changeTiles", change: "add", tile: "x", sign: "positive", count: 1, side: "right" },
    ],
    ["split into 2 equal groups", { kind: "tilesSplit", groups: 2 }],
    ["share the tiles into three groups", { kind: "tilesSplit", groups: 3 }],
    ["make an equation mat", { kind: "tilesMat" }],
    ["make an area frame", { kind: "tilesFrame" }],
    ["show the equation with tiles", { kind: "tilesMat" }],
    ["write the mat as an equation", { kind: "tilesWrite" }],
    ["put in grid boxes", { kind: "gridBoxes" }],
    ["make an equation from the grid", { kind: "gridEquation" }],
  ])("“%s”", (said, command) => {
    expect(board(said)).toEqual(command);
  });
  it("leaves the equation commands alone", () => {
    expect(board("add equation")).toEqual({ kind: "addEquation", latex: "" });
    expect(board("write the equation a squared plus b squared equals c squared")).toMatchObject({
      kind: "addEquation",
    });
  });
});

describe("voice commands for the X-box", () => {
  it.each([
    ["make an x box", { kind: "xboxMake", latex: "" }],
    ["add an x-box", { kind: "xboxMake", latex: "" }],
    ["x box for x squared plus 5 x plus 6", { kind: "xboxMake", latex: "x^2+5x+6" }],
    ["x box product 6", { kind: "xboxSet", box: "top", values: [6] }],
    ["x box sum is 5", { kind: "xboxSet", box: "bottom", values: [5] }],
    ["x box left negative 2", { kind: "xboxSet", box: "left", values: [-2] }],
    ["x box second 3", { kind: "xboxSet", box: "right", values: [3] }],
    ["x box factors 2 and 3", { kind: "xboxSet", box: "factors", values: [2, 3] }],
    ["x box top add 1", { kind: "xboxStep", box: "top", by: 1 }],
    ["x box sum add 3", { kind: "xboxStep", box: "bottom", by: 3 }],
    ["x box left take away 1", { kind: "xboxStep", box: "left", by: -1 }],
    ["x box second take 2", { kind: "xboxStep", box: "right", by: -2 }],
    ["x box left minus 2", { kind: "xboxSet", box: "left", values: [-2] }],
    ["x box hint", { kind: "xboxHint" }],
    ["write the factored form", { kind: "xboxWrite" }],
  ])("“%s”", (said, command) => {
    expect(board(said)).toEqual(command);
  });
  it("says what is missing, and leaves ordinary dictation alone", () => {
    expect(board("x box factors 2")).toMatchObject({ kind: "error" });
    expect(board("x box product banana")).toMatchObject({ kind: "error" });
    expect(board("the sum is 5")).toBeNull();
    expect(board("add rectangle")).toEqual({ kind: "addShape", shape: "rectangle" });
  });
});

describe("voice commands for pages", () => {
  it.each([
    ["next page", { kind: "page", to: "next" }],
    ["Next page.", { kind: "page", to: "next" }],
    ["go to the next page", { kind: "page", to: "next" }],
    ["turn the page", { kind: "page", to: "next" }],
    ["previous page", { kind: "page", to: "previous" }],
    ["go back a page", { kind: "page", to: "previous" }],
    ["first page", { kind: "page", to: "first" }],
    ["go to the first page", { kind: "page", to: "first" }],
    ["last page", { kind: "page", to: "last" }],
    ["go to page 3", { kind: "page", to: 3 }],
    ["go to page three", { kind: "page", to: 3 }],
    ["page 2", { kind: "page", to: 2 }],
    ["open page two", { kind: "page", to: 2 }],
    ["switch to page 10", { kind: "page", to: 10 }],
    ["add a page", { kind: "addPage" }],
    ["new page", { kind: "addPage" }],
    ["add another page", { kind: "addPage" }],
    ["delete this page", { kind: "deletePage" }],
    ["rename this page to Warm-up", { kind: "renamePage", name: "Warm-up" }],
    ["name the page Exit ticket", { kind: "renamePage", name: "Exit ticket" }],
    ["call this page practice", { kind: "renamePage", name: "practice" }],
    ["rename page 2 to Warm-up", { kind: "renamePage", name: "Warm-up", page: 2 }],
    ["rename page two to Exit ticket", { kind: "renamePage", name: "Exit ticket", page: 2 }],
    ["name page 3 as Practice", { kind: "renamePage", name: "Practice", page: 3 }],
    ["rename this page", { kind: "renamePageDialog" }],
    ["name the page", { kind: "renamePageDialog" }],
    ["read the background", { kind: "background", what: "read" }],
    ["show the background", { kind: "background", what: "read" }],
    ["edit the background", { kind: "background", what: "unlock" }],
    ["unlock the background", { kind: "background", what: "unlock" }],
    ["lock the background", { kind: "background", what: "lock" }],
    ["stop editing the background", { kind: "background", what: "lock" }],
    ["add graph paper", { kind: "template", id: "graphPaper", newPage: false }],
    ["add the Frayer model template", { kind: "template", id: "frayer", newPage: false }],
    ["add a coordinate plane template", { kind: "template", id: "coordinatePlane", newPage: false }],
    ["add cornell notes", { kind: "template", id: "cornell", newPage: false }],
    ["new page with graph paper", { kind: "template", id: "graphPaper", newPage: true }],
    ["print", { kind: "print", scope: null }],
    ["save as PDF", { kind: "print", scope: null }],
    ["print this page", { kind: "print", scope: "this" }],
    ["print all pages", { kind: "print", scope: "all" }],
    ["print as a worksheet", { kind: "print", scope: null, worksheet: true }],
    ["print blank copies", { kind: "print", scope: null, worksheet: true }],
    ["import a worksheet", { kind: "importWorksheet" }],
    ["bring in a worksheet", { kind: "importWorksheet" }],
    ["new pages from a worksheet", { kind: "importWorksheet" }],
    ["add a page from the frayer model template", { kind: "template", id: "frayer", newPage: true }],
    ["make a new page with a number line", { kind: "template", id: "numberLine", newPage: true }],
  ])("“%s”", (said, command) => {
    expect(board(said)).toEqual(command);
  });

  it("leaves what is not a page command alone, and keeps the commands that sound like them", () => {
    expect(board("page")).toBeNull();
    // Not a number: it falls through to going to an object by its name, as it always did.
    expect(board("go to page banana")).toEqual({ kind: "select", target: { by: "name", name: "page banana" } });
    expect(board("the next page is hard")).toBeNull();
    // Selecting by name, the next object and adding things all still work.
    expect(board("next")).toEqual({ kind: "select", target: { by: "next" } });
    expect(board("go to rectangle two")).toEqual({ kind: "select", target: { by: "name", name: "rectangle two" } });
    expect(board("add text the next page")).toEqual({ kind: "addText", words: "the next page" });
  });
});

describe("go to a part of the screen", () => {
  it.each([
    ["go to toolbar", "toolbar"],
    ["Go to the toolbar.", "toolbar"],
    ["go to the command box", "commands"],
    ["go to the top bar", "topBar"],
    ["go to the board", "board"],
  ])("%s", (said, region) => {
    expect(board(said)).toEqual({ kind: "goTo", region });
  });
});

describe("change and reset the color slots", () => {
  it.each([
    ["change color", "edit"],
    ["Change the color.", "edit"],
    ["edit colors", "edit"],
    ["reset colors", "reset"],
    ["Reset the colors", "reset"],
  ])("%s", (said, action) => {
    expect(board(said)).toEqual({ kind: "colorSlots", action });
  });
});
