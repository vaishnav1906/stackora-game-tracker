import { useEffect, useState } from "react";

export function useOrientation(): "portrait" | "landscape" {
  const get = () =>
    typeof window !== "undefined" && window.matchMedia("(orientation: landscape)").matches
      ? "landscape"
      : "portrait";

  const [o, setO] = useState<"portrait" | "landscape">(get);

  useEffect(() => {
    const mq = window.matchMedia("(orientation: landscape)");
    const onChange = () => setO(mq.matches ? "landscape" : "portrait");
    mq.addEventListener("change", onChange);
    window.addEventListener("resize", onChange);
    return () => {
      mq.removeEventListener("change", onChange);
      window.removeEventListener("resize", onChange);
    };
  }, []);

  return o;
}
