// The paint chip: exact flat color on top, name and number on the white label.
import { memo } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { CHIP, F, R, S, SHADOW } from "../theme";
import { Press } from "./ui";

export const LABEL_H = 50;
export const chipHeight = (width) => Math.round(width) + LABEL_H;

function ChipBase({ c, width, sub, onPress }) {
  return (
    <Press onPress={onPress ? () => onPress(c) : () => router.push(`/color/${c.id}`)} accessibilityRole="button" accessibilityLabel={`${c.n}, ${c.brand} ${c.code}`}
      style={[{ width, height: chipHeight(width), borderRadius: R, backgroundColor: CHIP.card }, SHADOW]}>
      <View style={{ height: Math.round(width), backgroundColor: c.hex, borderTopLeftRadius: R, borderTopRightRadius: R }} />
      <View style={{ height: LABEL_H, paddingHorizontal: 8, justifyContent: "center" }}>
        <Text numberOfLines={1} style={{ fontFamily: F.b, fontSize: S.small, lineHeight: 17, color: CHIP.ink }}>{c.n}</Text>
        <Text numberOfLines={1} style={{ fontFamily: F.r, fontSize: S.small, lineHeight: 17, color: CHIP.mut }}>{sub ?? (c.brandKey === "behr" ? "Behr " + c.code : c.code)}</Text>
      </View>
    </Press>
  );
}
export default memo(ChipBase);
