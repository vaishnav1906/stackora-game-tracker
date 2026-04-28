import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { testSupabaseConnection } from "@/services/roomService";

if (import.meta.env.DEV) {
  (window as Window & { testSupabaseConnection?: typeof testSupabaseConnection }).testSupabaseConnection =
    testSupabaseConnection;
}

createRoot(document.getElementById("root")!).render(<App />);
