import asyncio

from app.core import redis as redis_module


def test_init_redis_keeps_retrying_until_connected(monkeypatch):
    service = redis_module.redis_service
    attempts = []

    async def fake_initialize():
        attempts.append(1)
        service._initialized = len(attempts) >= 3
        service._client = object() if service._initialized else None

    async def fake_close():
        service._initialized = False
        service._client = None

    monkeypatch.setattr(service, "initialize", fake_initialize)
    monkeypatch.setattr(service, "close", fake_close)

    async def scenario():
        await redis_module.init_redis(reconnect_interval=0.01)
        assert not service.is_connected
        for _ in range(100):
            if service.is_connected:
                break
            await asyncio.sleep(0.01)
        assert service.is_connected
        assert len(attempts) == 3
        await redis_module.close_redis()
        assert redis_module._reconnect_task is None

    asyncio.run(scenario())


def test_init_redis_does_not_start_retry_when_connected(monkeypatch):
    service = redis_module.redis_service

    async def fake_initialize():
        service._initialized = True
        service._client = object()

    async def fake_close():
        service._initialized = False
        service._client = None

    monkeypatch.setattr(service, "initialize", fake_initialize)
    monkeypatch.setattr(service, "close", fake_close)

    async def scenario():
        await redis_module.init_redis(reconnect_interval=0.01)
        assert redis_module._reconnect_task is None
        await redis_module.close_redis()

    asyncio.run(scenario())
