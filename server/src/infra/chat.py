import os
from functools import lru_cache

from langchain_openai import ChatOpenAI


def configured() -> bool:
    return all(os.getenv(name, "").strip() for name in ("OPENAI_MODEL", "OPENAI_BASE_URL", "OPENAI_API_KEY"))


@lru_cache(maxsize=1)
def model() -> ChatOpenAI:
    if not configured():
        raise ValueError("Missing model configuration")
    return ChatOpenAI(
        model=os.environ["OPENAI_MODEL"].strip(), base_url=os.environ["OPENAI_BASE_URL"].strip(),
        timeout=20, max_retries=0, max_tokens=768,
    )
