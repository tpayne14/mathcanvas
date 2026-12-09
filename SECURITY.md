# Security

## Reporting a problem

Please **don't open a public issue** for a security or privacy problem. Report it privately through GitHub: on this repository's **Security** tab, choose **Report a vulnerability** (GitHub's private vulnerability reporting). Say what you found, how to see it, and what you think it affects.

You can expect an acknowledgement within a week. MathCanvas is run by one person for now, so a fix may take longer; you will be told where it stands.

## What matters most here

MathCanvas is for children. The most serious problems are any that could:

- show one student's name or work to someone who shouldn't see it;
- run a stranger's code in a student's browser;
- leak keys (none are handled in code yet: see [docs/security-design.md](docs/security-design.md) for the design and its threat model).

There is no student data in this repository, and none in the hosted test link beyond what a student types into their own browser, which stays in their browser.

## Supported versions

Only the latest `main` (the hosted test link) is supported.
