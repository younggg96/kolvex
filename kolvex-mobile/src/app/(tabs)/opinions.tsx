// The Web's KOL opinions: one source switcher (YouTube, Reddit, X, 小红书) over each source's
// page. X keeps the Web's posts / daily sentiment switch under its heading.
import { useState } from "react";
import { MenuHeader } from "../../components/AppDrawer";
import { Filters } from "../../components/Content";
import { RedditHeat } from "../../components/RedditHeat";
import { SentimentDigest } from "../../components/SentimentDigest";
import { Page } from "../../components/UI";
import { XOverview } from "../../components/XOverview";
import { YouTubeOverview } from "../../components/YouTubeOverview";

export default function Opinions() {
  const [source, setSource] = useState("youtube");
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
        <MenuHeader>
          {(width) => (
            <Filters
              values={[
                ["youtube", "YouTube"],
                ["reddit", "Reddit"],
                ["x", "X"],
                ["xhs", "小红书"],
              ]}
              value={source}
              onChange={setSource}
              maxWidth={width}
            />
          )}
        </MenuHeader>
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
