# Foundix LMS – Going live on Hostinger

The LMS will run at **https://lms.foundixacademy.com**. Your main website at foundixacademy.com stays on Netlify and is not touched.

What you upload is one small zip (under 1 MB). It holds the Node.js server and the website together. When the app starts the first time, it builds the database tables and creates your admin login and the 10 courses by itself, so you don't need a terminal.

Hostinger's screens change from time to time. If a button has a slightly different name than written here, look for the closest match. If you get stuck, ask Hostinger's chat assistant ("Ask Agent") using the exact words from the step.

---

## Before you start

| You need | Where it comes from |
|---|---|
| Hostinger **Unlimited** (or Cloud) plan | Buy in hPanel. Single and Premium can't run Node.js apps. Ask the chat first: *"Does my plan support Node.js web apps?"* |
| The upload package `deploy\foundix-lms-hostinger.zip` | Already built on your computer. To rebuild it after changes, see "Updating the LMS later" below. |
| Your private settings file `deploy\production.env` | Already generated on your computer. It holds a secret key and a first admin password. Keep it private and never email it. |

---

## Step 1 – Create the database

1. In **hPanel**, go to **Websites**, open your hosting with **Manage**, then **Databases → Management**.
2. Create a new MySQL database:
   - Database name: `foundix`. Hostinger adds a prefix, so the full name looks like `u123456789_foundix`.
   - Username: `foundix`. The full name again looks like `u123456789_foundix`.
   - Password: click **Generate**, then copy it somewhere safe.
3. Write down the **full** database name, the **full** username, and the password.

## Step 2 – Create the Node.js app

