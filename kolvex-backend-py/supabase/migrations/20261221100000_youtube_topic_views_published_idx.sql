-- 话题热度榜按视频发布时间取窗口内的话题观点（见 docs/topic-trending.md）。
create index youtube_topic_views_published_idx
    on public.youtube_topic_views (video_published_at desc);
