import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { View } from "react-native";
import {
  AGENT_REQUIRED_SKILL,
  DEFAULT_AI_ASSISTANT_SETTINGS,
  MAX_AGENT_OPTIONS,
  parse,
  type AiAssistantSettings,
  type MaxAgents,
} from "../lib/aiAssistantSettings";
import { CHAT_SKILLS, SKILL_LABELS } from "../lib/chatSkills";
import { CHAT_AGENTS, type ChatAgent } from "../lib/researchWorkspaceApi";
import { AGENT_NAMES } from "./Workspace";
import {
  SettingsGroup,
  SettingsRow,
  SettingsSegments,
  SettingsSwitch,
  type RowIcon,
} from "./SettingsRows";
import { Copy } from "./UI";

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
/** The Web's chatAgents.ts: each agent's glyph and what it answers. */
const AGENT_META: Record<ChatAgent, { icon: RowIcon; about: string }> = {
  financial: {
    icon: { ios: "chart.bar.xaxis", android: "bar_chart" },
    about: "股价、财务数字和快速查询。",
  },
  valuation: {
    icon: { ios: "scalemass", android: "balance" },
    about: "当前市盈率在公司自己五年区间里的位置。",
  },
  earnings: {
    icon: { ios: "calendar.badge.clock", android: "event" },
    about: "财报日期、已公布业绩，以及前后博主的观点。",
  },
  smart_money: {
    icon: { ios: "building.columns", android: "account_balance" },
    about: "13F 持仓、国会议员交易和期权异动，都带日期。",
  },
  creators: {
    icon: { ios: "person.2", android: "group" },
    about: "跟踪的博主说了什么，附原视频 / 原帖链接。",
  },
  buzz: {
    icon: { ios: "flame", android: "local_fire_department" },
    about: "今日异动、放量、Reddit 和 X 的提及量。",
  },
  macro: {
    icon: { ios: "globe", android: "public" },
    about: "美联储、利率、通胀、就业和经济日历。",
  },
  portfolio: {
    icon: { ios: "briefcase", android: "work" },
    about: "你的持仓和自选股，需要登录。",
  },
  paper_review: {
    icon: { ios: "square.and.pencil", android: "edit_note" },
    about: "复盘你的模拟交易账户（虚拟资金，只读）。",
  },
  research: {
    icon: { ios: "doc.text.magnifyingglass", android: "biotech" },
    about: "综合多个角度写一份较长的研究。",
  },
};
const LAYERS: RowIcon = { ios: "square.3.layers.3d", android: "layers" };

/** The Web's AiAssistantSettings: default skills, which agents may answer, and how several start. */
export function AssistantPreferences() {
  const { settings, ready, failed } = useAssistant();
  if (!ready) return null;
  const patch = (next: Partial<AiAssistantSettings>) =>
    save({ ...settings, ...next });
  const enabled = CHAT_AGENTS.length - settings.disabledAgents.length;
  return (
    <>
      {failed && <Copy muted>无法读取或保存本机偏好设置。</Copy>}
      <SettingsGroup
        label="新对话默认技能"
        note="新对话默认可以使用的数据工具，每个对话仍可在输入框的技能菜单里单独调整。保存在这台设备上。"
      >
        {CHAT_SKILLS.map((skill) => (
          <SettingsRow
            key={skill}
            icon={{ ios: "wrench", android: "build" }}
            label={SKILL_LABELS[skill]}
          >
            <SettingsSwitch
              label={SKILL_LABELS[skill]}
              value={settings.defaultSkills.includes(skill)}
              onChange={(on) =>
                patch({
                  defaultSkills: CHAT_SKILLS.filter((item) =>
                    item === skill ? on : settings.defaultSkills.includes(item),
                  ),
                })
              }
            />
          </SettingsRow>
        ))}
      </SettingsGroup>
      <SettingsGroup
        label="Agent"
        note="关闭的 Agent 不会被选来回答，不会在工作区里自动开工，也不出现在「添加 Agent」菜单里。某个对话关掉了 Agent 需要的技能时，这个对话里也会跳过它。"
      >
        {CHAT_AGENTS.map((agent) => {
          const on = !settings.disabledAgents.includes(agent);
          const needed = AGENT_REQUIRED_SKILL[agent];
          return (
            <SettingsRow
              key={agent}
              icon={AGENT_META[agent].icon}
              label={agentName(agent)}
              note={AGENT_META[agent].about}
              warning={
                on && needed && !settings.defaultSkills.includes(needed)
                  ? `需要「${SKILL_LABELS[needed]}」技能，默认未开启`
                  : undefined
              }
            >
              <SettingsSwitch
                label={agentName(agent)}
                value={on}
                // Keep at least one agent to answer.
                disabled={on && enabled === 1}
                onChange={(next) =>
                  patch({
                    disabledAgents: next
                      ? settings.disabledAgents.filter((item) => item !== agent)
                      : [...settings.disabledAgents, agent],
                  })
                }
              />
            </SettingsRow>
          );
        })}
      </SettingsGroup>
      <SettingsGroup
        label="多 Agent 协作"
        note="问题需要多个 Agent 时，研究员会在工作区并行分析，并产出一份综合结论。"
      >
        <SettingsRow icon={LAYERS} label="需要多个 Agent 时" stacked>
          <View style={{ alignItems: "flex-start" }}>
            <SettingsSegments
              label="需要多个 Agent 时"
              value={settings.multiAgent}
              onChange={(multiAgent) => patch({ multiAgent })}
              options={[
                { value: "auto", label: "自动开始" },
                { value: "ask", label: "先问我" },
                { value: "off", label: "关闭" },
              ]}
            />
          </View>
        </SettingsRow>
        {settings.multiAgent !== "off" && (
          <SettingsRow icon={LAYERS} label="最多同时">
            <SettingsSegments<`${MaxAgents}`>
              label="最多同时几个 Agent"
              value={`${settings.maxAgents}`}
              onChange={(value) =>
                patch({ maxAgents: Number(value) as MaxAgents })
              }
              options={MAX_AGENT_OPTIONS.map((count) => ({
                value: `${count}` as const,
                label: `${count} 个`,
              }))}
            />
          </SettingsRow>
        )}
      </SettingsGroup>
    </>
  );
}
