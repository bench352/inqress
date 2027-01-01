"""add session order and active session

Revision ID: c9d4e2f6a8b1
Revises: b6d2e9f4a7c1
Create Date: 2026-12-30
"""

from alembic import op
import sqlalchemy as sa


revision = "c9d4e2f6a8b1"
down_revision = "b6d2e9f4a7c1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("event_session") as batch:
        batch.add_column(
            sa.Column(
                "position",
                sa.Integer(),
                nullable=False,
                server_default="0",
            )
        )
        batch.add_column(
            sa.Column(
                "is_active",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            )
        )

    bind = op.get_bind()
    event_session = sa.table(
        "event_session",
        sa.column("id", sa.Uuid()),
        sa.column("event_id", sa.Uuid()),
        sa.column("date", sa.String()),
        sa.column("position", sa.Integer()),
        sa.column("is_active", sa.Boolean()),
    )
    event_ids = bind.execute(sa.select(event_session.c.event_id).distinct()).scalars()
    for event_id in event_ids:
        session_ids = bind.execute(
            sa.select(event_session.c.id)
            .where(event_session.c.event_id == event_id)
            .order_by(event_session.c.date, event_session.c.id)
        ).scalars()
        for position, session_id in enumerate(session_ids):
            bind.execute(
                sa.update(event_session)
                .where(event_session.c.id == session_id)
                .values(position=position, is_active=position == 0)
            )

    op.create_index(
        "uq_event_session_active",
        "event_session",
        ["event_id"],
        unique=True,
        sqlite_where=sa.text("is_active = 1"),
    )


def downgrade() -> None:
    op.drop_index("uq_event_session_active", table_name="event_session")
    with op.batch_alter_table("event_session") as batch:
        batch.drop_column("is_active")
        batch.drop_column("position")
