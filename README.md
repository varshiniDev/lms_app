# LMS - ready for an education / training institute

Dashboard, Students (Excel import), Instructors, Courses with a **tree-structured syllabus**, Batches (**online with Google Meet / offline**), Enrollment, Class schedule, **Attendance in batch cards with end-of-class syllabus closure and daily class notes**, Syllabus progress, Class notes, Assignments, Assessments (auto-grade), **Student progress monitoring**, Study materials, Fees & payments, Certificates (PDF), Announcements, reports. Three kinds of login: **Admin, Trainer (staff) and Student**.

Backend: **Django + Django REST Framework + JWT**. Frontend: **React + Vite + Tailwind**, one component per screen.
**No demo data** - the database starts empty; everything you see comes from the database.
This project is fully independent (own database, own login). It does not need any other system.

## 1. Backend (port 8002)
    cd backend
    python -m venv venv
    venv\Scripts\activate            (Mac/Linux: source venv/bin/activate)
    pip install -r requirements.txt
    copy .env.example .env            (Mac/Linux: cp .env.example .env)
    python manage.py migrate          (creates all tables AND the first administrator)
    python manage.py runserver 8002

First administrator (from `.env`): **VarshiniShan / VarshiniShan**. Change `ADMIN_PASSWORD` in `.env` before the first `migrate`, or change the password later on the Users screen.

## 2. Frontend (port 5174)
    cd frontend
    npm install
    copy .env.example .env            (Mac/Linux: cp .env.example .env)
    npm run dev                       -> http://localhost:5174

In `frontend/.env` set `VITE_COMPANY_NAME` to your company name and `VITE_API_URL` to the backend address. Replace `frontend/public/logo.svg` with your logo (shown on the login page, sidebar and browser tab).

## 3. Users, user levels and screen access (built into the same app - no separate admin site)
Log in as the administrator, then use the **Admin** menu:
1. **User levels** - create a level (for example *Manager*, *Sales Executive*, *Front Desk*). A matrix lets you choose, for every screen, whether that level can **View / Add / Edit / Delete**. (Add/Edit/Delete automatically include View.)
2. **Users** - create a login (username, password) and assign it a user level. You can disable a login or reset its password at any time.
3. Everyone then sees only the screens their level allows, and buttons (Add / Edit / Delete / Import) appear only if permitted. The same rules are enforced by the API, so typing a URL or calling the API directly is refused (403).
- **Administrator** is a built-in level with full access and cannot be edited or deleted. Nobody can delete or disable their own account.
- Dropdown lists (for example account or course lists) are readable by every login so forms work. Dashboard / Reports access also allows reading the underlying numbers (read-only).
- Screen keys: dashboard, students, staff (Instructors), courses, batches, enrollment, schedule, attendance, assignments, assessments, materials, fees, certificates, announcements, reports.

## 5. Online / offline batches and the "Join class" button
- **Admin -> Batches -> Add Batch**: choose **Online** (paste the Google Meet link) or **Offline** (enter the classroom). Tick the class days and set start and end time.
- For online batches, the student's dashboard shows a green **Join class** button (and a banner on every screen) from **15 minutes before the class starts** until it ends. Trainers get **Start / Join class** the same way. Offline classes show the room instead.
- Extra, rescheduled or cancelled classes go in **Class schedule** (a cancelled class disappears from "today"). The join window is calculated on the server in the `TIME_ZONE` set in `.env` (default Asia/Kolkata).

## 6. Syllabus (tree), closure and class notes
- **Syllabus tree:** Courses -> syllabus icon. Modules (1, 2, 3...) contain topics (1.1, 1.2...) and optional sub-topics (1.1.1). Admin can add, edit, delete, move up/down, and **Paste outline** to load a whole syllabus at once.
- **Full Stack Python with React** (12 modules, 156 topics) is loaded into the database automatically by `python manage.py migrate` as course code `FSPR` (fee is 0 - edit it on the Courses screen). Check the topic titles and edit them if your curriculum differs.
- **To add another course (e.g. Java):** create the course, open its syllabus, click **Paste outline** and paste text like this - lines such as "12 topics" are ignored:

      1. Core Java
      12 topics
      1.1 Introduction to Java
      1.2 JDK, JRE and JVM
      2. Spring Boot
      2.1 REST Controllers