1. In hPanel, go to **Websites → Add website** and choose **Node.js app**. On some accounts it's called *Node.js Apps* or *Web app*.
2. Pick **Upload your website files** and upload **`foundix-lms-hostinger.zip`**.
3. For the domain, choose to use a **subdomain** and type **`lms.foundixacademy.com`**.
4. Build and run settings:

   | Setting | Value |
   |---|---|
   | Node.js version | **22.x** (24.x also works) |
   | Framework / preset | **Express** or **Other** |
   | Root / app directory | the top of the zip (leave it as `/` or `.`) |
   | Install command | `npm install --omit=dev` (or Hostinger's default `npm install`) |
   | Build command | *(leave empty – the website is already built inside the zip)* |
   | Start command / entry file | `npm start` (entry file: `src/server.js`) |

5. Open **Environment variables** (sometimes under *Settings* or *Advanced*). Add every line from your private **`deploy\production.env`** file, one variable per row. Then change these four values:

   | Variable | Put in |
   |---|---|
   | `DB_NAME` | the full database name from Step 1 (e.g. `u123456789_foundix`) |
   | `DB_USER` | the full database username from Step 1 |
   | `DB_PASSWORD` | the database password from Step 1 |
   | `CORS_ORIGINS` | `https://lms.foundixacademy.com` (already filled in) |

   The template without secrets is `deploy\HOSTINGER-SETTINGS.txt`, which explains each line.

6. Click **Deploy**. Hostinger installs the packages and starts the app. That takes 1–3 minutes.

> **What happens on the first start:** the app creates all database tables, the built-in user levels (Administrator, Trainer, Student, Accounts, Front office), your admin login from `ADMIN_USERNAME` / `ADMIN_PASSWORD`, and the 10 courses with their 12-week syllabi.

## Step 3 – Point lms.foundixacademy.com to Hostinger

Your domain is registered at Hostinger, but your main website is on Netlify. Where you add the address record depends on which company manages your domain's DNS:

1. In hPanel go to **Domains → foundixacademy.com → DNS / Nameservers**.
2. **If the nameservers are Hostinger's** (`ns1.dns-parking.com` / `ns2.dns-parking.com`):
   - hPanel usually adds the `lms` record by itself when you create the app in Step 2. Check **DNS records** for an `A` record named `lms`.
   - If there isn't one, add it: **Type** `A`, **Name** `lms`, **Points to** your hosting's IP address (shown in hPanel under *Hosting → Details*).
3. **If the nameservers are Netlify's** (they look like `dns1.p0x.nsone.net`):
   - Log in to **Netlify → Domains → foundixacademy.com → DNS settings**.
   - Add a record: **Type** `A`, **Name** `lms`, **Value** your Hostinger hosting IP.
   - Don't change any existing records; your main website keeps working.
4. Wait 5–30 minutes. Sometimes it takes up to a few hours.
5. In hPanel, open **SSL** for `lms.foundixacademy.com` and install the **free SSL** certificate (often automatic). The site must open as **https://**, because sign-in cookies only work over https in production.

## Step 4 – First sign-in and clean-up

1. Open **https://lms.foundixacademy.com**. You should see the Foundix sign-in page with the quotes and your 10 programmes.
2. Sign in as `admin` with the `ADMIN_PASSWORD` from your `production.env`.
3. Go to **Settings → Password** and set your own password.
4. Back in hPanel **Environment variables**:
   - **Delete `ADMIN_PASSWORD`**. It's only needed once.
   - Set `AUTO_SEED_COURSES` to `false`. It would never overwrite your edits anyway, but it isn't needed any more.
   - Keep `AUTO_MIGRATE=true`. Future updates use it to upgrade the database safely.
   - Restart the app.
5. In the LMS, set up the academy:
   - **Settings → Academy details:** address, phone, GSTIN, receipt footer, certificate signatory. These are printed on receipts and certificates.
   - **Courses:** set the real **fee** for each course.
   - **Trainers & staff:** add trainers and office staff, then use **Create login** on each row.
   - **Batches:** create your batches with the Google Meet link and timetable. Class days are created automatically.
   - **Students:** add students, **Enroll** them in a batch, then **Create login** for each.

> Don't load demo data on the live server. The demo script refuses to run in production anyway.

---

## Daily maintenance and backups

- **Daily maintenance runs inside the app.** It fills the next 30 days of classes, moves batches to Active or Completed by their dates, and clears expired sign-ins. You don't need a cron job.
  - *Optional:* if Hostinger puts the app to sleep when idle, you can also add a daily cron job in **hPanel → Advanced → Cron Jobs**: `cd <your app folder> && npm run job:daily`.
- **Backups:**
  - The Unlimited plan includes automatic daily backups (**hPanel → Files → Backups**).
  - Once a month, also download your own copies:
    - **Database:** **hPanel → Databases → phpMyAdmin → select the database → Export → Go**. This saves a `.sql` file.
    - **Uploaded files:** download the **`foundix-uploads`** folder with **File Manager**. It's next to the app folder and holds study materials, assignment files and profile pictures.
- **Restore:** in phpMyAdmin, select the empty database, choose **Import**, and pick the `.sql` file. Put the `foundix-uploads` folder back in the same place.

## Updating the LMS later

1. On your computer, run:
   ```powershell
   cd C:\Users\maddy\Downloads\lms-app\lms-app
   powershell -ExecutionPolicy Bypass -File deploy\make-package.ps1
   ```
2. Upload the new `deploy\foundix-lms-hostinger.zip` to the same Node.js app in hPanel and **Redeploy**.
3. Your data is safe. The database isn't touched, uploaded files live outside the app folder, and any new database changes are applied automatically (`AUTO_MIGRATE=true`).

## If something goes wrong

| What you see | What to check |
|---|---|
| "Cannot reach the server" on the sign-in page | The app isn't running. hPanel → your Node.js app → **Logs**, then **Restart**. |
| Logs say *Database setup failed* / *Access denied* | `DB_NAME`, `DB_USER`, `DB_PASSWORD` must be the **full** prefixed names from Step 1. `DB_HOST` stays `localhost`. |
| Logs say *Invalid configuration … JWT_ACCESS_SECRET* | The secret is missing or too short. Copy it again from `production.env`. |
| Sign-in works but you're signed out on every refresh | The site must open as **https://** with SSL installed, and `COOKIE_SECURE=true`. |
| *No administrator exists yet* in the logs | `ADMIN_USERNAME` / `ADMIN_PASSWORD` were missing on the first start. Add them and restart. |
| A file upload fails | The file is over `MAX_UPLOAD_MB` (25 MB) or a blocked type. For uploads to work, the app must be able to create the `foundix-uploads` folder (check the logs). |
| `lms.foundixacademy.com` doesn't open | DNS (Step 3) can take up to a few hours. Check the `lms` A record points to the hosting IP. |

---

## Running it on your own computer (for development)

Open two PowerShell windows:

```powershell
# window 1 - the server (API) on http://localhost:8002
cd C:\Users\maddy\Downloads\lms-app\lms-app\backend
npm.cmd run dev

# window 2 - the website on http://localhost:5174
cd C:\Users\maddy\Downloads\lms-app\lms-app\frontend
npm.cmd run dev
```

Useful commands (run in the `backend` folder):

| Command | What it does |
|---|---|
| `npm.cmd run db:seed-demo` | Loads the demo academy (4 trainers, 7 students, a week of classes). Demo logins use `firstname@12345` (e.g. `ravi@12345`). |
| `npm.cmd run db:remove-demo` | Removes every demo record again. |
| `npm.cmd run db:seed-courses` | Reloads the 10 course syllabi from `src/database/seeds/courses/`. |
| `npm.cmd test` | Runs the 49 server tests. |

From the `frontend` folder, `npm.cmd run test:e2e` runs the 15 browser tests in Edge against the production build.
