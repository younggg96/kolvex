import { useState, useRef, type ReactNode } from "react";
import { View } from "react-native";
import { apiRequest } from "../../lib/http";
import { useResource } from "../../lib/useResource";
import { useAuth } from "../../state/Auth";
import { Copy, Glass, Failure, Skeleton } from "../UI";

export const row = {
  flexDirection: "row",
  alignItems: "center",
  flexWrap: "wrap",
  gap: 12,
} as const;
export function Panel({
  children,
  title,
}: {
  children: ReactNode;
  title?: string;
}) {
  return (
    <Glass clear style={{ padding: 20, gap: 16 }}>
      {!!title && (
        <Copy bold size={18}>
          {title}
        </Copy>
      )}
      {children}
    </Glass>
  );
}
export function Metrics({
  items,
  compact = false,
}: {
  compact?: boolean;
  items: [string, ReactNode][];
}) {
  return (
    <View style={row}>
      {items.map(([key, value]) => (
        <View
          key={key}
          style={{
            flexGrow: 1,
            flexBasis: compact ? "14%" : "21%",
            minWidth: compact ? 114 : 118,
            gap: 4,
          }}
        >
          <Copy muted size={12}>
            {key}
          </Copy>
          <Copy bold size={15}>
            {value ?? "—"}
          </Copy>
        </View>
      ))}
    </View>
  );
}
export function useTrade<T>(path: string, body?: object) {
  const user = useAuth().session?.user.id;
  return useResource(
    "trade-os:" + user + path + JSON.stringify(body),
    (signal) =>
      apiRequest<T>("/trade-os" + path, {
        signal,
        authenticated: true,
        expectedUser: user,
        method: body ? "POST" : "GET",
        body,
      }),
    20000,
  );
}
export function Status({
  request,
}: {
  request: { loading: boolean; error?: string; refresh: () => void };
}) {
  return request.error ? (
    <Failure message={request.error} retry={request.refresh} />
  ) : request.loading ? (
    <Skeleton height={42} />
  ) : null;
}
export function useAction() {
  const user = useAuth().session?.user.id;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  async function run(
    task: (
      post: <T>(path: string, body?: object) => Promise<T>,
    ) => Promise<void>,
  ) {
    if (lock.current || !user) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await task(<T,>(path: string, body?: object) =>
        apiRequest<T>("/trade-os" + path, {
          authenticated: true,
          expectedUser: user,
          method: "POST",
          ...(body instanceof FormData ? { form: body } : { body }),
          timeout: 60000,
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败，请刷新后重试。");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return { run, busy, error };
}
