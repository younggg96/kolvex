// The Web's search discovery (components/decision/SearchDiscovery.tsx) at phone size:
// list cards with a source switch, ranked stock rows with logos in two columns, creator
// rows with avatars, then the latest research, news and briefs as compact rows. Wide
// windows take the Web's desktop sizes, with creators in one column beside the stocks.
import { useState, type ReactNode } from "react";
import { Image, Pressable, View } from "react-native";
import { useText } from "../../lib/i18n";
import { useDesktop } from "../../lib/layout";
import { useTheme } from "../../lib/theme";
import { CompanyLogo } from "../CompanyLogo";
import { Filters } from "../Content";
import { TextLink } from "../TextLink";
import { Copy, Failure, Glass, Skeleton, phone } from "../UI";

export type Pick = {
  key: string;
  title: string;
  detail: ReactNode;
  onPress: () => void;
};

/** The Web's ViewAll, named after its section for screen readers. */
function ViewAll({ title, onPress }: { title: string; onPress: () => void }) {
  const text = useText();
  return (
    <TextLink
      title="查看全部"
      label={`${text("查看全部")} ${text(title)}`}
      onPress={onPress}
    />
  );
}

/** The Web's DiscoverySection header: an h2 and a "View all" text link. */
export function DiscoverySection({
  title,
  onViewAll,
  fill = false,
  children,
}: {
  title: string;
  onViewAll?: () => void;
  /** Take the height of the card beside it; the card itself sets `flexGrow`. */
  fill?: boolean;
  children: ReactNode;
}) {
  const desktop = useDesktop();
  return (
    <View style={{ gap: 6, flexGrow: fill ? 1 : undefined }}>
      <View
        style={{
          minHeight: 38,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Copy size={desktop ? 18 : 16} bold>
          {title}
        </Copy>
        {!!onViewAll && <ViewAll title={title} onPress={onViewAll} />}
      </View>
      {children}
    </View>
  );
}

function Avatar({ uri, size }: { uri?: string | null; size: number }) {
  const t = useTheme();
  return uri ? (
    <Image
      source={{ uri }}
      style={{ width: size, height: size, borderRadius: size / 2 }}
    />
  ) : (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: t.wash,
      }}
    />
  );
}

/** Rows in one or two columns; `fill` spreads them over the height of the card. */
function Grid({
  children,
  columns = 2,
  fill = false,
}: {
  children: ReactNode[];
  columns?: 1 | 2;
  fill?: boolean;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        columnGap: 8,
        flexGrow: fill ? 1 : undefined,
        alignContent: fill ? "space-between" : undefined,
      }}
    >
      {children.map((child, index) => (
        <View
          key={index}
          style={{ width: columns === 1 ? "100%" : "48%", flexGrow: 1 }}
        >
          {child}
        </View>
      ))}
    </View>
  );
}

