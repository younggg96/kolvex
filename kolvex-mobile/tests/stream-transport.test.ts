import assert from "node:assert/strict";
import { test } from "node:test";
process.env.EXPO_PUBLIC_API_URL = "https://backend.example.test/api/v1";
test("stop aborts the active stream after headers have already arrived", async () => {
  const { configureIdentity } = await import("../src/lib/http");
  const { sendChat } = await import("../src/lib/stream");
  configureIdentity(async () => ({ userId: "alice", token: "test" }));
  const controller = new AbortController();
  let started!: () => void;
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  globalThis.fetch = async (_, options) =>
    new Response(
      new ReadableStream({
        start(stream) {
          assert.equal(options?.signal, controller.signal);
          options?.signal?.addEventListener(
            "abort",
            () => stream.error(new DOMException("Cancelled", "AbortError")),
            { once: true },
          );
          stream.enqueue(
            new TextEncoder().encode(
              'data: {"type":"status","stage":"routing"}\n\n',
            ),
          );
          started();
        },
      }),
    );
  const sending = sendChat(
    "chat",
    "alice",
    "question",
    controller.signal,
    () => {},
  );
  await ready;
  controller.abort();
  await assert.rejects(sending, { name: "AbortError" });
});
test("auto research returns a saved round without a second request and pinned agents bypass team routing", async () => {
  const { configureIdentity } = await import("../src/lib/http");
  const { sendChat, TeamLaunchError } = await import("../src/lib/stream");
  const { parse } = await import("../src/lib/aiAssistantSettings");
  configureIdentity(async () => ({ userId: "alice", token: "test" }));
  const bodies: Record<string, unknown>[] = [];
  let response = 'data: {"type":"done","workspace_id":"w","run_id":"r"}\n\n';
  globalThis.fetch = async (_, opts) => {
    bodies.push(JSON.parse(String(opts?.body)));
    return new Response(response);
  };
  const args = [
    "id",
    "alice",
    "question",
    new AbortController().signal,
  ] as const;
  let run;
  await sendChat(
    ...args,
    (e) => {
      run = e.run_id;
    },
    {
      settings: parse(null),
      tickers: ["NVDA"],
      model: "test",
      skills: ["news"],
      sources: ["web"],
    },
  );
  assert.equal(run, "r");
  assert.equal(bodies.length, 1);
  assert.equal(bodies[0].team_research, "auto");
  assert.deepEqual(bodies[0].tickers, ["NVDA"]);
  assert.equal(bodies[0].max_team_agents, 3);
  await sendChat(...args, () => {}, {
    agent: "macro",
    skills: ["news"],
    model: "test",
  });
  assert.equal(bodies[1].agent, "macro");
  assert.ok(!("team_research" in bodies[1]));
  response = 'data: {"type":"error","workspace_error":"run_in_progress"}\n\n';
  await assert.rejects(
    sendChat(...args, () => {}),
    TeamLaunchError,
  );
});

test("ask mode waits for confirmation, preserving original user message and chat options", async () => {
  const { configureIdentity } = await import("../src/lib/http");
  const { sendChat } = await import("../src/lib/stream");
  const { startChatResearch } = await import("../src/lib/researchWorkspaceApi");
  const { parse } = await import("../src/lib/aiAssistantSettings");
  configureIdentity(async () => ({ userId: "alice", token: "test" }));
  const requests: string[] = [];
  const body = {
    message_id: "user-turn",
    agents: ["macro", "earnings"] as ("macro" | "earnings")[],
    question: "question",
    model: "test",
    skills: ["news"],
    sources: ["web"],
    tickers: ["NVDA"],
  };
  globalThis.fetch = async (url, options) => {
    requests.push(String(url));
    const data = JSON.parse(String(options?.body));
    if (requests.length === 1) {
      assert.equal(data.team_research, "ask");
      return new Response(
        'data: {"type":"agent_suggestion","message_id":"user-turn","agents":["macro","earnings"],"question":"question"}\n\ndata: {"type":"done","message_id":"answer"}\n\n',
      );
    }
    assert.deepEqual(data, body);
    return Response.json({ id: "r", workspace_id: "w" });
  };
  let original;
  await sendChat(
    "chat",
    "alice",
    "question",
    new AbortController().signal,
    (event) => {
      if (event.type === "agent_suggestion") original = event.message_id;
    },
    {
      model: "test",
      skills: ["news"],
      sources: ["web"],
      tickers: ["NVDA"],
      settings: { ...parse(null), multiAgent: "ask" },
    },
  );
  assert.equal(original, body.message_id);
  assert.equal(requests.length, 1);
  const run = await startChatResearch("chat", "alice", body);
  assert.equal(run.workspace_id, "w");
  assert.match(requests[1], /research-workspaces\/by-chat\/chat\/runs$/);
});
