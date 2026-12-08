// The Paint tab has its own stack, so the photo wall-painting screens can be added in this folder.
import { Stack } from "expo-router";
import { useT } from "../../../src/theme";

export default function PaintLayout() {
  const t = useT();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }} />;
}
