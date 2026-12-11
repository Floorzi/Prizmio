"use client";
import { useEffect } from "react";
import { writeBall } from "../lib/current.js";

// On a color's page: paints the header's Color Sphere button that color.
export default function BallColor({ hex }) {
  useEffect(() => { writeBall(hex); }, [hex]);
  return null;
}
