# MathCanvas: information for school review

Draft, 26 December 2026. No lawyer has checked it. It is for a school or district administrator deciding whether to approve a pilot of MathCanvas with classes.

MathCanvas classes are not yet in use with real students. Before a pilot, the school has to approve it.

## What MathCanvas does

MathCanvas is a math whiteboard that runs in a web browser. It has two parts.

- The board on its own needs no account. What is made on it is saved in the browser on that device and is not sent to our server.
- Classes are the paid part. Teachers give assignments, see students' class work while they work, mark it, keep goals and make progress reports. Class work is sent to our server and stored there.

Teachers sign in with a Google account. Students have no account, email address or password. They join a class with a card that has a QR code, a personal code, or a class code after which a teacher lets them in.

## What is stored about students

A display name, chosen by the teacher or typed by the student, is the only thing that identifies a student. There is no field for a student's email address, birthday, home address, photo, voice recording or location, and none for a diagnosis. Text that someone types, writes or adds as a picture is stored as it is, so it holds whatever they put in it.

- Student record: the display name and the school or teacher space it belongs to.
- Class list: which classes the student is in, and when they were added or removed.
- Ways to join: a scrambled form (a hash) of the card secret and of the personal code, when a card was made and used, and when the student last joined and which way. A name typed while waiting to be let in with a class code is also stored.
- Notice: which wording about what teachers can see the student confirmed, and when.
- Sign-in: a hash of the sign-in token, when it ends and whether the device is shared.
- Given work: the order of questions and numbers for this student, questions left out, when it was opened, handed in and returned, extra time, and the computer's check of the answers.
- Answers and hand-ins: every answer sent, when, and whether a teacher or aide entered it.
- The work board: everything drawn, typed or added on it, with pictures. The history of changes is kept with their times and who made them, so a teacher can replay the work. Teachers' marks and help on the board are stored beside it.
- Marks: done or not, points and comments, with who gave them and when.
- Supports set by a teacher: extra time, hints, calculator and fewer questions. No reason is recorded.
- Goals: the goal in words, how it is measured, the starting point, the target and its date, and notes.
- Goal data: each data point's date, value, any note, and who recorded it, and which questions are linked to a goal.
- Case manager links: which adult is linked to the student.
- Live lessons: when the class was paused, the pause's message, which tools are on, what is being shown and the quick question are stored. Who is online or asking for help is not saved to storage, and answers to the quick question are held in memory only.

## What is stored about teachers and other staff

- Account: name, email address and the number Google uses for the account.
- School membership, class roles and whether the person is an administrator.
- Invitations: the invited email address, who invited and when.
- A teacher's confirmation that the school or district approved MathCanvas, with the date and wording.
- Sign-in sessions, stored as a hash.
- The teacher's own boards, pictures, assignments, answer keys and links for sharing an assignment.
- School name, license dates and a note about the license.
- An access log, described below.

## How long it is kept

- A class is deleted on 31 August at the end of the school year it was made in. A class made from 1 July on counts for the coming school year. The daily run that deletes it may finish a day later.
- With the class go its given work, students' work boards and their history, answers, marks and pictures. A student who is in no other class is deleted too, with their supports and goals. A student who is also in a later class is kept, with their goals.
- Teachers see warnings in MathCanvas from 1 August, and a stronger one from 24 August. No email is sent. There is no archive, so a teacher downloads what must be kept.
- A teacher's own boards and assignments, staff accounts, school records and licenses are not deleted on 31 August. There is no automatic limit on how long they are kept.
- An invitation, with the invited email address, is deleted by the daily run once it has been accepted, withdrawn or has expired.
- A teacher or other staff member stays signed in for at most 30 days, or 8 hours on a shared computer. A staff sign-in also ends after 14 days in which nothing used it (measured to within an hour). A page left open that keeps checking for changes counts as use. A student stays signed in on their own device until their classes end, or 8 hours on a shared device.
- A class code closes after 8 hours. A request to join lasts 30 minutes. A sign-in in progress lasts 10 minutes. An invitation can be used for 14 days. A daily run removes expired and unused sessions, sign-ins, join requests and class codes.
- The access log has no time limit. Lines about a deleted class or student are removed with it, and a line saying that something was deleted stays, without the name or id of what was deleted.
- Deleted data may stay recoverable in the hosting company's database backups for up to 30 days.
- Server logs: our server writes the kind of request, the general address pattern, the result and the time taken. It does not write names, codes, cookies or content. Internet addresses (IP addresses) are not stored by MathCanvas. They are given to Cloudflare to limit repeated sign-in and join attempts, and Cloudflare sees them as the host.

## Who can read it

The server enforces these rules on every request for class or student records.

