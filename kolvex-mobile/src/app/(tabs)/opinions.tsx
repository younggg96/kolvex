// The Web's KOL opinions: one source switcher (YouTube, Reddit, X, RedNote) over each source's page.
// Wide windows pick the source in the desktop sidebar (`?source=`), as the Web's sidebar does.
import { useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { MenuHeader } from "../../components/AppDrawer";
import { Filters } from "../../components/Content";
import { RedditHeat } from "../../components/RedditHeat";
import { SentimentDigest } from "../../components/SentimentDigest";
import { Page } from "../../components/UI";
import { XOverview } from "../../components/XOverview";
import { YouTubeOverview } from "../../components/YouTubeOverview";
import { useDesktop } from "../../lib/layout";
import { OPINION_SOURCES } from "../../lib/menuItems";

const isSource = (value: unknown): value is string =>
  OPINION_SOURCES.some(([key]) => key === value);

export default function Opinions() {
  const desktop = useDesktop();
  const params = useLocalSearchParams<{ source?: string }>();
  // Phones switch sources in the page; wide windows pick them in the sidebar (`?source=`).
  const [picked, setPicked] = useState(
    isSource(params.source) ? params.source : "youtube",
  );
  const source = desktop
    ? isSource(params.source)
      ? params.source
      : "youtube"
    : picked;
  const [xView, setXView] = useState("posts");
  const [revision, setRevision] = useState(0);
  const xTabs = (
    <Filters
      size="sm"
      values={[
        ["posts", "推文"],
        ["sentiment", "每日情绪"],
      ]}
      value={xView}
      onChange={setXView}
    />
  );
  return (
    <Page
      title="KOL 观点"
      hideTitle
      onRefresh={() => setRevision((v) => v + 1)}
      floatingHeader={
        desktop ? undefined : (
          <MenuHeader>
            {(width) => (
              <Filters
                values={OPINION_SOURCES}
                value={source}
                onChange={setPicked}
                maxWidth={width}
              />
            )}
          </MenuHeader>
        )
      }
    >
      {source === "youtube" ? (
        <YouTubeOverview revision={revision} />
      ) : source === "reddit" ? (
        <RedditHeat revision={revision} />
      ) : source === "xhs" ? (
        <SentimentDigest
          platform="xhs"
          title="小红书情绪"
          revision={revision}
        />
      ) : xView === "sentiment" ? (
        <SentimentDigest
          platform="x"
          title="X 博主观点"
          tabs={xTabs}
          revision={revision}
        />
      ) : (
        <XOverview revision={revision} tabs={xTabs} />
      )}
    </Page>
  );
}
