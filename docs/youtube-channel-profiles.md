# YouTube creator profiles

The creator name in the YouTube opinions page opens a public channel profile.
The profile includes avatar/name, description, public subscriber count, public
video count, view count, channel link and the creator's imported stock opinions.

## Web creator directory

On the YouTube opinions page, the By Creator tab opens as a horizontal avatar rail. Select an avatar to visit that creator’s existing detail page. A ring marks creators with a video published in the preceding 24 hours, based on recorded video publication times or available upload coverage. View all opens the detailed list with channel handles, update dates and opinion counts. Avatar view switches back. Search, sentiment filters and sorting apply to both views.

## Delete a creator (administrators, Web)

Admin → Creator content → YouTube opinions (`/dashboard/admin?tab=creators`) has a delete
button on every creator row and a "Delete creator" button on a creator's opinions page. After confirmation it permanently removes the creator's
videos, stock opinions and video-level summaries (`youtube_stock_opinions`) and distilled
profiles (`youtube_creator_distillations`). There is no undo.

- Automatic import derives its tracking list from stored videos, so it stops following the
  creator. An import run already in progress skips the creator's remaining videos and
  records them as failed. See [YouTube 自动导入](youtube-auto-import.md).
- There is no blocklist: importing one of the creator's videos as JSON adds them back.
- Share links users already created are immutable snapshots and keep working; past import
  runs keep their log.
- API: `DELETE /api/v1/youtube-opinions/creators/{channel_id}` (administrators only) returns
  the number of deleted `videos` and `opinions`; an unknown creator returns 404. No migration.

## Share opinions from a video on Web

Use the share icon at the right end of a video card’s title row (it shares the video summary and the selected stock opinions), in the video feed or the creator’s video history.
The selector starts with all recorded opinions from that creator and video,
independent of the list’s current filters and pagination. The selected
opinions drive the PNG preview and copyable text, with attribution and a
link to the original video when available. See [Content sharing](content-sharing.md).

## Automatic lookup

Enable **YouTube Data API v3** in a Google Cloud project. Configure its API key as
`YOUTUBE_DATA_API_KEY` in the backend environment (Railway for production).
If this variable is absent, the backend uses `GOOGLE_API_KEY`; that key must also
have access to YouTube Data API v3. Never put the key in frontend variables.

Import the actual YouTube `channel.id` (UC followed by 22 characters), or include
`channel.handle` such as `@creator`. Channel URLs with a handle are also supported.
No channel-owner login is required for the public fields used here.

Successful lookups are cached for six hours, errors for five minutes. Opening a
profile fetches metadata; no videos are downloaded. Public profile reads only query creators with imported videos. Administrators can also [preview a new channel and import recent uploads](youtube-auto-import.md) before it appears in the directory. Keys are sent in a request header.

## Fallback

Without a usable key, the interface retains the imported name/avatar and optional
`channel.description`, `channel.country`, `channel.published_at`,
`channel.subscriber_count`, `channel.video_count` and `channel.view_count` fields.
Omit unknown counts rather than using zero. Set `channel.hidden_subscriber_count`
to true when subscribers are not public. Imported values are identified separately
from official YouTube data and should come from verified public information.

The profile shows unavailable/hidden counts as such. Public subscriber counts may
be rounded by YouTube. This feature does not retrieve private account information,
email addresses, phone numbers or private video statistics.

Official references:
- https://developers.google.com/youtube/v3/docs/channels/list
- https://developers.google.com/youtube/v3/docs/channels

## Video analysis without stock opinions

The import contract accepts an explicit `opinions: []` for macroeconomic or other
video-level analysis. Put the Chinese analysis in top-level `summary` (also read
from `video.summary`, `analysis.summary`, or a string `analysis`). The complete
JSON remains in `raw_payload`, even if no summary is supplied.

A video with no stock opinions is persisted in `youtube_stock_opinions` using an
empty ticker as the video-level key. This uses the existing unique video/ticker
constraint without a schema migration or fabricated stock symbol. Reimports
replace this record and prior stock rows through the same authoritative cleanup.
Public video groups expose creator metadata and `video_summary` independently
from their empty `opinions` array. Stock lists, counts, sentiment filters and
daily aggregates exclude the video-level record.

Web 的个股博主观点和视频列表会本地化简短的时间范围标签、日期和计数。视频标题、博主名称和观点原文保持来源文字。
