import os
from functools import lru_cache

from langchain_openai import ChatOpenAI


def configured() -> bool:
    return all(os.getenv(name, "").strip() for name in ("OPENAI_MODEL", "OPENAI_BASE_URL", "OPENAI_API_KEY"))


@lru_cache(maxsize=1)
def model() -> ChatOpenAI:
    if not configured():
        raise ValueError("Missing model configuration")
    effort = os.getenv("OPENAI_REASONING_EFFORT", "").strip() or None
    return ChatOpenAI(
        model=os.environ["OPENAI_MODEL"].strip(), base_url=os.environ["OPENAI_BASE_URL"].strip(),
        reasoning_effort=effort,
        # Reasoning tokens share the completion budget with the answer.
        max_completion_tokens=4096 if effort else 768,
        timeout=20, max_retries=0,
    )
