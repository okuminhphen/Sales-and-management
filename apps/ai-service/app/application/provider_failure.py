"""Only structured, non-sensitive provider diagnostics may reach application logs."""

_PROVIDER_STATUSES = {
    "CANCELLED", "UNKNOWN", "INVALID_ARGUMENT", "DEADLINE_EXCEEDED", "NOT_FOUND",
    "ALREADY_EXISTS", "PERMISSION_DENIED", "RESOURCE_EXHAUSTED", "FAILED_PRECONDITION",
    "ABORTED", "OUT_OF_RANGE", "UNIMPLEMENTED", "INTERNAL", "UNAVAILABLE", "DATA_LOSS",
    "UNAUTHENTICATED",
}


def provider_failure(error: Exception) -> dict[str, str | int]:
    fields: dict[str, str | int] = {"error_type": type(error).__name__}
    # Read stored fields only. Do not serialize exceptions, response bodies or free text.
    attributes = vars(error)
    code = attributes.get("code", attributes.get("status_code"))
    status = attributes.get("status")
    if isinstance(code, int) and 100 <= code <= 599:
        fields["provider_http_code"] = code
    if isinstance(status, str) and status in _PROVIDER_STATUSES:
        fields["provider_status"] = status
    return fields
