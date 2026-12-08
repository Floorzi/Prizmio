// Text, buttons and the filter strip. Everything is square-cornered and neutral.
import { memo, useRef } from "react";
import { Animated, Pressable, ScrollView, Text, View } from "react-native";
import { F, PAD, R, S, useT } from "../theme";

// v: "title" | "body" | "small". w: "r" | "s" | "b".
export function T({ v = "body", w = "r", mut, color, style, ...rest }) {
  const t = useT();
  const base = v === "title"
    ? { fontFamily: F.d, fontSize: S.title, lineHeight: Math.round(S.title * 0.92), textTransform: "uppercase", letterSpacing: -0.2 }
    : { fontFamily: F[w], fontSize: S[v], lineHeight: v === "small" ? 18 : 23 };
  return <Text {...rest} style={[base, { color: color || (mut ? t.mut : t.ink) }, style]} />;
}

// Display type: uppercase, heavy, tight. Size is passed in because it is fitted to its container.
export function Display({ size, color, style, ...rest }) {
  const t = useT();
  return <Text {...rest} style={[{ fontFamily: F.d, fontSize: size, lineHeight: Math.round(size * 0.9), textTransform: "uppercase", letterSpacing: -size * 0.012, color: color || t.ink, includeFontPadding: false }, style]} />;
}

// A press that feels physical: the thing gets slightly smaller under the finger.
export function Press({ onPress, children, style, wrapStyle, to = 0.97, disabled, ...rest }) {
  const s = useRef(new Animated.Value(1)).current;
  const go = (v) => Animated.spring(s, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 0 }).start();
  return (
    <Pressable onPress={onPress} disabled={disabled} style={wrapStyle} onPressIn={() => go(to)} onPressOut={() => go(1)} {...rest}>
      <Animated.View style={[style, { transform: [{ scale: s }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

export function Btn({ label, onPress, outline, disabled, style, fg, bg, small, flex }) {
  const t = useT();
  const ink = fg || t.ink, fill = bg || t.bg;
  return (
    <Press onPress={onPress} disabled={disabled} to={0.98} wrapStyle={flex ? { flex: 1 } : undefined} accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} accessibilityLabel={label}
      style={[{ minHeight: small ? 40 : 52, paddingHorizontal: small ? 14 : 20, borderRadius: R, borderWidth: 1, alignItems: "center", justifyContent: "center", borderColor: disabled ? t.line : ink, backgroundColor: disabled || outline ? "transparent" : ink }, style]}>
      <Text numberOfLines={1} style={{ fontFamily: F.s, fontSize: small ? S.small : S.body, color: disabled ? t.mut : outline ? ink : fill }}>{label}</Text>
    </Press>
  );
}

// One row of choices that scrolls sideways. options: [[key, label], ...]
export const Strip = memo(function Strip({ options, value, onChange, label, inset = PAD }) {
  const t = useT();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityLabel={label} contentContainerStyle={{ paddingHorizontal: inset, gap: 6 }} style={{ flexGrow: 0 }}>
      {options.map(([k, text]) => {
        const on = k === value;
        return (
          <Pressable key={k} onPress={() => onChange(k)} accessibilityRole="button" accessibilityState={{ selected: on }} hitSlop={4}
            style={{ height: 36, paddingHorizontal: 13, borderRadius: R, borderWidth: 1, borderColor: on ? t.ink : t.line, backgroundColor: on ? t.ink : "transparent", justifyContent: "center" }}>
            <Text style={{ fontFamily: F.s, fontSize: S.small, color: on ? t.bg : t.ink }}>{text}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
});

export const Rule = ({ style }) => { const t = useT(); return <View style={[{ height: 1, backgroundColor: t.line }, style]} />; };
