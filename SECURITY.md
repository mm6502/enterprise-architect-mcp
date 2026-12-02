# Security Policy

## Supported versions

This package is maintained by a single author on a best-effort basis. Security
fixes are made against the latest published release line:

| Version | Supported |
| ------- | --------- |
| 3.x (latest) | Yes |
| earlier | No |

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub's security advisories
rather than in a public issue:

<https://github.com/mm6502/enterprise-architect-mcp/security/advisories/new>

Include the affected version, a description of the issue, and a reproduction if
one is available. Reports are acknowledged on a best-effort basis, usually
within seven days, and a fix or mitigation is published as a patch release once
the report is confirmed.

The server is read-only and opens a local `.qea` SQLite file. Reports about
unexpected file access, SQL injection through tool arguments, or path handling
in `EA_QEA_PATH` resolution are in scope. Vulnerabilities in dependencies should
be reported to the upstream project as well.

## Disclosure

Please allow time for a fix to be released before public disclosure. Confirmed
reports are credited in the release notes unless you ask otherwise.
