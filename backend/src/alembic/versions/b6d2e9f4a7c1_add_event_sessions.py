"""add event sessions and point attendance at one

Revision ID: b6d2e9f4a7c1
Revises: a5d8f3c1e6b2
Create Date: 2026-12-30
"""

import uuid

from alembic import op
import sqlalchemy as sa


revision = "b6d2e9f4a7c1"
down_revision = "a5d8f3c1e6b2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "event_session",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("event_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("date", sa.String(), nullable=False),
        sa.ForeignKeyConstraint(["event_id"], ["event.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_event_session_event_id", "event_session", ["event_id"])

    bind = op.get_bind()
    event = sa.table(
        "event",
        sa.column("id", sa.Uuid()),
        sa.column("date", sa.String()),
    )
    event_session = sa.table(
        "event_session",
        sa.column("id", sa.Uuid()),
        sa.column("event_id", sa.Uuid()),
        sa.column("name", sa.String()),
        sa.column("date", sa.String()),
    )
    rows = bind.execute(sa.select(event.c.id, event.c.date)).all()
    if rows:
        bind.execute(
            event_session.insert(),
            [
                {
                    "id": uuid.uuid4(),
                    "event_id": event_id,
                    "name": "Admission",
                    "date": date,
                }
                for event_id, date in rows
            ],
        )

    with op.batch_alter_table("attendance_log") as batch:
        batch.add_column(sa.Column("session_id", sa.Uuid(), nullable=True))

    bind.execute(
        sa.text(
            "UPDATE attendance_log SET session_id = ("
            "SELECT event_session.id FROM event_session "
            "WHERE event_session.event_id = attendance_log.event_id)"
        )
    )

    with op.batch_alter_table("attendance_log") as batch:
        batch.alter_column("session_id", existing_type=sa.Uuid(), nullable=False)
        batch.create_foreign_key(
            "fk_attendance_log_session_id",
            "event_session",
            ["session_id"],
            ["id"],
            ondelete="CASCADE",
        )
        batch.create_unique_constraint(
            "uq_attendance_session_participant",
            ["session_id", "participant_id"],
        )
        batch.drop_constraint("uq_attendance_event_participant", type_="unique")
    op.create_index("ix_attendance_log_event_id", "attendance_log", ["event_id"])


def downgrade() -> None:
    # Deduplicate before restoring the per-event key, keeping the earliest check-in.
    op.execute(
        """
        DELETE FROM attendance_log
        WHERE id NOT IN (
            SELECT id FROM (
                SELECT id,
                       ROW_NUMBER() OVER (
                           PARTITION BY event_id, participant_id
                            ORDER BY is_test ASC, checked_in_at ASC, id ASC
                       ) AS rn
                FROM attendance_log
            )
            WHERE rn = 1
        )
        """
    )
    op.drop_index("ix_attendance_log_event_id", table_name="attendance_log")
    op.drop_index("ix_event_session_event_id", table_name="event_session")
    with op.batch_alter_table("attendance_log") as batch:
        batch.drop_constraint("uq_attendance_session_participant", type_="unique")
        batch.drop_constraint("fk_attendance_log_session_id", type_="foreignkey")
        batch.drop_column("session_id")
        batch.create_unique_constraint(
            "uq_attendance_event_participant",
            ["event_id", "participant_id"],
        )
    op.drop_table("event_session")