- Students: their own class work, the marks when the teacher releases them, and the teacher's help. A teacher can show one student's work to the class during a lesson. It is shown without the student's name.
- Teachers and co-teachers of the class: the class list, work, supports, goals and the class's access log. They can change the class and delete students.
- Aides of the class: the class list, work, supports and goals. They can run live lessons, help on a student's board and add goal data. They cannot change goals, the class or who is in it.
- Case managers: the students linked to them, including their work, supports and goals. They can set, change and delete those goals and add goal data.
- School administrators: they add and remove teachers, see the license, and read the school's access log. The log does not name classes or students to them. They cannot open students' work or goals.
- Other schools and other students: nothing.
- The server and its operator: the server can read everything it stores. The data is encrypted while it travels, and Cloudflare states that it encrypts it where it is stored. It is not end-to-end encrypted. Whoever runs MathCanvas has access to the hosting account and so can technically read stored content.
- Looks by the operator: MathCanvas's rule is to look at stored records only to fix a reported problem, carry out a school's request, keep the service secure or because the law requires it. The operator has a tool for this. Before it shows anything, it writes a line with the reason in the school's access log, and the operator then tells the school. The tool covers the database only, not what is on boards or in pictures. Nothing can technically stop the operator from reading the database, boards or pictures without the tool, and then no line is written.

The access log records when a teacher, aide or case manager opens a student's work or goals (at most once an hour for the same person and student), downloads a class or one student's record, makes a goals report or file, or deletes something. It also records license changes, account deletions and the operator's looks made with the tool. It does not record viewing class lists, the table of marks or a student's supports.

## Where it is stored

Data is stored with Cloudflare. MathCanvas's code asks Cloudflare to keep the live boards and class rooms and the pictures in its United States jurisdiction. The database gets the same setting when it is created, and the database for real use has not been created yet. This setting is about where data is stored. Requests travel through Cloudflare's worldwide network, and MathCanvas does not limit where they are processed on the way.

## Vendors

- Cloudflare: hosts the site and the server and stores the data. It receives everything described above.
- Google: teacher and staff sign-in only. MathCanvas asks only for Google's basic sign-in details, and keeps the person's account number, email address and name. Students do not sign in with Google.
- The maker of the web browser, for two features a person can use, on a student's work board too. Voice input uses the browser's speech recognition. Chrome and Edge send what is said to Google or Microsoft, and Safari may send it to Apple. It listens only when someone uses the microphone button or its keyboard shortcut. Reading aloud uses the browser's voices. MathCanvas by default picks the most natural voice, which in Chrome and Edge can be an online one that sends the words being read to Google or Microsoft. A voice "on this device" can be chosen in Settings, on each device.
- GitHub holds the public source code and runs the automated tests. It is not sent student data.

MathCanvas sends no email and takes no payments inside the app.

## Security

- Access rules are checked by the server and tested, including tests that try random requests to cross from one school or student to another.
- Sign-in cookies cannot be read by scripts on the page and are not sent by other sites. The server stores only a hash of each sign-in token.
- Requests that change something are refused unless they come from MathCanvas's own site.
- Sign-in and joining attempts are rate limited.
- On a shared device, signing out clears that student's class data from the device. Work not yet sent is kept until it can be sent.
- The site loads scripts only from itself, with a content security policy and, in browsers that support it, Trusted Types.
- There are no third-party scripts, ads, analytics or tracking in MathCanvas.
- MathCanvas has no AI features that read student work and sends student data to no AI service of its own. The browser features listed under Vendors are the browser maker's, not MathCanvas's.
- Passwords are not used. MathCanvas uses no encryption it made itself.

Not yet done:

- No outside security test (penetration test) has been done. One is planned if a school or district asks.
- Our own check against the OWASP Application Security Verification Standard (ASVS 5.0, level 2) is written down; it is not an independent audit, and its open items are listed for the owner.
- A written incident plan, with how fast a school is told of a breach, a privacy policy, terms and a data privacy agreement are drafts waiting for a lawyer, not yet in force.
- End-to-end encryption is designed but not built.

## Accessibility

The design rules require controls at least 44 pixels in size and 8 pixels apart, no text under 14 pixels, color never being the only cue, and keyboard use. MathCanvas has read aloud, voice input, switch scanning, dwell clicking, light, dark and high-contrast themes, larger text and buttons, a list view of the board for screen readers and an easy-to-read font.

Automated tests check text contrast in every theme. Browser tests run an accessibility checker on screens of the app, check for overlapping or cut-off content at several window and text sizes, and use the keyboard alone.

There has been no outside accessibility audit, and there is no accessibility conformance report (VPAT).

## Rights of students and parents

There is no sign-in for parents, and no button for a student or parent to download or delete their data. A parent or student asks the teacher or school, who can do the following.

- See: a teacher sees the student's work, supports and goals, and can print or export a goals report. A student sees their own work and, when released, the marks.
- Download: a teacher can download a class as one file with the class list, marks, each student's given work with answers, and goals reports. A teacher or co-teacher can also download one student's record: a zip with that student's work from the class (board pictures, answers and marks), their supports, and their goals and reports. Neither file includes every stored item, for example the change-by-change history.
- Correct: a teacher can rename a student and change goals and goal data.
- Delete: a teacher of all the student's classes can delete the student. This removes their card and code, class work, supports, goals and reports. Backups may keep it for up to 30 days.
- A teacher can delete their own account when no class would be left without a teacher and no school without an administrator.

## Contact

Contact for questions about this document: to be filled in.

To report a security problem, use private vulnerability reporting on the project's GitHub page, github.com/tpayne14/mathcanvas, under the Security tab.
