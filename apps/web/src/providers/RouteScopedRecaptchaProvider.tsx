import type { PropsWithChildren } from "react";
import { useLocation } from "react-router-dom";
import { RecaptchaProviderBoundary } from "./RecaptchaProviderBoundary";

const customerAuthPaths = new Set(["/login", "/register"]);

export const RouteScopedRecaptchaProvider = ({
  children,
}: PropsWithChildren) => {
  const { pathname } = useLocation();

  if (!customerAuthPaths.has(pathname)) return <>{children}</>;

  return <RecaptchaProviderBoundary>{children}</RecaptchaProviderBoundary>;
};
