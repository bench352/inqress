import service.event_stream

companion_stream_manager = service.event_stream.StreamBus(
    sticky_policy=service.event_stream.StickyPolicy.UNTIL_LAST_UNSUBSCRIBE
)
