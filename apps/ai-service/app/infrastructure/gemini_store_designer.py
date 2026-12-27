from google import genai
from google.genai import errors, types

from app.application.ports import DesignReply, DesignUnavailable


class GeminiStoreDesigner:
    def __init__(self, api_key: str, model: str) -> None:
        # Chỉ dịch vụ quyết định thử lại để đếm đúng số yêu cầu.
        options = types.HttpOptions(retry_options=types.HttpRetryOptions(attempts=1))
        self._client = genai.Client(api_key=api_key, http_options=options)
        self.name = model

    async def generate(self, instructions: str, data: str, max_output_tokens: int) -> DesignReply:
        try:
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
        except errors.ServerError as error:
            if error.code == 503:
                raise DesignUnavailable from error
            raise
        # Gemini 3.5 Flash-Lite không nhận thinking_budget. Tính cả token suy nghĩ nếu có.
        used = response.usage_metadata
        return DesignReply(
            response.text or "",
            used.prompt_token_count if used else None,
            (used.candidates_token_count or 0) + (used.thoughts_token_count or 0) if used else None,
        )
