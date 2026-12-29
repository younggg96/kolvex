"use client";

import { ContentLoading } from "@/components/ui/content-loading";
import { Skeleton } from "@/components/ui/skeleton";
import { useState, useEffect, useCallback, useRef } from "react";
import { Trash2, MessagesSquare } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { useCopy } from "@/components/decision/shared";
import { useTranslation } from "@/lib/i18n";
import type { ChatHistoryItem } from "./types";
import * as chatApi from "@/lib/chatApi";

type Copy = (en: string, zh: string) => string;

function formatRelativeTime(date: Date, copy: Copy, locale: string): string {
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return copy("Just now", "刚刚");
  if (diffMins < 60) return copy(`${diffMins}m ago`, `${diffMins} 分钟前`);
  if (diffHours < 24) return copy(`${diffHours}h ago`, `${diffHours} 小时前`);
  if (diffDays < 7) return copy(`${diffDays}d ago`, `${diffDays} 天前`);

  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
  }).format(date);
}

function groupConversationsByDate(conversations: ChatHistoryItem[]) {
  const today: ChatHistoryItem[] = [];
  const yesterday: ChatHistoryItem[] = [];
  const thisWeek: ChatHistoryItem[] = [];
  const older: ChatHistoryItem[] = [];

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterdayStart = new Date(todayStart.getTime() - 86400000);
  const weekStart = new Date(todayStart.getTime() - 7 * 86400000);

  conversations.forEach((conv) => {
    const convDate = new Date(conv.updatedAt);
    if (convDate >= todayStart) {
      today.push(conv);
    } else if (convDate >= yesterdayStart) {
      yesterday.push(conv);
    } else if (convDate >= weekStart) {
      thisWeek.push(conv);
    } else {
      older.push(conv);
    }
  });

  return { today, yesterday, thisWeek, older };
}

interface ChatSidebarContentProps {
  isCollapsed?: boolean;
  enabled?: boolean;
  onNavigate?: () => void;
}

export function ChatSidebarContent({
  isCollapsed = false,
  enabled = true,
  onNavigate,
}: ChatSidebarContentProps) {
  const router = useRouter();
  const pathname = usePathname();
  const copy = useCopy();
  const [conversations, setConversations] = useState<ChatHistoryItem[]>([]);
  const [currentConversationId, setCurrentConversationId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const needsRefresh = useRef(true);
  const inFlight = useRef(false);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  useEffect(() => {
    const id = pathname.match(/^\/dashboard\/chat\/([^/]+)$/)?.[1] || null;
    setCurrentConversationId(id);
  }, [pathname]);

  // Load conversations from API
  const loadConversations = useCallback(async () => {
    if (typeof window === "undefined" || !enabledRef.current || inFlight.current) return;
    inFlight.current = true;
    needsRefresh.current = false;
    setIsLoading(true);

    try {
      const response = await chatApi.getConversations();
      const apiConversations: ChatHistoryItem[] = response.conversations.map((conv) => ({
        id: conv.id,
        title: conv.title,
        preview: conv.messages[conv.messages.length - 1]?.content.slice(0, 100) || "",
        updatedAt: new Date(conv.updated_at),
        messageCount: conv.messages.length,
      }));
      setConversations(apiConversations);
    } catch (err) {
      needsRefresh.current = true;
      console.error("Failed to load conversations:", err);
    } finally {
      inFlight.current = false;
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (enabled && needsRefresh.current) void loadConversations();
  }, [enabled, loadConversations]);

  useEffect(() => {
    // Listen for current chat changes (from useChatHistory)
    const handleCurrentChatChange = (e: CustomEvent<{ id: string | null }>) => {
      setCurrentConversationId(e.detail.id);
    };

    // Listen for conversation updates (refresh list when new message added)
    const handleConversationUpdate = () => {
      needsRefresh.current = true;
      if (enabledRef.current) void loadConversations();
    };

    window.addEventListener("kolvex:currentChatChanged", handleCurrentChatChange as EventListener);
    window.addEventListener("kolvex:conversationUpdated", handleConversationUpdate);

    return () => {
      window.removeEventListener(
        "kolvex:currentChatChanged",
        handleCurrentChatChange as EventListener,
      );
      window.removeEventListener("kolvex:conversationUpdated", handleConversationUpdate);
    };
  }, [loadConversations]);

  // Handle select conversation
  const handleSelectConversation = useCallback(
    (id: string) => {
      setCurrentConversationId(id);

      // Navigate to specific chat page
      onNavigate?.();
      router.push(`/dashboard/chat/${id}`);
    },
    [router, onNavigate],
  );

  // Handle delete conversation
  const handleDeleteConversation = useCallback(
    async (id: string) => {
      try {
        await chatApi.deleteConversation(id);

        // Update local state immediately
        const remaining = conversations.filter((c) => c.id !== id);
        setConversations(remaining);

        if (currentConversationId === id) {
          onNavigate?.();
          setCurrentConversationId(null);

          // Navigate: if there are other conversations, go to the most recent one;
          // otherwise go to new chat page
          if (remaining.length > 0) {
            router.push(`/dashboard/chat/${remaining[0].id}`);
          } else {
            router.push("/dashboard/chat");
          }
        }
      } catch (err) {
        console.error("Failed to delete conversation:", err);
      }
    },
    [currentConversationId, conversations, router, onNavigate],
  );

  const grouped = groupConversationsByDate(conversations);

  // Collapsed state - hide content
  if (isCollapsed || !enabled) {
    return null;
  }

  // Show loading state
  if (isLoading) {
    return (
      <ContentLoading className="min-h-0 pl-3">
        <div className="space-y-1">
          <Skeleton className="mx-2 my-1.5 h-3 w-12 rounded-md" />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-start gap-2 p-2">
              <Skeleton className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded" />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <Skeleton className={i % 2 ? "h-3.5 w-3/5 rounded-md" : "h-3.5 w-4/5 rounded-md"} />
                <Skeleton className="h-2.5 w-12 rounded-md" />
              </div>
            </div>
          ))}
        </div>
      </ContentLoading>
    );
  }

  if (conversations.length === 0) {
    return (
      <p className="px-5 py-2 text-sm text-muted-foreground">
        {copy("No conversations yet", "还没有对话")}
      </p>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Conversations List */}
      <div className="flex-1 overflow-y-auto space-y-1 pl-3">
        <ConversationSection
          title={copy("Today", "今天")}
          conversations={grouped.today}
          currentConversationId={currentConversationId}
          onSelect={handleSelectConversation}
          onDelete={handleDeleteConversation}
        />
        <ConversationSection
          title={copy("Yesterday", "昨天")}
          conversations={grouped.yesterday}
          currentConversationId={currentConversationId}
          onSelect={handleSelectConversation}
          onDelete={handleDeleteConversation}
        />
        <ConversationSection
          title={copy("This Week", "本周")}
          conversations={grouped.thisWeek}
          currentConversationId={currentConversationId}
          onSelect={handleSelectConversation}
          onDelete={handleDeleteConversation}
        />
        <ConversationSection
          title={copy("Older", "更早")}
          conversations={grouped.older}
          currentConversationId={currentConversationId}
          onSelect={handleSelectConversation}
          onDelete={handleDeleteConversation}
        />
      </div>
    </div>
  );
}

