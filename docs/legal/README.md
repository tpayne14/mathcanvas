**Draft, not reviewed by a lawyer. Not in force.**

# Legal drafts

Written from what the code did on 26 December 2026 (step S1b). Classes are not deployed for real use; the preview takes made-up students only. Nothing here may be shown to a school as final.

| File                                                   | What it is                                                   |
| ------------------------------------------------------ | ------------------------------------------------------------ |
| [privacy-policy.md](privacy-policy.md)                 | For everyone, in plain words                                 |
| [terms.md](terms.md)                                   | Terms of service, with the AGPL kept separate                |
| [data-privacy-agreement.md](data-privacy-agreement.md) | For a school or district, in the shape of the SDPC agreement |
| [retention-policy.md](retention-policy.md)             | What is kept and for how long                                |
| [incident-plan.md](incident-plan.md)                   | Who does what in a breach, and by when                       |

## What each law needs

State-law details were checked only by web search summaries or from memory; **a lawyer must check them against the official text.**

| Law                                                          | Needs                                                                                                                                     | Where, and what is missing                                                                               |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| FERPA (20 U.S.C. 1232g; 34 CFR 99)                           | School official exception: school function, direct control, legitimate interest, no redisclosure; parents' access and amendment (45 days) | DPA 1, 2. Direct control is weak in the app: admins can't see, export or delete student records          |
| COPPA (16 CFR 312)                                           | Under 13 only. Not triggered if no child under 13 is admitted and the service is not directed to children                                 | See "Under 13"                                                                                           |
| PPRA (20 U.S.C. 1232h)                                       | Notice and consent for surveys on protected topics                                                                                        | We run none. DPA 3.2 leaves it to the school for teacher-written questions                               |
| CIPA                                                         | A duty of schools and libraries taking E-rate (filtering, monitoring), not of us                                                          | No student-to-student messaging or web browsing in the app. Teachers can see class work. Nothing drafted |
| California SOPIPA, Ed. Code 49073.1 (AB 1584); CalOPPA; CCPA | No ads, profiling or sale; reasonable security; delete on school request; contract terms; posted policy                                   | DPA Exhibit F. Missing: a way for a student to keep their own work; a privacy link in the app            |
| Illinois SOPPA (105 ILCS 85)                                 | Written agreement with listed contents; breach notice in 30 days; costs; school posts agreement and data list; delete or transfer         | DPA Exhibit F                                                                                            |
| New York Ed. Law 2-d, Part 121                               | Parents' Bill of Rights and supplemental information; NIST CSF plan; training; encryption; breach notice in 7 days                        | DPA Exhibit F. Missing: the written security plan, training records                                      |
| Other states (CO, CT, TX, VA, WA and others)                 | Similar operator duties and contract terms                                                                                                | Not drafted                                                                                              |

### Under 13

The pilot is 13 and over. Before younger students: verifiable parental consent, or the school consenting for parents for school-only use (FTC guidance; the 2025 amended rule, in force 22 April 2026, did not write it into the rule); a direct notice; a written retention policy in the online notice and a written security program (both required by the amended rule); parents' review and deletion; and a fresh look at voice input (a child's voice goes to the browser maker), online read-aloud, IP addresses and pictures. Students can't currently be stopped from using voice.

## Questions for the lawyer

**Who and when**

1. The pilot runs before the LLC and insurance exist. Who is the contracting party, is a written agreement with the owner's own school enough, and does the owner being both teacher and provider create conflicts (employment, ownership, district vendor rules)?
2. Is relying on teachers to keep under-13s out enough, or must the app ask or record age? Some "13 and over" students may be in classes with 12-year-olds.
3. Is a teacher's tick box ("My school or district has approved") adequate, when no agreement with the school exists? Should individual-teacher classes be allowed at all?
4. Should terms be accepted, and privacy notices shown, in the app (to teachers, and to students before the join notice)?

**Judgment calls in the drafts**

5. 72 hours from confirming, capped at 7 days from discovery. Right? Can a one-person operation keep it?
6. 10 business days for access and correction requests, 30 days for deletion, 30 more for backups, 30 days' notice of a new subprocessor, 90 days to end the service.
7. The privacy policy and DPA promise that every look by us at stored records is written down and the school told. A tool now writes the line, but using it and telling the school rest on us. Keep the promise?
8. We pay notification costs when at fault. Acceptable without insurance?
9. Liability cap, indemnity, governing law and refunds are placeholders.
10. Background checks for anyone with data access (4.4): which states require them?
11. Is "school official" right for browser speech services, or are they a disclosure the school must consent to? Should they be listed as subprocessors? Should classes be able to turn voice off (the owner has decided access supports stay on)?
12. Do supports and goals count as disability or health information under state law or IDEA, needing more than we have?
13. "No de-identified use" at all: keep, or allow product improvement?
14. The CLA lets the owner relicense contributions. Anything to say to schools?

**Where the code falls short of the law or the drafts** (decide which must be built)

15. A school administrator can't see, export or delete students' records, or add a teacher to a class. If the only teacher of a class leaves suddenly, nobody at the school can reach it; only we can, by hand in the database.
16. A teacher can download one student's record from one class at a time; there is no one download across all their classes, and no school administrator's. A student can't move their class work to their own boards or account.
17. No tool or script for deleting a school's data or an account for someone else; it would be done by hand in the database, board storage and picture store.
18. Unused accounts, removed members' own boards and accounts, and old schools' spaces are never deleted automatically; each needs a rule decided first. (Invitation addresses now go within a day of being accepted, withdrawn or expired.)
19. No privacy policy, terms or contact is linked in the app; there is no security.txt.
20. Our own (operator) access to records is logged only when made with `server/scripts/operator-read.mjs` (D1 records only, not board contents or pictures); whoever holds the hosting account can read around it.
21. Deleting a student or class also deletes their access log lines, so the record of who saw them goes too. Is that right, or must an audit trail stay for some years?
22. No breach detection or alerting; server logs last days; no independent backup, and restoring would bring back deleted data with no tool to delete it again.
23. No written security program, NIST CSF mapping, training record or data protection impact assessment (the roadmap asks for one).
24. Sign-in security rests on the school's Google settings; we don't require two-step verification.
25. Personal codes' stored hashes could be tried out by someone with a copy of the database (`server/README.md`).

**Facts to confirm before relying on them**

26. Cloudflare: the `us` jurisdiction for D1, Durable Objects and R2 covers storage; requests are still handled at its network's locations, and support staff access, logs and backups may not be covered. Sign Cloudflare's data processing terms and confirm encryption at rest and backup windows on the plan we use (backups are 7 days on the free plan, 30 on paid).
27. How long Cloudflare keeps our logs on that plan.
28. Is the SDPC agreement better used as is (with our exhibit), and which states' versions first?
