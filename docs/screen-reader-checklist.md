# Manual screen-reader checklist

SPEC.md section 7 requires a manual pass with NVDA and VoiceOver before each release. axe-core in CI catches markup problems; it can't tell whether the experience makes sense out loud. Run this list on a production build (`npm run build && npm run preview`).

Record results per combination. Mark each item ✅ (works), ⚠️ (works, but confusing) or ❌ (broken), with a note.

| Combination            | Tester | Date | Version (app / reader / browser) |
| ---------------------- | ------ | ---- | -------------------------------- |
| NVDA + Chrome          |        |      |                                  |
| NVDA + Firefox         |        |      |                                  |
| VoiceOver + Safari     |        |      |                                  |
| VoiceOver (iPad)       |        |      |                                  |
| JAWS + Chrome (if any) |        |      |                                  |

## 1. Page and navigation

- [ ] The page title is "MathCanvas".
- [ ] Landmarks are listed: banner (header), main (Canvas), complementary (Outline and details).
- [ ] Headings: "MathCanvas", "Canvas", "Outline", "Details…".
- [ ] The first Tab reaches "Skip to outline", then "Skip to canvas". Both move focus.
- [ ] F6 and Shift+F6 cycle toolbar, canvas, outline and details, and each stop is announced sensibly.
- [ ] The ☰ menu's last line reads the save status ("Saved only on this device…"); saving is never announced.
- [ ] "Hide outline and details" folds the sidebar away and focus stays on the button, now "Show outline and details", announced as collapsed. With it folded, F6 reaches that button and "Skip to outline" opens it.

## 2. Toolbar

- [ ] Every button has a clear name ("Menu", "Add object", "Rectangle", "Read board", "Undo"…).
- [ ] Drawing tools announce pressed or not pressed, and their hint and letter ("Draw a rectangle (R)").
- [ ] The Menu button announces collapsed or expanded. Opening it moves focus to its first item; Escape closes it and returns to Menu.
- [ ] Typing a tool's letter on the canvas picks the tool and announces it ("Oval tool"). Letters typed in the outline, details and text fields are not taken as shortcuts.
- [ ] Disabled buttons (Undo with nothing to undo, Stop when not reading) are announced as unavailable.
- [ ] The zoom button reads "Reset zoom, currently 100%".

## 3. Outline (the main accessible view)

- [ ] With an empty board, the "Nothing on the board yet" message is read.
- [ ] Each object is read as name, type and description, e.g. "Rectangle 1, Rectangle", then its description.
- [ ] Equations are read as spoken math ("x squared plus 3 x equals 10, Equation").
- [ ] Up and down arrows move between objects, Home and End jump, and the selected state is announced.
- [ ] Shift+arrows extend the selection, and Space toggles it.
- [ ] Enter moves to the first field in Details, and F2 moves to Name.
- [ ] Delete removes the object, focus lands on a neighbor, and "Deleted …" is announced.
- [ ] Alt+arrows move the object and announce the new position.
- [ ] Ctrl+Z and Ctrl+Y announce "Undid: …" and "Redid: …".
- [ ] Browse or virtual mode doesn't break arrow-key navigation (NVDA may need focus mode; note what happens).

## 4. Details panel

- [ ] Every field has a label and its hint is read ("What a screen reader calls this object.").
- [ ] Text and number fields apply on Enter or when leaving, and the change is announced once (not per keystroke).
- [ ] Escape in a changed field restores the old value.
- [ ] Color selects read color names, never just hex codes.
- [ ] The style toolbar under the tools is read as "Pen style" or "Style of Rectangle 1", with groups "Color", "Fill" and "Line width"; each swatch reads its name and pressed state.
- [ ] "More colors" reads as collapsed or expanded; in the palette, arrow keys move between named colors, Enter chooses one and focus returns to "More colors, teal chosen". Escape closes it.
- [ ] "Read aloud" speaks the object, and it doesn't fight the screen reader (note how they overlap).
- [ ] Ctrl + K on the board or in the outline, with text, a shape, a drawing or a picture selected, moves focus to its **Link** field. Typing an address and pressing Enter announces "Linked Text 1 to example.com"; the outline's description ends "Links to example.com", and **Open example.com** is a link that says it opens in a new tab. Typing something that isn't a web address announces why, in an alert.

## 5. Equations

- [ ] In Add object, the Equation radio is announced; the math field is labeled "Equation" and its hint is read.
- [ ] Typing in the math field is echoed sensibly (MathLive speaks math as you type; note quality).
- [ ] "Math keyboard for Equation" opens the on-screen keyboard; its keys are reachable and named.
- [ ] After adding, "Added equation …" is announced and focus moves to it in the outline.
- [ ] "Show LaTeX and MathJSON" is announced as collapsed or expanded, and the code is readable.

## 6. Graphs

