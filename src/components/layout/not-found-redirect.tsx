import { Navigate } from "@tanstack/react-router";

function NotFoundRedirect() {
  return <Navigate to="/" replace />;
}

export { NotFoundRedirect };
