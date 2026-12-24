"""Shared pytest fixtures for the Beacon API test suite."""
from __future__ import annotations

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from backend.app.main import app  # noqa: E402


@pytest.fixture(scope="session")
def client():
    """One TestClient for the session so artifacts load once."""
    with TestClient(app) as test_client:
        yield test_client
