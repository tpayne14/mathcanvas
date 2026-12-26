**Draft, not reviewed by a lawyer. Not in force.**

# Security incident and breach plan

An **incident** is anything that may have let someone see, change, take or lose personal data who shouldn't, or stopped the service. A **breach** is an incident where that happened, or can't be ruled out, for personal data.

## Roles

One person may hold several. Fill these in before any real student data, and keep a copy off the systems themselves.

| Role                | Does                                         | Who           | Backup        |
| ------------------- | -------------------------------------------- | ------------- | ------------- |
| Incident lead       | Decides, keeps the timeline, gives approvals | [name, phone] | [name, phone] |
| Technical responder | Contains, investigates, repairs              | [name, phone] | [name, phone] |
| Communications      | Writes to schools and others                 | [name, phone] | [name, phone] |
| Lawyer              | Says which laws and deadlines apply          | [firm, phone] |               |
| Insurer             | Cyber policy hotline (once bought)           | [number]      |               |

Contacts: security reports to [security email] or GitHub's private vulnerability reporting on the repository; Cloudflare support [link]; Google security [link]; each school's privacy contact and superintendent's office (kept in [list]).

## Deadlines

Clocks start at **discovery** unless stated. We work to the shortest one that could apply.

| Step                                                            | Deadline                                                                                                                                                           |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Incident lead told; timeline started                            | 1 hour                                                                                                                                                             |
| Contain the problem                                             | Start at once                                                                                                                                                      |
| Decide whether it is a breach                                   | 24 hours; if unsure, treat it as one                                                                                                                               |
| Lawyer and insurer told                                         | 24 hours                                                                                                                                                           |
| **Affected schools told**                                       | **72 hours of confirming, and never more than 7 days after discovery** (New York: 7 days of discovery; Illinois: 30 days of determination; our promise is shorter) |
| Updates to schools                                              | At least weekly until closed                                                                                                                                       |
| Families and students                                           | Through the school, as soon as it can. New York: within 60 days; Illinois: school within 30 days of our notice                                                     |
| New York Chief Privacy Officer                                  | The school, within 10 days of our notice                                                                                                                           |
| State attorneys general and residents under general breach laws | As the lawyer says; some states set 30 days or less                                                                                                                |
| FTC, or U.S. Department of Education                            | As the lawyer says (FERPA sets no deadline; the Department advises prompt action)                                                                                  |

A police request to delay notice is honored only in writing, and only for as long as it says.

## Steps

1. **Record** what was seen, when, by whom. Don't delete evidence. Server logs last only days: **save them now**. Note that the database can be restored to an earlier time only within 30 days.
2. **Contain.** As needed: sign everyone out (delete sessions); cancel cards, codes, share links; remove an account; rotate the Google client secret, the Cloudflare and GitHub tokens; turn off a route or the whole classes server; roll back a bad release.
3. **Investigate:** which schools, students, data, how long, how. Use the access log, server logs, Cloudflare audit logs and code history. The access log does not record viewing lists, or what anyone did with direct database access.
4. **Repair** and check the fix with a test.
5. **Restore** if data was lost or altered; then redo deletions made since the restore point.
6. **Notify** schools (template below). Don't guess; say what is not yet known.
7. **Review** within 30 days: cause, what we change, who does it. Keep the record at least [6] years.

## Notice to a school

> Subject: MathCanvas security incident, [date]
> What happened, and when. When we found it.
> What information, and how many of your students and staff.
> What we have done, and what we will do.
> What you and families can do.
> Contact: [incident lead, phone, email]. Next update by [date].

## Before real students

- Fill in the contacts. Run a practice incident once, then yearly.
- Turn on two-step verification for Cloudflare, GitHub and Google accounts that can reach data.
- Decide how problems will be noticed (today: reports from people; no automatic alerts).
