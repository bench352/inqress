"""add push subscriptions

Revision ID: c3e8a1b5d7f2
Revises: f1a8c3e6b2d4
Create Date: 2027-01-01
"""

from alembic import op
import sqlalchemy as sa


revision = "c3e8a1b5d7f2"
down_revision = "f1a8c3e6b2d4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "push_subscription",
        sa.Column("endpoint", sa.String(), nullable=False),
        sa.Column("p256dh", sa.String(), nullable=False),
        sa.Column("auth", sa.String(), nullable=False),
        sa.Column("user_agent", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("endpoint"),
    )
    with op.batch_alter_table("data_source") as batch_op:
        batch_op.add_column(
            sa.Column(
                "push_error_notified",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            )
        )


def downgrade() -> None:
    with op.batch_alter_table("data_source") as batch_op:
        batch_op.drop_column("push_error_notified")
    op.drop_table("push_subscription")
