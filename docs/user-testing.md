# User testing after Phase 2

SPEC.md section 9 calls for sessions with real students and special-ed teachers after Phase 2, before any Phase 3 (voice) work. What they find outranks the spec. This guide is for whoever runs those sessions. For testing the prototype of the new UI (roadmap 0.3), see [`prototype-testing.md`](prototype-testing.md).

## Goals

1. Can students who struggle to write, draw or read math do a short algebra task with MathCanvas, using the input they're most comfortable with?
2. Where do they get stuck, and what do they ignore?
3. Which needs should come first (SPEC.md section 11): writing and motor, vision, or dyslexia and dyscalculia?
4. Which grade levels and topics should come first? Is Algebra 1 graphing of lines and parabolas the right start?

## Before the session

**Devices and browsers.** Use the devices students already use. Chrome or Edge is recommended (read-aloud word highlighting works best there). If students use iPads or Macs, note that Safari hasn't been tested yet; record anything that breaks.

**Running the app.** Use the hosted test link, https://mathcanvas-ano.pages.dev (see [hosting.md](hosting.md)). Open it on each device before the session, in case the school's network filter blocks it. Without the internet, run `npm run build`, then `npm run preview -- --host` on a laptop, and open the "Network" address it prints on the student's device (same Wi-Fi).

**Privacy.**

- There are no accounts and no tracking. Boards are saved only in that browser on that device.
- The host, Cloudflare, sees each device's IP address and browser, like any website. It never receives anything students make.
- Reading aloud uses the browser's most natural voice by default. In Chrome and Edge that's an online voice, so the words being read go to Google or Microsoft to be spoken. If the school or a family doesn't want that, choose a voice marked "on this device" in **Settings → Reading aloud** before the session.
- Between students, choose **☰ → New board**. At the end of the day, clear the site's data in the browser settings (this also resets Settings, so set them up again for the next student).
- Don't put students' names on the board, and don't keep exported files unless the school agrees.
- Your observation notes are student data. Use participant codes (P1, P2…), not names, and follow the school's consent process (parents or guardians and the school) before any session.

**Set up for each student** (with them, not for them, where you can):

- Theme, text size and font in **☰ → Settings**. For touch screens or students who find small targets hard, choose a bigger **Button size**: Standard (44 px), Large (56 px) or Largest (64 px).
- Read-aloud speed and voice in **Settings → Reading aloud** (press **Try it**).
- For voice input, with the student sitting as they will for the session: **Settings → Voice input → Test the microphone**. Mic sensitivity starts at Highest. If the bar stays short of the notch while they talk, choose another microphone; if other voices in the room come through, lower it. Note the sensitivity and microphone used.
- A screen reader, switch or other assistive technology, if they use one. Note which one and its version.

## Session plan (about 30 minutes)

Say: "We're testing the app, not you. If something is hard, that's the app's fault and exactly what we need to know." Ask them to think aloud if they're comfortable.

| #   | Task (read it to them; don't show them how)                                  | Covers                       |
| --- | ---------------------------------------------------------------------------- | ---------------------------- |
| 1   | Put the words "Solve for x" on the board.                                    | Text, Add object or drawing  |
| 2   | Add the equation 2x + 3 = 7.                                                 | Math field or math keyboard  |
| 3   | Have the app read the equation to you.                                       | Read-aloud                   |
| 4   | Change it to 2x = 4, then undo that change.                                  | Editing, undo                |
| 5   | Make a graph of y = 2x + 1.                                                  | Graph, typing a function     |
| 6   | Tell me what the graph looks like. (They can use any part of the app.)       | Graph description            |
| 7   | Change the graph to y = mx + 1 and make the line steeper.                    | Sliders                      |
| 8   | Put a point at (1, 3). Is it on the line?                                    | Points, typed coordinates    |
| 8b  | Graph the circle x² + y² = 25. Where is its center? Does it look round?      | Equations, Make square       |
| 8c  | Move the graph's view to look at the top of the circle, and zoom in.         | Drag, wheel or pinch to view |
| 8d  | Graph y < 2x + 1. Is the point (0, 0) part of the answer?                    | Inequalities, shading        |
| 8e  | Graph −2 ≤ x < 5. Is 5 part of the answer? Then add x < −1 or x > 3.         | Number lines, open/closed    |
| 8f  | Make the graph's lines thicker and its numbers bigger.                       | Lines and numbers            |
| 9   | Draw a box around the equation (any way you like).                           | Canvas drawing or Add object |
| 9a  | Paste or drop a picture onto the board, then describe what it shows.         | Pictures, alt text           |
| 9b  | Circle the answer in red with the pen.                                       | Pen, style toolbar           |
| 10  | Save your work to a file.                                                    | Export                       |
| 11  | Make a graph and say its function: "y equals x squared minus 4".             | Voice input, spoken math     |
| 12  | Say a sentence onto the board: "the vertex is at 0, negative 4".             | Voice input, dictation       |
| 13  | Without the mouse or keyboard, add the equation x + 5 = 9 and keep it.       | Voice commands, "done"       |
| 14  | By voice, add y = 3x to the graph from task 11, then undo it.                | "plot", "undo"               |
| 15  | Listen to the graph from task 11. Where does it cross the x-axis?            | Graph sounds, Play           |
| 16  | Step along it with the arrow keys and find its lowest point.                 | Graph sounds, Explore        |
| 17  | In Interactive graphing, plot (3, 4), then a line through (0, 1) and (2, 5). | Interactive graphing, drag   |
| 18  | Graph y > 2x + 1 without typing: a dashed line, then shade above it.         | Dashed line, Shade           |
| 19  | On a number line, show x ≥ −2 without typing.                                | Closed point, ray            |
| 20  | Solve 2x + 3 = 7 one step at a time. If you get stuck, find some help.       | Solve step by step, hints    |
| 21  | Solve 4 − 3x > 10 the same way. (Watch the inequality sign.)                 | Mistake feedback, inequality |

