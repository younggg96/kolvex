"use client";

import Link from "next/link";
import KolvexWordmark from "@/components/common/KolvexWordmark";
import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import {
  ArrowRight,
  ChevronRight,
  PanelLeftClose,
  PanelLeft,
  Search,
  MessageSquareText,
} from "lucide-react";
import { useDecisionCommand } from "@/components/decision/CommandLayer";
import { useCopy } from "@/components/decision/shared";
import {
  MAIN_NAV_ITEMS,
  NAV_GROUPS,
  SEARCH_HREF,
  activeNavGroup,
  isNavItemActive,
  isMainNavItemActive,
  opinionSourceTitle,
  type NavGroupId,
} from "./navItems";
import UserMenu from "@/components/user/UserMenu";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Sidebar as SidebarPrimitive,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarMenuSub,
  SidebarMenuSubItem,
  SidebarMenuSubButton,
  useSidebar,
} from "@/components/ui/sidebar";
import { useBreakpoints } from "@/hooks";
import { useTranslation } from "@/lib/i18n";
import { isProductFeatureEnabled } from "@/lib/productFeatures";

const CHAT_HREF = "/dashboard/chat";
const OPEN_GROUPS_KEY = "kolvex:sidebar-groups";

interface AppSidebarProps {
  onNavigate?: () => void;
}

