# MakeAQuiz

[Open the quiz app](https://ak-cybe.github.io/makeAQuiz-ak/) · [MIT License](LICENSE)

Create MCQs by pasting text or uploading a CSV file. Use the built-in practice library, check explanations and retry mistakes. Practice quizzes and history live in this browser. A revision round does not replace a full quiz score.

## Play a live group quiz

1. Open [Group Quiz](https://ak-cybe.github.io/makeAQuiz-ak/#group) or choose **Get Started Free → Group Quiz**. Enter a nickname. Pick a saved quiz or use **Create a new quiz** to paste questions or upload a CSV.
2. Enter **Total players (including you)** from 2 to 50. A room of 50 includes the host and 49 guests. The practical group size depends on the host device and connection. Choose **Create group**. Share the eight-character code or **Copy invite link** with friends. Everyone can use **Join with code** and a unique nickname. Keep the host tab open and in the foreground.
3. Once one friend joins, you can start even if there are open seats. Press **Start quiz**. New players can join only before the start. An existing guest can rejoin from the same tab while the host remains online. Each first answer locks. Correct answers earn one point. The host advances after the group reviews each answer. The final leaderboard includes ties.

This casual mode needs internet and supports static GitHub Pages without the classroom API. [PeerJS](https://peerjs.com/client/getting-started) uses its public signalling server to connect browsers over WebRTC. Networks that block peer connections or a signalling outage may prevent joining. Only share codes with trusted players. Peers can see network information, nicknames and scores. The host controls the questions, timing and scoring. Closing or refreshing the host tab ends the room. Group scores are temporary. Use the classroom mode for teacher-managed tests.

## Run locally

Use Node.js 24 and npm. From a clean checkout, run `npm ci`. Run `npm run api` in one terminal and `npm run dev` in another. Open [the local site](http://127.0.0.1:8080/makeAQuiz-ak/). The API binds to loopback on port 8787. Vite proxies requests to it. Local practice also works without the API.

Local data goes to the ignored file `classroom.sqlite`. To test with an empty database, set `QUIZ_DB` to a new filename before starting the API. Use the same optional `API_PORT` override for both processes. Do not publish the development server.

## Run a test

1. Choose **Get Started Free** and **Create Your Own Quiz**. Paste the example below or download the CSV template in CSV Upload. Save the quiz.
2. Go to **My Quizzes**, open the local copy, review the questions and select **Publish for class**. Publishing creates a separate snapshot. Save the recovery key privately. Using it from My Quizzes replaces the previous admin link.
3. Create a batch with a start time and one of the three timer settings. Share only the student link or batch code. A practice link reveals answers immediately. Use the warning to avoid sharing an upcoming exam.
4. Students enter a name and roll number. One attempt is allowed per roll number per batch. Students can navigate freely and mark questions. Resume in the same browser via the batch link. Wait for a receipt before closing the tab.
5. Refresh the teacher dashboard to review submissions, approve late changes or allow a new attempt in an open batch. End Test for All closes the batch permanently. Scores, correct answers and explanations are separate release switches. Students can reopen a released result on the same browser or use their private code on another device.

```text
1. Which number is even?
A) 3
B) 4
C) 5
D) 7
Answer: B
Explanation: Four is divisible by two.
```

## Share practice on GitHub Pages

Open **My Quizzes**, choose a local quiz and select **Create practice link**. Copy the complete link. This static fallback compresses the quiz into the URL fragment and works without a database. Anyone who has the link can see the answers, keep a copy or forward it. Do not use it for exams or private information. Links cannot be revoked. Large sets may need to be split, and messaging apps can truncate long URLs. A classroom deployment uses revocable teacher practice links instead.

## Classroom setup

GitHub Pages serves static files. Without an API URL, the hosted build offers personal practice, practice links, live group quizzes and local quiz previews. The classroom UI is enabled by a configured API. The client and server code are open source. The hosted option uses Cloudflare's free tiers. There is no automatic paid fallback in this project.

1. Use a free Cloudflare account, run `npx wrangler@4 login`, then create a D1 database with `npx wrangler@4 d1 create makeaquiz`. For an existing database, use its ID.
2. Copy `wrangler.example.json` to `wrangler.json`. Set the database ID and the exact frontend origin without the path. Keep the DB binding named `DB`. Choose a unique Worker name for your account.
3. Apply the schema using `npx wrangler@4 d1 migrations apply makeaquiz --remote`. Deploy the API with `npx wrangler@4 deploy`. Test first with a separate database and fictitious students.
4. Set `VITE_CLASSROOM_API` in GitHub Settings → Secrets and variables → Actions → Variables to the public HTTPS Worker URL. Never put a token into a Vite variable. Re-run Deploy to GitHub Pages. A fork under a different path must update Vite's base and the router basename.
5. Check join, refresh, submit and teacher release with two browsers before sharing. The production service worker caches the app after the first successful online load. Start online. Keep the browser data intact for offline reload. A submitted result requires a server acknowledgement.

Read the [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) and [database limits](https://developers.cloudflare.com/d1/platform/limits/). A free account can run out of requests, CPU, writes or storage. A quota error may interrupt exams. Check usage before running a class. The local simulation does not establish hosted capacity.

## Data and limits

- Name and roll number identify submissions but do not verify identity. Anyone with a private admin link controls its quiz. Keep recovery keys, result codes and admin links private. Use separate browser profiles on shared devices, forget saved access and clear browser history when finished.
- The production API accepts anonymous publishing. Evaluate access controls, rate limits and your retention needs before opening it to a large audience. It is designed for classroom practice. Avoid high-stakes use.
- Published content, settings, answers and hashed access tokens stay in the operator's database. Each quiz contains a fixed question snapshot. Answers use an attempt revision to handle resends. Late offline changes are stored separately until reviewed. All questions have equal weight.
- To retire a quiz, the database operator can delete the corresponding quizzes row after confirming the ID and taking a private backup. Related batches and attempts cascade. For local backup and restore, stop the API, copy the SQLite file to a private location and set QUIZ_DB to a restored copy. Do not check data files into Git.
- To roll back a release, redeploy the last compatible API and frontend and retain the database. Never roll back the database over new submissions without reviewing the difference.

## Contributing

Run `npm run lint`, `npm run check`, `npm test`, `node --test tests/classroom.mjs` and `npm run build`. Tests use fake data and an isolated SQLite database. Include a regression test for changed behaviour. Keep real classroom records, admin links and secrets out of issues and pull requests.

Created by [Amresh Singh](https://github.com/Ak-cybe).
