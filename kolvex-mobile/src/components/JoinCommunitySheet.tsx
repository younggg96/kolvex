// The Web's JoinCommunityDialog (components/community/JoinCommunityDialog.tsx) as a native
// bottom sheet: proportions, amounts (with the account-size warning) and comments switches,
// then 分享到社区 / 保存, or 退出社区 when already listed. Without a connected portfolio it
// points to the Portfolio page. Defaults come from communitySettingsFrom: the saved settings,
// else proportions only with comments on.
import { useState } from "react";
import { Platform, Switch, View } from "react-native";
import { BottomSheet, RNHostView } from "@expo/ui";
import { router } from "expo-router";
import { useText } from "../lib/i18n";
import {
  COMMUNITY_AMOUNT_KEYS,
  communitySettingsFrom,
  setCommunityMembership,
  sharesAmounts,
  type CommunityMembership,
  type CommunitySettingKey,
  type CommunitySettings,
} from "../lib/portfolioCommunity";
import { useTheme } from "../lib/theme";
import { Button, Copy, useLiquidGlass } from "./UI";

const LABELS: Record<CommunitySettingKey, string> = {
  show_position_weight: "每只持仓的占比",
  show_pnl_percent: "收益率",
  show_positions_count: "持仓数量",
  show_total_value: "总市值",
  show_total_pnl: "总盈亏金额",
  show_shares: "持股数量",
  show_position_value: "每只持仓的市值",
  show_position_pnl: "每只持仓的盈亏金额",
  show_position_cost: "持仓成本",
  allow_comments: "允许留言",
};

const RATIO_KEYS: CommunitySettingKey[] = [
  "show_position_weight",
  "show_pnl_percent",
  "show_positions_count",
];

export function JoinCommunitySheet({
  user,
  open,
  onClose,
  membership,
  onSaved,
}: {
  user: string;
  open: boolean;
  onClose: () => void;
  membership: CommunityMembership | undefined;
  onSaved: (membership: CommunityMembership, message: string) => void;
}) {
  const t = useTheme();
  const text = useText();
  const glass = useLiquidGlass();
  const [settings, setSettings] = useState<CommunitySettings>(() =>
    communitySettingsFrom(membership?.settings ?? null),
  );
  const [saving, setSaving] = useState<"join" | "leave" | null>(null);
  const [error, setError] = useState("");
  // Reset the switches to the saved settings each time the sheet opens.
  const [openedFor, setOpenedFor] = useState<
    CommunityMembership | undefined | null
  >(null);
  if (open && openedFor !== membership) {
    setOpenedFor(membership);
    setSettings(communitySettingsFrom(membership?.settings ?? null));
    setError("");
  }
  if (!open && openedFor !== null) setOpenedFor(null);
  const listed = Boolean(membership?.listed);

  async function save(listedNext: boolean) {
    if (saving) return;
    setSaving(listedNext ? "join" : "leave");
    setError("");
    try {
      const result = await setCommunityMembership(
        user,
        listedNext,
        listedNext ? settings : undefined,
      );
      onSaved(
        result,
        listedNext
          ? listed
            ? "分享设置已保存"
            : "你的持仓已在社区公开"
          : "已从社区移除",
      );
      onClose();
    } catch (failure) {
      setError(
        failure instanceof Error && failure.message
          ? failure.message
          : "保存失败，请重试。",
      );
    } finally {
      setSaving(null);
    }
  }

  const row = (key: CommunitySettingKey) => (
    <View
      key={key}
      style={{
        minHeight: 44,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 16,
      }}
    >
      <Copy size={15}>{LABELS[key]}</Copy>
      <Switch
        accessibilityLabel={text(LABELS[key])}
        value={settings[key]}
        disabled={Boolean(saving)}
        onValueChange={(checked) =>
          setSettings((prev) => ({ ...prev, [key]: checked }))
        }
        trackColor={{ true: t.brand }}
        thumbColor={settings[key] ? t.knob : undefined}
      />
    </View>
  );
  const group = (title: string, keys: CommunitySettingKey[]) => (
    <View>
      <Copy size={12} muted>
        {title}
      </Copy>
      {keys.map(row)}
    </View>
  );

  return (
    <BottomSheet
      isPresented={open}
      onDismiss={() => {
        if (!saving) onClose();
      }}
      containerColor={Platform.OS === "ios" && glass ? undefined : t.surface}
      contentPadding={{ top: 22, bottom: 16, left: 22, right: 22 }}
    >
      <RNHostView matchContents={{ vertical: true }}>
        <View style={{ gap: 14 }}>
          <Copy size={18} bold>
            {listed ? "分享设置" : "分享我的持仓"}
          </Copy>
          {membership && !membership.is_connected ? (
            <View style={{ gap: 14 }}>
              <Copy size={14}>请先连接或导入持仓。</Copy>
              <Button
                variant="primary"
                onPress={() => {
                  onClose();
                  router.push("/portfolio");
                }}
              >
                前往投资组合
              </Button>
            </View>
          ) : (
            <>
              {group("比例", RATIO_KEYS)}
              {group("金额", [...COMMUNITY_AMOUNT_KEYS])}
              {sharesAmounts(settings) ? (
                <View
                  accessibilityRole="text"
                  style={{
                    borderRadius: 16,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    backgroundColor: t.tint,
                  }}
                >
                  <Copy size={12} color={t.secondaryOnTint}>
                    公开金额后，其他人可以推算出你的账户规模。
                  </Copy>
                </View>
              ) : null}
              {group("留言", ["allow_comments"])}
              {error ? (
                <Copy size={13} color={t.negative}>
                  {error}
                </Copy>
              ) : null}
              <Button
                variant="primary"
                onPress={() => void save(true)}
                disabled={Boolean(saving) || !membership}
              >
                {listed ? "保存" : "分享到社区"}
              </Button>
              {listed ? (
                <Button
                  onPress={() => void save(false)}
                  disabled={Boolean(saving)}
                >
                  退出社区
                </Button>
              ) : (
                <Button onPress={onClose} disabled={Boolean(saving)}>
                  取消
                </Button>
              )}
            </>
          )}
        </View>
      </RNHostView>
    </BottomSheet>
  );
}
