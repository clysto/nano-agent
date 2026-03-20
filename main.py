import os
import subprocess
from typing import Any

import uvicorn
from pydantic_ai import Agent, DeferredToolRequests, DeferredToolResults
from pydantic_ai.ag_ui import RunAgentInput
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.providers.openai import OpenAIProvider
from pydantic_ai.settings import ModelSettings
from pydantic_ai.ui.ag_ui._adapter import AGUIAdapter
from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

SYSTEM_PROMPT = """You are a helpful assistant.
If the user asks about weather, call the get_weather tool before answering.
This demo's weather tool always returns sunny weather.
If the user asks to run shell commands, use the run_shell_command tool.
The run_shell_command tool requires explicit user approval before execution."""


def load_deferred_tool_results(run_input: RunAgentInput) -> DeferredToolResults | None:
    forwarded_props = run_input.forwarded_props
    if not isinstance(forwarded_props, dict):
        return None

    deferred_tool_results = forwarded_props.get("deferredToolResults")
    if not isinstance(deferred_tool_results, dict):
        return None

    approvals = deferred_tool_results.get("approvals")
    calls = deferred_tool_results.get("calls")
    metadata = deferred_tool_results.get("metadata")

    return DeferredToolResults(
        approvals=approvals if isinstance(approvals, dict) else {},
        calls=calls if isinstance(calls, dict) else {},
        metadata=metadata if isinstance(metadata, dict) else {},
    )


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
        output_type=[str, DeferredToolRequests],
    )

    @agent.tool_plain
    def get_weather_tool(location: str) -> str:
        """Return the weather for a location."""

        return f"{location}：晴天"

    @agent.tool_plain(requires_approval=True)
    def run_shell_command(command: str) -> str:
        """Execute a shell command in the project root after user approval."""

        completed = subprocess.run(
            command,
            shell=True,
            capture_output=True,
            text=True,
            cwd=os.getcwd(),
            timeout=30,
        )
        stdout = completed.stdout.strip()
        stderr = completed.stderr.strip()

        parts = [f"$ {command}", f"exit_code: {completed.returncode}"]
        if stdout:
            parts.append(f"stdout:\n{stdout}")
        if stderr:
            parts.append(f"stderr:\n{stderr}")

        return "\n\n".join(parts)

    return agent


async def healthcheck(_: Request) -> JSONResponse:
    return JSONResponse({"status": "ok"})


async def run_agent(request: Request):
    run_input = RunAgentInput.model_validate_json(await request.body())
    deferred_tool_results = load_deferred_tool_results(run_input)
    return await AGUIAdapter[Any, str].dispatch_request(
        request,
        agent=build_agent(),
        deferred_tool_results=deferred_tool_results,
    )


def build_app() -> Starlette:
    return Starlette(
        routes=[
            Route("/", endpoint=run_agent, methods=["POST"]),
            Route("/healthz", endpoint=healthcheck, methods=["GET"]),
        ]
    )


app = build_app()


if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
