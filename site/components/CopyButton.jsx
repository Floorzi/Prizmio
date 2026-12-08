"use client";
import { useState } from "react";

// Says "Copied" for a moment, then goes back.
export default function CopyButton({ value }) {
  const [state, setState] = useState("Copy");
  const go = () => (navigator.clipboard ? navigator.clipboard.writeText(value) : Promise.reject()).then(() => { setState("Copied"); setTimeout(() => setState("Copy"), 1300); }).catch(() => setState("Select to copy"));
  return <button type="button" className={"copy" + (state === "Copied" ? " ok" : "")} onClick={go} aria-label={`Copy ${value}`}>{state}</button>;
}
