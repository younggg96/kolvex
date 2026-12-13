import type { ReactNode } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { isSymbol } from "../../lib/models";
import { apiRequest } from "../../lib/http";
import { useResource } from "../../lib/useResource";
import { useAuth } from "../../state/Auth";
import { Copy, Failure, Skeleton } from "../UI";

export const line = {
  flexDirection: "row",
  alignItems: "center",
  gap: 12,
  flexWrap: "wrap",
} as const;
export function Figures({ items }: { items: [string, ReactNode][] }) {
  return (
    <View style={line}>
      {items.map(([k, v]) => (
        <View
          key={k}
          style={{ flexBasis: "20%", flexGrow: 1, minWidth: 118, gap: 5 }}
        >
          <Copy size={12} muted>
            {k}
          </Copy>
          <Copy bold size={16}>
            {v}
          </Copy>
        </View>
      ))}
    </View>
  );
}
export function Ticker({ symbol }: { symbol: string }) {
  return isSymbol(symbol) ? (
    <Copy
      bold
      role="link"
      localize={false}
      onPress={() => router.push("/stock/" + encodeURIComponent(symbol))}
    >
      {symbol}
    </Copy>
  ) : (
    <Copy bold localize={false}>
      {symbol}
    </Copy>
  );
}
export function usePrivate<T>(path: string, revision = 0) {
  const user = useAuth().session!.user.id;
  return useResource(
    user + ":" + path + ":" + revision,
    (signal) =>
      apiRequest<T>(path, {
        expectedUser: user,
        authenticated: true,
        signal,
        timeout: 35000,
      }),
    36000,
  );
}
export function Status({
  result,
}: {
  result: { error?: string; refresh: () => void; loading: boolean };
}) {
  return result.error ? (
    <Failure message={result.error} retry={result.refresh} />
  ) : result.loading ? (
    <Skeleton height={70} />
  ) : null;
}
