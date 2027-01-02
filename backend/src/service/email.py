import base64
import dataclasses
import email.mime.image
import email.mime.multipart
import email.mime.text
import email.utils
import logging
import math
import smtplib
import time
import uuid

import config
import schema.rest
import schema.sse
import service.checkin
import service.errors
import service.event_stream
import service.events
import service.filenames
import service.from_address
import service.job_registry
import service.markup
import service.participants
import service.push
import service.settings
import service.ticket

logger = logging.getLogger(__name__)


def strip_line_breaks(value: str) -> str:
    """A header value cannot carry a line break."""
    return " ".join(value.splitlines())


def resolve_subject(event_name: str, custom_subject: str | None) -> str:
    return custom_subject or f"[Ticket] {event_name}"


def resolve_sender_name(
    custom_sender_name: str | None, organization_name: str | None
) -> str:
    return custom_sender_name or organization_name or "Event Organizer"


def from_header(sender_name: str, address: str) -> str:
    return email.utils.formataddr((strip_line_breaks(sender_name), address))


def resolve_from(
    from_address: str | None, username: str, sender_name: str
) -> tuple[str | None, str | None]:
    """The header a send would use, or the reason it cannot be built."""
    try:
        address = service.from_address.resolve_from_address(from_address, username)
    except ValueError as error:
        return None, str(error)
    return from_header(sender_name, address), None


def render_ticket_card(
    event_id: uuid.UUID, participant_id: uuid.UUID, participant_name: str
) -> tuple[bytes, str]:
    image, _ = service.ticket.generate_single_ticket_image(event_id, participant_id)
    return image.getvalue(), service.filenames.ticket_image_name(participant_name)


def _render_template(
    template_str: str,
    title: str | None,
    full_name: str,
    event_name: str,
    sender_name: str,
    include_footer: bool,
) -> str:
    return service.markup.render_email_html(
        template_str,
        title,
        full_name,
        event_name,
        sender_name,
        include_footer,
    )


def render_preview_html(
    template_str: str,
    title: str | None,
    full_name: str,
    event_name: str,
    sender_name: str,
    qr_image_bytes: bytes,
    include_footer: bool = True,
) -> str:
    html = _render_template(
        template_str, title, full_name, event_name, sender_name, include_footer
    )
    qr_base64 = base64.b64encode(qr_image_bytes).decode()
    return html.replace("cid:qr_code", f"data:image/png;base64,{qr_base64}")


def send_ticket_email(
    to_email: str,
    subject: str,
    template_str: str,
    title: str | None,
    full_name: str,
    event_name: str,
    sender_name: str,
    qr_image_bytes: bytes,
    *,
    ticket_card: tuple[bytes, str],
    include_footer: bool,
) -> None:
    cfg = config.get_config()
    if not cfg.email_smtp.host:
        raise RuntimeError("SMTP is not configured")
    from_address = service.from_address.resolve_from_address(
        cfg.email_smtp.from_address, cfg.email_smtp.username
    )

    html = _render_template(
        template_str, title, full_name, event_name, sender_name, include_footer
    )

    related = email.mime.multipart.MIMEMultipart("related")
    related.attach(email.mime.text.MIMEText(html, "html"))

    img = email.mime.image.MIMEImage(qr_image_bytes, "png")
    img.add_header("Content-ID", "<qr_code>")
    img.add_header("Content-Disposition", "inline", filename="ticket.png")
    related.attach(img)

    msg = email.mime.multipart.MIMEMultipart("mixed")
    msg["Subject"] = strip_line_breaks(subject)
    msg["From"] = from_header(sender_name, from_address)
    msg["To"] = strip_line_breaks(to_email)
    msg.attach(related)

    card_bytes, card_name = ticket_card
    card = email.mime.image.MIMEImage(card_bytes, "png")
    card.add_header("Content-Disposition", "attachment", filename=card_name)
    msg.attach(card)

    with smtplib.SMTP_SSL(
        cfg.email_smtp.host, cfg.email_smtp.port, timeout=30
    ) as server:
        logger.info(
            "Logging in to SMTP server [%s] as [%s]",
            cfg.email_smtp.host,
            cfg.email_smtp.username,
        )
        server.login(cfg.email_smtp.username, cfg.email_smtp.password)
        logger.info("Sending ticket email to [%s]", to_email)
        server.sendmail(from_address, to_email, msg.as_string())

    logger.info("Sent ticket email to %s", to_email)


