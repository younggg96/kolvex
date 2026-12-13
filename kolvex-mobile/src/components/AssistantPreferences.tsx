import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { View } from "react-native";
import {
  DEFAULT_AI_ASSISTANT_SETTINGS,
  MAX_AGENT_OPTIONS,
  parse,
  type AiAssistantSettings,
} from "../lib/aiAssistantSettings";
import { CHAT_SKILLS, SKILL_LABELS } from "../lib/chatSkills";
import { CHAT_AGENTS, type ChatAgent } from "../lib/researchWorkspaceApi";
import { AGENT_NAMES } from "./Workspace";
import { Button, Copy } from "./UI";

const key = "kolvex:aiAssistant";
const listeners = new Set<() => void>();
let state = {
  ready: false,
  settings: DEFAULT_AI_ASSISTANT_SETTINGS,
  failed: false,
};
function update(next: typeof state) {
  state = next;
  listeners.forEach((listener) => listener());
}
let loading = false;
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!loading) {
    loading = true;
    AsyncStorage.getItem(key).then(
      (raw) => update({ ready: true, settings: parse(raw), failed: false }),
      () =>
        update({
          ready: true,
          settings: { ...DEFAULT_AI_ASSISTANT_SETTINGS, multiAgent: "ask" },
          failed: true,
        }),
    );
  }
  return () => {
    listeners.delete(listener);
  };
}
export function useAssistant() {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
}
function save(settings: AiAssistantSettings) {
  update({ ready: true, settings, failed: false });
  AsyncStorage.setItem(key, JSON.stringify(settings)).catch(() => {
    if (state.settings === settings) update({ ...state, failed: true });
  });
}
export function agentName(agent: ChatAgent) {
  return agent === "research" ? "深度研究" : AGENT_NAMES[agent];
}
function toggle<T>(values: T[], item: T) {
  return values.includes(item)
    ? values.filter((v) => v !== item)
    : [...values, item];
}
const row = { flexDirection: "row", flexWrap: "wrap", gap: 6 } as const;
export function AssistantPreferences() {
  const { settings, ready, failed } = useAssistant();
  if (!ready) return null;
  return (
    <View style={{ marginTop: 28, gap: 12 }}>
      <Copy bold size={18}>
        AI 助手
      </Copy>
      {failed && <Copy muted>无法读取或保存本机偏好设置。</Copy>}
      <Copy size={14}>新对话默认技能</Copy>
      <View style={row}>
        {CHAT_SKILLS.map((skill) => (
          <Button
            size="sm"
            key={skill}
            selected={settings.defaultSkills.includes(skill)}
            onPress={() =>
              save({
                ...settings,
                defaultSkills: toggle(settings.defaultSkills, skill),
              })
            }
          >
            {SKILL_LABELS[skill]}
          </Button>
        ))}
      </View>
      <Copy size={14}>可用研究员</Copy>
      <View style={row}>
        {CHAT_AGENTS.map((agent) => (
          <Button
            size="sm"
            key={agent}
            selected={!settings.disabledAgents.includes(agent)}
            onPress={() =>
              save({
                ...settings,
                disabledAgents: toggle(settings.disabledAgents, agent),
              })
            }
          >
            {agentName(agent)}
          </Button>
        ))}
      </View>
      <Copy size={14}>多研究员协作</Copy>
      <View style={row}>
        {(["auto", "ask", "off"] as const).map((mode) => (
          <Button
            size="sm"
            key={mode}
            selected={settings.multiAgent === mode}
            onPress={() => save({ ...settings, multiAgent: mode })}
          >
            {mode === "auto"
              ? "自动启动"
              : mode === "ask"
                ? "先询问我"
                : "关闭"}
          </Button>
        ))}
      </View>
      {settings.multiAgent !== "off" && (
        <View style={[row, { alignItems: "center" }]}>
          <Copy size={14}>每次最多启动</Copy>
          {MAX_AGENT_OPTIONS.map((maxAgents) => (
            <Button
              key={maxAgents}
              size="sm"
              selected={settings.maxAgents === maxAgents}
              onPress={() => save({ ...settings, maxAgents })}
            >
              {String(maxAgents)}
            </Button>
          ))}
        </View>
      )}
    </View>
  );
}