interface ConversationSectionProps {
  title: string;
  conversations: ChatHistoryItem[];
  currentConversationId?: string | null;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
}

function ConversationSection({
  title,
  conversations,
  currentConversationId,
  onSelect,
  onDelete,
}: ConversationSectionProps) {
  if (conversations.length === 0) return null;

  return (
    <div>
      <h3 className="px-2 py-1 text-xs font-semibold text-muted-foreground">{title}</h3>
      {conversations.map((conv) => (
        <ConversationItem
          key={conv.id}
          conversation={conv}
          isActive={conv.id === currentConversationId}
          onSelect={() => onSelect(conv.id)}
          onDelete={() => onDelete(conv.id)}
        />
      ))}
    </div>
  );
}

interface ConversationItemProps {
  conversation: ChatHistoryItem;
  isActive: boolean;
  onSelect: () => void;
  onDelete: () => void;
}

function ConversationItem({ conversation, isActive, onSelect, onDelete }: ConversationItemProps) {
  const [showDelete, setShowDelete] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const copy = useCopy();
  const { t } = useTranslation();

  // Deleting is permanent and the control is always visible on phones, so it takes a second tap.
  useEffect(() => {
    if (!confirmingDelete) return;
    const timer = window.setTimeout(() => setConfirmingDelete(false), 3000);
    return () => window.clearTimeout(timer);
  }, [confirmingDelete]);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          onSelect();
        }
      }}
      onMouseEnter={() => setShowDelete(true)}
      onMouseLeave={() => setShowDelete(false)}
      className={cn(
        "group relative w-full flex items-start gap-2 p-2 rounded-2xl text-left transition-all duration-200 cursor-pointer",
        isActive
          ? "bg-foreground/10 text-foreground"
          : "text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground",
      )}
    >
      <MessagesSquare className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0 overflow-hidden pr-8 md:pr-0">
        <p className="text-[0.8125rem] font-medium truncate">{conversation.title}</p>
        <p className="text-xs text-muted-foreground truncate">
          {formatRelativeTime(new Date(conversation.updatedAt), copy, t("common.intlLocale"))}
        </p>
      </div>

      {/* Touch screens have no hover, so phones always show the delete control. */}
      <button
        type="button"
        aria-label={
          confirmingDelete
            ? copy("Tap again to delete", "再点一次删除")
            : copy("Delete conversation", "删除对话")
        }
        title={
          confirmingDelete
            ? copy("Tap again to delete", "再点一次删除")
            : copy("Delete conversation", "删除对话")
        }
        onClick={(e) => {
          e.stopPropagation();
          if (confirmingDelete) onDelete();
          else setConfirmingDelete(true);
        }}
        className={cn(
          "absolute right-1 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-negative/10 hover:text-negative md:h-7 md:w-7",
          confirmingDelete && "text-negative",
          !showDelete && !confirmingDelete && "md:hidden",
        )}
      >
        <Trash2 className="h-3.5 w-3.5 md:h-3 md:w-3" aria-hidden="true" />
      </button>
    </div>
  );
}