@dataclasses.dataclass(frozen=True)
class EmailSetup:
    """Fields shared by every ticket email for one event."""

    event_name: str
    subject: str
    sender_name: str
    template: str
    include_footer: bool


def load_email_setup(event: schema.rest.EventResponse) -> EmailSetup | None:
    """Load the event's template plus sender and subject settings."""
    template = service.events.get_email_template(event.id)
    if template is None:
        return None
    cfg = config.get_config()
    settings = service.settings.get_email_settings(event.id)
    return EmailSetup(
        event_name=event.name,
        subject=resolve_subject(event.name, settings.subject if settings else None),
        sender_name=resolve_sender_name(
            settings.sender_name if settings else None, cfg.app.organization_name
        ),
        template=template.text,
        include_footer=cfg.email_smtp.email_footer_enabled,
    )


@dataclasses.dataclass(frozen=True)
class TicketEmail:
    """Everything needed to render or send one participant's ticket email."""

    setup: EmailSetup
    qr_bytes: bytes


def load_ticket_email(
    event: schema.rest.EventResponse, participant_id: uuid.UUID
) -> TicketEmail:
    """Load the setup and ticket image, raising domain errors when missing."""
    qr_bytes = service.checkin.get_ticket_image(event.id, participant_id)
    if qr_bytes is None:
        raise service.errors.NotFound("Ticket not found")
    setup = load_email_setup(event)
    if setup is None:
        raise service.errors.NotFound("Email template not found")
    return TicketEmail(setup=setup, qr_bytes=qr_bytes)


def deliver_ticket_email(
    event: schema.rest.EventResponse,
    participant: schema.rest.ParticipantResponse,
) -> None:
    """Send one participant their ticket, raising when the QR image is missing."""
    ticket_email = load_ticket_email(event, participant.id)
    setup = ticket_email.setup
    ticket_card = render_ticket_card(event.id, participant.id, participant.name)
    send_ticket_email(
        participant.email or "",
        setup.subject,
        setup.template,
        participant.title,
        participant.name,
        setup.event_name,
        setup.sender_name,
        ticket_email.qr_bytes,
        ticket_card=ticket_card,
        include_footer=setup.include_footer,
    )
    if not service.participants.mark_ticket_delivered(event.id, participant.id):
        logger.warning(
            "Failed to mark ticket delivered for participant %s in event %s",
            participant.id,
            event.id,
        )


def walk_in_ticket_task(event_id: uuid.UUID, participant_id: uuid.UUID) -> None:
    """Best-effort ticket email after a walk-in admit commits; never raises."""
    try:
        event = service.events.get_event(event_id)
        participant = (
            service.participants.get_participant(event_id, participant_id)
            if event is not None
            else None
        )
        if event is None or participant is None or not participant.email:
            logger.info(
                "Walk-in ticket email skipped for participant %s: guest or email missing",
                participant_id,
            )
            return
        if not config.get_config().email_smtp.host:
            logger.info(
                "Walk-in ticket email skipped for participant %s: SMTP not configured",
                participant_id,
            )
            return
        if load_email_setup(event) is None:
            logger.info(
                "Walk-in ticket email skipped for participant %s: email template not found",
                participant_id,
            )
            return
        deliver_ticket_email(event, participant)
    except Exception:
        logger.exception(
            "Walk-in ticket email failed for participant %s in event %s",
            participant_id,
            event_id,
        )


def walk_in_admitted_task(
    event_id: uuid.UUID, participant_id: uuid.UUID, live: bool
) -> None:
    """Make the guest's ticket image after admit, then email it when Live."""
    try:
        service.ticket.generate_qrs_task(event_id, [participant_id], notify=False)
    except Exception:
        logger.exception(
            "Walk-in ticket image failed for participant %s in event %s",
            participant_id,
            event_id,
        )
        return
    if live:
        walk_in_ticket_task(event_id, participant_id)


