from google import genai
from google.genai import types

from app.application.ports import DesignReply


class GeminiStoreDesigner:
    def __init__(self, api_key: str, model: str) -> None:
        self._client = genai.Client(api_key=api_key)
        self.name = model

    async def generate(self, instructions: str, data: str, max_output_tokens: int) -> DesignReply:
        response = await self._client.aio.models.generate_content(
            model=self.name,
            contents=data,
            config=types.GenerateContentConfig(
                system_instruction=instructions,
                response_mime_type="application/json",
                temperature=0.6,
                max_output_tokens=max_output_tokens,
            ),
        )
        # Gemini 3.5 Flash-Lite không nhận thinking_budget. Tính cả token suy nghĩ nếu có.
        used = response.usage_metadata
        return DesignReply(
            response.text or "",
            used.prompt_token_count if used else None,
            (used.candidates_token_count or 0) + (used.thoughts_token_count or 0) if used else None,
        )
