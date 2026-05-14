import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";

// SECTION: React entry point
// Mounts the single-page app into the root element declared in index.html.
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
