import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { SpikeApp } from "./spike/SpikeApp";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SpikeApp />
  </StrictMode>,
);