- [ ] The graph's description answers "what does it look like?" without seeing it. Ask a blind tester.
- [ ] Equations in x and y are described too: x^2 + y^2 = 25 reads "Circle, center (0, 0), radius 5", x = 3 reads "Vertical line at x = 3", and y < 2x + 1 reads "Shaded below the boundary, which is dashed: not included. Boundary: Line, slope 2, …". A point inside an inequality's region reads "in the shaded region of …".
- [ ] An inequality in one variable makes a "Number line 1" (its outline type reads "Number line"). −2 ≤ x < 5 reads "x is between -2 and 5, including -2 but not 5. Closed dot at -2 and open circle at 5, shaded between -2 and 5"; |x − 2| ≤ 1 is spoken "absolute value of x minus 2 end absolute value…", and x ≠ 3 "x is not equal to 3". "Show as" in the details panel reads its two choices and switching announces "Showed Number line 1 as a graph on the coordinate plane".
- [ ] "Lines and numbers" (details panel) has "Lines" and "Numbers" selects; in the board editor it's a folded section of pressed/not-pressed buttons in groups named "Lines" and "Numbers". Choosing one announces "Set the numbers on Graph 1 to Largest".
- [ ] Function fields are labeled "Function 1", "Function 2"…, and an error ("Vertical lines…") is read as the hint.
- [ ] Sliders announce "m equals 2" as they move, and arrow keys move them by one step.
- [ ] "m exactly", "Lowest", "Highest" and "Step" fields are labeled. Typing 25 in "m exactly" (past the end) announces "Set m to 25 on Graph 1; its slider now goes up to 25".
- [ ] Point fields read "A: x" and "A: y", and the description updates to "Point A at (1, 3), on …".
- [ ] Zoom and move buttons ("Show more to the left"…) announce the new view.
- [ ] With a graph selected on the canvas, Enter opens "Edit Graph 1" with "Function 1" focused; Enter or Escape saves and announces "Changed the functions on Graph 1", and focus goes back to the canvas.
- [ ] In "Edit Graph 1", the "View" button reads as collapsed or expanded. Open, its fields read "x from", "x to", "y from", "y to"; entering a value announces "Graph now shows x from … to …". A "from" above its "to" reads the problem ("x from" has to be less than "x to"). "Reset view" is reachable by Tab. "Make square" announces "Made Graph 1 square" (or that it already is).
- [ ] With an equation selected on the canvas, Enter opens the formula field with its math; Escape saves it.
- [ ] The sliders drawn under a graph on the canvas are skipped (they're a pointer shortcut); the details panel's sliders are the ones read.
- [ ] The canvas graph itself is skipped (it's hidden from screen readers on purpose).
- [ ] In the details panel's "Listen" section, "Play function 1" reads as a button; pressed, it becomes "Stop function 1" and the tone plays across the graph. It turns back to "Play function 1" when it ends by itself.
- [ ] "Explore function 1" reads as a slider with its hint. Arrow keys read "x is 1, y is -3" and so on, each with a tone; End reads "…above the view". With "Say each point aloud" on, note whether the reading voice and the screen reader overlap badly; with it off, only the screen reader speaks.
- [ ] Saying "play the graph" announces "Playing Graph 1: …"; "stop" announces "Stopped the graph's sound".
- [ ] Lines and segments placed on a graph read in its description ("Line 1, dashed red, through (0, 0) and (2, 2): slope 1, y-intercept 0, y equals x"), shading reads its edges ("Shaded region 1, green: above Line 1, not including the line, where y is greater than x"), and each has "Play line 1" and "Explore line 1" in "Listen".
- [ ] The details panel's "Lines and segments", "Shading" and (on a number line) "Placed on the line" sections read every field by name ("Line 1: second point x", "Ray 1: points"), and each change is announced.

## 6a. Interactive graphing

- [ ] "Interactive graphing" (details panel, the graph editor, the new-graph field, I on the board, or saying "interactive mode") opens a dialog named "Interactive graphing: Graph 1", announces how to use it, and puts focus on "Select" in a toolbar named "Pieces". Nothing behind it is reachable with Tab or the virtual cursor.
- [ ] The toolbar's items read as toggle buttons ("Closed point, not pressed"). Enter on a piece places one in the middle of the graph and moves focus to it ("Point A, closed, at (0, 0)").
- [ ] Arrow keys move the focused piece one gridline (a whole number on a new graph; Shift: five) and announce "Moved point A to (1, 0)"; at the edge, "Can't move … any further that way".
- [ ] Ctrl + A (⌘ + A) selects every piece and announces them ("Selected point A and Line 1. Delete removes them."); focus goes to their shared options, each pressed only when they all have it, and Delete or Backspace removes them all, announced ("Removed point A and Line 1"). A line has three stops: the whole line ("Line 1, solid line, through …"), its first point and its second point.
- [ ] Enter on a piece opens "Point A options" with focus inside: its look (pressed/not pressed), its colors by name ("red, pressed"), and "Delete point A". Each choice is announced. Escape closes it and focus goes back to the piece. Delete removes the piece and announces "Removed point A".
- [ ] "Read graph" reads the whole graph's description. Undo and Redo work as buttons and with Ctrl+Z; the mic works, and "add a closed point at 2, 3", "add a line through 0, 2 and 2, 4", "add a line with slope 2 and y-intercept 4" (announced with its equation), "shade above the line" and "done" are carried out and announced.
- [ ] Escape goes back to Select, then closes the dialog, and focus returns to where it was opened from.

## 6a-2. Geometry mode

- [ ] The toolbar's "Geometry" tool reads its hint and letter ("Draw a box, then add shapes in Geometry mode (Y)"). Enter on the canvas with it chosen adds "Geometry 1" and opens a dialog named "Geometry: Geometry 1"; the board and sidebar behind it can't be reached with Tab or the virtual cursor.
- [ ] The sidebar's items read as toggle buttons ("Triangle, not pressed"). Enter on Triangle announces "Added Triangle ABC to Geometry 1" and moves focus to the shape, read as "Triangle ABC, the whole shape" and its sides, angles, kind, perimeter and area.
- [ ] Tab goes from the shape to each corner ("Vertex A of Triangle ABC at (3, 3), angle 41.41 degrees") and the middle of each side ("Side AB of Triangle ABC, 6 long"). Arrow keys move each one a gridline and announce where it went; Shift moves five.
- [ ] Enter on a shape, corner or side opens the shape's options with focus in them (color names, Fill, Line, Duplicate, Delete); Escape closes them and goes back to the shape. Delete removes the shape and says so.
- [ ] Enter on Polygon announces the cursor's place and what to press. Arrow keys say each new place ("(7, 5)"), Enter says each corner ("Corner E at (9, 5). 2 corners."), and on the first corner Enter closes the shape and announces it.
- [ ] "Read shapes" reads every shape's description (or "Read shape", the selected one's). Undo, Redo, the mic, "add a triangle" and "done" work; Escape goes back to Select, then closes, with focus back where it was.
- [ ] In the details panel, each shape's corners are number fields named "A: x", "A: y" and so on; typing one moves that corner and announces its new place and angle.
- [ ] A ready-made shape's measurements are buttons after its grab spots, read "Side AB of Triangle ABC, 6 long", "Angle B of Triangle ABC, 55.77 degrees". Enter opens their options with the value selected: typing 5 and Enter announces "Made side AB of Triangle ABC 5 long" and focus returns to the measurement. Typing nonsense reads one sentence saying what to type. Delete hides it ("Hid side AB…") and it reads "hidden" from then on, in the shape's description too.
- [ ] "Whole sides" reads as a toggle button, and the pill beside it reads "Sides: free" or "Sides: whole numbers". Arrow keys on a corner with Whole sides on announce whole-number sides ("…; sides AB 7 and BC 5").
- [ ] "Side lengths" and "Angles" in the sidebar read as toggle buttons, pressed when they're written on the shapes, and announce what they did ("Hid the angles of 2 shapes").
- [ ] "More shapes" reads as a toggle button that opens a dialog; 6 opens it too. Focus lands on "Right triangle 3-4-5", the groups read their names ("Right triangles", "Quadrilaterals"), and Escape closes it with focus back on "More shapes". Enter on "Right triangle 3-4-5" announces "Added Triangle ABC to Geometry 1: right triangle 3-4-5", and the shape reads "…; kept a right triangle as it's reshaped".
- [ ] Enter on "Rectangle…" opens a dialog named "Sizes of Quadrilateral ABCD" with focus in "Width", its value selected. Typing 5, Tab, 3, Enter announces "Made Quadrilateral ABCD: width 5, height 3" and focus goes to the shape. In "Right triangle…", typing two sides reads the third ("Hypotenuse √41, about 6.4"), politely, as it's typed; three that don't fit read as an alert.
- [ ] A shape's options read "Reset angles", "Reset sides", "Snap to whole sides", its "Kept as" chip ("Rectangle") with "Free this shape", and "Scale by". Each announces what it did ("Reset angles: Quadrilateral ABCD, all four angles 90 degrees, sides …, kept a rectangle"). R, E and W on a shape do the same. Arrow keys on a kept rectangle's corner announce it moving with the others; a corner moved with Ctrl + Alt + an arrow key ends "Quadrilateral ABCD is no longer kept a rectangle".

- [ ] "Measure" (7) reads as a toggle button; choosing it announces what to pick. Tab to "Vertex B…" and Enter, then "Vertex C…": "BC is 5 long. Tap a third point for the angle at the second." A third reads the angle.
- [ ] "Construct" (8) opens a dialog with each construction and what it needs. Choosing "Perpendicular bisector" moves focus to the first point; Tab to "Side BC…" and Enter announces "Added the perpendicular bisector of BC, through its midpoint E", and the new line's grab spot reads "Perpendicular bisector of BC, the whole line…". A constructed point reads "Point D, the midpoint of AB, at (6, 3); it moves with A and B".
- [ ] A shape's options have folded sections, "Measures", "Turn, flip or slide" and "Coordinates", each opening with Enter or Space. Measures reads the perimeter, area and angle sum with units; Turn 90° left announces "Made Triangle A′B′C′: …" (the prime read as "prime"); the Coordinates fields are named "A: x", "A: y".
- [ ] "Coordinates" in the top bar reads as a toggle button (C), and announces "Showed the coordinates of the points of Geometry 1".

- [ ] "Circle" (O) reads as a toggle button; Enter on it adds "Circle A" in the middle and focuses it. Tab reaches "Radius of Circle A, 3 long…", and arrow keys announce "Made the radius of Circle A 4: circumference 25.13, area 50.27".
- [ ] A triangle's options have "Triangle centers and more": each button reads pressed or not, and announces what it drew ("Added the circumcenter of Triangle ABC: point D at (6, 4.5)…") or took off. "Squares on the sides" reads the sum ("9 + 16 = 25…").
- [ ] With two shapes selected, "Compare them" opens to a sentence saying whether they're congruent or similar, and why not.

## 6b. Solving step by step

- [ ] "Solve step by step" (an equation's details panel, or saying "solve this") opens a dialog named "Solve step by step: 2 x plus 3 equals 7", announces how to use it, and puts focus in the "Next step" box, which reads the equation. Nothing behind it is reachable with Tab or the virtual cursor. On an equation without an equals sign, the button is unavailable and its description says why.
- [ ] The "Steps" list reads "Start, 2 x plus 3 equals 7", then each step with what it did: "Step 1, 2 x equals 4, Keeps the same answer. Subtract 3 from both sides." A step kept anyway reads "Not the same answer as the step before".
- [ ] Changing the step and pressing Enter announces the result: a right step ("Yes, that keeps the same answer. You subtracted 3 from both sides."), a wrong one at once, interrupting ("Not quite: … On the left you subtracted 3, but on the right you added 3 …"). Math in these sentences is read as words ("3 halves"), never as LaTeX or "slash".
- [ ] "Hint" announces a nudge, then (as "Another hint") the move, then (as "Show me the next step") puts the next step in the box with focus there and says so. The last step announces "Solved: x equals 2. Check it in the first equation …".
- [ ] "Take back the last step", Undo and Redo are announced and put the last step back in the box. "Read steps" reads the equation and every step. Saying "hint" in the box, or "check it", "take it back" and "done" away from it, work and are announced.
- [ ] Escape (or Done) closes the dialog and focus returns to where it was opened from. On the board, the equation reads with its steps ("2 x plus 3 equals 7. Solving for x in 2 steps. Step 1: …"), and so do the outline and details panel.

## 6b-2. Quadratics and systems of equations (Phase 2, Track A)

- [ ] Solve `x² + 5x + 6 = 0` step by step with the hints (Solve in the details panel, then the Hint button). The "Steps" list reads "Start: x squared plus 5 x plus 6 equals 0", then each step. The branches line reads "x plus 2 equals 0 or x plus 3 equals 0". The last step announces "Solved: x equals minus 2 or x equals minus 3".
- [ ] The moves are named in words, never LaTeX: "You factored the left side", "You set each factor equal to 0 and solved each one", "You took the square root of both sides and kept both answers". A lost ± or a wrong factor is announced at once with what went wrong.
- [ ] Add a system: Add object → System (a box for each equation), the command box's "Add a system of equations", or saying "add a system of equations". Each box has its own name ("First equation", "Second equation"). In the board's inline editor, Down moves from the first equation to the second.
- [ ] A system reads as "system of 2 equations. First equation: y equals 2 x plus 1. Second equation: x plus y equals 7", on the board, in the outline, in the details panel and in read-aloud.
- [ ] Solving a system: the new line has two pairs of boxes, named "First equation, left side" to "Second equation, right side"; Tab goes through all four, and leaving the second pair empty writes one equation. Each step in the "Steps" list reads with "first equation" and "second equation".
- [ ] "Substitute", "eliminate", "multiply the first equation by 2", "add the equations" and "subtract the equations" (said or typed in the command box) put the next line in the boxes and announce what it did. Enter checks it; the result and the move are announced ("You substituted y equals 2 x plus 1 into the second equation").
- [ ] The ending is announced: "Solved: x equals 2 comma y equals 5. Check it in both equations. In the first equation …", or "no solution (the lines are parallel)", or "infinitely many solutions: the same line".
- [ ] A system linked to a graph (select both, right-click, Link Function to Graph): the graph's description says "Shows … The two lines cross at (2, 5)", and the crossing point is a point with its coordinates. It can't be dragged.
- [ ] Shift + Tab from the first control of the bar over a selection goes back to the board, and Shift does not hide the bar while the focus is in it.

## 6b-3. Algebra tiles and the X-box (Phase 2, Track B)

Run with NVDA and VoiceOver. Nothing here holds a release up on its own: list every ❌ and ⚠️ as an issue. The automated checks (axe in every theme at the Largest button size, and the whole flow with two switches, with dwell and by voice, each in `e2e/track-b.spec.ts`) don't replace listening.

- [ ] Add object → Algebra tiles, or say "add two x tiles". The new set is selected and announced ("Added 2 x tiles. Together: 2 x"). Its toolbar is named "Algebra tiles tools" and reads Add tile and Take away tile as menu buttons, then Remove zero pairs.
- [ ] Each item of the Add tile menu says its sign in words ("Add negative x tile"), not just a symbol. Choosing one announces what the tiles add up to ("Added 1 negative 1 tile. Together: 2 x minus 1").
- [ ] The set reads, on the board, in the outline and in Read selected, as "Algebra tiles: 2 x tiles, 3 negative 1 tiles. Together: 2 x minus 3". A positive and a negative of the same kind are a zero pair, and the description says how many can be taken away.
- [ ] A refused change is announced assertively with the reason ("There are no x tiles to take away"), and nothing changes.
- [ ] On an equation (`2x + 3 = 7`), More → Show with tiles makes a mat. It reads as "Equation mat. Left side: 2 x tiles, 3 1 tiles. Right side: 7 1 tiles. Together: 2 x plus 3 equals 7. Linked to Equation 1". The equation's details say "Shown as tiles on Algebra tiles 1".
- [ ] The mat's bar reads Add to both sides, Take from both sides, Split, Remove zero pairs, Write equation (and Update from equation when linked). Each move announces what it did ("Took away 3 1 tiles from both sides. Now 2 x equals 4"). A move the solver would not keep ("Take away x tile from both sides" on `x = 2`) is announced with its reason, and the mat is unchanged.
- [ ] "Write equation" changes the linked equation and announces it ("x equals 2"). Undo takes it back and says so.
- [ ] On a quadratic (`x² + 5x + 6`), More → Factor in an X-box, or "make an x box", adds an X-box. Its toolbar is named "X-box tools": Fill in the boxes, Change a box, Hint, Write factored form.
- [ ] The X-box reads as "X-box for x squared plus 5 x plus 6. Top box (the product): 6, right. Bottom box (the sum): 5, right. Left box (first number): 2, right. Right box (second number): 3, right. All four boxes are right". An empty box reads "empty", a wrong one "not yet": a mark alone (✓ ✗ ?) is never the only cue.
- [ ] In the details panel ("Fill in the boxes") each of the four boxes is a labeled field, followed by −1 and +1 buttons named for the box ("+1 to the top box") and a line that reads its check in words ("✓ Right", or "✗ Not yet" with the reason, or "? Empty"). Typing a number and pressing Enter announces the same check.
- [ ] "Change a box" in the bar is a menu of "Add 1 to the top box" … "Take 1 from the right box"; choosing one announces the box's check. Saying "x box top add 1", or "x box product 6", does the same.
- [ ] Hint says the next step in words, and a wrong pair says why ("Not yet. The two numbers multiply to the top box but don't add to the bottom box").
- [ ] "Write factored form" is unavailable (and reads as dimmed) until all four boxes are right; then it writes `(x+2)(x+3)=0` to the equation and announces it. Read aloud on that equation reads it out in words.
- [ ] A switch or dwell user can finish the whole problem: the bar's menus need no typing and nothing to scroll to.
- [ ] In every theme (light, dark, high contrast) and at the Largest button size, a negative tile is told from a positive one by its minus sign, hatching and dashed edge, and a box's state by its edge and a mark, never by color alone.

## 6b-4. Graphing gaps (Phase 2, Track C)

Run with NVDA and VoiceOver. Nothing here holds a release up on its own: list every ❌ and ⚠️ as an issue. The automated checks (axe in every theme at the Largest button size, and the whole flow with the keyboard only, by voice and with two switches, each in `e2e/track-c.spec.ts`) don't replace listening.

- [ ] Graph `y = |x − 2|`. The outline and details read "V-shape opening upward, vertex (2, 0), slope -1 to the left and 1 to the right, y-intercept 2, touches the x-axis at x = 2".
- [ ] Graph `y ≠ x`. It reads "Shaded above and below the boundary, with hatching. The boundary itself is dashed: not included". The stripes and dashed edge are the cue, not a color.
- [ ] Graph `y > -4 and y < 4`. It reads "Shaded between the boundaries, with cross-hatching", then each part with its boundary dashed or solid. An "or" reads "Shaded beyond the boundaries… with horizontal lines".
- [ ] Graph a piecewise function (the Piecewise button, or say "graph y equals x for x less than 0 and 2 for x at least 0"). It reads "Piecewise function in 2 pieces. Piece 1: … Open circle (not included) at (0, 0). Closed circle (included) at (0, 2)". A hollow ring and a filled dot are told apart by shape.
- [ ] Listen → the Explore slider says each end ("x is 0, y is 1, open circle where y is 0 (not included), closed circle"), a V's corner ("x is 2, y is 0, on the x-axis"), and "on the boundary, which is not included" for ≠.
- [ ] The big keyboard (Add object → Graph → Math keyboard) has Not equal to, And and Or in the Math tab (Comparing and joining) and Absolute value under Structures, each read by its name, so switch scanning reaches all four kinds of graph.
- [ ] Read board reads all four graphs in words, as above.

## 6b-5. Pages, the background and templates (Phase 2, Track D)

Run with NVDA and VoiceOver. Nothing here holds a release up on its own: list every ❌ and ⚠️ as an issue. The automated checks (axe in every theme at the Largest button size, and a lesson made with the keyboard only, by voice, with two switches and with dwell, in `e2e/track-d.spec.ts`) don't replace listening.

- [ ] With one page there is no page bar. Add a page (List drawer → Pages, or say "add a page"): the arrival is announced ("Page 2 of 2, nothing on it"), and the bar appears with Previous page, the page's name and Next page.
- [ ] Alt + Page Up and Alt + Page Down go between pages, and each arrival is announced with its count of things and its background ("Page 1 of 3, 2 things"). Past the last page, "That's the last page" is announced.
- [ ] Say "new page with graph paper" (Teacher mode). The new page is announced with its background, and the outline stays empty: a student has only what they write.
- [ ] The List drawer's Background section names each template by its structure ("Frayer model: definition, characteristics, examples, non-examples"), and "Read the background" reads it ("Background: Cornell notes: cue column, notes, summary").
- [ ] A worksheet or template behind a page (an imported worksheet, or a template added by Add object) leaves the outline, Select all and Tab, and is read as a background, not as an object.
- [ ] A student cannot select, move or delete a background by any way of working; a teacher can unlock it in Teacher mode.
- [ ] Each page keeps its own work and its own background: going back shows only that page's objects in the outline and Read board.
- [ ] A switch or dwell user can add a page, start one from a template and go between pages without a pointer press or anything to scroll to.
- [ ] In every theme and at the Largest size the page bar and the template's grid are told by shape (arrows with names, lines of two weights), never by color alone.

## 6b-6. Worksheets and printing (Phase 2, Track E)

Run with NVDA and VoiceOver. Nothing here holds a release up on its own: list every ❌ and ⚠️ as an issue. The automated checks (axe in every theme at the Largest button size, and a worksheet brought in and printed with the keyboard only, by voice, with two switches and with dwell, in `e2e/track-e.spec.ts`) don't replace listening.

- [ ] In Teacher mode, Add object has a Worksheet tile. Choosing it reads its file chooser ("Worksheet file (PDF or picture)") and its hint; "Add the worksheet" without a file reads the problem.
- [ ] While a PDF is read, "Reading page 1 of 2" and so on are announced, and at the end "Added 2 pages from the worksheet" with the page you are on.
- [ ] A file that is not a PDF or a picture is refused in words ("isn't a PDF or a picture"), and a PDF with too many sheets says how many are allowed.
- [ ] Each sheet is a page named "Worksheet p. 1", its picture is locked behind it, and "Read the background" reads the sheet's own words.
- [ ] "Print or save as PDF" (menu, command box or "print") asks which pages; focus is in the dialog, Escape closes it and focus returns to where it was. "Preparing to print" is announced, not each page's arrival.
- [ ] "Print as a worksheet" says in its description that what students added is left out; the printed pages carry a name and date line.
- [ ] In the saved PDF, a screen reader reads each page's words as text (not a flat picture) and the footer says which page it is.
- [ ] A switch or dwell user can bring a worksheet in and print it without a pointer press.
- [ ] In every theme and at the Largest size the dialogs and the Worksheet tile are told by words and shape, never by color alone.

## 6b-7. The scientific calculator (Phase 2, Track F)

Run with NVDA and VoiceOver. Nothing here holds a release up on its own: list every ❌ and ⚠️ as an issue. The automated checks (axe in every theme at the Largest button size, and a sum worked out with the keyboard only, by voice, with two switches and with dwell, in `e2e/track-f.spec.ts`) don't replace listening.

- [ ] Add object → Calculator (or say "add a calculator"). Read board says "Calculator, no lines yet, in degrees".
- [ ] In Details, "Sum to work out" is a labelled field; typing a sum and pressing Enter announces the line ("3 times 4 equals 12"), and a mistake is read in words ("Can't divide by zero") and stays in the field to fix.
- [ ] Every key is a button whose name starts with what is written on it ("sin, sine", "AC, clear everything"), in four named groups (Numbers, Operations, Functions, Edit), and each press is announced.
- [ ] The DEG / RAD key says which it is in now, in words ("DEG, in degrees, press to switch").
- [ ] The lines so far are a list ("Lines so far"), each "expression = result", with the minus sign read as minus.
- [ ] Voice: "calculate the sine of 30 degrees", "compute 12 divided by 8", "what is 5 factorial", "switch to radians" and "clear the calculator" work; "what is a circle" is not taken for a sum.
- [ ] A switch or dwell user can add a calculator and work out a sum without a pointer press.
- [ ] In every theme and at the Largest size the display and keys are told by words and shape, never by color alone.

## 6b-8. Moving through an equation (Phase 2, Track G)

Run with NVDA and VoiceOver. Nothing here holds a release up on its own: list every ❌ and ⚠️ as an issue. The automated checks (axe in every theme at the Largest button size, and moving and asking where you are with the keyboard only, by voice, with two switches and with dwell, in `e2e/track-g.spec.ts`) don't replace listening.

- [ ] In a math field with 3/4 + √5, the arrow keys announce each move in plain words ("start of denominator", "end of numerator", "out of square root"): never "mark", "break" or a number-and-letter code.
- [ ] Alt + W, the "Where am I" button beside the math keyboard button, and saying "where am I" each say the part you are in ("You are in 4, inside …") and then "The whole formula: three quarter, plus, the square root of 5".
- [ ] At the top level of the formula the answer is only the whole formula.
- [ ] In an empty field it says "The formula is empty".
- [ ] The Where am I button has an accessible name that includes the field's name, and a switch or dwell user can use it without a pointer press.
- [ ] The same works in the formula fields of Add object, the graph panel and the solving steps.

## 6b-9. Braille for a formula (Phase 2, Track H)

Run with NVDA and VoiceOver, and with a refreshable braille display where there is one. Nothing here holds a release up on its own: list every ❌ and ⚠️ as an issue. The braille is not yet checked by a braille transcriber, so the first item below is the one that matters most. The automated checks (axe in every theme at the Largest button size, and asking for braille with the keyboard only, by voice, with two switches and with dwell, in `e2e/braille.spec.ts` and `e2e/track-h.spec.ts`) don't replace reading it.

- [ ] A braille transcriber (or a reader who knows Nemeth) reads the cells for 3/4, x², √5, 2x + 3 = 7 and x ≥ 3 and says whether they are right. Record every difference as an issue.
- [ ] In an equation's details, "Show braille" is a button that reads as expanded once pressed ("Hide braille, expanded"); the cells and "Nemeth braille, N cells" are announced, then the note that a transcriber hasn't checked it.
- [ ] On a refreshable braille display, the cells come through as braille, not as the words "braille pattern dots".
- [ ] "Copy the braille" says "Copied the braille".
- [ ] Saying "read it in braille", or choosing "Show it in braille" in the command box, with an equation selected announces the cells and the note. With nothing selected it says to select an equation first.
- [ ] A formula that can't be written says so in words.

## 6b-10. Reading in parts and focus mode (Phase 2, Track I)

Run with NVDA and VoiceOver. Nothing here holds a release up on its own: list every ❌ and ⚠️ as an issue. The automated checks (axe in every theme at the Largest button size, and both features with the keyboard, by voice, with two switches and with dwell, in `e2e/read-parts.spec.ts`, `e2e/focus-mode.spec.ts` and `e2e/track-i.spec.ts`) don't replace listening.

- [ ] With a word problem selected, "Read it in parts" (command box) or "read in parts" (voice) says the first sentence only, and nothing more is said until you ask. The strip says "Part 1 of 3".
- [ ] Previous part, Say this part again and Next part are buttons with those names; Previous is unavailable on the first part and Next on the last, and each says why when pressed by voice ("That was the last part.").
- [ ] "Stop reading" and "stop" end it and the strip goes away.
- [ ] Focus mode ("focus", or "Focus on one problem" in the command box) says "Focus: Text 1, problem 1 of 3". Next problem and Previous problem say where you are; at the ends they say "That's the last problem." Escape or "exit focus" leaves it and says "Focus mode off".
- [ ] The dimmed objects are still reachable and read by Tab and the outline; focus mode changes only how the board looks.
- [ ] The reading strip and the focus banner are reached by the switch ring as "Reading and focus".

## 6b-11. Color-coded terms (Phase 2, Track J)

Run with NVDA and VoiceOver, and with the Look and text settings in each theme (light, dark, high contrast). Nothing here holds a release up on its own: list every ❌ and ⚠️ as an issue. The automated checks (axe in every theme at the Largest button size, turning it on by keyboard, the command box, voice, two switches and dwell, in `e2e/color-terms.spec.ts` and `e2e/track-j.spec.ts`, and the contrast of every color in every theme in `src/design/tokens.test.ts`) don't replace looking and listening.

- [ ] Settings → Look and text has "Color-coded terms", off to begin with, with its description read. Turning it on is announced ("on").
- [ ] With 3x + 5 = x + 2 on the board, terms with x are blue and underlined, numbers orange with a line over them, and each side of the equals sign has its own pale tint. A person who can't tell colors apart can still tell the kinds by the lines.
- [ ] In dark and high contrast the colors read as clearly as in light (they are worked back through the dark board's inversion), and the plain signs between terms are still easy to see.
- [ ] With the equation selected, its details say "Like terms: 3 x and minus x; 5 and 2." and Read aloud says it after the equation.
- [ ] "Color the terms" and "plain terms" (voice) and "Color the terms" (command box) turn it on and off, and say so.
- [ ] A system of equations, a fraction and a formula with brackets are colored sensibly; a matrix or a formula it can't read is left plain.

## 6b-12. Hint count and the glossary (Phase 2, Track K)

Run with NVDA and VoiceOver, in each theme (light, dark, high contrast) and at the Largest button size. Nothing here holds a release up on its own: list every ❌ and ⚠️ as an issue. The automated checks (the hint count, the glossary by keyboard, voice, two switches and dwell, and axe in every theme at the Largest button size, in `e2e/glossary.spec.ts` and `e2e/track-k.spec.ts`) don't replace looking and listening.

- [ ] While solving 3x + 2x = 10, pressing Hint says each hint, and "Hints used: 1", then 2, shows under the lines. The equation's details and Read aloud end with "2 hints used."
- [ ] "Take away the steps" starts the count again; taking back a step does not.
- [ ] A glossary word in a hint (for example "terms", "like terms") is a button; its name says "like terms: what does it mean?"; pressing it opens the Glossary, on that word, and Escape brings focus back to the word.
- [ ] Menu → Glossary, the command box ("Glossary") and voice ("open the glossary", "what is a coefficient") open it. The dialog is named "Glossary", focus stays inside it, and the list of twenty words can be narrowed by typing.
- [ ] Choosing a word reads its name, its definition, its example (said in words) and the picture's description. The picture is a graphic with a name that describes it; every mark in it (rise, run, vertex, roots, domain, range, solution) is also written as a word, so color is never the only cue.
- [ ] Read aloud in the dialog says the word, definition, example and picture description.
- [ ] An equation's details list "Words in this equation" (equation, variable, coefficient, constant, term, like terms), each a button that opens its entry.
- [ ] With dwell on, the Keyboard button that appears while solving does not cover Check or Hint.

## 6b-13. Special points and number line sounds (Phase 2, Track L)

Run with NVDA and VoiceOver, in each theme (light, dark, high contrast) and at the Largest button size. Nothing here holds a release up on its own: list every ❌ and ⚠️ as an issue. The automated checks (the jumps and the number line explorer by keyboard, voice, two switches and dwell, and axe in every theme at the Largest button size, in `e2e/special-points.spec.ts`, `e2e/sound.spec.ts` and `e2e/track-l.spec.ts`) don't replace looking and listening.

- [ ] Select y = x² − 4x + 3. In its Details, the "Explore function 1" slider announces its value as words ("y-intercept at (0, 3)"), not only a number. Pressing ] says "y-intercept at (0, 3)", then "x-intercept at (1, 0)", "minimum at (2, -1)" and "x-intercept at (3, 0)"; [ goes back. Past the last, "No more special points to the right." is read.
- [ ] The Previous and Next special point buttons do the same and say what is there. Voice ("next special point") and the command box do it too.
- [ ] A curve with none (y = x² + 1 has no x-intercepts but has a minimum; a plain exponential has only a y-intercept) says "No intercepts or turning points in view." where there are none.
- [ ] Select a number line x > 3. Its Details have a Listen section: Play reads "Stop function 1" while playing, and the words under it say "Open circle at 3, then shaded to the right" (or the like) so the sound's answer is also written.
- [ ] The "Explore function 1" slider under it says "x is 1, not in the solution" and "x is 5, in the solution"; at the 3 it says "open circle at 3". The arrow keys, Home and End move it; ] and [ and the Previous and Next dot or circle buttons jump to each dot or circle and say it.
- [ ] The sounds are not the only cue: the written words, the slider's value and the marker on the graph show the same place.

## 6b-14. Connection points and wires (Phase 2, Track N)

Run with NVDA and VoiceOver, in each theme (light, dark, high contrast) and at the Largest button size. Nothing here holds a release up on its own: list every ❌ and ⚠️ as an issue. The automated checks (all three links by keyboard only, by the command box, with two switches and with dwell, and axe in every theme at the Largest button size, in `e2e/connect-points.spec.ts` and `e2e/track-n.spec.ts`) don't replace looking and listening.

- [ ] Select a graph with two functions and a table. Tab reaches each attachment point as a button named for what it is ("Table 1, column y", "Graph 1, function 1"), and its state (start of a link, or already linked) is read.
- [ ] Press a point, then another: the link is announced ("Graph 1, function 1 fills Table 1, column y"). A pair that can't join says why ("An equation can only draw on a graph").
- [ ] Escape cancels a begun link and says so; the hint line says "Tap the other end, marked +".
- [ ] "Connect to…" and "Disconnect…" (More menu) open a dialog whose sections and buttons are read in full sentences. Disconnect lists each link in words.
- [ ] Details and Read aloud list each link in words, so the wires are never the only way to know.
- [ ] With Show equations on, each function's label beside the graph is a button read as the function in words ("y equals 2 x plus 1"), with how to move it. The arrow keys move it along its side and M moves it to the next side, said aloud ("Moved the label of Graph 1 to the top"); "move label to the top" does the same by voice.
- [ ] Wires and their letters are not the only cue: Show wires off hides them (and Show wire letters adds the letters) and nothing else changes.
- [ ] Voice: "connect equation 1 to graph 1", "plot table 1 column y on graph 1", "disconnect equation 1", "show the equations" all work and are read back.

## 6b-15. Algebra tiles you move by hand (Phase 2, Track O)

Run with NVDA and VoiceOver, in each theme and at the Largest button size. List every ❌ and ⚠️ as an issue. The automated checks (the link and layout gestures with only the keyboard, only voice, two switches and dwell, and axe in every theme at Largest) are in `e2e/tile-access.spec.ts`.

- [ ] Select a tiles mat: its name and what is on it are read ("Algebra tiles 1: two x tiles, three 1 tiles"); on an equation mat each side is read, and "Balanced" or "Not balanced" is added.
- [ ] Edit tiles opens the tile mode; focus lands inside it and Escape or Done returns to the mat. The tray's tiles are named ("Add a tile: negative x²") and Enter adds one.
- [ ] A tile is a button ("x tile, 2 across, 1 down. Press to pick up"); Space picks it up, the places it can go are buttons ("Put here: next to the x tile, above it"), Enter puts it down and the move is said, with any zero pair.
- [ ] "Remove zero pairs" is a labelled button, disabled when no pair touches; "Removed 1 zero pair" is said, and with no pair "No zero pairs are touching".
- [ ] A mat linked to an equation says "Following 2x + 3 = 7" in the mode; typing in the equation changes the tiles and moving tiles changes the equation, each said once, politely. One Undo takes both back.
- [ ] An equation tiles can't show (x³, a fraction, a decimal, two letters) leaves the tiles as they were and says "Not linked: this can't be shown with tiles", with the reason in its description; the equation's Details and Read aloud say the link is paused.
- [ ] Equation mat: moving tiles to one side is never refused; "Not balanced" is said once when the sides stop matching, and the quiet ≠ is not the only cue (the words are in the mat's description).
- [ ] Area frame: the top edge, left edge, inside and corner are named when a tile is placed ("on the top edge"); "Fill the rectangle" is read when the inside doesn't match the factors, and the product is read once it does.
- [ ] Voice: "make an area frame", "put the x tile on the top edge", "remove zero pairs", "make a mat from the equation" all work and are read back.

## 6b-16. Grid math (Phase 2, Track P)

Run with NVDA and VoiceOver, in each theme and at the Largest button size. List every ❌ and ⚠️ as an issue. The automated checks (every action with only the keyboard, only voice, two switches and dwell, and axe in every theme at Largest over every state) are in `e2e/grid-math-access.spec.ts`, `e2e/grid-math-move.spec.ts`, `e2e/grid-math-links.spec.ts` and `e2e/grid-math-p6.spec.ts`.

- [ ] Choose the Grid math tool: the hint says how to use it; clicking an empty box starts a block and focus lands in a math field named for the box ("Grid math, row 1, box 1").
- [ ] Typing `2x+3=7`: each term and sign goes in its own box; Tab, Shift+Tab, Space and the arrows say each box ("plus, box 2, row 1"; an empty box says "Empty box") once, politely, after the "Changed Grid math" for the typing.
- [ ] Enter starts a new row under the first box; Backspace in an empty box goes back and closes the gap; "Deleted the box" is said.
- [ ] A selected block is named with what is in it, box by box: "Grid math, 2 rows. Row 1: 2 x, plus, 3, equals, 7. Row 2: …"; a widened term and a fraction are read the same as any other.
- [ ] Read aloud (the speaker, or "read selected") says the block box by box; the box being said is outlined with a thick dashed line and shaded, and nothing is left outlined when it ends.
- [ ] Move a term (Alt+M, or "Move a term" in the block's bar): the bar's name is "Grid math box tools"; the term picked up and the place it would go are said ("Moving equals: in place of 4 (place 14 of 15)"); Next spot, Previous spot, Place here and Cancel are labelled buttons; Escape puts the term back and says nothing moved; the result is said ("Moved …" or "Swapped …").
- [ ] A dragged term has no spoken part (it is a pointer gesture): the same move is possible with the keys above, and the move is said afterward.
- [ ] Voice: "new line", "next box", "go back", "delete this box", "move 3 to the end", "swap 2x and 7", "pick up 3", "next spot", "place it" and "two x plus three equals seven" each do their thing and are read back; a phrase that can't be done says why (for example "I can't see 3 in the boxes").
- [ ] More → "Put in grid boxes" on an equation adds a block beside it and says "Put Equation 1 in grid boxes: y equals 2 x plus 1. The equation is still there"; More → "Make an equation" on a block adds an equation for each written row and says them; one Undo takes either back.
- [ ] A row with words ("Step 1") is refused with the reason said assertively: the box “Step 1” holds words, and an equation can't have words in it.
- [ ] More → "Connect to…" on a block lists "Output of Grid math 1, row 1" and the graphs; after connecting, the graph's description says "Shows y equals 2 x plus 1" and the block's says "Row 1 is linked to Graph 1, which follows it"; changing a box changes the graph; Disconnect… lists "Grid math 1, row 1: shown on Graph 1".
- [ ] In the dark and high-contrast themes the faint box lines, the current box outline, the row shade and the picked-up term's places are all visible without color alone (outline thickness and dashes carry them).

## 6c. Pictures

- [ ] A pasted or dropped picture announces "Added Picture 1. Describe it in the details panel so it can be read aloud", and its outline entry reads "Picture 1, Picture", then "…not described yet".
- [ ] In the details panel, "Description (alt text)" is labeled and its hint read; once applied, the outline and Read aloud say what it shows.
- [ ] Add object → Picture: the "Picture file" chooser and "Description (alt text)" are labeled; adding without a file reads the problem.

## 7. Dialogs and settings

- [ ] Opening Add object or Settings announces the dialog name, and focus is inside.
- [ ] Tab stays inside the dialog, and Escape closes it and returns focus to the button that opened it.
- [ ] Settings radio groups announce their legend ("Colors", "Text size", "Font", "Motion").
- [ ] The read-aloud speed slider announces "1.25 times normal speed".
- [ ] An import error ("Couldn't open notes.json…") is announced right away.

## 8. Voice input

- [ ] The mic button reads as "Hold to talk, toggle button, not pressed" (or "Talk" with the tap setting), and as pressed while listening.
- [ ] Holding Shift + Space in a math field announces "Listening", and on release "Typed …" with the math spoken (e.g. "Typed y equals 2 x plus 1"). Focus stays in the field.
- [ ] Speech that isn't math announces, assertively, why it couldn't be read; the field is unchanged.
- [ ] A blocked microphone announces how to allow it.
- [ ] Settings → Voice input: all three switches are labeled and their hints read; Shift + Space types nothing while it's on.
- [ ] Settings → Voice input: the Microphone list and the Mic sensitivity choices read with their hints, and Highest is chosen to start with. **Test the microphone**, speak, then **Stop the test**: it announces whether you came through loud enough. Hold the mic without speaking for a couple of seconds from across the room: it announces that it was too quiet and what to change.
- [ ] Saying "add equation" on the board announces "New equation…" and focus lands in the new math field; "done" places it and announces "Added equation …".
- [ ] "select graph 1", "next" and "delete this" announce what they selected or deleted; "undo" announces "Undid: …".
- [ ] "read it back" in a math field reads the math with the reading voice, without the screen reader also announcing it.
- [ ] "what can I say" opens the list as a dialog the screen reader announces; "close" (said or Escape) closes it.

## 9. Canvas (for screen-reader users who also use a mouse or touch)

- [ ] Focusing the canvas reads its description (drawing area; use the outline; arrow keys move the view).
- [ ] Selecting something on the canvas announces "Selected …".
- [ ] Drawing with a tool announces "Drew Rectangle 1", "Added text …".

## 10. MathCanvas's own board (the default since 1.8)

The new board (roadmap 1.0, [`canvas-plan.md`](canvas-plan.md)) puts every object in the page, so the canvas itself can be used with a screen reader, not only the outline. Open the app with `?canvas=svg` (it's remembered; `?canvas=excalidraw` goes back).

- [ ] F6 reaches the board, read as "Board, group"; arrow keys move the view, and nothing else is said.
- [ ] Tab from the board lands on the first object, read as its type, name and description, e.g. "rectangle, Rectangle 1, 160 wide by 100 tall at (100, 100)". Tab and Shift + Tab walk the objects in reading order (rows from the top, then left to right), then leave the board.
- [ ] Focusing an object selects it ("Selected Oval" once, not twice) and draws a thick ring around it, outside its edge.
- [ ] Arrow keys on an object move it 10 units (Shift + arrow, 1), and say "Moved Oval"; a run of presses is one undo step.
- [ ] Enter on text or a shape opens a text field over it, named "Text of Text 1" or "Text in Rectangle 1"; typing and Escape say what changed. Enter on an equation, graph or geometry opens its editor, as a double-click does.
- [ ] Escape clears the selection; a second Escape goes back to the board. Delete or Backspace removes the focused object (or the selection), says "Deleted Oval", and the focus moves to the next object.
- [ ] Ctrl + A on the board selects everything ("Selected 7 objects").
- [ ] An equation's spoken form is its name ("x squared plus 1 equals 5"); worked steps are in its description.
- [ ] A graph's sliders on the board aren't Tab stops (they're a pointer shortcut); the sliders in Details are.
- [ ] High contrast: the focus ring is 4 px and the selection outline and handles stay visible; in Windows' forced colors they use the system highlight.
- [ ] Reduce motion: nothing on the board animates (focusing an off-screen object jumps to it).

## 11. The new interface (Phase 1: top bar, dock, bar over a selection, editing in place)

Run with NVDA and VoiceOver, on the `redesign` build or the test link once it is merged. Nothing here holds the release up on its own; list every ❌ and ⚠️ as an issue.

- [ ] The top bar is the page's banner. Tab reads Menu, "What would you like to do?", Workspace (a combo box), Read board, Stop, Hold to talk, Full screen, List, Details, Aa, in that order, each by name.
- [ ] The tool column is read as the group "Tools". Each tool is a button by its name, and the pressed one says "pressed". The course name above a course's tools is read as text.
- [ ] Choosing a workspace says, for example, "Algebra workspace". The tool column changes, and every tool is still found with the "What would you like to do?" box.
- [ ] The Aa panel opens with focus inside it. Text size, Button size, View (Simple or Advanced) and Mode (Student or Teacher) are each read as a radio group, with "1 of 2, checked". Choosing a mode or a view says, for example, "Teacher mode, Advanced view".
- [ ] In Teacher mode a Class button appears. It opens a dialog named "Classes", says classes come in Phase 3, and Escape closes it and puts focus back on Class.
- [ ] "What would you like to do?" opens as a dialog with a combo box named for what you want to do. Arrow keys read each suggestion; Enter runs it and says what happened; Escape gives focus back to the board.
- [ ] Selecting an object (Tab to it on the board) puts a toolbar over it, named for the object ("Rectangle tools"). F6 or Tab reaches it, arrow keys walk its buttons, and Escape goes back to the object. It is not announced a second time each time it moves.
- [ ] In the Simple view that toolbar has fewer buttons (no style controls, no Make square), and More still opens the rest.
- [ ] Geometry, Interactive graphing and Solving step by step each open over the board: the heading ("Geometry: Geometry 1") is read, focus moves into the editor, the dimmed board is not reachable by Tab, Done is the first button, and Done or Escape puts focus back on the object.
- [ ] Zooming to the object and back is not announced as many small changes; with Reduce motion on, the board jumps instead of gliding.
- [ ] In every theme (light, dark, high contrast) the toolbar, the dimmed board and the Done button keep their outlines, and nothing is told by color alone.

## 12. Motor and writing supports (Phase 2, Track M)

Run with NVDA and VoiceOver, on the `redesign` build or the test link. Some of these are for a person who does not use a screen reader at all; they are listed so a reader user can check that the supports do not get in the way, and that what they show is also said. Nothing here holds the release up on its own; list every ❌ and ⚠️ as an issue.

**Profiles (Settings → Profiles)**

- [ ] The four ready-made profiles (Switch, Eye gaze, Voice, Keyboard only) and Custom are read as a group with the one in use checked. Choosing one says its name, and the settings it changes (button size, dwell, scanning, big keyboard, suggestions) are what Settings then shows.
- [ ] Make from current, Rename, Delete and Bring back the ready-made ones are buttons with names, and a deleted profile is announced.

**Dwell to click**

- [ ] With dwell on, a screen reader still works as usual: moving a screen-reader cursor over a button does not press it, and the filling ring is not read as content.
- [ ] Turning dwell on says "Rest on a button to press it" in the key hint line, and the time to rest (0.3 to 2 seconds) is a radio group with its value read.

**Switch scanning**

- [ ] Starting scanning, and each move of the ring, are announced by name: "Top corners", "Dock", "Tools, part 1", "Add object", "Back", "Exit scanning". Nothing is read twice.
- [ ] The ring is a thick dashed outline with a hatched fill (not color alone) and keeps it in every theme and at Largest.
- [ ] In a text or math box the panel beside it reads "Typing" with Done typing and Keyboard, and says which keys do what. Done typing in the Add object dialog leaves the box and stays in the dialog (it does not close it).

**Pen strokes written together**

- [ ] A written word is one stop, read as "Pen writing, 7 strokes, blue, pen strokes" with the description "7 strokes written together. Press Enter to go through them one at a time, Escape to close them again." The strokes behind it are not read one by one in browse mode, and Tab steps over them. Enter opens the group so Tab reaches each stroke; Escape closes it and the focus is back on the group. Scanning and focus mode say the same name.

**The big-key math keyboard**

- [ ] It comes up only with switch scanning, dwell or "Big keys" on (Settings → Keys and shortcuts); with none of them, the math box's own keyboard comes up instead and ours is never offered. The Math keyboard button is read the same either way.
- [ ] It is a group named "Math keyboard" (or "Letters keyboard" in a text box), laid out like a real keyboard: a "Keyboard tabs" group (ABC letters tab, 123 numbers tab, Math tab, Hide keyboard; the open tab is read as pressed), then one group per row. 123 reads "Operations, 7 8 9", "Comparing, 4 5 6", "Templates, 1 2 3", "Letters, 0 point equals"; ABC reads the three letter rows and "Space and moving"; Math reads Structures, Comparing and joining, Letters and cases and Editing, each with its heading; "Solving steps" sits above the open tab while solving.
- [ ] Shift is read as "Shift on" or "Shift off, capital letters" and is pressed; with it on the letters are read as "Capital q". Enter on a key (reached with Tab) presses it and does not finish the formula. The last tab used is the one that opens next time.
- [ ] Each key is read by what it does: "a/b fraction", "xⁿ exponent", "Minus", "Divided by", "Subtract from both sides". Pressing one keeps the focus in the box and the box's own spoken value is updated (Read it back says the same).
- [ ] In the Formula tool's island the buttons read "a⁄b fraction" and "x² power" (the visible text is part of the name), and the Aa-sized keys are still at least 44 px at every size.
- [ ] In the Add object dialog the dialog moves up so the keyboard does not cover the formula box or the Add button, and Hide keyboard puts it back.

**Suggestions above the big keyboard (Settings → Keys and shortcuts)**

- [ ] The row is a group named "Suggestions". Each button is read as "Suggestion 1: x", "Suggestion 2: Equals", "Suggestion 1: Close the bracket", or while solving "Suggestion 2: Next step: subtract 3 from both sides", so the number is what to say.
- [ ] The row changes as the box does, but the change is not announced on every key (no chatter), and the focus stays in the box.
- [ ] "Close the bracket" moves the cursor out of the brackets, and the next suggestion makes sense after it.
- [ ] Turning suggestions off removes the row and leaves the keyboard as it was.

**New voice commands** (with hold-to-talk, or "Tap to start and stop the mic")

- [ ] "Choose one" to "choose five" in a math box takes that suggestion, and the voice strip and the announcement say what was chosen ("Chose Close the bracket"); with the setting off, they say how to turn it on.
- [ ] Choosing tools by name ("pen tool", "use the highlighter") and "press delete", "press more" say what they did, or say "There's no button called ..." when there is none.
- [ ] In a math box, "left", "right", "next term", "previous term" and "out of the fraction" move the cursor and say "Moved left", "Moved out", and so on; in a text box, spoken punctuation ("period", "comma", "question mark", "new line") is typed as the marks.
- [ ] While solving, "hint", "check it", "stop solving" (in the step box) and the quadratic and system moves ("factor", "substitute", "eliminate") work with a screen reader running, and each says what happened.

## Sign-off

A release can go out when sections 1 to 7 have no ❌ in at least one NVDA combination and one VoiceOver combination. List every ⚠️ as an issue.