def send_admission_emails(
    event_id: uuid.UUID, participant_ids: list[uuid.UUID]
) -> None:
    """Best-effort ticket emails after admission; never raises or notifies."""
    if not participant_ids:
        return
    try:
        settings = service.settings.get_email_settings(event_id)
        if settings is None or not settings.email_on_admission:
            return
        event = service.events.get_event(event_id)
        if event is None:
            logger.error("Event %s not found for admission email", event_id)
            return
        smtp_cfg = config.get_config().email_smtp
        if not smtp_cfg.host:
            logger.info(
                "Admission ticket email skipped for event %s: SMTP not configured",
                event_id,
            )
            return
        if load_email_setup(event) is None:
            logger.info(
                "Admission ticket email skipped for event %s: email template not found",
                event_id,
            )
            return

        attempted = False
        for participant_id in participant_ids:
            participant = service.participants.get_participant(event_id, participant_id)
            if participant is None or not participant.email:
                logger.info(
                    "Admission ticket email skipped for participant %s: "
                    "guest or email missing",
                    participant_id,
                )
                continue
            if participant.is_ticket_delivered:
                logger.info(
                    "Admission ticket email skipped for participant %s: "
                    "ticket already delivered",
                    participant_id,
                )
                continue
            image_missing = (
                service.checkin.get_ticket_image(event_id, participant_id) is None
            )
            if image_missing:
                service.ticket.generate_qrs_task(
                    event_id, [participant_id], notify=False
                )
                if service.checkin.get_ticket_image(event_id, participant_id) is None:
                    logger.info(
                        "Admission ticket email skipped for participant %s: "
                        "ticket image not ready",
                        participant_id,
                    )
                    continue
            if attempted:
                time.sleep(smtp_cfg.wait_between_delivery_second)
            attempted = True
            try:
                deliver_ticket_email(event, participant)
            except Exception:
                logger.exception(
                    "Admission ticket email failed for participant %s in event %s",
                    participant_id,
                    event_id,
                )
    except Exception:
        logger.exception("Admission ticket email task failed for event %s", event_id)


