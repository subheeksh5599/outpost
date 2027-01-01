import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/nunito";
import "@fontsource-variable/geist-mono";
import "./index.css";
import App from "./App";

const AppRoot = lazy(() => import("./app/AppRoot"));
const isApp = location.pathname === "/app" || location.pathname.startsWith("/app/");
if (isApp) document.title = "OutPost app · Base Sepolia";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isApp ? (
      <Suspense fallback={null}>
        <AppRoot />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
);
