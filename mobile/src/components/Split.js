// Two colors on one surface with a divider you drag.
import { useMemo, useRef, useState } from "react";
import { PanResponder, View, useWindowDimensions } from "react-native";
import { ink, fl } from "../../../site/lib/ids.js";
import { nameLines } from "../../../site/lib/names.js";
import { Arrows } from "./Icons";
import { Display, T } from "./ui";
import { PAD, R, fitDisplay } from "../theme";

const KNOB = 44;

function Side({ c, width, align }) {
  const on = ink(c.hex), lines = nameLines(c.n), size = fitDisplay(lines, width - 28, 44, 20);
  return (
    <View style={{ position: "absolute", top: 0, bottom: 0, [align]: 0, width, padding: 14, justifyContent: "flex-end", alignItems: align === "left" ? "flex-start" : "flex-end" }}>
      {lines.map((l) => <Display key={l} size={size} color={on} numberOfLines={1}>{l}</Display>)}
      <T v="small" color={on} numberOfLines={1} style={{ marginTop: 6 }}>{c.code}{c.lrv == null ? "" : " · LRV " + fl(c.lrv)}</T>
    </View>
  );
}

// width: the width the view is laid out at. Defaults to the screen less the page padding.
export default function Split({ a, b, height = 320, width }) {
  const { width: W } = useWindowDimensions();
  const w = width || W - PAD * 2;
  const [s, setS] = useState(0.5);
  const start = useRef(0.5), cur = useRef(0.5), wr = useRef(w);
  cur.current = s; wr.current = w;
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { start.current = cur.current; },
    onPanResponderMove: (_, g) => setS(Math.max(0.06, Math.min(0.94, start.current + g.dx / wr.current))),
  }), []);
  const x = Math.round(w * s), half = w / 2;
  return (
    <View {...pan.panHandlers} accessibilityLabel={`${a.n} beside ${b.n}`} style={{ width: w, height, borderRadius: R, overflow: "hidden", backgroundColor: a.hex }}>
      <Side c={a} width={half} align="left" />
      <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: x, width: w - x, backgroundColor: b.hex, overflow: "hidden" }}>
        <View style={{ position: "absolute", top: 0, bottom: 0, right: 0, width: w }}><Side c={b} width={half} align="right" /></View>
      </View>
      <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: x - 1, width: 2, backgroundColor: "#ffffff" }} />
      <View pointerEvents="none" style={{ position: "absolute", top: height / 2 - KNOB / 2, left: x - KNOB / 2, width: KNOB, height: KNOB, borderRadius: R, backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center", boxShadow: "0px 2px 8px rgba(0,0,0,0.3)" }}>
        <Arrows color="#0b0b0b" />
      </View>
    </View>
  );
}
