# EASE

EASE is a web-based academic evaluation scheduling and monitoring platform for the Computer Engineering Department of Batangas State University–The National Engineering University, Alangilan Campus. It uses Python, JSON, and custom data structures.

## Run locally

Set the initial administrator credentials before the first run. Use a unique password with at least 12 characters:

```powershell
$env:EASE_ADMIN_EMAIL = "admin@example.com"
$env:EASE_ADMIN_PASSWORD = "<your-unique-password>"
python server.py
```

Open `http://127.0.0.1:8000`. The first run creates an empty database with this administrator. The local database at `data/ease_db.json` is intentionally excluded from Git; never publish live account data.

## Deploy to Render

The included `render.yaml` configures a free Python web service in Singapore. In Render, create a Blueprint from this repository and set `EASE_ADMIN_EMAIL` and `EASE_ADMIN_PASSWORD` as secret environment values when prompted. The initial administrator is created only when the database file does not exist. The free service uses ephemeral storage: accounts, appointments, and other database changes may be lost after a restart or redeploy. Use persistent storage before relying on this for real users.

## Features

- Student registration with administrator-approved school emails
- Adviser availability and appointment scheduling
- Evaluation status, notifications, and QR lookup
- Administrator tools for users, rosters, and evaluation periods
- Search, sorting, trees, queues, heaps, and scheduling algorithms in `dsa/`
