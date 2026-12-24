import { ConvexProvider, ConvexReactClient } from "convex/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/big-shoulders-display/latin-800";
import "@fontsource/big-shoulders-display/latin-900";
import "@fontsource/courier-prime/latin-400";
import "@fontsource/courier-prime/latin-700";
import "./styles.css";
import { App } from "./App";
import { report } from "./monitoring";

const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL as string);
window.addEventListener("unhandledrejection", () => report("app unhandled rejection"));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ConvexProvider client={convex}>
      <App />
    </ConvexProvider>
  </StrictMode>,
);
