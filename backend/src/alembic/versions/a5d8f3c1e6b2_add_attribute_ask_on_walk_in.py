"""add attribute ask on walk-in flag

Revision ID: a5d8f3c1e6b2
Revises: 7e3a9c5b1d2f
Create Date: 2026-12-29
"""

from alembic import op
import sqlalchemy as sa


revision = "a5d8f3c1e6b2"
down_revision = "7e3a9c5b1d2f"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("event_attribute") as batch_op:
        batch_op.add_column(
            sa.Column(
                "ask_on_walk_in",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            )
        )


def downgrade() -> None:
    with op.batch_alter_table("event_attribute") as batch_op:
        batch_op.drop_column("ask_on_walk_in")
