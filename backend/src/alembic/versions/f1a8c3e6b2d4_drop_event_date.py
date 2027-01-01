"""drop event date

Revision ID: f1a8c3e6b2d4
Revises: c9d4e2f6a8b1
Create Date: 2026-12-31
"""

from alembic import op
import sqlalchemy as sa


revision = "f1a8c3e6b2d4"
down_revision = "c9d4e2f6a8b1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("event") as batch:
        batch.drop_column("date")


def downgrade() -> None:
    with op.batch_alter_table("event") as batch:
        batch.add_column(sa.Column("date", sa.String(), nullable=True))

    bind = op.get_bind()
    event = sa.table(
        "event",
        sa.column("id", sa.Uuid()),
        sa.column("date", sa.String()),
    )
    event_session = sa.table(
        "event_session",
        sa.column("event_id", sa.Uuid()),
        sa.column("date", sa.String()),
    )
    rows = bind.execute(
        sa.select(event.c.id, sa.func.min(event_session.c.date))
        .select_from(
            event.outerjoin(event_session, event_session.c.event_id == event.c.id)
        )
        .group_by(event.c.id)
    ).all()
    for event_id, date in rows:
        bind.execute(
            sa.update(event).where(event.c.id == event_id).values(date=date or "")
        )

    with op.batch_alter_table("event") as batch:
        batch.alter_column("date", existing_type=sa.String(), nullable=False)
