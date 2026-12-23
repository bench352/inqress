"""add walk-in columns

Revision ID: b4c5d6e7f8a9
Revises: c7d1f2a4b6e8
Create Date: 2026-12-23
"""

from alembic import op
import sqlalchemy as sa


revision = "b4c5d6e7f8a9"
down_revision = "c7d1f2a4b6e8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("event") as batch_op:
        batch_op.add_column(
            sa.Column(
                "walk_in_enabled",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            )
        )
        batch_op.add_column(sa.Column("waiting_image", sa.LargeBinary(), nullable=True))
        batch_op.add_column(sa.Column("waiting_image_type", sa.String(), nullable=True))
    with op.batch_alter_table("participant") as batch_op:
        batch_op.add_column(sa.Column("walk_in_code", sa.String(), nullable=True))
        batch_op.add_column(
            sa.Column(
                "walk_in_waiting",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            )
        )


def downgrade() -> None:
    with op.batch_alter_table("participant") as batch_op:
        batch_op.drop_column("walk_in_waiting")
        batch_op.drop_column("walk_in_code")
    with op.batch_alter_table("event") as batch_op:
        batch_op.drop_column("waiting_image_type")
        batch_op.drop_column("waiting_image")
        batch_op.drop_column("walk_in_enabled")
