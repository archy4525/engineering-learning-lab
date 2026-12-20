from __future__ import annotations

from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Iterator

from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import get_settings


class Base(DeclarativeBase):
    pass


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


_engine: Engine | None = None
_SessionLocal: sessionmaker | None = None


def _make_engine(url: str) -> Engine:
    eng = create_engine(url, connect_args={"check_same_thread": False, "timeout": 30}, future=True)

    @event.listens_for(eng, "connect")
    def _pragmas(dbapi_conn, _rec):  # noqa: ANN001
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA journal_mode=WAL")
        cur.execute("PRAGMA foreign_keys=ON")
        cur.execute("PRAGMA busy_timeout=30000")
        cur.close()

    return eng


def configure(url: str | None = None) -> Engine:
    """(Re)configure the global engine. Tests call this with a temporary database."""
    global _engine, _SessionLocal
    if _engine is not None:
        _engine.dispose()
    _engine = _make_engine(url or get_settings().resolved_database_url)
    _SessionLocal = sessionmaker(bind=_engine, expire_on_commit=False, future=True)
    return _engine


def get_engine() -> Engine:
    if _engine is None:
        configure()
    assert _engine is not None
    return _engine


def SessionLocal() -> Session:  # noqa: N802
    if _SessionLocal is None:
        configure()
    assert _SessionLocal is not None
    return _SessionLocal()


def get_db() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@contextmanager
def session_scope() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


# ---------------------------------------------------------------------------
# Schema migrations: each entry is (version, description, list of SQL statements
# or a callable(conn)). create_all() builds new tables; migrations alter old ones.
# ---------------------------------------------------------------------------
MIGRATIONS: list[tuple[int, str, list[str]]] = [
    (1, "initial schema (create_all)", []),
]


def init_db() -> int:
    from . import models  # noqa: F401  (register tables)
    from .models import engineering as _eng_models  # noqa: F401  (register Engineering Lab tables)

    eng = get_engine()
    Base.metadata.create_all(eng)
    with eng.begin() as conn:
        conn.execute(text(
            "CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, description TEXT, applied_at TEXT)"
        ))
        applied = {r[0] for r in conn.execute(text("SELECT version FROM schema_migrations"))}
        for version, desc, stmts in MIGRATIONS:
            if version in applied:
                continue
            for s in stmts:
                conn.execute(text(s))
            conn.execute(
                text("INSERT INTO schema_migrations(version, description, applied_at) VALUES (:v,:d,:t)"),
                {"v": version, "d": desc, "t": utcnow().isoformat()},
            )
    return max(v for v, _, _ in MIGRATIONS)
