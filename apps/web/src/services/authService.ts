import axios from "../middlewares/axiosConfig";
import type { AdminSession, GoogleAccessTokenCredential } from "../types/auth";
import type { ApiEnvelope } from "../types/http";
import { parseV2BackofficeSession } from "./identity-v2.contract";

const loginWithGoogle = (credential: GoogleAccessTokenCredential) => {
  return axios.post("/auth/google", { credential });
};

export interface ChallengeResponseData {
  challengeId: string;
  expiresInSeconds: number;
  resendAfterSeconds: number;
}

export interface VerifyResponseData {
  verificationToken?: string;
  expiresInSeconds?: number;
  attemptsRemaining?: number;
}

const createEmailVerificationChallenge = (email: string, recaptchaToken?: string) => {
  return axios.post<ApiEnvelope<ChallengeResponseData>>(
    "/auth/email-verification/challenges",
    recaptchaToken ? { email, recaptchaToken } : { email }
  );
};

const verifyEmailChallenge = (challengeId: string, otp: string) => {
  return axios.post<ApiEnvelope<VerifyResponseData>>(
    `/auth/email-verification/challenges/${challengeId}/verify`,
    { otp }
  );
};

const sendOTP = (email: string) => {
  return createEmailVerificationChallenge(email);
};

const verifyOTP = (otp: string, challengeId: string) => {
  return verifyEmailChallenge(challengeId, otp);
};

const loginAdmin = async (username: string, password: string) => {
  const response = await axios.post<ApiEnvelope<unknown>>("/admin/login", {
    username,
    password,
  });
  if (+response.data.EC !== 0) return response as typeof response & { data: ApiEnvelope<AdminSession> };
  const session = parseV2BackofficeSession(response.data.DT);
  if (!session) throw new TypeError("Invalid backoffice session response");
  return { ...response, data: { ...response.data, DT: session } };
};
export {
  loginWithGoogle,
  verifyOTP,
  sendOTP,
  loginAdmin,
  createEmailVerificationChallenge,
  verifyEmailChallenge,
};
