// Placeholder. The photo wall-painting feature is being built elsewhere and replaces this screen.
import { View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Btn, Display } from "../../../src/components/ui";
import { PAD, fitDisplay, useT } from "../../../src/theme";

export default function Paint() {
  const t = useT(), insets = useSafeAreaInsets(), { width: W } = useWindowDimensions();
  const size = fitDisplay(["PAINT"], W - PAD * 2);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top, paddingHorizontal: PAD, paddingBottom: 24, justifyContent: "flex-end", gap: 24 }}>
      <View accessibilityRole="header" accessibilityLabel="Paint your wall">
        <Display size={size}>Paint</Display>
        <Display size={size}>your</Display>
        <Display size={size}>wall</Display>
      </View>
      <Btn disabled label="Coming in the next build" />
    </View>
  );
}
