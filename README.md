# SkillProof

🇵🇱 **Polski** · 🇬🇧 [English](#english)

Platforma dla działów HR i agencji rekrutacyjnych do weryfikacji kandydatów: test pisemny
na czas + odpowiedzi wideo, wykrywanie oszustw, sprawdzenie „żywej osoby” (liveness)
i lokalny model AI (Ollama) do generowania i oceny pytań.

## Stos
Django 5 + DRF + SimpleJWT · Celery + Redis · PostgreSQL · MinIO · Ollama · Vite + React

## Uruchomienie
```bash
cp .env.example .env
docker-compose up --build
```
Frontend: http://localhost:5173 · API: http://localhost:8000/api/

## Testy
```bash
cd backend && pip install -r requirements-dev.txt && pytest
```

Dokumentacja: [docs/ERD.md](docs/ERD.md), [docs/SPRINT_1.md](docs/SPRINT_1.md)

---

## English

A platform for HR teams and recruitment agencies to verify candidates. Candidates take a timed
written test and record video answers. The platform detects cheating, checks that a live person
is answering, and uses a local AI model (Ollama) to generate and grade questions.

## Stack
Django 5 + DRF + SimpleJWT · Celery + Redis · PostgreSQL · MinIO · Ollama · Vite + React

## Running
```bash
cp .env.example .env
docker-compose up --build
```
Frontend: http://localhost:5173 · API: http://localhost:8000/api/

## Tests
```bash
cd backend && pip install -r requirements-dev.txt && pytest
```

Docs: [docs/ERD.md](docs/ERD.md), [docs/SPRINT_1.md](docs/SPRINT_1.md)
