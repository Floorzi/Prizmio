// A fast three-column grid of chips. Row height is fixed, so the list never measures anything.
import { useCallback, useMemo } from "react";
import { FlatList, Platform, useWindowDimensions } from "react-native";
import Chip, { chipHeight } from "./Chip";
import { PAD } from "../theme";

const COLS = 3, GAP = 10;
const keyOf = (c) => c.id;

export default function ChipGrid({ data, listRef, onPressChip, empty, bottom = 24 }) {
  const { width: W } = useWindowDimensions();
  const cw = Math.floor((W - PAD * 2 - GAP * (COLS - 1)) / COLS);
  const rowH = chipHeight(cw) + GAP;
  const renderItem = useCallback(({ item }) => <Chip c={item} width={cw} onPress={onPressChip} />, [cw, onPressChip]);
  const getItemLayout = useCallback((_, index) => ({ length: rowH, offset: rowH * index, index }), [rowH]);
  const wrap = useMemo(() => ({ gap: GAP, paddingHorizontal: PAD, height: rowH }), [rowH]);
  return (
    <FlatList
      ref={listRef}
      data={data}
      key={cw}
      numColumns={COLS}
      keyExtractor={keyOf}
      renderItem={renderItem}
      getItemLayout={getItemLayout}
      columnWrapperStyle={wrap}
      ListEmptyComponent={empty}
      contentContainerStyle={{ paddingTop: 8, paddingBottom: bottom }}
      initialNumToRender={5}
      maxToRenderPerBatch={6}
      updateCellsBatchingPeriod={40}
      windowSize={7}
      removeClippedSubviews={Platform.OS === "android"}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}
    />
  );
}