/** One stock or creator: picture, name and a quiet second line. */
function PickRow({
  rank,
  picture,
  title,
  detail,
  minHeight,
  onPress,
}: {
  rank?: number;
  picture: (size: number) => ReactNode;
  title: string;
  detail: string;
  minHeight: number;
  onPress: () => void;
}) {
  const t = useTheme();
  const desktop = useDesktop();
  const [hover, setHover] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title} ${detail}`}
      onPress={onPress}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: desktop ? 10 : 8,
        minHeight,
        paddingVertical: 4,
        paddingHorizontal: desktop ? 6 : 2,
        borderRadius: phone(12),
        backgroundColor: pressed || hover ? t.wash : "transparent",
      })}
    >
      {rank !== undefined && (
        <View style={{ width: desktop ? 18 : 14, alignItems: "center" }}>
          <Copy size={desktop ? 12 : 11} muted localize={false}>
            {String(rank)}
          </Copy>
        </View>
      )}
      {picture(desktop ? 32 : 24)}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Copy size={desktop ? 14 : 12} bold lines={1} localize={false}>
          {title}
        </Copy>
        <Copy size={desktop ? 12 : 11} muted lines={1} localize={false}>
          {detail}
        </Copy>
      </View>
    </Pressable>
  );
}

function GridSkeleton({
  count,
  columns,
  fill,
  minHeight,
}: {
  count: number;
  columns?: 1 | 2;
  fill?: boolean;
  minHeight: number;
}) {
  const avatar = useDesktop() ? 32 : 24;
  return (
    <Grid columns={columns} fill={fill}>
      {Array.from({ length: count }, (_, i) => (
        <View
          key={i}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            minHeight,
          }}
        >
          <Skeleton width={avatar} height={avatar} radius={avatar / 2} />
          <View style={{ flex: 1, gap: 6 }}>
            <Skeleton width="50%" height={12} />
            <Skeleton width={i % 2 ? "60%" : "80%"} height={10} />
          </View>
        </View>
      ))}
    </Grid>
  );
}

function Toolbar({
  values,
  value,
  onChange,
  note,
}: {
  values: readonly (readonly [string, string])[];
  value: string;
  onChange: (value: string) => void;
  note?: string;
}) {
  const desktop = useDesktop();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
        marginBottom: desktop ? 12 : 6,
      }}
    >
      <Filters size="sm" values={values} value={value} onChange={onChange} />
      {!!note && (
        <Copy size={12} muted>
          {note}
        </Copy>
      )}
    </View>
  );
}

type SourceState = {
  loading: boolean;
  error?: string;
  refresh: () => void;
};

export function TrendingStocks({
  youtube,
  reddit,
  sources,
  fill = false,
  onOpen,
  onViewAll,
}: {
  youtube: { ticker: string; name: string }[];
  reddit: { ticker: string; name: string }[];
  sources: Record<"youtube" | "reddit", SourceState>;
  /** Beside the creators card: match its height. */
  fill?: boolean;
  onOpen: (stock: { ticker: string; name: string }) => void;
  onViewAll: (source: string) => void;
}) {
  const desktop = useDesktop();
  const minHeight = desktop ? 56 : phone(60);
  const [source, setSource] = useState("youtube");
  const request = source === "youtube" ? sources.youtube : sources.reddit;
  const stocks = source === "youtube" ? youtube : reddit;
  return (
    <DiscoverySection
      title="热议股票"
      fill={fill}
      onViewAll={() => onViewAll(source)}
    >
      <Glass
        style={{
          padding: desktop ? 16 : 12,
          flexGrow: fill ? 1 : undefined,
        }}
      >
        <Toolbar
          values={[
            ["youtube", "YouTube"],
            ["reddit", "Reddit"],
          ]}
          value={source}
          onChange={setSource}
          note={source === "youtube" ? "按累计观点数" : "过去 24 小时"}
        />
        {stocks.length ? (
          <Grid fill={fill}>
            {stocks.map((stock, index) => (
              <PickRow
                key={stock.ticker}
                rank={index + 1}
                picture={(size) => (
                  <CompanyLogo symbol={stock.ticker} size={size} />
                )}
                title={stock.ticker}
                detail={stock.name}
                minHeight={minHeight}
                onPress={() => onOpen(stock)}
              />
            ))}
          </Grid>
        ) : request.error ? (
          <Failure message={request.error} retry={request.refresh} />
        ) : request.loading ? (
          <GridSkeleton count={12} fill={fill} minHeight={minHeight} />
        ) : (
          <Copy size={12} muted>
            暂时没有热议股票。
          </Copy>
        )}
      </Glass>
    </DiscoverySection>
  );
}

export type CreatorPick = {
  key: string;
  title: string;
  detail: string;
  avatar?: string | null;
  onPress: () => void;
};

export function DiscoverCreators({
  youtube,
  x,
  sources,
  fill = false,
  onViewAll,
}: {
  youtube: CreatorPick[];
  x: CreatorPick[];
  sources: Record<"youtube" | "x", SourceState>;
  /** The narrow column beside the stocks: one creator per line, matching heights. */
  fill?: boolean;
  onViewAll: (source: string) => void;
}) {
  const desktop = useDesktop();
  const columns = fill ? 1 : 2;
  const minHeight = desktop ? 48 : phone(44);
  const [source, setSource] = useState("youtube");
  const request = source === "youtube" ? sources.youtube : sources.x;
  const creators = source === "youtube" ? youtube : x;
  return (
    <DiscoverySection
      title="发现创作者"
      fill={fill}
      onViewAll={() => onViewAll(source)}
    >
      <Glass
        style={{
          padding: desktop ? 16 : 12,
          flexGrow: fill ? 1 : undefined,
        }}
      >
        <Toolbar
          values={[
            ["youtube", "YouTube"],
            ["x", "X 创作者"],
          ]}
          value={source}
          onChange={setSource}
        />
        {creators.length ? (
          <Grid columns={columns} fill={fill}>
            {creators.map((creator) => (
              <PickRow
                key={creator.key}
                picture={(size) => <Avatar uri={creator.avatar} size={size} />}
                title={creator.title}
                detail={creator.detail}
                minHeight={minHeight}
                onPress={creator.onPress}
              />
            ))}
          </Grid>
        ) : request.error ? (
          <Failure message={request.error} retry={request.refresh} />
        ) : request.loading ? (
          <GridSkeleton
            count={8}
            columns={columns}
            fill={fill}
            minHeight={minHeight}
          />
        ) : (
          <Copy size={12} muted>
            暂时没有创作者。
          </Copy>
        )}
      </Glass>
    </DiscoverySection>
  );
}

/** Compact rows for the latest research, news and briefs. */
export function LatestRows({
  title,
  rows,
  onViewAll,
  logo,
  multiline = false,
}: {
  title: string;
  rows: (Pick & {
    ticker?: string;
    leading?: ReactNode;
    trailing?: ReactNode;
  })[];
  onViewAll: () => void;
  logo?: boolean;
  multiline?: boolean;
}) {
  const t = useTheme();
  return (
    <DiscoverySection title={title} onViewAll={onViewAll}>
      <Glass style={{ paddingHorizontal: 12, paddingVertical: 6 }}>
        {rows.map((row, index) => (
          <Pressable
            key={row.key}
            accessibilityRole="button"
            onPress={row.onPress}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: multiline ? "flex-start" : "center",
              gap: 8,
              minHeight: multiline ? 56 : 44,
              paddingVertical: 8,
              paddingHorizontal: 2,
              borderTopWidth: index ? 1 : 0,
              borderColor: t.border,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            {row.leading}
            {logo && !!row.ticker && (
              <CompanyLogo symbol={row.ticker} size={24} />
            )}
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <Copy
                size={14}
                bold={!multiline}
                lines={multiline ? 2 : 1}
                localize={false}
              >
                {row.title}
              </Copy>
              <Copy size={12} muted lines={1} localize={false}>
                {row.detail}
              </Copy>
            </View>
            {typeof row.trailing === "string" ? (
              <Copy size={12} muted localize={false}>
                {row.trailing}
              </Copy>
            ) : (
              row.trailing
            )}
          </Pressable>
        ))}
      </Glass>
    </DiscoverySection>
  );
}