- **Class-day workflow (admin or trainer):** Attendance & class -> click the **batch card** -> (1) mark attendance and **Save**; the syllabus step opens immediately -> (2) tick the topics covered today (the next topic is highlighted) -> (3) write the day's notes and homework -> **Close class**. Topics closed earlier stay locked; the batch progress bar updates.
- **Students** see the same tree on **My syllabus** with the date each topic was closed, a class-by-class log, and the daily **Class notes** and homework.
- **Progress monitoring:** per batch - attendance %, average score, last score, trend, syllabus covered and an "At risk / On track / Excellent" status, with a score-trend chart per student. Students see their own on **My progress**.

## Messages and alerts
Every success and every failure (including server and validation errors) appears as a **centered popup with an OK button**; delete-style confirmations show OK / Cancel. If a save fails, the popup says why and the form stays open so you can fix it.

## Check that data really reaches the database
After adding a record on any screen it must appear in the table on screen AND in the database. To check the database: `python manage.py dbinfo` (shows engine, database name and tables), or in MySQL: `USE <db_name>; SELECT * FROM {P}_<table>;` (for example `lms_student`, `crm_lead`).

## Database
Default is SQLite (no setup). For **MySQL**:
1. Create the database and a user:
       CREATE DATABASE lms_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
       CREATE USER 'lmsuser'@'%' IDENTIFIED BY 'your-password';
       GRANT ALL PRIVILEGES ON lms_db.* TO 'lmsuser'@'%';  FLUSH PRIVILEGES;
2. In `backend/.env`: `DB_ENGINE=mysql`, then remove the `#` from `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT` and fill them in.
3. `python manage.py dbinfo` shows which database Django really uses (it must say mysql and "Connected"), then `python manage.py migrate`.
PostgreSQL works the same way (`DB_ENGINE=postgresql`, `pip install psycopg2-binary`).

## Every screen
Responsive (sidebar becomes a drawer on mobile), full-width content, tables scroll inside their own box with a sticky header, search + sort + pagination (10/25/50/100), and **Download -> PDF / Excel** on every list, report and dashboard (dashboards also Print).

## Folder structure
    backend/
      config/       settings (database, CORS, screen list), urls
      core/         login (JWT), user levels, users, permission checks, shared API helpers
      lms/          models.py  views.py  urls.py  migrations/
    frontend/
      public/logo.svg     <- your logo
      src/config/         brand.js  navigation.js  collections.js (screen -> API endpoint)  constants.js
      src/services/       api.js (JWT + auto refresh)  store.js  exporters.js (PDF/Excel)
      src/components/     common (DataTable, EntityPage, ReportsPage, ImportModal, PermissionMatrix ...)  charts  layout
      src/modules/        auth  dashboard  lms  general (Users, User levels, Settings)

## Add a screen
Backend: model in `lms/models.py`, then in `views.py` add `build_serializer(Model)` + `make_viewset(Model, Serializer, "screenkey")`, register it in `urls.py`, add the key to `SCREENS` in `config/settings.py`, run `makemigrations` + `migrate`.
Frontend: add the endpoint to `collections.js`, create `modules/lms/MyScreen.jsx` with `<EntityPage .../>`, add a route in `App.jsx` and a link (with the same key) in `navigation.js`.

## Going live
`DJANGO_DEBUG=False`, a real `DJANGO_SECRET_KEY`, `ALLOWED_HOSTS`, `CORS_ORIGINS` (your frontend URL), strong `ADMIN_PASSWORD`, MySQL/PostgreSQL, gunicorn + HTTPS for the backend, `npm run build` for the frontend.
Lists load in full and are paginated in the browser (fine for thousands of rows per list).