Skip tasks that don't fit the student. Never push past frustration.

**By need, also watch for:**

- **Writing and motor:** Do they use the keyboard, a switch, touch or the mouse? For tasks 13 and 14, do they find the commands on their own, or need "what can I say"? Do commands fire when they meant to dictate, or the other way round? Are any buttons too small or too close together? Do they find **Add object** and the typed coordinates, or try to drag? Do they use the on-screen math keyboard? In tasks 17 to 19, do they drag pieces out of the sidebar or tap one and then the graph? Are the points big enough to grab and move? Do they find the options (tap a piece) and Delete, or drag pieces back to the sidebar? Does snapping to the gridlines ever put a point where they didn't want it? Do they find dragging a box around several pieces, and Delete or Backspace? Can they read a graph's numbers when it's made small, or panned away from its axes? Does Move and zoom get in their way, or help? For task 7, do they find the sliders under the graph, or double-click it to change the function? Are those sliders big enough to drag? Can they read a graph's numbers without leaning in, and do they find **Lines and numbers** to make them bigger? On a number line, do they know what the open circles and closed dots mean? On a touch screen, can they draw on the graph with a finger, and pinch to zoom? When they move the board or a graph's view with two fingers, does it ever zoom when they didn't mean it to? If they use a stylus, do they want **Only a stylus draws**?
- **Blind and low vision:** Can they find and use the **Outline**? Do announcements ("Added equation…", "Moved…") help or get in the way? Is the graph description enough to answer task 6? In tasks 15 and 16, can they hear where the curve rises and falls and where it crosses the axis? Do they want the voice saying each point, or does their screen reader cover it? Is the sound too fast or slow (**Settings → Graph sounds**)? Try high contrast and 200% text.
- **Dyslexia and dyscalculia:** Font preference (Atkinson Hyperlegible or OpenDyslexic)? Read-aloud speed? Does word highlighting help? Are the descriptions too long?
- **Solving step by step (tasks 20 and 21):** Do they find **Solve step by step**? Do they change the step in the box or clear it and write the whole step? When a step is wrong, do they understand what the message says went wrong, and does it help them fix it, or does it feel like being marked wrong? How many hints do they take before the step is put in the box for them, and do they then understand why it's right? Do they use **Keep it anyway**, and if so, was MathCanvas wrong? Teachers: are the moves written beside the steps on the board the way you'd want them, and is "Show me the next step" giving too much away?

**Teachers and aides** (separate 15-minute session):

- Set up a board for a lesson, save it as a file, open it on another device.
- Which topics and grade levels would you want first?
- What would you need before using this with a class: sharing boards with students, seeing their work, printing?
- Which students would benefit most, and which would it not work for yet?

## What to record

For each task: completed (yes, with help, or no), time, the input used, where they got stuck, and their own words. Then ask:

1. What was easiest?
2. What was hardest or most annoying?
3. If you could change one thing, what would it be?
4. Would you use this in math class? Why or why not?

Note any accessibility bug with the device, browser, assistive technology and the exact steps, so it can be reproduced.

## After the sessions

Collect findings into one list. Tag each finding by need, mark it as a bug or a design change, and rate how much it blocked the student. Revisit SPEC.md section 11's open questions with the answers, then decide what Phase 3 should be. That might not be voice: students' feedback outranks the spec.
