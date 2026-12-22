# Phase 3: the design questions

**Answered on 22 December 2026.** The result is in [`phase3-plan.md`](phase3-plan.md), section 1. The questions are kept below as they were asked.

Asked 22 December 2026. The owner answers on the page (https://claude.ai/artifact/FiY16GrCJv3G6urospDU6F; the same questions are here, and the board says what is waiting). **(R)** marks the recommendation. Decisions go to the roadmap once answered.

## Answer these first

The plan for the first build step waits on these nine. The rest can follow while building starts.

1. **Should the paid features' code be public like the rest?** Your repository is public under the AGPL. Anyone can read it and run their own copy, paid parts included. This is hard to undo once the first server code is pushed.
   - Public, same repository **(R)**: Schools pay for hosting, support and the signed privacy agreement. They can also check what the code does.
   - Server code in a private repository: Harder to copy, but it goes against your “schools can check what it does” promise and needs a lawyer to look at how it fits the AGPL.

2. **Where exactly is the line between free and paid?** You said everything in the app today is free. Phase 5 also adds new math objects for other courses, which work without a class. A paywall on tools that run in the browser is easy to get around when the code is public.
   - Classroom features are paid, math and access tools stay free **(R)**: Paid: classes, assignments, reports, teacher-managed screens, cloud saving. New math objects and accessibility tools are free.
   - Everything added from now on is paid: New math objects too. Fixes to today's features stay free.
   - Classroom features and new courses are paid, access tools are free: Accessibility is never behind a payment.

3. **Who can buy the paid version?** The decision of 23 November was school and district licenses only, with free individual teachers. If classes are paid, a teacher whose school doesn't buy has no way in. This replaces that decision.
   - Schools and districts only: Fewer sales, simpler agreements.
   - Schools, districts and individual teachers **(R)**: A teacher confirms their school allows it before adding students.

4. **How should IEP goals be stored?** Your rule says MathCanvas never stores “has an IEP” or a disability. A progress report needs goals and data tied to a student, and in the first version the server can technically read what it stores.
   - As plain “goals” any student can have **(R)**: No IEP label, no disability, no case numbers. The word IEP and formal details are typed when you print, and aren't saved.
   - Goals stay on the teacher's device only: Most private. A lost device loses the goals, and co-teachers can't see them.
   - Full IEP goals, labelled as such: Most complete. Changes your rule and raises what every district will ask of you.

5. **What should be built first after accounts, classes and joining?** Everything else depends on accounts and classes, so those come first either way. Live screens were planned for Phase 4.
   - Assignments, then live screens, then reports **(R)**: Reports need assignment data to be useful.
   - Assignments, then reports, then live screens: Best if IEP reports are what will win a school over.
   - Live screens, then assignments, then reports: Best if you want something for teaching in the room soonest.

6. **Do you want to see the new screens before they're built?** You chose the current design from pictures and a clickable prototype. The server work can start at the same time.
   - Yes, a clickable prototype first **(R)**: Class page, building an assignment, the student's view, live screens and a report.
   - Only the screens that are hard to change later: The class page and building an assignment.
   - No, build and I'll react to the real thing

7. **Which web address will accounts live on?** A passkey works only on the address it was made on. If teachers make passkeys on the pages.dev test link and you move to your own name later, those passkeys stop working.
   - Buy a domain now, using the working name: Passkeys from day one.
   - Start with Google or Microsoft sign-in, add passkeys once the name is settled **(R)**: Nothing breaks when the address changes, as long as I update the sign-in settings.
   - I already have a domain: Write it in the notes.

8. **Which sign-in should teachers get first?** Passkeys, Google and Microsoft are all decided. This is only which one is built first, so choose what your own school uses.
   - Google **(R)**
   - Microsoft
   - Both together: A little more setup for you: an app registration with each.

9. **How does a student get into a class the first time?** Many of your students find typing hard, and classmates must not see the class list.
   - A class code, then they type their name and the teacher lets them in: Nothing to print.
   - A personal QR card or short personal code: No name to type, no waiting. The teacher prints or shows cards.
   - Both: cards by default, class code as the backup **(R)**

## Free and paid

What people pay for, and what happens around it.

1. **Can a teacher try the paid features before buying?**
   - A demo class with made-up students, free for everyone: No real student data, so no agreement needed.
   - A free trial with real students, 30 days
   - Both **(R)**
   - One small class free forever: Good for word of mouth, but many teachers would never need to pay.

2. **How is the price counted?** For comparison, Formative lists $249 per teacher per year and $3,125 per small school per year.
   - Per teacher per year, plus a flat price for a whole school **(R)**
   - Per school only, by size
   - Per student per year: Fits how districts budget, but teachers must count students.

3. **What would you charge a single teacher per year?** A first guess is enough. Nothing shows a price until you say so.
   - Under $50
   - $50 to $120 **(R)**: Low enough that a teacher might pay for it.
   - $120 to $250: Close to Formative's list price.
   - Decide after the pilot

4. **How do people pay at first?**
   - By hand: you invoice, then switch the license on **(R)**: Fine for a pilot. Schools usually want invoices and purchase orders anyway.
   - Card checkout from the start: Adds a payment company and work before the first sale. Never sees student data.

5. **What happens to classes when a license ends?**
   - Read-only and downloadable for 90 days, then deleted **(R)**
   - Read-only until the normal year-end deletion
   - Everything keeps working for 30 days, then deleted

6. **What does a teacher on the free version see?**
   - The Class button opens a short page that explains the paid version **(R)**: Nothing else changes.
   - Paid items shown with a lock wherever they'd appear: More visible, but clutters a board built to be quiet.
   - Nothing until they go looking

7. **Do paid teachers get their own boards saved online?** Today boards live only in one browser. Teachers will want to plan at home and teach at school.
   - Yes, but only boards they choose to add **(R)**: Existing boards stay on the device unless moved.
   - Yes, every board automatically
   - No, only class work is online

## Accounts and people

Who gets in, and what they can see.

1. **Who can make a teacher account during the pilot?**
   - Only people you invite **(R)**
   - Anyone with a school email
   - Anyone

2. **How does a student get back in the next day?**
   - Stays signed in on their own device
   - Uses their card or personal code each time
   - Stays signed in on their own device, card each time on shared ones **(R)**: The teacher marks a device as shared.

3. **How are QR cards scanned?** MathCanvas currently blocks its own use of the camera, which is a promise you can show schools.
   - With the device's own camera app, which opens a link **(R)**: MathCanvas never needs the camera.
   - With a scanner inside MathCanvas: One less step, but the app asks for the camera.

4. **What names can a teacher give students?**
   - Anything they like
   - Anything, with a suggestion to use first name and last initial **(R)**
   - Nicknames or numbers only: Most private, harder to use.

5. **How do teachers add a class list?** (Pick several.)
   - Type or paste a list of names **(R)**
   - Upload a CSV file
   - Import from Google Classroom: Planned for Phase 6. Needs Google's review.

6. **Which other adults can be in a class from the start?** (Pick several.)
   - Co-teacher, who can do everything **(R)**
   - Aide, who can see work and help but not change the class **(R)**
   - Special-education case manager, who sees only the students they're linked to

7. **If a student has two of your classes, are they one student or two?** This matters for goals, which often follow a student across classes.
   - One student in several classes, shared between that student's teachers in the school **(R)**
   - Separate in each class: Simplest and most private, but goals don't carry across.

8. **What do families get?**
   - What the teacher prints or downloads for them **(R)**
   - A private link the teacher can turn on, view only
   - Their own accounts: Means storing parents' details too.

## The class page

What teachers see outside the board.

1. **Where does the class page live?**
   - A full page of its own
   - A panel over the board: As in the current prototype.
   - Both: a full page, and a small panel while you're on a board **(R)**

2. **What does the class page open on?**
   - A grid of students and assignments **(R)**
   - A list of what needs you today: Work to review, students who are stuck.
   - A card for each student

3. **How is work marked?**
   - Done or not yet, with feedback
   - Points
   - Done or not yet, and points if the teacher wants them **(R)**
   - Levels, such as 1 to 4, by skill

4. **How do marks leave MathCanvas?**
   - Download as a CSV file **(R)**
   - Sent to Google Classroom or Canvas: Phase 6.
   - Not needed

5. **What do teachers mostly use?**
   - A computer, with an iPad in the room **(R)**
   - An iPad for everything
   - A computer only

## Assignments

What a custom interactive assignment is, and how students do it.

1. **What is an assignment?**
   - Any board, copied to each student: The teacher reads the work. Nothing is checked.
   - A board with question boxes on it **(R)**: Everything on the board still works, and the questions check themselves.
   - One question per screen: Less to look at, but it's a new layout separate from the board.

2. **Can a student see one question at a time?** Focus mode already does this for reading.
   - No, the whole page always
   - Yes, a switch the student or teacher can turn on **(R)**
   - Yes, always

3. **Which question types come first?** (Pick several.)
   - Type a number or an equation **(R)**
   - Multiple choice **(R)**
   - Draw a graph or plot points **(R)**
   - Solve step by step **(R)**: Uses the existing step checker.
   - Fill in a table
   - Match or sort **(R)**: Also by keyboard, switch and voice, not only dragging.
   - Build a shape in geometry
   - Open answer: write, draw or dictate: Read by the teacher.

4. **How does a teacher add a question?**
   - From the + menu on the board, like any object **(R)**: Then its answer and settings are in Details.
   - In a form that makes the board for them
   - Both

5. **When does a student find out if an answer is right?**
   - Right away
   - After handing in
   - The teacher picks for each assignment, starting at right away **(R)**

6. **How many tries?**
   - Unlimited unless the teacher sets a number **(R)**
   - Three, then a hint
   - One

7. **Where is the correct answer kept?** Answers are checked in the browser, so it works offline and later with end-to-end encryption. The catch is that a determined student could find an answer that's already on their device.
   - Always on the student's device: Simplest.
   - On the device for practice, kept back for anything checked after handing in **(R)**: The teacher's browser checks those.

8. **Is there partial credit?**
   - No
   - Yes for solving step by step, from the lines that are right **(R)**
   - Only when the teacher gives it by hand

9. **Can one assignment differ between students?** (Pick several.)
   - Fewer questions for some students **(R)**
   - Different supports for each student **(R)**
   - Different numbers for each student: Harder to copy, more to build.
   - Everyone gets the same

10. **What does a due date do?**

- Marks work as late, never locks it **(R)**
- Closes the assignment, with extra time for chosen students
- No due dates

11. **Can a student change work after handing it in?**

- Yes, until the teacher reviews it, and again if it's returned **(R)**
- Only if the teacher returns it
- Always

12. **Should there be timed assignments?**

- No **(R)**: Time limits are hardest on the students MathCanvas is for.
- Optional, with extra time set per student

13. **What does a student see when they open MathCanvas?**

- Their assignments, with a button to their own boards **(R)**
- Their last board, with a note when something is due

14. **What if the internet drops during an assignment?**

- Keep working, and it's sent when it's back **(R)**
- Show a warning and stop

15. **Who can a teacher share assignments with?**

- Nobody, a private library
- Teachers in their school, as a copy **(R)**
- Every MathCanvas teacher: Someone must check what's shared.

16. **Will MathCanvas come with ready-made assignments?**

- A small Algebra 1 set, drafted for you to correct **(R)**
- Only the ones you write
- None at first

## Teacher-managed screens

What a teacher can see and control during class.

1. **What should a teacher be able to do?** (Pick several.)
   - See every student's board live **(R)**
   - Pause all screens **(R)**
   - Show their own board on every screen **(R)**
   - Open one student's board and help **(R)**
   - Choose which tools are available **(R)**
   - See who pressed “I'm stuck” **(R)**
   - Show one student's work to the class without a name
   - Ask a quick question and see all answers

2. **Can a teacher switch off a student's tools?**
   - Yes, math tools such as the calculator and hints, never access supports **(R)**: Read aloud, switch access, voice and big buttons always stay.
   - Yes, anything: Needed for some tests, but could lock a student out.
   - No

3. **What is locked in an assignment?**
   - Everything the teacher placed, unless they unlock it **(R)**: Students add to it but can't move or delete it.
   - Only what the teacher locks

4. **What does a student see when screens are paused?**
   - Their board, dimmed, with a message **(R)**: Read aloud and access settings still work. It ends when the teacher ends it or class ends.
   - A blank screen with a message
   - Only a note at the top; they can keep working

5. **Do students know when a teacher is looking at their board?**
   - Yes, a small sign while it's open **(R)**
   - Told once, when they join
   - No

6. **What can a teacher do on a student's board?**
   - Add their own marks, kept apart from the student's work **(R)**
   - Edit anything, as if they were the student: Useful for scribing. Reports then can't tell who did what unless it's recorded.
   - Only look

7. **Should an aide be able to write for a student, with a record of who wrote what?** This matters if reports say how independent the student was.
   - Yes, with live screens **(R)**
   - Later

8. **Should a teacher be told when a student leaves MathCanvas for another tab?** A web page can't lock the device. Schools do that with their own device tools.
   - No, it's surveillance and doesn't stop it **(R)**
   - Yes, only during assignments the teacher marks as a test
   - Yes, always

## Supports and IEP reports

How supports are set, and how progress becomes a report.

1. **Who controls a student's supports?**
   - The teacher sets them, and the student can change them any time **(R)**
   - The teacher sets them, and the student can add but not remove
   - Only the teacher

2. **Where does progress data come from?**
   - Questions linked to a goal
   - What the teacher types in after watching the student
   - Both **(R)**

3. **How can a goal be measured?** (Pick several.)
   - Percent correct **(R)**
   - So many out of so many tries **(R)**: Such as 4 of 5.
   - How much help was needed **(R)**: On their own, with a hint, with a person.
   - Points on a rubric
   - Time taken: Can count against students with motor needs.

4. **What goes in a report?** (Pick several.)
   - Starting point, now, and target **(R)**
   - A graph over time with the goal line **(R)**
   - Supports used **(R)**
   - Teacher's comments **(R)**
   - Samples of work **(R)**
   - Every data point in a table
   - Common mistakes

5. **Who writes the sentences in a report?**
   - The teacher, from a blank box
   - Filled in from the numbers, then edited by the teacher **(R)**: Fixed wording, no AI.
   - Drafted by AI: Sends student data to another company. Your roadmap leaves AI to Phase 6, off by default.

6. **How do reports come out?** (Pick several.)
   - PDF or print **(R)**
   - Text to paste into the district's IEP system **(R)**
   - Word document
   - CSV of the data

7. **What dates does a report cover?**
   - Any dates, with buttons for this quarter and this year **(R)**
   - Fixed grading periods set for the school

8. **Who can see a student's goals?**
   - The teacher who added them, and staff they choose **(R)**
   - Every teacher and aide in that class
   - Those staff, and the student

9. **Do you have a progress report form your district uses?** A blank one with no student details would let me match what you really fill in.
   - Yes, I'll share a blank one
   - No, design a good one

## Feedback and replay

What happens after a student hands work in.

1. **Which kinds of feedback come first?** (Pick several.)
   - Comments pinned to a spot **(R)**: Read aloud too.
   - Pen marks **(R)**
   - Stickers **(R)**
   - The teacher's voice: Stored recordings of the teacher only.

2. **How much of a student's work can be replayed?**
   - Every change made in an assignment **(R)**: Students are told.
   - Only the steps they checked
   - No replay at first

3. **Can a student answer feedback?**
   - By fixing the work and handing it in again **(R)**: No messaging, so nothing to moderate.
   - With a short written or dictated reply

4. **Does MathCanvas email teachers?** Email needs another company to send it.
   - No, notices are shown in the app **(R)**
   - Only account and deletion warnings
   - Those, and when work is handed in

## Data, law and the pilot

Some of these are facts only you know.

1. **Has the LLC been formed?**
   - Yes
   - In progress
   - Not yet

2. **When do you want real students using classes?** Agreements, insurance and a security test must be done before any real student data goes in.
   - This spring
   - August 2027, the new school year **(R)**
   - No date, when it's ready

3. **Who goes first?**
   - Your own classes, once your school approves **(R)**
   - Another school or teacher
   - Made-up students only, until the legal work is done and I say so

4. **Will any student in the pilot be under 13?** US children's privacy law (COPPA) asks for consent below 13. The 2025 update left the rules for schools giving that consent unchanged, so a lawyer should check your approach.
   - Yes, some
   - No, keep the pilot to 13 and over **(R)**
   - Not sure

5. **When is a class's data deleted?**
   - 31 July, with warnings 30 and 7 days before **(R)**: A teacher can download it first or keep a class longer.
   - A date each teacher picks
   - One date set by the school

6. **Are goals and reports deleted at the same time?** Schools often have to keep IEP records for years, but usually in their own system.
   - Yes, after a reminder to download the reports **(R)**
   - Goals carry over to next year if the teacher says so
   - Kept for three years

7. **Can you set up Cloudflare when I ask?** The server needs a wider access token than the one for the test link, and maybe a paid plan. Data can be kept in the US; that has to be chosen when the database is made.
   - Yes, with step-by-step instructions **(R)**
   - Only if it's free for now
   - Someone else runs the account

8. **Where will you test it?**
   - On the redesign preview, with made-up students **(R)**: The main link keeps the free version until you ask.
   - On the main link, hidden behind a switch