function AppSidebar({ onNavigate }: AppSidebarProps) {
  const pathname = usePathname();
  const { state, toggleSidebar, isInitialized, setOpenMobile } = useSidebar();
  const { t, locale } = useTranslation();
  const c = useCopy();
  const { openAsk, canAsk } = useDecisionCommand();
  const [isMounted, setIsMounted] = useState(false);
  const { isMobile, isTablet } = useBreakpoints();
  const currentGroup = activeNavGroup(pathname);
  const [openGroups, setOpenGroups] = useState<NavGroupId[]>(currentGroup ? [currentGroup] : []);

  const enabledItems = MAIN_NAV_ITEMS.filter((item) => isProductFeatureEnabled(item.featureId));
  const chat = enabledItems.find((item) => item.href === CHAT_HREF);
  const chatActive = isNavItemActive(pathname, CHAT_HREF);

  // AI Chat lives in the header; group the remaining routes in the scroller.
  const groups = NAV_GROUPS.map((group) => ({
    ...group,
    title: t(group.titleKey),
    items: enabledItems
      .filter((item) => item.group === group.id && item.href !== CHAT_HREF)
      .map((item) => ({ ...item, title: t(item.titleKey) })),
  })).filter((group) => group.items.length > 0);

  const handleNavigate = () => {
    setOpenMobile(false);
    onNavigate?.();
  };

  useEffect(() => {
    setOpenMobile(false);
  }, [pathname, setOpenMobile]);

  useEffect(() => {
    setIsMounted(true);
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(OPEN_GROUPS_KEY) ?? "[]");
      if (Array.isArray(saved))
        setOpenGroups((open) =>
          NAV_GROUPS.map((group) => group.id).filter(
            (id) => open.includes(id) || saved.includes(id),
          ),
        );
    } catch {
      /* Keep the current page's group open when storage is unavailable. */
    }
  }, []);

  // Arriving on a page opens its group, so the highlighted row is never hidden.
  useEffect(() => {
    if (currentGroup)
      setOpenGroups((open) => (open.includes(currentGroup) ? open : [...open, currentGroup]));
  }, [currentGroup]);

  const toggleGroup = (id: NavGroupId, open: boolean) => {
    const next = open ? [...openGroups, id] : openGroups.filter((group) => group !== id);
    setOpenGroups(next);
    try {
      localStorage.setItem(OPEN_GROUPS_KEY, JSON.stringify(next));
    } catch {
      /* Groups still fold without storage. */
    }
  };

  const isActive = (href: string) => isNavItemActive(pathname, href);

  return (
    <SidebarPrimitive variant="sidebar" collapsible="icon" className="app-sidebar !border-r-0">
      {/* Fixed top: brand, expand/collapse toggle, and global entry points. */}
      <SidebarHeader className="gap-4">
        <div className="flex items-center justify-between gap-2 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:items-center">
          <Link
            href="/dashboard"
            className="flex items-center gap-2 py-2 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:w-full"
            onClick={handleNavigate}
          >
            <KolvexWordmark height={18} className="group-data-[collapsible=icon]:hidden" />
            {/* eslint-disable-next-line @next/next/no-img-element -- static square app icon for the collapsed rail */}
            <img
              src="/brand/kolvex-icon-small.png"
              alt="Kolvex"
              width={32}
              height={32}
              className="hidden size-8 rounded-md group-data-[collapsible=icon]:block"
            />
          </Link>
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleSidebar}
            className="hidden size-8 rounded-full text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground lg:flex group-data-[collapsible=icon]:size-10"
            aria-label={t("sidebar.toggleSidebar")}
            title={t("sidebar.toggleSidebar")}
          >
            {state === "expanded" ? (
              <PanelLeftClose aria-hidden="true" className="size-4" />
            ) : (
              <PanelLeft aria-hidden="true" className="size-[1.125rem]" />
            )}
          </Button>
        </div>

        <SidebarMenu>
          {chat && (
            <SidebarMenuItem>
              <Link
                href={chat.href}
                onClick={handleNavigate}
                aria-current={chatActive ? "page" : undefined}
                title={state === "collapsed" ? t(chat.titleKey) : undefined}
                className="sidebar-chat-cta flex h-11 w-full items-center gap-3 rounded-[var(--radius-control)] px-3 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:rounded-full group-data-[collapsible=icon]:size-10 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0"
              >
                <chat.icon
                  aria-hidden="true"
                  className="sidebar-chat-icon size-[1.125rem] shrink-0"
                />
                <span className="min-w-0 truncate group-data-[collapsible=icon]:sr-only">
                  {t(chat.titleKey)}
                </span>
                {chatActive ? (
                  <span
                    aria-hidden="true"
                    className="sidebar-chat-live ml-auto shrink-0 group-data-[collapsible=icon]:hidden"
                  />
                ) : (
                  <ArrowRight
                    aria-hidden="true"
                    className="sidebar-chat-arrow ml-auto size-4 shrink-0 group-data-[collapsible=icon]:hidden"
                  />
                )}
              </Link>
            </SidebarMenuItem>
          )}
          {canAsk && (
            <SidebarMenuItem>
              <SidebarMenuButton
                onClick={() => {
                  handleNavigate();
                  openAsk();
                }}
                tooltip={c("Ask Kolvex", "询问 Kolvex")}
                className="bg-foreground/[0.05] group-data-[collapsible=icon]:bg-transparent"
              >
                <MessageSquareText />
                <span className="flex-1">{c("Ask Kolvex…", "询问 Kolvex…")}</span>
                <kbd className="px-1 font-sans text-[0.625rem] leading-4 text-muted-foreground group-data-[collapsible=icon]:hidden">
                  ⌘K
                </kbd>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              isActive={isActive(SEARCH_HREF)}
              onClick={handleNavigate}
              tooltip={c("Search", "探索")}
            >
              <Link href={SEARCH_HREF} aria-current={isActive(SEARCH_HREF) ? "page" : undefined}>
                <Search aria-hidden="true" />
                <span>{c("Search", "探索")}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      {/* Scrolling middle: scenario groups that fold. The icon rail has no labels to fold
          by, so it always shows every route. Spacing, not lines, separates them. */}
      <SidebarContent className="gap-2 py-4 group-data-[collapsible=icon]:gap-4">
        {groups.map((group) => (
          <Collapsible
            key={group.id}
            asChild
            open={state === "collapsed" || openGroups.includes(group.id)}
            onOpenChange={(open) => toggleGroup(group.id, open)}
          >
            <SidebarGroup>
              {state === "expanded" && (
                <SidebarGroupLabel
                  asChild
                  className="group/trigger !h-11 w-full justify-between !text-sm !font-semibold !text-foreground transition-colors hover:bg-foreground/[0.05] focus-visible:bg-foreground/[0.06] focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <CollapsibleTrigger>
                    {group.title}
                    <ChevronRight
                      aria-hidden="true"
                      className="text-muted-foreground transition-transform duration-200 group-data-[state=open]/trigger:rotate-90 motion-reduce:transition-none"
                    />
                  </CollapsibleTrigger>
                </SidebarGroupLabel>
              )}
              <CollapsibleContent>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {group.items.map((item) => {
                      const active = isMainNavItemActive(pathname, item);
                      // Collapsed rail: a parent with sub-links (Creator Opinions) becomes one
                      // icon per source, so every source stays one click away without labels.
                      if (item.children && state === "collapsed") {
                        return item.children.map((child) => {
                          const title = opinionSourceTitle(child, locale);
                          const childActive = isActive(child.href);
                          return (
                            <SidebarMenuItem key={child.href}>
                              <SidebarMenuButton
                                asChild
                                isActive={childActive}
                                onClick={handleNavigate}
                                tooltip={title}
                              >
                                <Link
                                  href={child.href}
                                  aria-current={childActive ? "page" : undefined}
                                >
                                  <child.icon aria-hidden="true" />
                                  <span>{title}</span>
                                </Link>
                              </SidebarMenuButton>
                            </SidebarMenuItem>
                          );
                        });
                      }
                      const hasChildren = Boolean(item.children);
                      return (
                        <SidebarMenuItem key={item.href}>
                          <SidebarMenuButton
                            asChild
                            // A parent with sub-links marks its section, not the page:
                            // the child row carries the highlight so only one row is filled.
                            isActive={!hasChildren && active}
                            data-section-active={hasChildren && active ? "true" : undefined}
                            onClick={handleNavigate}
                            tooltip={item.title}
                          >
                            <Link
                              href={item.href}
                              aria-current={!hasChildren && active ? "page" : undefined}
                            >
                              <item.icon aria-hidden="true" />
                              <span>{item.title}</span>
                              {item.badge && (
                                <span className="ml-auto text-xs font-normal opacity-60 group-data-[collapsible=icon]:hidden">
                                  {item.badge}
                                </span>
                              )}
                            </Link>
                          </SidebarMenuButton>
                          {item.children && (
                            <SidebarMenuSub className="mt-1 pl-6" aria-label={item.title}>
                              {item.children.map((child) => (
                                <SidebarMenuSubItem key={child.href}>
                                  <SidebarMenuSubButton
                                    asChild
                                    isActive={isActive(child.href)}
                                    onClick={handleNavigate}
                                  >
                                    <Link
                                      href={child.href}
                                      aria-current={isActive(child.href) ? "page" : undefined}
                                    >
                                      <child.icon aria-hidden="true" />
                                      <span>{opinionSourceTitle(child, locale)}</span>
                                    </Link>
                                  </SidebarMenuSubButton>
                                </SidebarMenuSubItem>
                              ))}
                            </SidebarMenuSub>
                          )}
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                </SidebarGroupContent>
              </CollapsibleContent>
            </SidebarGroup>
          </Collapsible>
        ))}
      </SidebarContent>

      {/* Fixed bottom: the account card, which is also the way into Settings.
          Admin and sign-out live on the Settings page, so they are not repeated here.
          Upgrade and Help (UPGRADE_HREF / HELP_HREF) are hidden until pricing and a
          help centre exist. */}
      <SidebarFooter>
        <UserMenu
          onNavigate={handleNavigate}
          isCollapsed={
            isMounted && isInitialized && state === "collapsed" && !isMobile && !isTablet
          }
        />
      </SidebarFooter>
    </SidebarPrimitive>
  );
}

export default AppSidebar;
