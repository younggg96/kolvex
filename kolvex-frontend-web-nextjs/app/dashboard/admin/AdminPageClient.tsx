"use client";

import ApiUsagePanel from "@/components/admin/ApiUsagePanel";
import GrowthPanel from "@/components/admin/GrowthPanel";
import { ContentLoading } from "@/components/ui/content-loading";
import { Skeleton } from "@/components/ui/skeleton";
import { useCallback, useEffect, useState } from "react";
import DashboardLayout from "@/components/layout/DashboardLayout";
import FearGreedImporter from "@/components/admin/FearGreedImporter";
import AutomationRunsPanel from "@/components/admin/AutomationRunsPanel";
import AutomationJobPanel from "@/components/admin/AutomationJobPanel";
import MarketEventManager from "@/components/admin/MarketEventManager";
import PersonUpdatesManager from "@/components/admin/PersonUpdatesManager";
import XhsSentimentImporter from "@/components/admin/XhsSentimentImporter";
import { useCopy } from "@/components/decision/shared";
import DailyBriefImporter from "@/components/admin/DailyBriefImporter";
import YouTubeOpinionImporter from "@/components/admin/YouTubeOpinionImporter";
import YouTubeAutoImportPanel from "@/components/admin/YouTubeAutoImportPanel";
import YouTubeCreatorManager from "@/components/admin/YouTubeCreatorManager";
import XSentimentStatus from "@/components/admin/XSentimentStatus";
import XContentManager from "@/components/admin/XContentManager";
import XCrawlerSettingsPanel from "@/components/admin/XCrawlerSettingsPanel";
import EmailSettingsManager from "@/components/admin/EmailSettingsManager";
import InstitutionManager from "@/components/admin/InstitutionManager";
import CommunityCommentsManager from "@/components/admin/CommunityCommentsManager";
import { useUserProfileContext } from "@/components/user/UserProfileProvider";
import { Button } from "@/components/ui/button";
import { SettingsGroup, SettingsRow } from "@/components/ui/settings-group";
import { SearchInput } from "@/components/ui/search-input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SegmentedControl } from "@/components/ui/segmented-control";
import dynamic from "next/dynamic";

// The options tab is the only admin tab that draws charts; keep recharts out of the page's first load.
const OptionsActivityManager = dynamic(() => import("@/components/admin/OptionsActivityManager"), {
  loading: () => <Skeleton className="h-64 w-full rounded-xl" />,
});

/**
 * Admin sections, grouped so the top switcher stays short. Each item id is the
 * `?tab=` value, so older deep links (e.g. `?tab=fear-greed`) keep working.
 */
const ADMIN_GROUPS = [
  {
    id: "system",
    label: ["System", "系统"],
    items: [
      ["automations", "Scheduled jobs", "自动任务"],
      ["growth", "Growth", "增长看板"],
      ["usage", "API usage", "API 用量"],
      ["database", "Database", "数据库"],
      ["users", "Users", "用户"],
      ["comments", "Community comments", "社区留言"],
    ],
  },
  {
    id: "creators",
    label: ["Creator content", "博主内容"],
    items: [
      ["creators", "YouTube opinions", "YouTube 观点"],
      ["youtube", "YouTube import", "YouTube 导入"],
      ["x", "X", "X 内容"],
      ["xhs", "RedNote", "小红书情绪"],
    ],
  },
  {
    id: "market",
    label: ["Market data", "市场数据"],
    items: [
      ["events", "Market events", "重大事件"],
      ["options", "Options activity", "期权异动"],
      ["fear-greed", "Fear & Greed", "恐慌与贪婪"],
      ["person-updates", "Updates", "动态"],
      ["institutions", "Superinvestors", "超级投资者"],
    ],
  },
  {
    id: "publishing",
    label: ["Briefs & email", "日报与邮件"],
    items: [
      ["briefs", "Daily briefs", "日报"],
      ["email", "Email", "邮件设置"],
    ],
  },
] as const;

type AdminGroup = (typeof ADMIN_GROUPS)[number]["id"];
type AdminTab = (typeof ADMIN_GROUPS)[number]["items"][number][0];

const groupOf = (tab: AdminTab): AdminGroup =>
  ADMIN_GROUPS.find((group) => group.items.some(([id]) => id === tab))!.id;
const isAdminTab = (value: string | undefined): value is AdminTab =>
  ADMIN_GROUPS.some((group) => group.items.some(([id]) => id === value));

interface AdminUser {
  id: string;
  email: string;
  username?: string;
  is_admin: boolean;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || result.detail || "请求失败");
  return result;
}

