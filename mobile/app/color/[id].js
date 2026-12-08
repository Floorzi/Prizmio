// Color Profile: one paint color, full bleed, with its facts, closest matches and a palette.
import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Platform, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { describe } from "../../../engine/color.mjs";
import { ink, fl } from "../../../site/lib/ids.js";
import { nameLines } from "../../../site/lib/names.js";
import { satPct, rgbOf } from "../../../site/lib/words.js";
import { SCHEMES, SCHEME_KEYS, buildScheme, defaultScheme } from "../../../site/lib/schemes.js";
import { Back, Heart } from "../../src/components/Icons";
import { Btn, Display, Press, Rule, Strip, T } from "../../src/components/ui";
import { closestInOtherBrands, colorById } from "../../src/data";
import { open, sampleUrl, shopUrl } from "../../src/links";
import { useStore } from "../../src/store";
import { PAD, R, fitDisplay, useT } from "../../src/theme";

const SCHEME_OPTS = SCHEME_KEYS.map((k) => [k, SCHEMES[k].name]);
const STEPS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => { const v = Math.round((i / 9) * 255).toString(16).padStart(2, "0"); return "#" + v + v + v; });

function Section({ title, children }) {
  return (
    <View style={{ paddingHorizontal: PAD, paddingTop: 36, gap: 16 }}>
      <T v="title">{title}</T>
      {children}
    </View>
  );
}

// A flat block of color with a name and a note under it.
function Swatch({ hex, name, note, ratio = 1 }) {
  const t = useT();
  return (
    <View style={{ flex: 1, gap: 6 }}>
      <View style={{ aspectRatio: ratio, backgroundColor: hex, borderRadius: R, borderWidth: 1, borderColor: t.line }} />
      <View>
        <T v="small" w="b" numberOfLines={1}>{name}</T>
        <T v="small" mut numberOfLines={1}>{note}</T>
      </View>
    </View>
  );
}

function SpecRow({ label, value, copy }) {
  const [done, setDone] = useState(false), timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const onCopy = async () => {
    await Clipboard.setStringAsync(value).catch(() => {});
    setDone(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setDone(false), 1000);
  };
  const row = (
    <View style={{ flexDirection: "row", alignItems: "center", minHeight: 50, gap: 12 }}>
      <T mut style={{ width: 92 }}>{label}</T>
      <T w="s" style={{ flex: 1, fontVariant: ["tabular-nums"] }}>{value}</T>
      {copy ? <T v="small" w="s" mut={!done}>{done ? "Copied" : "Copy"}</T> : null}
    </View>
  );
  return copy ? <Pressable onPress={onCopy} accessibilityRole="button" accessibilityLabel={`Copy ${label} ${value}`}>{row}</Pressable> : row;
}

