# MakeAQuiz

Create multiple-choice quizzes, practise on your own or host a live quiz for up to **50 players including the host**. Teachers can also run tests for separate batches with the optional classroom API. No account is required.

[Open MakeAQuiz](https://ak-cybe.github.io/makeAQuiz-ak/) · [Group Quiz](https://ak-cybe.github.io/makeAQuiz-ak/#group) · [My Quizzes](https://ak-cybe.github.io/makeAQuiz-ak/#my) · [MIT License](LICENSE)

| Choose a mode | How to join | When answers appear | What you need |
| --- | --- | --- | --- |
| Solo practice | Pick a quiz or open a practice link | After each question | A browser |
| Group Quiz | Use a nickname and an eight-character code or invite link | When the round ends for everyone | Internet, WebRTC and an active host tab |
| Classroom test | Open a batch link or enter a batch code, then give your name and roll number | When the teacher releases them | A configured [classroom API](#classroom-setup) |

## Create a quiz

1. Select **Get Started Free → Create Your Own Quiz** or **My Quizzes → Create quiz**.
2. Enter a quiz name and set the timer to 10–120 whole seconds per question.
3. Choose **Paste Text** or **CSV Upload**. Check the question count and preview before choosing **Save Quiz**.
4. Open **My Quizzes → Local copy** to review the answers and explanations or start practising.

### Paste Text

Copy this example into the editor.

```text
Q1. Which number is even?
A. 3
B. 4
C. 5
D. 7
Answer: B
Explanation: Four is divisible by two.

Q2. Which planet is known as the Red Planet?
A) Mars ✓
B) Venus
C) Earth
D) Saturn
💡 Explanation: Iron oxide in the soil gives Mars its reddish color.
```

- Start each question with `Q1.` or `1.` and keep it on one line. Give 2–4 options, each on its own line with a unique letter from A to D.
- Mark one correct choice. Write `Answer: B` after the options or put `✓` or `(correct)` at the end of the correct option.
- Put an optional explanation after the answer. Both `Explanation:` and `💡 Explanation:` work. You can continue on the following lines.
- Leave a blank line between questions. Duplicate question text is removed, ignoring capitalization. If the count looks low, check for repeated questions, missing choices or answer letters that do not match an option.

### Prompt for an AI assistant

Replace `[count]` and `[topic]`, then copy the prompt into your preferred AI assistant. Check the answers before sharing the quiz.

```text
Write [count] unique multiple-choice questions about [topic].
Return only the quiz in plain text, without headings, tables or code fences.
Number the questions Q1., Q2., and so on. Keep each question on one line.
Put four options on separate lines labeled A., B., C. and D.
Make exactly one option correct. Vary the position of the correct option.
After each question's options, write Answer: followed by the correct letter only.
On the next line, write Explanation: followed by one sentence explaining the answer.
Leave one blank line between questions. Do not add a separate answer key.
```

### CSV Upload

Choose **CSV Upload → Template** or start with this example. The upload limit is 5 MiB.

```csv
Question,Option A,Option B,Option C,Option D,Correct Answer,Points
Which number is even?,3,4,5,7,B,1
Which planet is known as the Red Planet?,Mars,Venus,Earth,Saturn,A,1
```

Options A and B are required. C and D are optional. The answer must refer to a filled option. Quote fields containing commas or line breaks. The importer uses the Points value as explanation text. All questions have equal weight. Use **Paste Text** for written explanations.

## Play a live group quiz

**Host**

1. Open [Group Quiz](https://ak-cybe.github.io/makeAQuiz-ak/#group) and choose **Host quiz**. Enter a nickname and pick a quiz or select **Create a new quiz**.
2. Set **Total players (including you)** from 2 to 50. For example, choose 10 for yourself and nine friends. The largest room holds **1 host + 49 guests**.
3. Select **Create group** and share the code or **Copy invite link**. Keep the host tab open and in the foreground.
4. Select **Start quiz** once at least one guest joins. Wait for everyone you invited before starting. New players cannot join mid-quiz.

**Players**

Open the invite link or choose **Join with code**, enter a unique nickname and the group code, then select **Join group**. If you disconnect, rejoin from the same tab while the host is still online.

Your first answer locks. The group sees the solution when everyone connected has answered, time runs out or the host ends the round early. Each correct answer earns one point. The host selects **Next Question** or **See Results**. The final screen shows individual scores, question review and a leaderboard that allows ties.

### Connection help

- Initial connection attempts can retry automatically up to twice. If joining still fails, check the code, confirm the host is in the lobby and try a network that allows WebRTC.
- Refreshing or closing the host tab ends the room. Group scores are temporary. After a guest refresh, earlier explanations may be missing from the final review.
- [PeerJS](https://peerjs.com/client/getting-started) uses public signalling to connect browsers. Room capacity depends on the host device, network and service availability. Share invites with trusted players. Participants can see nicknames and scores, and peer connections can expose network information.

## Share a practice quiz

On a static deployment, open **My Quizzes → Local copy → Create practice link**. Copy the entire link. It includes the questions and answer key. Anyone with the link can read or forward them, and the link cannot be revoked. Keep exam papers and private information out of practice links.

If a link is too long, split the quiz into smaller sets. Messaging apps may truncate long links. With the classroom API connected, teachers can enable and disable a practice link from the dashboard. Solutions are visible immediately in practice mode.

Solo quizzes and progress stay in the browser. **Retry mistakes** lets you practise missed questions without replacing your full quiz score.

## Run locally

Use Node.js 24 and npm. From the repository root, run the following commands.

```sh
npm ci
npm run dev
```

Open [the local app](http://127.0.0.1:8080/makeAQuiz-ak/). Practice and Group Quiz work without a classroom server. Group Quiz still needs internet.

For classroom features, run `npm run api` in a second terminal. Development builds use the Vite proxy at `/api` by default. The API listens on `127.0.0.1:8787` and stores data in the ignored `classroom.sqlite` file. Set `QUIZ_DB` to a new filename for an empty database. If you change `API_PORT`, set it in both terminals before starting either process.

To try the static version without classroom controls, leave `VITE_CLASSROOM_API` unset, run `npm run build` and then `npm run preview`. Use the address printed by Vite.

## Deploy to GitHub Pages

The [deployment workflow](.github/workflows/deploy.yml) runs checks, builds the app and publishes `dist/` on pushes to `main`. In the repository's **Settings → Pages**, choose **GitHub Actions** as the source.

For a fork with a different site path, update `base` in [vite.config.ts](vite.config.ts), `basename` in [src/App.tsx](src/App.tsx) and the icon and site URLs in [index.html](index.html).

GitHub Pages can serve solo practice, local quiz previews, practice links and Group Quiz without a database. **Publish for class**, **Join Test** and classroom **Results** require the API below.

## Classroom setup

For a hosted classroom, deploy the Worker and D1 database separately. Local development can use SQLite instead.

1. Sign in with `npx wrangler@4 login`. Run `npx wrangler@4 d1 create makeaquiz` or use an existing database.
2. Copy [wrangler.example.json](wrangler.example.json) to `wrangler.json`. Set the database name and ID, keep the binding named `DB` and choose a unique Worker name. Set `SITE_ORIGIN` to the frontend origin without its path, for example `https://ak-cybe.github.io`.
3. Run `npx wrangler@4 d1 migrations apply makeaquiz --remote` and then `npx wrangler@4 deploy`. Substitute your database name if different.
4. In GitHub, open **Settings → Secrets and variables → Actions → Variables**. Set `VITE_CLASSROOM_API` to the public HTTPS Worker URL and run **Deploy to GitHub Pages** again. Vite variables are public. Never put a secret in them.
5. Use sample data in two browsers to check joining, resuming, submitting and releasing results before inviting students.

Check [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) and [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) before scheduling a class. Free tiers have quotas. Exhausting a quota may interrupt a test. The project has no automatic paid fallback.

### Run a classroom test

1. **Publish once.** In **My Quizzes**, open a local copy, review it and select **Publish for class**. This creates a separate snapshot of up to 200 questions. Keep the private admin link and recovery key safe. Using **Recover a quiz** replaces the old admin link.
2. **Create batches.** Give each batch a start time and choose **Individual timer**, **Fixed deadline** or **No timer**. Share only the student link or batch code. Check other batches before enabling practice or releasing solutions.
3. **Take the test.** Students enter a name and roll number. They can move between questions, mark items for review and resume in the same browser. Timers keep running during disconnections. Reconnect and wait for a submission receipt before closing the tab.
4. **Review attempts.** Refresh the dashboard to review late offline changes. Each roll number gets one attempt per batch unless the teacher selects **Allow reattempt** while entries are open. **Stop new entries** is reversible. **End test for all** submits saved answers and permanently closes the batch.
5. **Release results.** Set **Score**, **Correct answers** and **Explanations** separately for each batch. Students can return to **Results** in the same browser or use their private result code on another device.

## Privacy and maintenance

- Names and roll numbers do not verify identity. Anyone with an admin link controls that quiz. Keep admin links, recovery keys and result codes private. Use separate browser profiles on shared devices. Clearing browser storage can erase local quizzes and unsynced answers.
- The classroom API allows anonymous publishing. Review access controls, rate limits and retention before a public rollout. Avoid high-stakes exams.
- The operator's database stores published quizzes, batches, attempts and submissions. Late changes stay separate until the teacher reviews them. Back up the database privately. Stop the local API before copying SQLite files and use `QUIZ_DB` to restore a copy.
- Deleting a published quiz row also deletes related batches and attempts. Verify the ID and backup first. When rolling back code, keep the API and frontend compatible and preserve new submissions.

## Contributing

Run the same checks as the deployment workflow.

```sh
npm run lint
npm run check
npm test
node --test tests/classroom.mjs
npm run build
```

Include a regression test for changed behaviour. Keep student records, private links, database files and secrets out of Git, issues and pull requests.

## License and author

[MIT License](LICENSE) · [GitHub profile](https://github.com/Ak-cybe)

©️ by Amresh
