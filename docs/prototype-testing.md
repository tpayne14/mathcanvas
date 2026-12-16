# Testing the prototype of the new UI

Roadmap item 0.3. Phase 1, the new UI, waits for these sessions, because a prototype is cheaper to change than code. This guide is for you, the owner, as you recruit and run the sessions with 3 to 5 special-education teachers and their students (decision of 23 November 2026, in the roadmap's Decisions).

**What you're testing.** The [clickable prototype](https://claude.ai/artifact/GGC7wwHPSYTxHm3QDhzZ3D) is a sketch of the Phase 1 design: a board with a text, an equation, a graph and a triangle on it, the "What would you like to do?" box, the contextual bar, editing the triangle in place, solving on the board, course workspaces, and Student and Teacher modes. Its source is [`prototype/ui-prototype.html`](prototype/ui-prototype.html).

**It isn't the app.** Nothing is saved, there are no accounts, and reloading the page puts everything back the way it started. Many parts only pretend (listed under [What only pretends](#what-only-pretends)). Tell students and teachers that, so they don't think they lost work.

**What they find outranks the roadmap.** If students struggle with something the Phase 1 design takes for granted, the design changes, not the students.

## Goals

The sessions should answer these questions for Phase 1:

1. **The shell (1.1):** Do students find what they need in the top bar and the tool dock? Do the words under the icons help? On phones, where the top bar shows icons only, do they still find Read aloud, List and Aa?
2. **The "What would you like to do?" box (1.1):** Do students use it, or ignore it? What do they type into it? Does it help students who find buttons hard?
3. **The contextual bar (1.2):** When they tap an object, do they notice the bar that appears with it, and find what they need in it, including under **More**?
4. **Focus in place for Geometry (1.3):** Do they find **Edit shape**? Once the triangle is zoomed in, do they find **Done** in the top-left corner, or tap the dimmed board, or press Esc? Does the zoom confuse anyone?
5. **Graphs (1.4):** Do they find the dots on the graph and drag them? Are the dots big enough?
6. **Solving on the board (1.5):** Are steps written down the board, under the equation, clear? Do the messages beside a step help? Is this better than a separate screen (ask students who've used today's app)?
7. **Course workspaces (1.6):** Which workspaces and tools do teachers want for their students? Should there be a Simple and an Advanced view? (The prototype doesn't have those; ask.)
8. **Student and Teacher modes (1.7):** Is Student mode clean enough? What should students never see? What does a teacher need in Teacher mode?
9. **Targets:** Are buttons and dots big enough, and far enough apart, at each **Button size** (Standard, Large, Largest)?
10. **Phones:** Do the layouts work held upright and held sideways? Does pinching to zoom work, and does it ever zoom when they didn't mean it to?

## Before the session

**Devices.** Use the devices students already use, in the way they use them. Include at least one phone or tablet if any of your students use one. Note the device, browser and any assistive technology (and its version) for every participant.

**Open the link beforehand,** on each device and on the school's network, in case the network filter blocks claude.ai. Open it once on a device that isn't signed in to your Claude account too: if it asks students to sign in, change the prototype's sharing so anyone with the link can view it.

If the school blocks the link, the sessions need another network the school allows, or the school's IT team has to allow claude.ai. There's no other copy of the prototype to use.

**Reset between students.** Reload the page. Everything goes back to how it started, including Button size, text size and the mode.

**Hide "Things to try."** The box in the corner lists the prototype's features with how to do them, which gives the tasks away. Tap its heading to fold it before the student starts. It starts folded on phones.

### What only pretends

Know these before the session, so you can say "that part isn't built yet" without fuss:

- **Tools:** only **Select**, **Text** and **Math** in the dock work. **Pen**, **Graph**, **Shapes**, **Measure**, **Construct**, **Number line** and the others only show a message about what they'll do.
- **Graphs:** there's one graph, and it draws straight lines only (like y = 3x − 2). Graphing something from the "What would you like to do?" box changes that graph; it doesn't add a new one. **Make square** (under More) only says what it will do.
- **Equations** are typed as plain text, like `2x + 5 = 13`. There's no math keyboard. Solving step by step works for equations in x with no powers, like 3x − 4 = 11.
- **The microphone** doesn't listen. It opens the "What would you like to do?" box and says to type instead. There's no shortcut for speaking either.
- **Undo:** only deleting can be undone, with **Undo** in the message that appears for about 7 seconds. Other changes can't be undone.
- **Workspaces:** four of the planned six (Elementary, Algebra, Geometry, Statistics). Switching changes the tools in the dock, but those tools only show a message. There's no Simple or Advanced view.
- **Class (Teacher mode):** an example class, "Period 3 · Algebra 1", with made-up names. **Lock screens**, **Show work, no names**, **Quick check** and the students' cards only say what they would do.
- **Read aloud, Describe and Listen** work: they use the device's own voice and sound.

### Privacy

- The prototype has no accounts and stores nothing: not in the browser, not online. Students type nothing personal into it, and it has nowhere to send it.
- Its only requests over the internet are for the page itself, from claude.ai, and for its fonts, from Google Fonts (fonts.googleapis.com and fonts.gstatic.com). Both see each device's IP address and browser, like any website. Neither receives anything students type or do.
- **Read aloud** uses the browser's default voice. In Chrome and Edge that can be an online voice, so the words being read may go to Google or Microsoft to be spoken. If the school or a family doesn't want that, leave Read aloud, Describe and the student task that uses it out, or check the device's default voice first.
- Use participant codes (P1, P2…), never names, in your notes and on the board.
- Follow the school's consent process before any session: the parents' or guardians' and the school's. Don't record faces or voices unless that consent covers it. Screen recordings without sound are less sensitive, but still need consent.
- Your notes are student data. Keep them as the school requires, and delete them when the findings are written up.

### Set up with each student

With them, not for them, where you can. Ask whether they want to change these, but don't show them where: finding the **Aa** menu is task 2.

- Their assistive technology, if they use any: screen reader, switch, magnifier, stylus.
- Light or dark: the prototype follows the device's setting.

## Session plan for students (about 30 minutes)

Say: "This is a sketch of a new MathCanvas. Some buttons don't do anything yet, and nothing is saved. We're testing the sketch, not you. If something is hard, that's the sketch's fault, and exactly what we need to know." Ask them to think aloud if they're comfortable.

Read each task to them. Don't show them how, and don't point. If they're stuck for a minute, ask "Where would you look?" before helping.

| #   | Task (read it to them; don't show them how)                                                                                                 | Covers                                                  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| 1   | Have the app read the first sentence on the board to you.                                                                                   | Contextual bar (Read aloud), top bar                    |
| 2   | Make the buttons bigger, so they're easier to press. Then make the writing on them bigger.                                                  | Aa menu, Button size, Text size                         |
| 3   | Make the "Exit ticket" sentence bigger.                                                                                                     | Contextual bar for text (Bigger)                        |
| 4   | Move the board so you can see the triangle up close. Then make the whole board fit on the screen again.                                     | Panning, pinch or Ctrl + scroll, zoom buttons, Fit      |
| 5   | Write the words "My work" somewhere on the board.                                                                                           | Text tool in the dock, or "Add text" in the command box |
| 6   | Add the equation 3x − 4 = 11 to the board.                                                                                                  | Math tool, or the command box                           |
| 7   | Solve 2x + 5 = 13 one step at a time, right on the board.                                                                                   | Solve step by step, steps on the board                  |
| 8   | Solve 3x − 4 = 11 the same way. If you get stuck, find some help.                                                                           | Steps, Hint, the messages beside a step                 |
| 9   | Make it easier to tell the x terms from the plain numbers in the equations.                                                                 | Color terms (bar) or Color-coded terms (Aa)             |
| 10  | Change the graph so the line crosses the y-axis at 3.                                                                                       | Dragging a dot on the graph                             |
| 11  | Now make the line steeper.                                                                                                                  | Dragging the other dot                                  |
| 12  | Find out what the graph looks like without looking at it: have it described, or listen to it.                                               | Describe, Listen                                        |
| 13  | Without using the buttons on the graph, change it to y = 3x − 2.                                                                            | "What would you like to do?" box (or / on a keyboard)   |
| 14  | Change the triangle so it has a right angle. Then go back to the whole board.                                                               | Edit shape, focus in place, Done, tap outside, Esc      |
| 15  | Delete the "Exit ticket" sentence. Oops, you needed that: bring it back.                                                                    | More, Delete, Undo in the message                       |
| 16  | Switch to the tools for Geometry. What changed? Then switch back.                                                                           | Course workspaces                                       |
| 17  | Find a list of everything on the board.                                                                                                     | List ("Board as a list")                                |
| 18  | On a phone or tablet: do task 7 or 14 holding it upright, then turn it sideways and do task 10. (With a keyboard: do 14 without the mouse.) | Phone layouts; keyboard only (Tab, Enter, arrows, Esc)  |

Skip tasks that don't fit the student. Never push past frustration.

Notes on the tasks:

- **Task 1:** the first sentence is "Lesson 4. Solve for x, and show each step." Students can tap it and use **Read aloud** in the bar, or use **Read aloud** in the top bar (which reads the whole board when nothing is selected).
- **Task 4:** the button between − and + shows the zoom level (like 100%) rather than a word; pressing it fits the board to the screen. Note whether they find it.
- **Task 6:** an equation the prototype can't read still goes on the board; it just can't be solved step by step. If they skip task 6, add 3x − 4 = 11 for them before task 8.
- **Tasks 7 and 8:** the steps go in a box under the equation, with **Check** and **Hint** (up to 3 hints). A wrong step gets a message starting "Let's check this one." A right step gets a ✓ and a note like "You subtracted 5 from both sides." On a phone, the board is zoomed out, so the box and its buttons are smaller than they should be. That's a known gap, and worth watching.
- **Tasks 10 and 11:** the graph's dots only move in steps (whole numbers for where it crosses, halves for steepness), and stop at the edge of the graph, so the line can't be made steeper once a dot reaches the top or bottom.
- **Task 13:** this replaces the line on the existing graph.
- **Task 14:** the triangle's caption changes to say "right" and a small square appears in the corner when it has a right angle. **Snap to grid**, **Angles**, **Flip** and **Describe** are in the bar while editing. Moving the triangle's corners from the keyboard: Tab to a corner, then the arrow keys.
- **Keyboard only:** after the tool dock, Tab goes through the board's objects in reading order (rows from the top, left to right in each row), then on to zoom and **Things to try**; Shift + Tab goes back the same way. Each object is one stop, and the selected one is followed by what's inside it and then its bar: the graph's two dots, and the steps under an equation (once **Solve step by step** has started). The bar is one stop: the arrow keys (and Home and End) move along it, and Esc goes back to its object. Enter edits an object; Esc cancels, and Tab or Enter finishes and stays on the object. For the triangle, Enter zooms in and Tab goes through Done, the triangle, its corners and its bar. On the graph's dots, the up and right arrows raise a dot one step and down and left lower it (the same steps as dragging), Page Up and Page Down move two steps, and Home and End go to the lowest and highest. Dots stop at the edge of the graph, by keyboard as when dragging. Note how long finding all this takes: it's a finding in itself.
- **Task 15:** **Undo** shows in the message for about 7 seconds only. If they miss it, it's gone: note that, and reload later if they need the sentence back.

**By need, also watch for:**

- **Writing and motor:** Do they use touch, a mouse, a stylus, the keyboard or a switch? Are any buttons too small or too close together, and does a bigger **Button size** fix it? Can they drag the graph's dots and the triangle's corners, or do they slip off? Do they move objects by accident when they meant to tap them, or pan the board when they meant to select? Does the "What would you like to do?" box save them effort? Does the Undo message vanish before they can reach it?
- **Blind and low vision:** The prototype has some screen reader support: each object on the board is announced with a description ("Graph of y = 2x + 1: a line with slope 2…"), changes are announced, the bar is a toolbar you move along with the arrow keys, the command box is a list you choose from with the arrow keys, and the graph's dots are sliders: Tab to them once the graph is selected and move them with the arrow keys, and the new equation is announced. **List** shows the whole board as a list; choosing an item there moves to that object, which is the easiest way to reach any object. The triangle's corners move with the arrow keys too (see the keyboard note above). It hasn't been checked with any particular screen reader yet, so treat this as a first look, and note the screen reader and version. Phone screen readers (VoiceOver, TalkBack) may not be able to move the dots or corners. Do they find **List** and **Describe**? Are the announcements helpful or too much? Try **High contrast** and **A+** (text size) in the Aa menu, and the device's own zoom.
- **Dyslexia and dyscalculia:** Is the font easy to read? Do **Color terms** help them keep x terms and numbers apart? Are the messages beside the steps and the hints short enough, and do they understand them? Does **Read aloud** help? Does the triangle's "Describe" or the graph's description say too much?
- **Everyone:** Do they find the contextual bar on their own, or only after you tap something? Do they ever look for something under **More**? Which do they reach for first: the dock, the bar, or the "What would you like to do?" box?

## Teachers and aides (about 15 to 20 minutes)

Run this separately, without students. Teachers can do any student task too; tasks 7, 8 and 14 are the most useful.

1. Switch to **Teacher** and open **Class**. What would you expect each button to do? (They only say what they'd do, and the class is an example with made-up names.) What's missing?
2. Switch back to **Student**. Is Student mode clean enough? Is there anything students should never see, or anything you'd want to turn off for one student?
3. Look through the four workspaces. Which would your students use? Which tools are missing for them? Would you want a Simple and an Advanced view, and what would Simple leave out? Would you want to lock a class to one workspace?
4. Solve 2x + 5 = 13 step by step, getting one step wrong on purpose. Is the message beside a wrong step the way you'd say it? Do the hints give too much away? Is "Solved: x = 4. Check: 2(4) + 5 = 13 ✓" what you'd want?
5. Which of your students would this help most, and who would it not work for yet? Which needs should come first?
6. What would you need before using it with a class: sharing boards, seeing students' work live, printing, something else?

## What to record

For each task: completed (yes, with help, or no), about how long it took, the input used (touch, mouse, stylus, keyboard, switch, screen reader), where they got stuck or what they tried first, and anything they said, in their own words.

Then ask:

1. What was easiest?
2. What was hardest or most annoying?
3. If you could change one thing, what would it be?
4. Would you use this in math class? Why or why not?

Note any accessibility bug with the device, browser, assistive technology and the exact steps, so it can be reproduced.

### Notes sheet (one per participant)

Print one per participant. No names: the participant code only.

**Participant:** P\_\_ · **Student or teacher:** \_\_\_\_ · **Date:** \_\_\_\_ · **Device and browser:** \_\_\_\_ · **Held (phone/tablet):** upright / sideways · **Assistive technology and version:** \_\_\_\_ · **Button size and text size used:** \_\_\_\_

| #   | Done? (yes / with help / no) | Time | Input used | Stuck where, or tried first | Their words |
| --- | ---------------------------- | ---- | ---------- | --------------------------- | ----------- |
| 1   |                              |      |            |                             |             |
| 2   |                              |      |            |                             |             |
| 3   |                              |      |            |                             |             |
| 4   |                              |      |            |                             |             |
| 5   |                              |      |            |                             |             |
| 6   |                              |      |            |                             |             |
| 7   |                              |      |            |                             |             |
| 8   |                              |      |            |                             |             |
| 9   |                              |      |            |                             |             |
| 10  |                              |      |            |                             |             |
| 11  |                              |      |            |                             |             |
| 12  |                              |      |            |                             |             |
| 13  |                              |      |            |                             |             |
| 14  |                              |      |            |                             |             |
| 15  |                              |      |            |                             |             |
| 16  |                              |      |            |                             |             |
| 17  |                              |      |            |                             |             |
| 18  |                              |      |            |                             |             |

**Easiest:** \_\_\_\_ · **Hardest:** \_\_\_\_ · **One change:** \_\_\_\_ · **Would use in class? Why:** \_\_\_\_

**Bugs (device, browser, steps):** \_\_\_\_

## After the sessions

Collect every finding into one list. For each one:

- **Tag it by need:** writing and motor, blind and low vision, dyslexia and dyscalculia, or everyone.
- **Tag it by Phase 1 item:** 1.1 shell (top bar, dock, command box, zoom, phones), 1.2 contextual bar, 1.3 focus in place, 1.4 graphs, 1.5 solving on the board, 1.6 workspaces, 1.7 teacher and student modes.
- **Mark it** as a bug (the prototype doesn't do what it means to) or a design change (it does, and that's the problem).
- **Rate how much it blocked:** stopped them, slowed them, or annoyed them.

Things that only pretend (see the list above) aren't findings on their own, but what students expected them to do is.

Then pass the list on: tell the project manager session, or add it under "Waiting on the owner" in [`pm/board.md`](pm/board.md). The project manager takes the findings into the prototype first, then into Phase 1 and the roadmap.
