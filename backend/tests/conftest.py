import os
import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
# Tests must never spend real API money.
os.environ["AI_PROVIDER"] = "mock"
os.environ["DEEPSEEK_API_KEY"] = ""
os.environ["OPENAI_API_KEY"] = ""


@pytest.fixture()
def temp_db(tmp_path):
    from app import database
    from app.config import get_settings

    get_settings.cache_clear()
    url = "sqlite:///" + (tmp_path / "test.db").as_posix()
    database.configure(url)
    database.init_db()
    yield url
    database.get_engine().dispose()
