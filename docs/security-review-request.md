# Asking for the cryptographer's review

Roadmap item 0.1. For the owner to send. It follows "Getting the review" in [`security-design.md`](security-design.md) (section 11). Written 23 November 2026.

The review is of the **design**, not code: no code that handles keys exists yet, and none is written until the review is done. It's needed before Phase 3's key code, not before Phases 1 and 2, so there's time to compare quotes.

---

## Who to ask

Ask two or three for a fixed-price quote. Pick at least one firm and one independent:

| Who                                      | Why                                                                    |
| ---------------------------------------- | ---------------------------------------------------------------------- |
| **SRLabs**                               | Audited OpenMLS, the MLS library the design uses.                      |
| **Radically Open Security**              | A not-for-profit consultancy; also the auditor for NLnet grantees.     |
| **Least Authority**                      | Reviews cryptographic designs and end-to-end encrypted apps.           |
| **NCC Group** (cryptography services)    | Large, well known, usually among the more expensive.                   |
| **Trail of Bits**                        | Large, well known, usually among the more expensive.                   |
| **An independent applied cryptographer** | Often the cheapest, and some offer reduced rates for open-source work. |

Long shots that cost nothing to ask about: the Open Technology Fund's Security Lab, NLnet's grants and OSTIF (section 11 of the design says why each is a long shot).

Expect roughly **$5,000 to $50,000** for 5 to 10 days of a senior cryptographer's time. That's an estimate from public figures, not a quote.

---

## What to attach

The repository is private, so send files rather than a link. Export each as a PDF (or send the Markdown):

1. **[`docs/security-design.md`](security-design.md):** the design. The review covers sections 4 to 7 (keys, how keys reach the right people, joining and recovery, threats) and the questions in section 10.
2. **[The roadmap's security appendix](roadmap.md#appendix-security-and-privacy-design-01):** the decisions the design builds on (only the appendix, not the whole roadmap).
3. **The roadmap's Decisions table** ([`roadmap.md`](roadmap.md#decisions)), optionally: it shows which choices are settled (OpenMLS, US-only but built to the strictest rules, Cloudflare, and so on) so the reviewer doesn't spend time on them.

Don't send anything else. There's no student data and no code to share.

---

## The email

Replace the parts in [brackets]. It's short on purpose: the attachments carry the detail.

> **Subject:** Fixed-price quote: design review of an end-to-end encrypted classroom app (MLS)
>
> Hello [name],
>
> I'm building MathCanvas, an accessible math whiteboard for students who find it hard to write, draw or read math. It's licensed AGPL-3.0-or-later and will be open source. We're planning classes, where a student's work is shared only with their teachers, and we've designed it so the server never sees content: each student's work is an MLS group (RFC 9420) using OpenMLS compiled to WebAssembly, devices are vouched for by other devices rather than the server, and printed QR cards let students join and recover.
>
> Before we write any code that handles keys, we'd like an independent cryptographer to review the design. It's a design review, not a code audit. The design is attached; the parts to review are sections 4 to 7 and six specific questions in section 10, including a card-based join using an HMAC, a code join using SPAKE2 (RFC 9382), re-wrapping record keys with MLS's exporter, and external commits for recovery.
>
> Could you give me a fixed-price quote for a timeboxed review, of about 5 to 10 days, with a written report? Please also say:
>
> - when you could start, and how long it would take;
> - whether you offer reduced rates for open-source or education projects;
> - whether a short follow-up after we make your changes is included, or what it would cost;
> - whether we may publish your report, or a summary of it.
>
> We're not in a hurry: the review is needed in [month, year].
>
> Thank you,
> [your name]
> [how to reach you]

---

## When the quotes come back

Compare them on: who would do the work and their MLS experience, days and price, whether a follow-up is included, and whether the report can be published. Then tell the project manager which you chose, so the roadmap and the board can say so.

When the review is done, what it changes goes into [`security-design.md`](security-design.md) and the roadmap's appendix, and section 11's boxes are ticked. That ends 0.1.
