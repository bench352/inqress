import fastapi
import fastapi.responses

import schema.rest
import service.push

router = fastapi.APIRouter(prefix="/push", tags=["Push"])


@router.post("/subscriptions", status_code=fastapi.status.HTTP_204_NO_CONTENT)
def subscribe(
    payload: schema.rest.PushSubscriptionUpsert, request: fastapi.Request
) -> fastapi.responses.Response:
    user_agent = request.headers.get("user-agent")
    if user_agent is not None:
        user_agent = user_agent.strip()[:512] or None
    service.push.upsert_subscription(
        payload.endpoint, payload.keys.p256dh, payload.keys.auth, user_agent
    )
    return fastapi.responses.Response(status_code=fastapi.status.HTTP_204_NO_CONTENT)


@router.delete("/subscriptions", status_code=fastapi.status.HTTP_204_NO_CONTENT)
def unsubscribe(
    payload: schema.rest.PushSubscriptionDelete,
) -> fastapi.responses.Response:
    service.push.delete_subscription(payload.endpoint)
    return fastapi.responses.Response(status_code=fastapi.status.HTTP_204_NO_CONTENT)
