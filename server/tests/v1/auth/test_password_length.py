import pytest
from pydantic import ValidationError

from v1.auth.router import LoginReq, RegisterReq


@pytest.mark.parametrize("length", [8, 16])
def test_login_accepts_boundaries(length: int) -> None:
    LoginReq(log_id="teacher01", password="x" * length)


@pytest.mark.parametrize("length", [6, 7, 17])
def test_login_rejects_invalid_length(length: int) -> None:
    with pytest.raises(ValidationError) as exc:
        LoginReq(log_id="teacher01", password="x" * length)
    assert exc.value.errors()[0]["loc"] == ("password",)


@pytest.mark.parametrize("length", [8, 16])
def test_registration_accepts_boundaries(length: int) -> None:
    RegisterReq(log_id="student01", password="x" * length, role=1)


@pytest.mark.parametrize("length", [6, 7, 17])
def test_registration_rejects_invalid_length(length: int) -> None:
    with pytest.raises(ValidationError) as exc:
        RegisterReq(log_id="student01", password="x" * length, role=1)
    assert exc.value.errors()[0]["loc"] == ("password",)
