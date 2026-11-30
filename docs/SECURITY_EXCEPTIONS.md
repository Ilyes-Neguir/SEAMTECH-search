# Image and filesystem scan exceptions

There are currently **no accepted Trivy HIGH/CRITICAL exceptions**. The CI
scanner runs with `--ignore-unfixed`, so it fails on HIGH/CRITICAL findings
for which an upstream fix is available; it does not waive unfixable findings by
silently adding them to an ignore file.

A future exception must be reviewed and documented here before an ignore is
introduced. Record the CVE or misconfiguration ID, affected package/image,
reason a fix cannot be applied, compensating control, named reviewer, approval
date, and expiry/revisit date. Every exception must be narrowly scoped and
removed when fixed; unbounded or blanket ignores are prohibited.
