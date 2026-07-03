from fastapi import APIRouter, HTTPException, Header
import sqlite3
import os
import hashlib
import uuid
import datetime
from typing import Optional

DB_PATH = os.path.join(os.path.dirname(__file__), "auth.db")

def get_conn():
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_conn()
    cur = conn.cursor()
    cur.execute('''
    CREATE TABLE IF NOT EXISTS companies (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        company TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
    )''')
    cur.execute('''
    CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        company_id INTEGER,
        created_at TEXT NOT NULL,
        FOREIGN KEY(company_id) REFERENCES companies(id)
    )''')
    conn.commit()
    conn.close()

init_db()

router = APIRouter()

# Simple PBKDF2 password hashing without external deps
def hash_password(password: str) -> str:
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), salt, 100000)
    return salt.hex() + ':' + dk.hex()

def verify_password(stored: str, provided: str) -> bool:
    try:
        salt_hex, key_hex = stored.split(':')
        salt = bytes.fromhex(salt_hex)
        dk = hashlib.pbkdf2_hmac('sha256', provided.encode('utf-8'), salt, 100000)
        return dk.hex() == key_hex
    except Exception:
        return False

@router.post('/signup')
async def signup(payload: dict):
    company = payload.get('company')
    email = payload.get('email')
    password = payload.get('password')
    if not company or not email or not password:
        raise HTTPException(status_code=400, detail='company, email and password required')
    conn = get_conn()
    cur = conn.cursor()
    cur.execute('SELECT id FROM companies WHERE email = ?', (email,))
    if cur.fetchone():
        conn.close()
        raise HTTPException(status_code=400, detail='email already registered')
    pwd_hash = hash_password(password)
    now = datetime.datetime.utcnow().isoformat()
    cur.execute('INSERT INTO companies (company, email, password_hash, created_at) VALUES (?, ?, ?, ?)', (company, email, pwd_hash, now))
    conn.commit()
    company_id = cur.lastrowid
    conn.close()
    return {'status': 'ok', 'company_id': company_id}

@router.post('/login')
async def login(payload: dict):
    email = payload.get('email')
    password = payload.get('password')
    if not email or not password:
        raise HTTPException(status_code=400, detail='email and password required')
    conn = get_conn()
    cur = conn.cursor()
    cur.execute('SELECT id, password_hash, company FROM companies WHERE email = ?', (email,))
    row = cur.fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=401, detail='invalid credentials')
    if not verify_password(row['password_hash'], password):
        conn.close()
        raise HTTPException(status_code=401, detail='invalid credentials')
    token = uuid.uuid4().hex
    now = datetime.datetime.utcnow().isoformat()
    cur.execute('INSERT INTO sessions (token, company_id, created_at) VALUES (?, ?, ?)', (token, row['id'], now))
    conn.commit()
    conn.close()
    return {'status': 'ok', 'token': token, 'company': row['company']}

@router.get('/me')
async def me(authorization: Optional[str] = Header(None)):
    if not authorization:
        raise HTTPException(status_code=401, detail='Authorization header required')
    if not authorization.lower().startswith('bearer '):
        raise HTTPException(status_code=401, detail='Invalid auth header')
    token = authorization.split(' ', 1)[1]
    conn = get_conn()
    cur = conn.cursor()
    cur.execute('SELECT s.token, s.created_at, c.id as company_id, c.company, c.email FROM sessions s JOIN companies c ON s.company_id = c.id WHERE s.token = ?', (token,))
    row = cur.fetchone()
    conn.close()
    if not row:
        raise HTTPException(status_code=401, detail='invalid token')
    return {'company_id': row['company_id'], 'company': row['company'], 'email': row['email']}