export default function ColorProfile() {
  const { id } = useLocalSearchParams();
  const t = useT(), insets = useSafeAreaInsets(), { width: W, height: H } = useWindowDimensions();
  const { saved, toggleSaved, addCompare } = useStore();
  const c = colorById(String(id));
  const [scheme, setScheme] = useState(() => (c ? defaultScheme(c.family) : "complementary"));
  const matches = useMemo(() => (c ? closestInOtherBrands(c) : []), [c]);
  const pal = useMemo(() => (c ? buildScheme(c.hex, scheme) : null), [c, scheme]);
  const pop = useRef(new Animated.Value(1)).current;

  if (!c) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, padding: PAD, paddingTop: insets.top + 24, gap: 16 }}>
        <T v="title">Color not found</T>
                <Btn label="Browse colors" onPress={() => router.replace("/")} />
      </View>
    );
  }

  const on = ink(c.hex), isSaved = saved.includes(c.id);
  const lines = nameLines(c.n), size = fitDisplay(lines, W - PAD * 2);
  const d = describe(c.hex), rgb = rgbOf(c.hex), sat = satPct(c.hex);
  const lpos = c.lrv == null ? null : Math.max(0, Math.min(100, c.lrv));
  const approx = c.brandKey === "farrow-ball";
  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const heart = () => {
    if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    toggleSaved(c.id);
    pop.setValue(0.8);
    Animated.spring(pop, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 18 }).start();
  };
  const compare = () => { addCompare(c.id); router.navigate("/compare"); };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={{ backgroundColor: c.hex, minHeight: Math.min(560, Math.round(H * 0.62)), paddingTop: insets.top + 8, paddingHorizontal: PAD, paddingBottom: 20, justifyContent: "space-between" }}>
          <Pressable onPress={goBack} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" style={{ flexDirection: "row", alignItems: "center", gap: 2, height: 44, marginLeft: -6, alignSelf: "flex-start" }}>
            <Back color={on} /><T w="s" color={on}>Back</T>
          </Pressable>
          <View style={{ gap: 14 }}>
            <View accessibilityRole="header" accessibilityLabel={c.n}>
              {lines.map((l) => <Display key={l} size={size} color={on} numberOfLines={1}>{l}</Display>)}
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", gap: 12 }}>
              <View style={{ flexShrink: 1 }}>
                <T w="b" color={on}>{c.brand}</T>
                <T color={on}>{c.code}</T>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <T w="b" color={on}>LRV {fl(c.lrv)}</T>
                <T color={on}>{c.hex.toUpperCase()}</T>
              </View>
            </View>
          </View>
        </View>

        <View style={{ flexDirection: "row", backgroundColor: t.panel, borderBottomWidth: 1, borderBottomColor: t.line }}>
          {[[c.family, "Color family"], [fl(c.lrv), "LRV"], [sat + "%", "Saturation"]].map(([v, k], i) => (
            <View key={k} style={{ flex: i ? 1 : 1.7, paddingVertical: 18, paddingHorizontal: 14, borderLeftWidth: i ? 1 : 0, borderLeftColor: t.line }}>
              <T v="title" numberOfLines={1}>{v}</T>
              <T v="small" mut>{k}</T>
            </View>
          ))}
        </View>

        <Section title="LRV">
          <View>
            <View style={{ flexDirection: "row", height: 28, borderRadius: R, overflow: "hidden", borderWidth: 1, borderColor: t.line }}>
              {STEPS.map((s) => <View key={s} style={{ flex: 1, backgroundColor: s }} />)}
            </View>
            {lpos != null ? (
              <View pointerEvents="none" style={{ position: "absolute", top: -6, bottom: -6, left: `${lpos}%`, width: 14, marginLeft: -7, alignItems: "center" }}>
                <View style={{ flex: 1, width: 4, backgroundColor: t.ink, borderWidth: 1, borderColor: t.bg }} />
              </View>
            ) : null}
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <T v="small" mut>0</T><T v="small" mut>100</T>
          </View>
          {lpos == null ? <T mut>{c.brand} does not publish an LRV for {c.n}.</T> : null}
        </Section>

        <Section title="Closest in other brands">
          <View>
            {matches.map((m, i) => (
              <View key={m.c.id}>
                {i ? <Rule /> : null}
                <Press to={0.985} onPress={() => router.push(`/color/${m.c.id}`)} accessibilityRole="button" accessibilityLabel={`${m.c.n}, ${m.c.brand}, ${m.label}`} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 }}>
                  <View style={{ width: 56, height: 56, borderRadius: R, backgroundColor: m.c.hex, borderWidth: 1, borderColor: t.line }} />
                  <View style={{ flex: 1 }}>
                    <T w="b" numberOfLines={1}>{m.c.n}</T>
                    <T v="small" mut numberOfLines={1}>{m.c.brand} · {m.c.code}</T>
                  </View>
                  <T v="small" w="s" style={{ textAlign: "right", maxWidth: 110 }}>{m.label}</T>
                </Press>
              </View>
            ))}
          </View>
          <T v="small" mut>A different paint, not the same formula.</T>
          <Btn outline label="Compare" onPress={compare} />
        </Section>

        <Section title="Palette">
          <View style={{ marginHorizontal: -PAD }}><Strip options={SCHEME_OPTS} value={scheme} onChange={setScheme} label="Palette type" /></View>
          <T w="s">Decor accents</T>
          <View style={{ flexDirection: "row", gap: 10 }}>{pal.acc.map((a) => <Swatch key={a.n + a.hex} hex={a.hex} name={a.n} note={a.use} />)}</View>
          <T w="s" style={{ marginTop: 6 }}>Large pieces</T>
          <View style={{ flexDirection: "row", gap: 10 }}>{pal.large.map((a) => <Swatch key={a.n} hex={a.hex} name={a.n} note={a.use} ratio={2} />)}</View>
        </Section>

        <Section title="Specs">
          <View style={{ backgroundColor: t.panel, borderRadius: R, borderWidth: 1, borderColor: t.line, paddingHorizontal: 14 }}>
            {[["Hex", c.hex.toUpperCase()], ["RGB", rgb.join(", ")], ["CIELAB", `${d.lab.L}, ${d.lab.a}, ${d.lab.b}`], ["Hue", d.hue + "°"], ["Chroma", String(d.chroma)]].map(([k, v], i) => (
              <View key={k}>{i ? <Rule /> : null}<SpecRow label={k} value={v} copy /></View>
            ))}
          </View>
          <T v="small" mut>{approx ? "Farrow & Ball does not publish screen color values. Hex, RGB and LRV here are approximate. " : ""}Screens vary. Order a sample before you buy paint.</T>
        </Section>
      </ScrollView>

      <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: PAD, paddingTop: 10, paddingBottom: Math.max(insets.bottom, 10), backgroundColor: t.panel, borderTopWidth: 1, borderTopColor: t.line }}>
        <Pressable onPress={heart} accessibilityRole="button" accessibilityLabel={isSaved ? `Remove ${c.n} from saved` : `Save ${c.n}`} accessibilityState={{ selected: isSaved }} style={{ width: 52, height: 52, borderRadius: R, borderWidth: 1, borderColor: t.ink, alignItems: "center", justifyContent: "center" }}>
          <Animated.View style={{ transform: [{ scale: pop }] }}><Heart color={t.ink} filled={isSaved} /></Animated.View>
        </Pressable>
        <Btn outline label="Sample" onPress={() => open(sampleUrl(c))} flex />
        <Btn label="Shop" onPress={() => open(shopUrl(c))} flex />
      </View>
    </View>
  );
}
