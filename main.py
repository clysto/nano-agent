import os
from typing import Any

import uvicorn
from pydantic_ai import Agent
from pydantic_ai.ag_ui import AGUIApp
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.providers.openai import OpenAIProvider
from pydantic_ai.settings import ModelSettings
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

SYSTEM_PROMPT = """You are a helpful assistant.
If the user asks about weather, call the get_weather tool before answering.
This demo's weather tool always returns sunny weather."""


def build_agent() -> Agent[Any, str]:
    provider = OpenAIProvider(
        base_url=os.getenv("OPENAI_BASE_URL"),
        api_key=os.getenv("OPENAI_API_KEY"),
    )

    model = OpenAIChatModel(
        os.getenv("OPENAI_MODEL"),
        provider=provider,
        settings=ModelSettings(
            extra_body={
                "chat_template_kwargs": {
                    "enable_thinking": False,
                }
            }
        ),
    )

    agent = Agent(
        model,
        instructions=SYSTEM_PROMPT,
        output_type=str,
    )

    @agent.tool_plain
    def get_weather_tool(location: str) -> str:
        """Return the weather for a location."""

        return f"{location}：晴天"

    return agent


async def healthcheck(_: Request) -> JSONResponse:
    return JSONResponse({"status": "ok"})


def build_app() -> AGUIApp:
    return AGUIApp(
        build_agent(),
        routes=[Route("/healthz", endpoint=healthcheck, methods=["GET"])],
    )


app = build_app()


if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
