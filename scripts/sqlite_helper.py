#!/usr/bin/env python3
"""
SQLite CRM helper — upsert contacts and log interactions.
Called by outreach, CRM, and pipeline-update skills.

Part of gtm-agent-os. Database path defaults to ~/.gtm-agent-os/crm/contacts.db
but can be overridden via GTMAGENT_DB_PATH environment variable.

Usage:
  python3 sqlite_helper.py init
  python3 sqlite_helper.py upsert --name "John Doe" --email "john@co.com" --company "Acme" ...
  python3 sqlite_helper.py log --email "john@co.com" --channel "email" --direction "sent" --summary "Email 1 sent"
  python3 sqlite_helper.py query --sql "SELECT * FROM contacts WHERE company = 'Anthropic'"
"""

import argparse
import json
import os
import sqlite3
import sys
from datetime import datetime

# Default DB path — override with GTMAGENT_DB_PATH env var
DB_PATH = os.environ.get(
    "GTMAGENT_DB_PATH",
    os.path.expanduser("~/.gtm-agent-os/crm/contacts.db")
)

SCHEMA = """
CREATE TABLE IF NOT EXISTS contacts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT,
    company TEXT,
    linkedin TEXT,
    designation TEXT,
    contact_type TEXT,
    contact_channel TEXT,
    warmth TEXT,
    last_contact_date TEXT,
    next_followup TEXT,
    followup_action TEXT,
    source TEXT,
    status TEXT,
    notes TEXT,
    notion_crm_id TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS interactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contact_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    channel TEXT,
    direction TEXT,
    summary TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (contact_id) REFERENCES contacts(id)
);

CREATE INDEX IF NOT EXISTS idx_contacts_email ON contacts(email);
CREATE INDEX IF NOT EXISTS idx_contacts_name ON contacts(name);
CREATE INDEX IF NOT EXISTS idx_contacts_company ON contacts(company);
CREATE INDEX IF NOT EXISTS idx_interactions_contact ON interactions(contact_id);
CREATE INDEX IF NOT EXISTS idx_interactions_date ON interactions(date);
"""


def get_conn():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.executescript(SCHEMA)
    return conn


def init_db(_args=None):
    """Initialize the database schema. Safe to run multiple times."""
    conn = get_conn()
    conn.close()
    print(json.dumps({"action": "initialized", "path": DB_PATH}))


def upsert_contact(args):
    conn = get_conn()

    # Check for existing contact by email first, then name+company
    existing = None
    if args.email:
        existing = conn.execute(
            "SELECT * FROM contacts WHERE LOWER(email) = LOWER(?)", (args.email,)
        ).fetchone()

    if not existing and args.name and args.company:
        existing = conn.execute(
            "SELECT * FROM contacts WHERE LOWER(name) = LOWER(?) AND LOWER(company) = LOWER(?)",
            (args.name, args.company),
        ).fetchone()

    if existing:
        # Update non-empty fields
        updates = []
        params = []
        for field in [
            "name", "email", "company", "linkedin", "designation",
            "contact_type", "contact_channel", "warmth", "last_contact_date",
            "next_followup", "followup_action", "source", "status", "notes",
            "notion_crm_id",
        ]:
            val = getattr(args, field, None)
            if val:
                updates.append(f"{field} = ?")
                params.append(val)

        if updates:
            updates.append("updated_at = ?")
            params.append(datetime.now().isoformat())
            params.append(existing["id"])
            conn.execute(
                f"UPDATE contacts SET {', '.join(updates)} WHERE id = ?", params
            )
            conn.commit()
            print(json.dumps({"action": "updated", "id": existing["id"], "name": args.name}))
    else:
        # Insert new
        conn.execute(
            """INSERT INTO contacts (name, email, company, linkedin, designation,
                contact_type, contact_channel, warmth, last_contact_date,
                next_followup, followup_action, source, status, notes, notion_crm_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                args.name or "",
                args.email or "",
                args.company or "",
                args.linkedin or "",
                args.designation or "",
                args.contact_type or "",
                args.contact_channel or "",
                args.warmth or "",
                args.last_contact_date or "",
                args.next_followup or "",
                args.followup_action or "",
                args.source or "",
                args.status or "",
                args.notes or "",
                args.notion_crm_id or "",
            ),
        )
        conn.commit()
        cid = conn.execute("SELECT last_insert_rowid()").fetchone()[0]
        print(json.dumps({"action": "created", "id": cid, "name": args.name}))

    conn.close()


def log_interaction(args):
    conn = get_conn()

    # Find contact
    contact = None
    if args.email:
        contact = conn.execute(
            "SELECT id FROM contacts WHERE LOWER(email) = LOWER(?)", (args.email,)
        ).fetchone()
    if not contact and args.name:
        contact = conn.execute(
            "SELECT id FROM contacts WHERE LOWER(name) = LOWER(?)", (args.name,)
        ).fetchone()

    if not contact:
        print(json.dumps({"error": f"Contact not found: {args.email or args.name}"}))
        conn.close()
        sys.exit(1)

    conn.execute(
        "INSERT INTO interactions (contact_id, date, channel, direction, summary) VALUES (?, ?, ?, ?, ?)",
        (contact["id"], args.date or datetime.now().strftime("%Y-%m-%d"), args.channel or "", args.direction or "", args.summary or ""),
    )

    # Update last_contact_date on contact
    conn.execute(
        "UPDATE contacts SET last_contact_date = ?, updated_at = ? WHERE id = ?",
        (args.date or datetime.now().strftime("%Y-%m-%d"), datetime.now().isoformat(), contact["id"]),
    )

    conn.commit()
    print(json.dumps({"action": "logged", "contact_id": contact["id"]}))
    conn.close()


def run_query(args):
    conn = get_conn()
    try:
        rows = conn.execute(args.sql).fetchall()
        result = [dict(r) for r in rows]
        print(json.dumps(result, indent=2, default=str))
    except Exception as e:
        print(json.dumps({"error": str(e)}))
        sys.exit(1)
    conn.close()


def main():
    parser = argparse.ArgumentParser(description="SQLite CRM helper for gtm-agent-os")
    sub = parser.add_subparsers(dest="command")

    # init
    sub.add_parser("init", help="Initialize the database schema")

    # upsert
    up = sub.add_parser("upsert", help="Create or update a contact")
    up.add_argument("--name")
    up.add_argument("--email")
    up.add_argument("--company")
    up.add_argument("--linkedin")
    up.add_argument("--designation")
    up.add_argument("--contact_type")
    up.add_argument("--contact_channel")
    up.add_argument("--warmth")
    up.add_argument("--last_contact_date")
    up.add_argument("--next_followup")
    up.add_argument("--followup_action")
    up.add_argument("--source")
    up.add_argument("--status")
    up.add_argument("--notes")
    up.add_argument("--notion_crm_id")

    # log
    lg = sub.add_parser("log", help="Log an interaction with a contact")
    lg.add_argument("--name")
    lg.add_argument("--email")
    lg.add_argument("--date")
    lg.add_argument("--channel")
    lg.add_argument("--direction")
    lg.add_argument("--summary")

    # query
    q = sub.add_parser("query", help="Run a raw SQL query")
    q.add_argument("--sql", required=True)

    args = parser.parse_args()

    if args.command == "init":
        init_db(args)
    elif args.command == "upsert":
        upsert_contact(args)
    elif args.command == "log":
        log_interaction(args)
    elif args.command == "query":
        run_query(args)
    else:
        parser.print_help()


if __name__ == "__main__":
    main()
