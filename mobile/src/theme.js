// Prizmio design tokens. The interface is neutral so paint is the only color on screen.
import { useColorScheme } from "react-native";

export const LIGHT = { dark: false, bg: "#f3f3f3", panel: "#ffffff", ink: "#0b0b0b", mut: "#686868", line: "#d6d6d6", soft: "#e8e8e8" };
export const DARK = { dark: true, bg: "#141414", panel: "#1e1e1e", ink: "#f3f3f3", mut: "#a6a6a6", line: "#383838", soft: "#262626" };
export const useT = () => (useColorScheme() === "dark" ? DARK : LIGHT);

// Archivo for reading, Archivo Narrow Bold for display.
export const F = { r: "Archivo_400Regular", s: "Archivo_600SemiBold", b: "Archivo_700Bold", d: "ArchivoNarrow_700Bold" };
// Four sizes app-wide. Display is fitted to the width it sits in (see fitDisplay).
export const S = { title: 34, body: 16, small: 13 };
export const R = 3; // corner radius, like a paint chip
export const PAD = 16;

// The white label of a chip stays white in dark mode, like a printed chip.
export const CHIP = { card: "#fbfbfa", ink: "#0b0b0b", mut: "#5c5c5c" };
export const SHADOW = { boxShadow: "0px 1px 2px rgba(0,0,0,0.14), 0px 10px 18px -10px rgba(0,0,0,0.5)" };

// Largest display size at which every line fits the width. Archivo Narrow Bold capitals run a little over half an em wide.
export const fitDisplay = (lines, width, max = 128, min = 40) => {
  const longest = Math.max(...lines.map((l) => l.length), 1);
  return Math.round(Math.max(min, Math.min(max, width / (longest * 0.58))));
};