def bulk_send_task(event_id: uuid.UUID, participant_ids: list[uuid.UUID]) -> None:
    manager = service.event_stream.event_stream_manager

    def _notify_error(detail: str) -> None:
        manager.send(
            event_id,
            schema.sse.SseEvent[schema.sse.SendEmailErrorData](
                event_type=schema.sse.SseEventType.SEND_EMAIL,
                type=schema.sse.SseType.NOTIFICATION,
                data=schema.sse.SendEmailErrorData(detail=detail),
            ),
        )

    event = service.events.get_event(event_id)
    if event is None:
        logger.error("Event %s not found during bulk email task", event_id)
        _notify_error("Event not found")
        return

    setup = load_email_setup(event)
    if setup is None:
        logger.error("Email template not found for event %s", event_id)
        _notify_error("Email template not found")
        return

    smtp_cfg = config.get_config().email_smtp
    if not smtp_cfg.host:
        logger.error("SMTP is not configured for event %s bulk email", event_id)
        _notify_error("SMTP is not configured")
        return

    total = len(participant_ids)
    num_completed = 0
    num_errors = 0
    start_time = time.monotonic()

    def _send_progress():
        est = None
        if num_completed > 0:
            elapsed = time.monotonic() - start_time
            est_sec = (elapsed / num_completed) * (total - num_completed)
            est = max(1, math.ceil(est_sec / 60))
        manager.send(
            event_id,
            schema.sse.SseEvent[schema.sse.SendEmailProgressData](
                event_type=schema.sse.SseEventType.SEND_EMAIL,
                type=schema.sse.SseType.PROGRESS,
                data=schema.sse.SendEmailProgressData(
                    in_progress=True,
                    num_completed=num_completed,
                    num_total=total,
                    est_remain_min=est,
                    num_errors=num_errors,
                ),
            ),
            sticky=True,
        )

    try:
        for i, participant_id in enumerate(participant_ids):
            _send_progress()

            try:
                participant = service.participants.get_participant(
                    event_id, participant_id
                )
                if participant is None:
                    logger.warning(
                        "Participant %s not found, skipping (%d/%d)",
                        participant_id,
                        i + 1,
                        total,
                    )
                    num_errors += 1
                    _notify_error(f"Participant {participant_id} not found")
                    num_completed += 1
                    continue

                if not participant.email:
                    logger.warning(
                        "Participant %s has no email, skipping (%d/%d)",
                        participant_id,
                        i + 1,
                        total,
                    )
                    num_errors += 1
                    _notify_error(
                        f"No email for {participant.title} {participant.name}"
                    )
                    num_completed += 1
                    continue

                qr_bytes = service.checkin.get_ticket_image(event_id, participant_id)
                if qr_bytes is None:
                    logger.warning(
                        "Ticket image not ready for participant %s, skipping (%d/%d)",
                        participant_id,
                        i + 1,
                        total,
                    )
                    num_errors += 1
                    _notify_error(
                        f"Ticket image not ready for {participant.title} {participant.name}"
                    )
                    num_completed += 1
                    continue

                ticket_card = render_ticket_card(
                    event_id, participant_id, participant.name
                )
                send_ticket_email(
                    participant.email,
                    setup.subject,
                    setup.template,
                    participant.title,
                    participant.name,
                    setup.event_name,
                    setup.sender_name,
                    qr_bytes,
                    ticket_card=ticket_card,
                    include_footer=setup.include_footer,
                )
                if not service.participants.mark_ticket_delivered(
                    event_id, participant_id
                ):
                    logger.warning(
                        "Failed to mark ticket delivered for participant %s in event %s",
                        participant_id,
                        event_id,
                    )
                logger.info("Sent email to %s (%d/%d)", participant.email, i + 1, total)
            except Exception:
                logger.exception(
                    "Failed to send email to participant %s (%d/%d)",
                    participant_id,
                    i + 1,
                    total,
                )
                num_errors += 1
                _notify_error(f"Failed to send email to participant {participant_id}")

            num_completed += 1

            if i < total - 1:
                time.sleep(smtp_cfg.wait_between_delivery_second)

        manager.send(
            event_id,
            schema.sse.SseEvent[schema.sse.SendEmailProgressData](
                event_type=schema.sse.SseEventType.SEND_EMAIL,
                type=schema.sse.SseType.PROGRESS,
                data=schema.sse.SendEmailProgressData(
                    in_progress=False,
                    num_completed=num_completed,
                    num_total=total,
                    num_errors=num_errors,
                ),
            ),
            sticky=True,
        )

        manager.send(
            event_id,
            schema.sse.SseEvent[schema.sse.SendEmailSuccessData](
                event_type=schema.sse.SseEventType.SEND_EMAIL,
                type=schema.sse.SseType.NOTIFICATION,
                data=schema.sse.SendEmailSuccessData(),
            ),
        )

        logger.info(
            "Bulk email sending completed for event %s (%d participants)",
            event_id,
            total,
        )

        service.push.send_push(
            f"Batch email delivery is completed on {event.name}",
            f"{num_completed - num_errors} sent, {num_errors} failed",
            f"/admin/events/{event_id}",
            tag=f"email-{event_id}",
            topic=f"email-{str(event_id)[:16]}",
            ttl=3600,
            urgency="normal",
            require_interaction=False,
        )

    except Exception as e:
        logger.exception("Bulk email task failed for event %s", event_id)

        manager.send(
            event_id,
            schema.sse.SseEvent[schema.sse.SendEmailProgressData](
                event_type=schema.sse.SseEventType.SEND_EMAIL,
                type=schema.sse.SseType.PROGRESS,
                data=schema.sse.SendEmailProgressData(
                    in_progress=False,
                    num_completed=num_completed,
                    num_total=total,
                    num_errors=num_errors,
                ),
            ),
            sticky=True,
        )

        manager.send(
            event_id,
            schema.sse.SseEvent[schema.sse.SendEmailErrorData](
                event_type=schema.sse.SseEventType.SEND_EMAIL,
                type=schema.sse.SseType.NOTIFICATION,
                data=schema.sse.SendEmailErrorData(detail=str(e)),
            ),
        )

        service.push.send_push(
            f"Batch email delivery crashed on {event.name}",
            f"{num_completed - num_errors} sent, {num_errors} failed",
            f"/admin/events/{event_id}",
            tag=f"email-{event_id}",
            topic=f"email-{str(event_id)[:16]}",
            ttl=3600,
            urgency="normal",
            require_interaction=False,
        )


def bulk_send_and_notify(event_id: uuid.UUID, participant_ids: list[uuid.UUID]) -> None:
    registry = service.job_registry.job_registry
    try:
        bulk_send_task(event_id, participant_ids)
    finally:
        registry.mark_job_done(event_id, "bulk_email")
