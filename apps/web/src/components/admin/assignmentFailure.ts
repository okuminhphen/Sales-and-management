import { apiMessage } from "../../utils/apiMessage";
import { isAxiosError } from "axios";

export const assignmentFailure = (failure: unknown): string => {
  if (!isAxiosError<{ EM?: string }>(failure)) return failure instanceof Error ? failure.message : "Không thể cập nhật phân công.";
  const reason = failure.response?.data?.EM;
  return assignmentMessage(reason, failure.response?.status);
};

export const assignmentMessage = (reason?: string, status?: number): string =>
  apiMessage(reason, "Không thể cập nhật. Hãy kiểm tra quyền và tải lại dữ liệu.", status);
