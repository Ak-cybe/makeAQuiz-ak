# Security

Please [report security issues privately](https://github.com/Ak-cybe/makeAQuiz-ak/security/advisories/new).
Include the affected version, expected behavior and steps using dummy data.
Keep student records, private links, codes, credentials and database files out of public issues and commits.

## Using MakeAQuiz

- Keep teacher links and recovery keys private. Share group codes only with intended players.
- Use a separate browser profile on shared devices. Clearing site data can remove saved access and unsent answers.
- GitHub Pages serves public files. Anything in a Vite client variable is public.
  Set `VITE_CLASSROOM_API` only to a trusted HTTPS endpoint. Rebuild after changing it so the browser policy includes its origin.

## Optional classroom service

Deploy the Worker separately and set `SITE_ORIGIN` to the exact website origin.
The API limits requests per client address per minute within each running instance.
Publishing and recovery share 30 requests, other operations share 600 and sync has 8,000,
with a total cap of 9,000. Respect HTTP 429 and `Retry-After`. Counters reset on restart and are independent across instances.

Automatic deletion is off by default. To enable it, a Worker operator must set
`RETENTION_DAYS` to an integer from 1 to 9999 and configure a scheduled trigger.
For example, a daily trigger with `RETENTION_DAYS="90"` removes attempts from batches
explicitly closed at least 90 days ago. Pending reviews are kept until resolved.
Deletion removes names, rolls, answers and result access for those attempts.
It leaves quizzes, batches, browser storage and exported copies intact.
Confirm your retention requirements and export required results before enabling it.
