from pydantic_ai import Agent
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.providers.openai import OpenAIProvider
from pydantic_ai.settings import ModelSettings
from pydantic_ai.tools import DeferredToolRequests, DeferredToolResults, ToolDenied

agent = Agent(
    OpenAIChatModel(
        "qwen3-5_9b",
        provider=OpenAIProvider(base_url="http://210.45.71.116:5005/v1"),
        settings=ModelSettings(
            extra_body={
                "chat_template_kwargs": {
                    "enable_thinking": False,
                }
            },
        ),
    ),
    instructions="You are a helpful coding assistant.",
    output_type=[str, DeferredToolRequests],
)