export default function AdminPageClient({ initialTab }: { initialTab?: string }) {
  const c = useCopy();
  const { profile, isLoading } = useUserProfileContext();
  const [tables, setTables] = useState<Record<string, number>>({});
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<AdminTab>(isAdminTab(initialTab) ? initialTab : "automations");
  // Remembers the last sub-section of each group, so switching back lands where you left.
  const [lastTab, setLastTab] = useState<Partial<Record<AdminGroup, AdminTab>>>({});
  const group = groupOf(tab);

  const openTab = useCallback((next: AdminTab) => {
    setTab(next);
    setLastTab((previous) => ({ ...previous, [groupOf(next)]: next }));
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    window.history.replaceState(window.history.state, "", url);
  }, []);

  const refresh = useCallback(async () => {
    if (!profile?.is_admin) return;
    setBusy(true);
    setError("");
    try {
      const [database, userList] = await Promise.all([
        request<{ tables: Record<string, number> }>("/api/admin/database"),
        request<{ users: AdminUser[]; total: number }>(
          `/api/admin/users?page=${page}&page_size=25&search=${encodeURIComponent(search)}`,
        ),
      ]);
      setTables(database.tables);
      setUsers(userList.users);
      setTotal(userList.total);
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setBusy(false);
    }
  }, [profile?.is_admin, page, search]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function proxyAction(path: string, method = "POST") {
    setBusy(true);
    setError("");
    try {
      await request("/api/admin/proxy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path, method, body: {} }),
      });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败");
    } finally {
      setBusy(false);
    }
  }

  if (isLoading)
    return (
      <DashboardLayout title="管理后台">
        <ContentLoading
          label="正在加载管理后台"
          className="mx-auto min-h-0 w-full px-[16px] pb-8 pt-6 md:px-8 md:pt-8"
        >
          <div className="space-y-8">
            <div className="space-y-4">
              <Skeleton className="h-10 w-80 max-w-full rounded-full" />
              <div className="flex gap-4 border-b border-border pb-3">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} className="h-4 w-16 rounded-md" />
                ))}
              </div>
            </div>
            <div>
              <div className="border-b border-border py-2.5">
                <Skeleton className="h-3.5 w-full rounded-md" />
              </div>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="flex justify-between border-b border-border py-3">
                  <Skeleton className={i % 2 ? "h-4 w-32 rounded-md" : "h-4 w-48 rounded-md"} />
                  <Skeleton className="h-4 w-12 rounded-md" />
                </div>
              ))}
            </div>
          </div>
        </ContentLoading>
      </DashboardLayout>
    );
  if (!profile?.is_admin)
    return (
      <DashboardLayout title="管理后台">
        <p className="mx-auto  px-[16px] py-8 text-muted-foreground md:px-8">需要管理员权限。</p>
      </DashboardLayout>
    );

  const tableCount = Object.keys(tables).length;
  const recordCount = Object.values(tables).reduce((sum, count) => sum + count, 0);

  return (
    <DashboardLayout title="管理后台">
      <div className="mx-auto min-h-0 w-full  flex-1 space-y-8 overflow-y-auto overscroll-contain px-[16px] pb-8 pt-6 md:px-8 md:pt-8">
        {error && (
          <p role="alert" className="rounded-3xl bg-negative/10 px-4 py-3 text-sm text-foreground">
            {error}
          </p>
        )}

        <SegmentedControl
          label={c("Admin sections", "管理分区")}
          semantics="nav"
          value={group}
          onChange={(next) => {
            const target = ADMIN_GROUPS.find((item) => item.id === next)!;
            openTab(lastTab[next] ?? target.items[0][0]);
          }}
          options={ADMIN_GROUPS.map((item) => ({
            value: item.id,
            label: c(item.label[0], item.label[1]),
          }))}
        />

        <Tabs value={tab} onValueChange={(next) => openTab(next as AdminTab)}>
          <TabsList variant="default">
            {ADMIN_GROUPS.find((item) => item.id === group)!.items.map(([id, en, zh]) => (
              <TabsTrigger key={id} value={id}>
                {c(en, zh)}
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="automations" className="mt-6">
            <AutomationRunsPanel key={profile.id} adminId={profile.id} onOpen={openTab} />
          </TabsContent>

          <TabsContent value="growth" className="mt-6">
            <GrowthPanel />
          </TabsContent>
          <TabsContent value="usage" className="mt-6">
            <ApiUsagePanel key={profile.id} adminId={profile.id} />
          </TabsContent>
          <TabsContent value="database" className="mt-6 space-y-8">
            <SettingsGroup label={c("Overview", "概览")}>
              {[
                { label: c("Tables", "数据表"), value: tableCount },
                { label: c("Total records", "记录总数"), value: recordCount },
              ].map((item) => (
                <SettingsRow key={item.label} label={item.label}>
                  <span className="figure text-base font-semibold text-foreground">
                    {item.value.toLocaleString()}
                  </span>
                </SettingsRow>
              ))}
            </SettingsGroup>
            <SettingsGroup label={c("Tables", "数据表")}>
              {Object.entries(tables).map(([name, count]) => (
                <SettingsRow
                  key={name}
                  label={<span className="break-all font-mono text-[0.8125rem]">{name}</span>}
                >
                  <span className="figure">{count.toLocaleString()}</span>
                </SettingsRow>
              ))}
            </SettingsGroup>
          </TabsContent>

          <TabsContent value="users" className="mt-6 space-y-4">
            <SearchInput
              shortcut="mod+k"
              aria-label="搜索用户"
              placeholder="搜索邮箱或用户名"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              containerClassName="w-full max-w-md"
            />
            <SettingsGroup label="用户">
              {users.map((user) => (
                <SettingsRow
                  key={user.id}
                  label={
                    <span className="flex min-w-0 flex-col">
                      <span className="break-all">{user.email}</span>
                      {user.username && (
                        <span className="text-[0.8125rem] font-normal text-muted-foreground">
                          {user.username}
                        </span>
                      )}
                    </span>
                  }
                >
                  <span className="inline-flex items-center gap-2">
                    {user.is_admin && (
                      <span className="rounded-full bg-positive/10 px-2 py-0.5 text-[0.6875rem] font-semibold text-positive">
                        管理员
                      </span>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy || user.id === profile.id}
                      onClick={() =>
                        void proxyAction(
                          `/api/v1/admin/users/${user.id}/admin?is_admin=${!user.is_admin}`,
                          "PATCH",
                        )
                      }
                    >
                      {user.is_admin ? "取消管理员" : "设为管理员"}
                    </Button>
                  </span>
                </SettingsRow>
              ))}
            </SettingsGroup>
            <div className="flex flex-wrap items-center justify-between gap-3 ">
              <span className="figure text-sm text-muted-foreground">
                第 {page} 页 · 共 {total} 人
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy || page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  上一页
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy || page * 25 >= total}
                  onClick={() => setPage(page + 1)}
                >
                  下一页
                </Button>
              </div>
            </div>
          </TabsContent>

          <TabsContent
            value="xhs"
            forceMount
            className="mt-6 space-y-10 data-[state=inactive]:hidden"
          >
            <AutomationJobPanel adminId={profile.id} job="xhs" active={tab === "xhs"} />
            <XhsSentimentImporter />
          </TabsContent>
          <TabsContent
            value="fear-greed"
            forceMount
            className="mt-6 space-y-10 data-[state=inactive]:hidden"
          >
            <AutomationJobPanel
              adminId={profile.id}
              job="fear-greed"
              active={tab === "fear-greed"}
            />
            <FearGreedImporter />
          </TabsContent>
          <TabsContent value="events" forceMount className="mt-6 data-[state=inactive]:hidden">
            <MarketEventManager />
          </TabsContent>
          <TabsContent
            value="person-updates"
            forceMount
            className="mt-6 data-[state=inactive]:hidden"
          >
            <PersonUpdatesManager />
          </TabsContent>
          <TabsContent value="options" className="mt-6">
            <OptionsActivityManager />
          </TabsContent>
          <TabsContent value="comments" className="mt-6">
            <CommunityCommentsManager />
          </TabsContent>
          <TabsContent value="email" className="mt-6">
            <EmailSettingsManager />
          </TabsContent>
          <TabsContent value="institutions" className="mt-6">
            <InstitutionManager />
          </TabsContent>
          <TabsContent value="briefs" className="mt-6">
            <DailyBriefImporter />
          </TabsContent>
          <TabsContent value="youtube" className="mt-6 space-y-10">
            <YouTubeAutoImportPanel onImported={refresh} />
            <YouTubeOpinionImporter onImported={() => void refresh()} />
          </TabsContent>
          <TabsContent value="x" className="mt-6 space-y-10">
            <AutomationJobPanel adminId={profile.id} job="x" />
            <XSentimentStatus adminId={profile.id} />
            <XCrawlerSettingsPanel />
            <XContentManager onSaved={() => void refresh()} />
          </TabsContent>
          <TabsContent value="creators" className="mt-6">
            <YouTubeCreatorManager />
          </TabsContent>
        </Tabs>
      </div>
    </DashboardLayout>
  );
}
